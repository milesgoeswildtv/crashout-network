import { Box3, Vector3, type Object3D } from 'three';
import { allItems, collectionLoadout, itemById, socketFor, type Loadout, type Pose } from '../../../src/degen/domain';
import { assemble, createRig, loadModel } from '../../../src/degen/rig';
import { createStage } from '../../../src/degen/stage';

const base = ['coat-check', 'loaded-dice', 'house-always-wins'];
const slots = ['head', 'arms', 'torso', 'legs', 'feet'];
const pilots = ['drop-head-snake-eyes', 'drop-torso-zero-hour'];
const override = new Map(pilots.map(id => [itemById.get(id)!.model, '/__deoen_pilot__/' + id + '.glb']));
const models = new Map<string, ReturnType<typeof loadModel>>();
function fetchModel(path: string) {
  if (!models.has(path)) models.set(path, loadModel(override.get(path) ?? path));
  return models.get(path)!;
}
const look = (name: string) => collectionLoadout(name, allItems, false);
const stage = createStage(document.querySelector('canvas')!, false);
const mounted: Parameters<typeof assemble>[2] = new Map();
const angles: Record<string, number> = { front: 0, hero: .40, left: Math.PI / 2, rear: Math.PI };

const inspections = [
  { name: 'both-compact', parts: { ...look('house-always-wins'), head: pilots[0],
    arms: 'drop-arms-cup-shakers', legs: 'drop-legs-inside-bet', feet: 'drop-feet-boxcars',
    'torso-back': 'drop-torso-house-ledger', 'head-temple': 'drop-head-bottlecap-barrette' } },
  { name: 'snake-street', parts: { ...look('loaded-dice'),
    'head-bridge': 'drop-head-blue-hour-lenses', 'head-crown': 'drop-head-exit-sign-halo' } },
  { name: 'snake-standard', parts: { ...look('coat-check'), head: pilots[0],
    'head-temple': 'drop-head-voicemail-receiver' } },
  { name: 'zero-street-legs', parts: { ...look('loaded-dice'), head: 'drop-head-tag-face', torso: pilots[1],
    'torso-chest': 'drop-torso-cassette-reliquary', 'torso-lapel': 'drop-torso-coat-token' } },
  { name: 'zero-standard-legs', parts: { ...look('coat-check'), torso: pilots[1], head: 'drop-head-house-edge',
    arms: 'drop-arms-croupier-hands', 'torso-back': 'drop-torso-flight-case-mini' } },
] satisfies { name: string; parts: Loadout }[];

const poses: Record<Pose, number[]> = {
  still: [0], idle: [0, 1, 2, 3], walk: [.15, .3, .9], wave: [.45, .8, 1.76], sit: [0, 2],
  sleep: [0, 2.2], dice: [.35, .9, 1.35], smoke: [1.2, 2.2, 4], blunt: [1.2, 2.2, 4],
};

function checkMounted() {
  const issues: string[] = [];
  const boxes = new Map<string, Box3>();
  for (const { item, nodes } of mounted.values()) for (const node of nodes) {
    const box = new Box3().setFromObject(node);
    if (box.isEmpty() || [...box.min.toArray(), ...box.max.toArray()].some(value => !Number.isFinite(value))) {
      issues.push('Empty or non-finite geometry ' + item.id);
    }
    if (item.kind === 'primary') boxes.set(node.userData.segment, box);
  }
  for (const [one, two] of [
    ['head', 'torso'], ['torso', 'hips'], ['torso', 'upper_arm.L'], ['torso', 'upper_arm.R'],
  ]) {
    const target = boxes.get(two);
    if (!target || !boxes.get(one)?.clone().expandByScalar(.006).intersectsBox(target)) {
      issues.push('Neutral envelope gap ' + one + ' / ' + two);
    }
  }
  return issues;
}

function reset(pose: Pose, time: number) {
  stage.setPose(pose);
  stage.player.seek(time);
  stage.rig.root.updateMatrixWorld(true);
}

function matrixSnapshot() {
  return [...mounted.values()].map(({ item, nodes }) => ({
    id: item.id,
    path: item.model,
    nodes: nodes.map(node => ({
      segment: node.userData.segment ?? 'accessory',
      matrix: (item.kind === 'accessory' ? node.children[0] : node).matrixWorld.toArray(),
    })),
  }));
}

function capture(center: Vector3, distance: number, view: string, size = 660) {
  const angle = angles[view];
  const direction = new Vector3(Math.sin(angle), view === 'hero' ? .12 : 0, Math.cos(angle)).normalize();
  stage.resize(size, size);
  stage.frame(center.clone().addScaledVector(direction, distance), center);
  stage.draw();
  return document.querySelector('canvas')!.toDataURL('image/png').split(',')[1];
}

Object.assign(window, {
  async pilotMatrix() {
    const selected = new Set(pilots);
    const groups = slots.map(slot => base.map(id => look(id)[slot]));
    const combos = groups.reduce<Loadout[]>((rows, ids, i) =>
      rows.flatMap(row => ids.map(id => ({ ...row, [slots[i]]: id }))), [{}]);
    const failures = [];
    let tested = 0;
    for (const parts of combos) {
      if (!Object.values(parts).some(id => selected.has(id))) continue;
      tested++;
      await assemble(stage.rig, parts, mounted, undefined, fetchModel);
      reset('still', 0);
      const issues = checkMounted();
      if (mounted.size !== 5) issues.push('Incomplete loadout');
      if (Math.abs(stage.rig.bones.get('foot.L')!.getWorldPosition(new Vector3()).y - .17) > .00001) {
        issues.push('Incorrect floor anchor');
      }
      if (issues.length) failures.push({ parts, issues });
    }
    return { tested, failures };
  },
  async pilotRender(input: { id?: string; group?: string; view: string; pose?: Pose; time?: number }) {
    const entry = inspections.find(group => group.name === input.group);
    const parts = entry?.parts ?? { [itemById.get(input.id!)!.slot]: input.id! };
    await assemble(stage.rig, parts, mounted, undefined, fetchModel);
    reset(input.pose ?? 'still', input.time ?? 0);
    const box = new Box3().setFromObject(stage.rig.root);
    const extent = box.getSize(new Vector3());
    return capture(box.getCenter(new Vector3()), Math.max(extent.x, extent.y, extent.z) * 2.32, input.view);
  },
  async pilotSamples() {
    const groups = [];
    for (const group of inspections) {
      await assemble(stage.rig, group.parts, mounted, undefined, fetchModel);
      const accessories = [...mounted.values()].filter(entry => entry.item.kind === 'accessory')
        .map(entry => ({ id: entry.item.id, expected: !!socketFor(entry.item, group.parts), mounted: entry.nodes.length }));
      const samples = [];
      for (const [pose, times] of Object.entries(poses)) for (const time of times) {
        reset(pose as Pose, time);
        samples.push({ pose, time, attachments: matrixSnapshot() });
      }
      groups.push({ ...group, accessories, samples });
    }
    return groups;
  },
  async pilotMotion() {
    const parts = inspections[0].parts;
    const second = createRig();
    const other: Parameters<typeof assemble>[2] = new Map();
    await assemble(stage.rig, parts, mounted, undefined, fetchModel);
    await assemble(second, parts, other, undefined, fetchModel);
    const module = mounted.get(pilots[1])!.nodes[0];
    const child = (node: Object3D, name: string) => node.getObjectByName(name)!;
    const rotor = child(module, 'zero_hour_rotor');
    const race = child(module, 'zero_hour_ball_race');
    const ball = child(module, 'zero_hour_ball');
    const otherRotor = child(other.get(pilots[1])!.nodes[0], rotor.name);
    const results = [];
    for (const [name, times] of Object.entries(poses)) {
      reset(name as Pose, times.at(-1)!);
      rotor.rotation.z = 0;
      race.rotation.z = 0;
      const torsoMatrix = module.parent!.matrixWorld.toArray();
      const original = ball.getWorldPosition(new Vector3());
      const prior = rotor.getWorldQuaternion(module.quaternion.clone());
      rotor.rotation.z = .82;
      race.rotation.z = -.64;
      const moved = ball.getWorldPosition(new Vector3()).distanceTo(original);
      const turned = prior.angleTo(rotor.getWorldQuaternion(module.quaternion.clone()));
      results.push({ pose: name, ballTravelMeters: moved, rotorRadians: turned,
        torsoUnchanged: torsoMatrix.every((value, i) => module.parent!.matrixWorld.elements[i] === value),
        secondRotorUnchanged: Math.abs(otherRotor.rotation.z) < 1e-7 });
    }
    return results;
  },
  async pilotBenchmark() {
    const canvas = document.querySelector('canvas')!;
    const gl = canvas.getContext('webgl2')!;
    const adapter = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = adapter ? gl.getParameter(adapter.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const timings = [];
    for (const [name, parts] of [
      ['snake-eyes', { head: pilots[0] }], ['zero-hour', { torso: pilots[1] }],
      ['both-mixed', inspections[0].parts],
    ] as [string, Loadout][]) {
      await assemble(stage.rig, parts, mounted, undefined, fetchModel);
      reset('walk', 0);
      const box = new Box3().setFromObject(stage.rig.root);
      stage.resize(512, 512);
      const center = box.getCenter(new Vector3());
      stage.frame(center.clone().add(new Vector3(.5, .14, 1).normalize().multiplyScalar(
        box.getSize(new Vector3()).length() * 1.84)), center);
      const samples = [];
      const samplePixel = new Uint8Array(4);
      for (let frame = 0; frame < 29; frame++) {
        const start = performance.now();
        stage.draw(1 / 60);
        gl.readPixels(256, 256, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, samplePixel);
        if (frame >= 5) samples.push(performance.now() - start);
      }
      samples.sort((a, b) => a - b);
      timings.push({ name, medianMs: (samples[11] + samples[12]) / 2, p95Ms: samples[22], frames: samples.length });
    }
    return { renderer, resolution: [512, 512], measurement: 'Warmed stage draw with a synchronous single-pixel readback. Excludes transfer, decoding, display and user-device FPS.', timings };
  },
});
