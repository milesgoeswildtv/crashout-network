import type { Object3D } from 'three';
import type { CosmeticBehaviorFactory } from '../cosmeticMotion';

type Axis = 'x' | 'y' | 'z';
type Channel = 'position' | 'rotation' | 'scale';
type Frame = [phase: number, delta: number];
type Track = { node: string; axis: Axis; channel: Channel; keys: Frame[] };
const bound: Record<Channel, number> = { position: .12, rotation: Math.PI * 8, scale: .35 };
const validAxis = (value: unknown): value is Axis => value === 'x' || value === 'y' || value === 'z';
const validChannel = (value: unknown): value is Channel =>
  value === 'position' || value === 'rotation' || value === 'scale';

function validFrame(frame: unknown, limit: number): frame is Frame {
  return Array.isArray(frame) && frame.length === 2 && frame.every(Number.isFinite) &&
    frame[0] >= 0 && frame[0] <= 1 && Math.abs(frame[1]) <= limit;
}
function track(source: unknown): Track | undefined {
  if (!source || typeof source !== 'object') return;
  const { node, axis, channel, keys } = source as Partial<Track>;
  if (typeof node !== 'string' || !validAxis(axis) || !validChannel(channel) ||
      !Array.isArray(keys) || keys.length < 2 || keys.length > 24) return;
  if (!keys.every((key, index) => validFrame(key, bound[channel]) && (!index || key[0] > keys[index - 1][0])) ||
      keys[0][0] !== 0 || keys.at(-1)?.[0] !== 1) return;
  return { node, axis, channel, keys };
}

function sample(keys: Frame[], phase: number) {
  const next = keys.findIndex(key => key[0] >= phase);
  if (next <= 0) return keys[next === 0 ? 0 : keys.length - 1][1];
  const [start, a] = keys[next - 1];
  const [end, b] = keys[next];
  const t = (phase - start) / (end - start);
  return a + (b - a) * t * t * (3 - 2 * t);
}

function interval(value: unknown): [number, number] | undefined {
  if (!Array.isArray(value) || value.length !== 2 || !value.every(Number.isFinite) ||
      value[0] < 0 || value[1] > 80 || value[0] > value[1]) return;
  return [value[0], value[1]];
}

export const timelineBehavior: CosmeticBehaviorFactory = (owner, random) => {
  let definition = owner.userData.timeline;
  if (typeof owner.userData.timelineJson === 'string') {
    try { definition = JSON.parse(owner.userData.timelineJson); } catch { return; }
  }
  if (!definition || !Array.isArray(definition.tracks) || !definition.tracks.length || definition.tracks.length > 24) return;
  const active = interval(definition.duration), idle = interval(definition.idle);
  if (!active || active[0] < .15 || !idle) return;
  const targets: { object: Object3D; animation: Track; initial: number }[] = [];
  const unique = new Set<string>();
  for (const value of definition.tracks) {
    const animation = track(value);
    if (!animation) return;
    const object = owner.getObjectByName(animation.node);
    const path = [animation.node, animation.channel, animation.axis].join('/');
    if (!object || object === owner || object.userData.segment || unique.has(path)) return;
    unique.add(path);
    targets.push({ object, animation, initial: object[animation.channel][animation.axis] });
  }
  const time = (range: [number, number]) => range[0] + random() * (range[1] - range[0]);
  let delay = time(idle), duration = time(active), elapsed = 0;
  return {
    advance(seconds) {
      const step = Math.min(seconds, .25);
      if (delay > 0) {
        delay -= step;
        if (delay > 0) return false;
      }
      elapsed = Math.min(duration, elapsed + step);
      const phase = elapsed / duration;
      for (const { object, animation, initial } of targets) {
        object[animation.channel][animation.axis] = initial + sample(animation.keys, phase);
      }
      if (elapsed === duration) {
        elapsed = 0;
        delay = time(idle);
        duration = time(active);
      }
      return true;
    },
  };
};
