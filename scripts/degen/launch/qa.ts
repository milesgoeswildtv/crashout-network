import { Box3, Vector3 } from 'three';
import { itemById, items, slots, socketFor, starter, type Cosmetic, type Loadout, type Pose } from '../../../src/degen/domain';
import { assemble, createRig, loadModel, mountModel } from '../../../src/degen/rig';
import { createStage } from '../../../src/degen/stage';
import { cosmeticBehaviors } from '../../../src/degen/cosmeticBehaviors';

const canvas = document.querySelector('canvas')!;
let motionRandom = .31;
const stage = createStage(canvas, false, false, { behaviors: cosmeticBehaviors, observeVisibility: false, random: () => motionRandom });
const assets = new Map<string, Awaited<ReturnType<typeof loadModel>>>();
const launches = new Map<string, Cosmetic>();
const members = new Map<string, string[]>();
const poses: Record<Pose, number[]> = { still: [0], idle: [0, 1, 2], walk: [.15, .3, .9], wave: [.4, .8, 1.6],
  sit: [0, 2], sleep: [0, 2.2], dice: [.4, 1.2], smoke: [1.2, 2.2, 4], blunt: [1.2, 2.2, 4] };
const seams = [['head', 'torso'], ['torso', 'hips'], ...['L', 'R'].flatMap(side => [
  ['torso', 'upper_arm.' + side], ['upper_arm.' + side, 'forearm.' + side], ['forearm.' + side, 'hand.' + side],
  ['hips', 'thigh.' + side], ['thigh.' + side, 'shin.' + side], ['shin.' + side, 'foot.' + side],
])];
const models = (path: string) => {
  const id = path.match(/\/([a-z0-9-]+)\.glb$/)?.[1];
  return Promise.resolve((id && assets.get(id)) || loadModel(path));
};

function collect() {
  const result: Loadout[] = [];
  for (const chapter of members.values()) {
    const pieces = chapter.map(id => launches.get(id));
    if (pieces.every(piece => piece)) result.push(Object.fromEntries(pieces.map(piece => [piece!.slot, piece!.id])));
  }
  return result;
}

function findGaps(boxes: Map<string, Box3>, tolerance: number) {
  const gaps: string[] = [];
  for (const [a, b] of seams) {
    const x = boxes.get(a), y = boxes.get(b);
    if (!x || !y || x.isEmpty() || y.isEmpty()) gaps.push('missing ' + a + '/' + b);
    else if (x.max.x + tolerance < y.min.x || x.min.x - tolerance > y.max.x ||
      x.max.y + tolerance < y.min.y || x.min.y - tolerance > y.max.y ||
      x.max.z + tolerance < y.min.z || x.min.z - tolerance > y.max.z) gaps.push(a + '/' + b);
  }
  for (const side of ['L', 'R']) {
    const foot = boxes.get('foot.' + side);
    if (tolerance === .006 && (!foot || Math.abs(foot.min.y) > .025)) gaps.push('ground/foot.' + side);
  }
  return gaps;
}

function render(bounds: Box3, angle: number, size = 420) {
  const center = bounds.getCenter(new Vector3());
  const extent = bounds.getSize(new Vector3()).length();
  const distance = Math.max(1.3, extent * 1.48);
  const vertical = Math.max(.18, bounds.max.y - bounds.min.y);
  stage.resize(size, size);
  stage.camera.fov = Math.max(11, 2 * Math.atan(Math.max(vertical, extent * .72) * .58 / distance) * 180 / Math.PI);
  stage.camera.updateProjectionMatrix();
  const direction = new Vector3(Math.sin(angle), .065, Math.cos(angle)).normalize();
  stage.frame(center.clone().addScaledVector(direction, distance), center);
  stage.draw();
  return canvas.toDataURL('image/png').split(',')[1];
}

const mounted: Parameters<typeof assemble>[2] = new Map();
async function equip(parts: Loadout) {
  await assemble(stage.rig, parts, mounted, undefined, models);
  stage.modelsChanged();
}
function boxesForLoadout() {
  const out = new Map<string, Box3>();
  for (const entry of mounted.values()) if (entry.item.kind === 'primary') {
    for (const node of entry.nodes) out.set(node.userData.segment, new Box3().setFromObject(node));
  }
  return out;
}
function seek(name: Pose, time: number) {
  stage.setPose(name);
  stage.player.seek(time);
  stage.rig.root.updateMatrixWorld(true);
}

Object.assign(window, {
  async launchLoad(pieces: Cosmetic[], collections: { id: string; setItems: string[] }[]) {
    for (const collection of collections) members.set(collection.id, collection.setItems);
    const loads = [];
    for (const item of pieces) {
      const start = performance.now();
      const object = await loadModel('/__launch__/' + item.id + '.glb');
      assets.set(item.id, object);
      launches.set(item.id, item);
      itemById.set(item.id, item);
      loads.push({ id: item.id, ms: performance.now() - start });
    }
    return loads;
  },
  launchNeutral() {
    const body = [...launches.values()];
    const primary = slots.map(slot => body.filter(piece => piece.slot === slot));
    const expected = primary.reduce((size, choices) => size * choices.length, 1);
    if (!expected) return { tested: 0, expected, failures: 0, perItem: {}, examples: [] };
    const rig = createRig();
    const profileTorso = new Map(primary[2].map(item => [item.profile, item.id]));
    const profileLegs = new Map(primary[3].map(item => [item.profile, item.id]));
    const allBoxes = new Map<string, [string, Box3][]>();
    for (const [torsoProfile, torso] of profileTorso) for (const [legProfile, legs] of profileLegs) {
      for (const item of body) {
        const parts: Loadout = { ...starter, torso, legs };
        rig.fit(parts);
        const nodes = mountModel(rig, assets.get(item.id)!, item, parts);
        rig.root.updateMatrixWorld(true);
        allBoxes.set([torsoProfile, legProfile, item.id].join('/'),
          nodes.map(node => [node.userData.segment, new Box3().setFromObject(node)]));
        nodes.forEach(object => object.removeFromParent());
      }
    }
    const examples: { parts: string[]; gaps: string[] }[] = [];
    const perItem: Record<string, number> = {};
    const bySeam: Record<string, number> = {};
    const byArm: Record<string, number> = {};
    let failures = 0, tested = 0;
    for (const head of primary[0]) for (const arms of primary[1]) for (const torso of primary[2])
      for (const legs of primary[3]) for (const feet of primary[4]) {
        const outfit = [head, arms, torso, legs, feet];
        const prefix = torso.profile + '/' + legs.profile + '/';
        const boxes = new Map(outfit.flatMap(piece => allBoxes.get(prefix + piece.id)!));
        const gaps = findGaps(boxes, .006);
        tested++;
        if (!gaps.length) continue;
        failures++;
        for (const gap of gaps) bySeam[gap] = (bySeam[gap] ?? 0) + 1;
        if (gaps.some(gap => /upper_arm|forearm|hand/.test(gap))) byArm[arms.id] = (byArm[arms.id] ?? 0) + 1;
        const parts = outfit.map(piece => piece.id);
        for (const part of parts) perItem[part] = (perItem[part] ?? 0) + 1;
        if (examples.length < 120) examples.push({ parts, gaps });
      }
    return { tested, expected, failures, perItem, bySeam, byArm, examples };
  },
  async launchPoses() {
    const complete = collect();
    const selected = complete.map((base, index) => ({ ...base,
      ...(complete.length > 1 ? { head: complete[(index + 1) % complete.length].head,
        arms: complete[(index + 2) % complete.length].arms, legs: complete[(index + 3) % complete.length].legs } : {}) }));
    const checks: { context: string; pose: Pose; time: number; gaps: string[] }[] = [];
    for (const [i, parts] of [...complete, ...selected].entries()) {
      await equip(parts);
      for (const [pose, times] of Object.entries(poses) as [Pose, number[]][]) for (const time of times) {
        seek(pose, time);
        const gaps = findGaps(boxesForLoadout(), pose === 'still' ? .006 : .024);
        checks.push({ context: (i < complete.length ? 'set-' : 'mix-') + String(i % complete.length + 1),
          pose, time, gaps });
      }
    }
    const accessories: { id: string; host: string; boundsOverlap: boolean }[] = [];
    for (const accessory of items.filter(item => item.kind === 'accessory')) {
      for (const host of launches.values()) {
        if (host.slot !== accessory.slot) continue;
        const parts = { ...starter, [host.slot]: host.id, [accessory.category!]: accessory.id };
        const socket = socketFor(accessory, parts);
        if (!socket) continue;
        await equip(parts);
        seek('still', 0);
        const anchor = mounted.get(accessory.id)?.nodes[0], owner = mounted.get(host.id)?.nodes.find(node => node.userData.segment === socket.bone);
        const boundsOverlap = !!(anchor && owner && anchor.parent === stage.rig.bones.get(socket.bone) &&
          new Box3().setFromObject(anchor).expandByScalar(.025).intersectsBox(new Box3().setFromObject(owner)));
        accessories.push({ id: accessory.id, host: host.id, boundsOverlap });
      }
    }
    return { checks, accessories, complete: complete.length, mixed: selected.length };
  },
  async launchFitDetails() {
    const sets = collect();
    const checks = [];
    for (const base of sets) {
      for (const { arms } of sets) {
        const parts = { ...base, arms };
        await equip(parts);
        seek('still', 0);
        const bounds = boxesForLoadout();
        for (const gap of findGaps(bounds, .006).filter(name => name.startsWith('torso/upper_arm'))) {
          const [a, b] = gap.split('/');
          const box = bounds.get(a)!;
          const other = bounds.get(b)!;
          const separation = box.min.clone().sub(other.max).max(other.min.clone().sub(box.max)).max(new Vector3());
          checks.push({ torso: parts.torso, arms, pose: 'still', gap, separation: separation.toArray() });
        }
      }
    }
    for (const [index, base] of sets.entries()) {
      for (const parts of [base, { ...base, arms: sets[(index + 2) % sets.length].arms }]) {
        await equip(parts);
        for (const time of poses.wave) {
          seek('wave', time);
          const bounds = boxesForLoadout();
          for (const gap of findGaps(bounds, .024)) {
            const [a, b] = gap.split('/');
            const box = bounds.get(a);
            const other = bounds.get(b);
            if (!box || !other) continue;
            const separation = box.min.clone().sub(other.max).max(other.min.clone().sub(box.max)).max(new Vector3());
            checks.push({ torso: parts.torso, arms: parts.arms, time, gap, separation: separation.toArray() });
          }
        }
      }
    }
    return checks;
  },
  async launchClips(mobile: boolean) {
    stage.resize(mobile ? 360 : 540, mobile ? 480 : 540);
    stage.camera.fov = 31;
    stage.camera.updateProjectionMatrix();
    stage.frame();
    const complete = collect();
    const rows = [];
    for (const [index, parts] of complete.entries()) {
      await equip(parts);
      seek('idle', 0);
      stage.draw(1 / 60);
      const start = performance.now();
      const draw = [];
      const context = canvas.getContext('webgl2');
      for (let i = 0; i < 8; i++) {
        const frame = performance.now();
        stage.draw(1 / 60);
        context?.finish();
        draw.push(performance.now() - frame);
      }
      rows.push({ set: index, elapsedMs: performance.now() - start, drawMilliseconds: draw, render: stage.renderStats() });
    }
    return rows;
  },
  async launchOutfit(id: string, angle: number, rotateMix = false) {
    const pieces = members.get(id);
    if (!pieces?.every(piece => launches.has(piece))) return null;
    const parts = Object.fromEntries(pieces.map(piece => [launches.get(piece)!.slot, piece]));
    if (rotateMix) {
      const ready = collect();
      const index = ready.findIndex(part => part.head === parts.head);
      if (ready.length < 2) return null;
      parts.head = ready[(index + 1) % ready.length].head;
      parts.legs = ready[(index + 2) % ready.length].legs;
      parts.feet = ready[(index + 3) % ready.length].feet;
    }
    await equip(parts);
    seek(rotateMix ? 'walk' : 'still', rotateMix ? .35 : 0);
    return render(new Box3().setFromObject(stage.rig.root), angle);
  },
  async launchFitImage(parts: Loadout, pose: Pose, seconds: number, joint: string, angle: number) {
    await equip(parts);
    seek(pose, seconds);
    if (joint === 'full') return render(new Box3().setFromObject(stage.rig.root), angle, 520);
    if (joint === 'head') {
      const head = stage.rig.bones.get('head')!;
      const bounds = new Box3().setFromObject(head).expandByScalar(.09);
      const neck = head.getWorldPosition(new Vector3());
      bounds.expandByPoint(neck.clone().add(new Vector3(.23, -.20, .16)));
      bounds.expandByPoint(neck.clone().add(new Vector3(-.23, -.20, -.16)));
      return render(bounds, angle, 520);
    }
    const position = stage.rig.bones.get(joint)!.getWorldPosition(new Vector3());
    const radius = new Vector3(.23, .24, .24);
    if (joint.startsWith('upper_arm')) radius.set(.3, .27, .28);
    const bounds = new Box3(position.clone().sub(radius), position.clone().add(radius));
    return render(bounds, angle, 520);
  },
  async launchCombinedMotion() {
    const required = ['drop-head-four-eyes', 'drop-torso-zero-hour'];
    if (!required.every(id => launches.has(id))) throw Error('Combined motion assets are missing');
    await equip({});
    await equip({ ...starter, head: required[0], torso: required[1] });
    seek('walk', .3);
    const owners = required.map(id => mounted.get(id)?.nodes.find(node => node.userData.cosmeticMotion));
    if (owners.some(owner => !owner)) throw Error('Combined outfit has an unbound motion owner');
    const pivots = [owners[0]!.getObjectByName('antenna_left'), owners[1]!.getObjectByName('zero_hour_rotor')];
    if (pivots.some(pivot => !pivot)) throw Error('Combined outfit has a missing moving pivot');
    const start = pivots.map(pivot => pivot!.matrix.clone()), base = owners.map(owner => owner!.matrix.clone());
    const observed = [false, false];
    for (let i = 0; i < 105; i++) {
      seek('walk', i / 20);
      stage.cosmeticMotion.tick(.125);
      stage.rig.root.updateMatrixWorld(true);
      pivots.forEach((pivot, index) => { observed[index] ||= !pivot!.matrix.equals(start[index]); });
    }
    return { active: observed, fixed: owners.every((owner, i) => owner!.matrix.equals(base[i])),
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches };
  },
  async launchMechanism(id: string, short = false, sweep = false) {
    const item = launches.get(id)!;
    const ownCollection = members.get(item.collection)!;
    const parts = { ...starter };
    for (const key of ownCollection) {
      const piece = launches.get(key);
      if (piece) parts[piece.slot] = piece.id;
    }
    const clips = [];
    const bodyPoses: Pose[] = sweep || id === 'drop-torso-zero-hour'
      ? ['idle', 'walk', 'sit', 'smoke'] : short ? ['idle'] : ['idle', 'walk'];
    for (const [index, bodyPose] of bodyPoses.entries()) {
      motionRandom = sweep ? [.31, .17, .57, .83][index] : .31;
      await equip({});
      await equip(parts);
      seek(bodyPose, 0);
      const entry = mounted.get(id);
      const owner = entry?.nodes.find(node => node.userData.cosmeticMotion);
      if (!owner) return { clips, passed: false, error: 'No bound motion owner' };
      const timeline = owner.userData.timelineJson ? JSON.parse(owner.userData.timelineJson) : undefined;
      const names: string[] = timeline ? [...new Set<string>(timeline.tracks.map((track: {node:string}) => track.node))] :
        ['zero_hour_rotor', 'zero_hour_ball_race', 'zero_hour_ball'];
      const animated = names.map(name => owner.getObjectByName(name));
      if (animated.some(node => !node)) return { clips, passed: false, error: 'Missing a declared motion node' };
      const delay = timeline ? timeline.idle[0] + motionRandom * (timeline.idle[1] - timeline.idle[0]) : 4 + motionRandom * 8;
      const warmup = Math.max(0, delay - .12);
      for (let i = 0; i < Math.floor(warmup * 8); i++) stage.cosmeticMotion.tick(.125);
      stage.rig.root.updateMatrixWorld(true);
      const matrices = animated.map(node => node!.matrix.clone());
      const local = owner.matrix.clone();
      const moved = new Set<number>();
      const frames = [];
      const transforms: Record<string, number[]>[] = [];
      const roulette = owner.userData.cosmeticMotion === 'zero-hour-roulette';
      const frameRate = sweep ? 24 : short ? 8 : 12;
      const duration = roulette ? 2 + motionRandom * 3 : timeline.duration[0] + motionRandom * (timeline.duration[1] - timeline.duration[0]);
      const count = Math.ceil((duration + .38) * frameRate);
      for (let i = 0; i < count; i++) {
        seek(bodyPose, i / frameRate);
        stage.cosmeticMotion.tick(1 / frameRate);
        stage.rig.root.updateMatrixWorld(true);
        animated.forEach((node, j) => { if (!node!.matrix.equals(matrices[j])) moved.add(j); });
        const inverse = owner.matrixWorld.clone().invert();
        transforms.push(Object.fromEntries(animated.map(node => [node!.name, inverse.clone().multiply(node!.matrixWorld).toArray()])));
        if (!sweep) {
          const subject = roulette && !short ? stage.rig.root : owner;
          frames.push(render(new Box3().setFromObject(subject).expandByScalar(.03),
            bodyPose === 'walk' ? .44 : .16, short ? 320 : 480));
        }
      }
      clips.push({ pose: bodyPose, frames, transforms, movedNodes: [...moved].map(index => names[index]),
        expectedNodes: names.length, stationaryOwner: local.equals(owner.matrix) });
    }
    motionRandom = .31;
    return { clips, passed: clips.every(clip => clip.movedNodes.length === clip.expectedNodes && clip.stationaryOwner) };
  },
  async launchPart(id: string, fixedTile = false) {
    await equip({});
    const item = launches.get(id)!;
    const full = { ...starter, [item.slot]: id };
    stage.rig.fit(full);
    const nodes = mountModel(stage.rig, assets.get(id)!, item, full);
    seek('still', 0);
    const bounds = new Box3().setFromObject(stage.rig.root);
    let png;
    if (fixedTile) {
      const center = new Vector3(0, 1.13, 0);
      stage.resize(180, 256);
      stage.camera.fov = 31;
      stage.camera.updateProjectionMatrix();
      stage.frame(new Vector3(.16, 1.13, 4.74), center);
      stage.draw();
      png = canvas.toDataURL('image/png').split(',')[1];
    } else {
      png = render(bounds, .35);
    }
    nodes.forEach(node => node.removeFromParent());
    return png;
  },
});
