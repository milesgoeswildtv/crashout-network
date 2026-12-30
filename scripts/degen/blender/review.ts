import { Box3, Mesh, Texture, Vector3, type Object3D } from 'three';
import { allItems, collectionLoadout, itemById, socketFor, type Loadout, type Pose } from '../../../src/degen/domain';
import { assemble, createRig, loadModel } from '../../../src/degen/rig';
import { createStage } from '../../../src/degen/stage';
import { experimentalCosmeticBehaviors, idleTime, planSpin, sampleSpin } from '../../../src/degen/rouletteMotion';

const base = ['coat-check', 'loaded-dice', 'house-always-wins'];
const slots = ['head', 'arms', 'torso', 'legs', 'feet'];
const pilots = ['drop-head-snake-eyes', 'drop-torso-zero-hour'];
const override = new Map(pilots.map(id => [itemById.get(id)!.model, '/__deoen_pilot__/' + id + '.glb']));
type Variant = 'previous' | 'refined' | 'geometry-control';
const experiment = new URLSearchParams(location.search).has('experiment');
const models = new Map<string, ReturnType<typeof loadModel>>();
let variant: Variant = 'refined';
let seed = 44;
function seededRandom() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
}
function modelURI(path: string, selection: Variant = variant) {
  const pilot = override.get(path);
  return pilot ? (experiment ? pilot.replace('/__deoen_pilot__/', '/__deoen_pilot__/' + selection + '/') : pilot) : path;
}
function fetchModel(path: string) {
  const uri = modelURI(path);
  if (!models.has(uri)) models.set(uri, loadModel(uri));
  return models.get(uri)!;
}
const look = (name: string) => collectionLoadout(name, allItems, false);
const stage = createStage(document.querySelector('canvas')!, false, false, experiment ? {
  behaviors: experimentalCosmeticBehaviors, random: seededRandom, observeVisibility: false,
} : undefined);
const fixed = {
  'drop-head-snake-eyes': { center: new Vector3(0, .302, .018), distance: 1.60 },
  'drop-torso-zero-hour': { center: new Vector3(0, .291, .005), distance: 1.62 },
} satisfies Record<string, { center: Vector3; distance: number }>;
function setVariant(value: Variant) {
  if (value === variant) return;
  unmountAll();
  variant = value;
}
function unmountAll() {
  for (const entry of mounted.values()) entry.nodes.forEach(node => node.removeFromParent());
  mounted.clear();
  stage.modelsChanged();
}
const mounted: Parameters<typeof assemble>[2] = new Map();
const angles: Record<string, number> = { front: 0, hero: .40, detail: .28, left: Math.PI / 2, rear: Math.PI };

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
    setVariant('refined');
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
  async pilotRender(input: { id?: keyof typeof fixed; group?: string; view: string; pose?: Pose; time?: number; variant?: Variant; size?: number }) {
    setVariant(input.variant ?? 'refined');
    const entry = inspections.find(group => group.name === input.group);
    const parts = entry?.parts ?? { [itemById.get(input.id!)!.slot]: input.id! };
    await assemble(stage.rig, parts, mounted, undefined, fetchModel);
    reset(input.pose ?? 'still', input.time ?? 0);
    stage.modelsChanged();
    if (experiment && input.id) {
      const camera = fixed[input.id];
      const close = input.view === 'detail';
      stage.camera.fov = close ? 22 : 31;
      try {
        const origin = stage.rig.bones.get(itemById.get(input.id)!.slot)!
          .getWorldPosition(new Vector3()).add(camera.center);
        const target = close ? origin.add(new Vector3(0,.015,.10)) : origin;
        return capture(target, camera.distance, input.view, input.size ?? 760);
      } finally {
        stage.camera.fov = 31;
        stage.camera.updateProjectionMatrix();
      }
    }
    const box = new Box3().setFromObject(stage.rig.root);
    const extent = box.getSize(new Vector3());
    return capture(box.getCenter(new Vector3()), Math.max(extent.x, extent.y, extent.z) * 2.32, input.view, input.size);

  },
  async pilotSamples() {
    setVariant('refined');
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
  async experimentStartVideo(pose: Pose, randomSeed: number) {
    setVariant('refined');
    unmountAll();
    seed = randomSeed;
    const wait = idleTime(seededRandom);
    seed = randomSeed;
    const parts = { ...look('house-always-wins'), head: pilots[0] };
    await assemble(stage.rig, parts, mounted, undefined, fetchModel);
    reset(pose, 0);
    stage.modelsChanged();
    // Skip the randomized waiting interval only in the edited review footage.
    for (let elapsed = 0; elapsed < wait; elapsed += .125) {
      stage.cosmeticMotion?.tick(Math.min(.125, wait - elapsed));
    }
    stage.resize(352, 352);
    return stage.renderStats();
  },
  experimentVideoFrame(delta: number, detail = false) {
    const torsoBone = stage.rig.bones.get('torso')!;
    const center = detail ? torsoBone.localToWorld(new Vector3(0, .29, .03)) : new Vector3(0, 1.01, 0);
    const distance = detail ? 1.39 : 4.92;
    stage.frame(center.clone().addScaledVector(new Vector3(detail ? .40 : .28, .10, 1).normalize(),distance),center);
    stage.draw(delta);
    return document.querySelector('canvas')!.toDataURL('image/jpeg',.89).split(',')[1];
  },
  experimentMath() {
    seed = 733;
    const states = [];
    let state = { rotor: 0, race: -.74, radius: .228, depth: .228 };
    for (let cycle = 0; cycle < 12; cycle++) {
      const idle = idleTime(seededRandom);
      const spin = planSpin(state, seededRandom);
      const frames = Array.from({ length: 241 }, (_, i) => sampleSpin(spin, spin.duration * i / 240));
      state = frames.at(-1)!;
      states.push({ idle, duration: spin.duration, pocket: spin.pocket, frames });
    }
    return states;
  },
  async experimentGate() {
    setVariant('refined');
    unmountAll();
    seed = 44;
    await assemble(stage.rig, { torso: pilots[1] }, mounted, undefined, fetchModel);
    stage.modelsChanged();
    const module = mounted.get(pilots[1])!.nodes[0];
    const rotor = module.getObjectByName('zero_hour_rotor')!;
    const initial = rotor.rotation.z;
    const drive = () => {
      for (let i = 0; i < 59; i++) stage.cosmeticMotion!.tick(.25);
    };
    stage.cosmeticMotion!.setEnabled(false);
    drive();
    const paused = initial === rotor.rotation.z;
    stage.cosmeticMotion!.setEnabled(true);
    drive();
    const spinsWhenPermitted = rotor.rotation.z !== initial;
    return { paused, spinsWhenPermitted,
      prefersReducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches };
  },
  async experimentAnimatedPoses() {
    setVariant('refined');
    unmountAll();
    seed = 41;
    await assemble(stage.rig, inspections[0].parts, mounted, undefined, fetchModel);
    stage.modelsChanged();
    for (let i = 0; i < 33; i++) stage.cosmeticMotion!.tick(.125);
    const node = mounted.get(pilots[1])!.nodes[0];
    const rotor = node.getObjectByName('zero_hour_rotor')!;
    const ball = node.getObjectByName('zero_hour_ball')!;
    const results = [];
    for (const [pose,times] of Object.entries(poses)) {
      reset(pose as Pose,times.at(-1)!);
      const rigBefore = [...stage.rig.bones.values()].map(bone => bone.matrixWorld.toArray());
      const localBefore = { rotor: rotor.quaternion.toArray(), ball: ball.getWorldPosition(new Vector3()) };
      let activity = false;
      let localTravel = 0;
      let wheelTurn = 0;
      for (let i = 0; i < 512; i++) {
        activity = stage.cosmeticMotion!.tick(1/24) || activity;
        localTravel = Math.max(localTravel,ball.getWorldPosition(new Vector3()).distanceTo(localBefore.ball));
        wheelTurn = Math.max(wheelTurn,rotor.quaternion.angleTo(rotor.quaternion.clone().fromArray(localBefore.rotor)));
        if (wheelTurn > .02 && localTravel > .01) break;
      }
      const rigIdentical = [...stage.rig.bones.values()].every((bone, i) =>
        bone.matrixWorld.elements.every((value, j) => value === rigBefore[i][j]));
      results.push({ pose, activity, localTravel, wheelTurn, rigIdentical });
    }
    return results;
  },
  async experimentActualVisibility() {
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:fixed;top:110vh;left:10px;width:16px;height:16px;display:block';
    canvas.width = canvas.height = 16;
    document.body.append(canvas);
    const local = createStage(canvas, false, false, {
      behaviors: experimentalCosmeticBehaviors, random: () => .39,
    });
    const localMount: Parameters<typeof assemble>[2] = new Map();
    const raf = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    try {
      setVariant('refined');
      await assemble(local.rig, { torso: pilots[1] },localMount,undefined,fetchModel);
      local.modelsChanged();
      const rotor = localMount.get(pilots[1])!.nodes[0].getObjectByName('zero_hour_rotor')!;
      const initial = rotor.rotation.z;
      await raf();
      await raf();
      for (let i = 0; i < 65; i++) local.cosmeticMotion!.tick(.25);
      const pausedOffscreen = initial === rotor.rotation.z;
      canvas.style.top = '10px';
      await raf();
      await raf();
      const viewportIntersects = await new Promise<boolean>(resolve => {
        const check = new IntersectionObserver(([entry]) => {
          check.disconnect();
          resolve(entry.isIntersecting);
        });
        check.observe(canvas);
      });
      for (let i = 0; i < 65; i++) local.cosmeticMotion!.tick(.25);
      return { pausedOffscreen, viewportIntersects, documentVisible: !document.hidden, resumesOnscreen: rotor.rotation.z !== initial };
    } finally {
      local.dispose();
      canvas.remove();
      scrollTo(0, 0);
    }
  },
  async experimentBench(id: keyof typeof fixed, assetVariant: Variant) {
    setVariant(assetVariant);
    const item = itemById.get(id)!;
    const canvas = document.querySelector('canvas')!;
    const gl = canvas.getContext('webgl2')!;
    const adapter = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = adapter ? gl.getParameter(adapter.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const path = modelURI(item.model);
    const coldMs = [];
    for (let trial = 0; trial < 3; trial++) {
      const start = performance.now();
      await loadModel(path + '?trial=' + id + '-' + assetVariant + '-' + trial);
      coldMs.push(performance.now() - start);
    }
    await assemble(stage.rig, { [item.slot]: id }, mounted, undefined, fetchModel);
    stage.modelsChanged();
    stage.cosmeticMotion?.setEnabled(false);
    reset('still', 0);
    stage.resize(512,512);
    const view = fixed[id];
    const target = stage.rig.bones.get(item.slot)!.getWorldPosition(new Vector3()).add(view.center);
    stage.frame(target.clone().addScaledVector(new Vector3(.36,.12,1).normalize(),view.distance),target);
    const syncPixel = new Uint8Array(4);
    const samples: number[] = [];
    for (let i = 0; i < 20; i++) {
      const start = performance.now();
      stage.draw();
      gl.readPixels(256,256,1,1,gl.RGBA,gl.UNSIGNED_BYTE,syncPixel);
      if (i >= 4) samples.push(performance.now() - start);
    }
    samples.sort((a,b) => a-b);
    const buffers = new Set<ArrayBufferLike>();
    const textures = new Set<Texture>();
    const textureEstimates = [];
    for (const node of mounted.get(id)!.nodes) node.traverse(object => {
      if (!(object instanceof Mesh)) return;
      for (const name of Object.keys(object.geometry.attributes)) {
        buffers.add(object.geometry.getAttribute(name).array.buffer);
      }
      if (object.geometry.index) buffers.add(object.geometry.index.array.buffer);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
      }
    });
    for (const texture of textures) {
      const image = texture.image as { width: number; height: number };
      const rgba8Bytes = image.width * image.height * 4;
      textureEstimates.push({ width: image.width, height: image.height,
        rgba8Bytes, rgba8WithMipmapsBytes: Math.round(rgba8Bytes * (texture.generateMipmaps ? 4 / 3 : 1)) });
    }
    stage.cosmeticMotion?.setEnabled(true);
    const medianMs = (samples[7] + samples[8]) / 2;
    return { id, variant: assetVariant, renderer, coldMs, medianMs, p95Ms: samples[15],
      synchronousThroughputFps: 1000/medianMs, geometryBufferBytes: [...buffers].reduce((n, buffer) => n + buffer.byteLength, 0),
      textureEstimates, stageCounts: stage.renderStats(), resolution: [512,512], frameSamples: samples.length };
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
