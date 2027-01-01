import type { CosmeticBehaviorFactory } from './cosmeticMotion';

const TAU = Math.PI * 2;
const wrap = (angle: number) => (angle % TAU + TAU) % TAU;
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, part: number) => a + (b - a) * part;
const inside = (time: number, from: number, to: number) => smooth((time - from) / (to - from));

interface RouletteSettings {
  idle: readonly [number, number];
  duration: readonly [number, number];
  pockets: number;
  outerRadius: number;
  seatedRadius: number;
  travelDepth: number;
  outerDepth: number;
  seatedDepth: number;
}

export const zeroHourSettings: RouletteSettings = {
  idle: [4, 12], duration: [2, 5], pockets: 26,
  outerRadius: .228, seatedRadius: .179, travelDepth: .242, outerDepth: .228, seatedDepth: .182,
};

interface RouletteState {
  rotor: number;
  race: number;
  radius: number;
  depth: number;
}
interface Spin {
  start: RouletteState;
  rotorTravel: number;
  ballTravel: number;
  duration: number;
  pocket: number;
}

export function idleTime(random: () => number, settings = zeroHourSettings) {
  return mix(...settings.idle, random());
}

export function planSpin(start: RouletteState, random: () => number, settings = zeroHourSettings): Spin {
  const duration = mix(...settings.duration, random());
  const direction = random() < .5 ? -1 : 1;
  const rotorTravel = direction * TAU * mix(1.7, 3.9, random());
  const pocket = Math.floor(random() * settings.pockets);
  // Blender's pocket zero starts at +Y in the runtime's XY wheel plane.
  const target = start.rotor + rotorTravel + Math.PI / 2 - TAU * (pocket + .5) / settings.pockets;
  const ballTravel = -direction * (TAU * Math.floor(mix(2, 5, random())) + wrap(-direction * (target - start.race)));
  return { start, rotorTravel, ballTravel, duration, pocket };
}

/** Integrate smooth velocity ramps around a constant-speed middle section. */
function spinProgress(time: number, acceleration: number, deceleration: number) {
  const integral = (t: number) => t ** 3 - .5 * t ** 4;
  const normalization = 1 - (acceleration + deceleration) * .5;
  if (time <= acceleration) return acceleration * integral(time / acceleration) / normalization;
  if (time >= 1 - deceleration) return 1 - deceleration * integral((1 - time) / deceleration) / normalization;
  return (time - acceleration * .5) / normalization;
}

/** Sample a fixed-chassis spin in the rotor and ball-race parents' local coordinates. */
export function sampleSpin(spin: Spin, seconds: number, settings = zeroHourSettings): RouletteState {
  const t = clamp(seconds / spin.duration);
  const rotor = spin.start.rotor + spin.rotorTravel * spinProgress(clamp((t - .08) / .92), .18, .44);
  const ballPhase = spinProgress(clamp((t - .16) / .72), .20, .48);
  const race = spin.start.race + spin.ballTravel * ballPhase
    + (rotor - spin.start.rotor - spin.rotorTravel) * inside(t, .75, .88);
  let radius: number;
  let depth: number;
  if (t < .47) {
    radius = mix(spin.start.radius, settings.outerRadius, inside(t, .09, .19));
    depth = mix(spin.start.depth, settings.travelDepth, inside(t, 0, .085));
    depth = mix(depth, settings.outerDepth, inside(t, .20, .28));
  } else {
    radius = mix(settings.outerRadius, settings.seatedRadius, inside(t, .79, .91));
    depth = mix(settings.outerDepth, settings.travelDepth, inside(t, .70, .78));
    depth = mix(depth, settings.seatedDepth, inside(t, .91, 1));
  }
  return { rotor, race, radius, depth };
}

export function rouletteBehavior(settings = zeroHourSettings): CosmeticBehaviorFactory {
  return (module, random) => {
    let modelSettings = settings;
    if (typeof module.userData.rouletteJson === 'string') {
      try {
        const raw = JSON.parse(module.userData.rouletteJson);
        const keys = ['outerRadius', 'seatedRadius', 'travelDepth', 'outerDepth', 'seatedDepth'] as const;
        if (!Number.isInteger(raw.pockets) || raw.pockets < 8 || raw.pockets > 60 ||
            keys.some(key => typeof raw[key] !== 'number' || !Number.isFinite(raw[key]) || raw[key] < .015 || raw[key] > .4)) return;
        modelSettings = { ...settings, pockets: raw.pockets, ...Object.fromEntries(keys.map(key => [key, raw[key]])) };
      } catch { return; }
    }
    const rotor = module.getObjectByName('zero_hour_rotor');
    const race = module.getObjectByName('zero_hour_ball_race');
    const ball = module.getObjectByName('zero_hour_ball');
    if (!rotor || !race || !ball || ball.parent !== race) return;
    let state: RouletteState = { rotor: rotor.rotation.z, race: race.rotation.z,
      radius: ball.position.x, depth: ball.position.z };
    let delay = idleTime(random, modelSettings);
    let spin: Spin | undefined;
    let elapsed = 0;

    const pose = () => {
      rotor.rotation.z = state.rotor;
      race.rotation.z = state.race;
      ball.position.x = state.radius;
      ball.position.z = state.depth;
    };

    return {
      advance(delta) {
        let moving = false;
        // Long host frame gaps are bounded; suspending the viewport freezes its clock.
        let remaining = Math.min(delta, .25);
        while (remaining > 1e-8) {
          if (!spin) {
            const step = Math.min(delay, remaining);
            delay -= step;
            remaining -= step;
            if (delay > 0) break;
            spin = planSpin(state, random, modelSettings);
            elapsed = 0;
          }
          if (remaining > 0) {
            const step = Math.min(remaining, spin.duration - elapsed);
            elapsed += step;
            remaining -= step;
            state = sampleSpin(spin, elapsed, modelSettings);
            moving = true;
            if (elapsed >= spin.duration) {
              state.rotor = wrap(state.rotor);
              state.race = wrap(state.race);
              spin = undefined;
              delay = idleTime(random, modelSettings);
            }
          }
        }
        if (moving) pose();
        return moving;
      },
    };
  };
}

export const experimentalCosmeticBehaviors = { 'zero-hour-roulette': rouletteBehavior() };
