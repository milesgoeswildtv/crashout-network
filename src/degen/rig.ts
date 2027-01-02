import { AnimationAction, AnimationClip, AnimationMixer, Bone, Group, LoopOnce, LoopRepeat, Mesh, NumberKeyframeTrack } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Object3D } from 'three';
import standard from './standard.json';
import { itemById, socketFor, starter, type Cosmetic, type Loadout, type Pose } from './domain';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const assets = new Map<string, Promise<Object3D>>();
const cacheLimit = 64;

export function loadModel(path: string) {
  const cached = assets.get(path);
  if (cached) {
    assets.delete(path);
    assets.set(path, cached);
    return cached;
  }
  const request = loader.loadAsync(path).then(result => result.scene).catch(error => {
    assets.delete(path);
    throw error;
  });
  // Geometries and materials are shared with active clones, so dropping a cache entry only releases its reference.
  if (assets.size >= cacheLimit) assets.delete(assets.keys().next().value!);
  assets.set(path, request);
  return request;
}

export function createRig() {
  const root = new Group();
  const bones = new Map<string, Bone>();
  const { ankleY, hipX, shoulderY, neckY, upperArm, forearm, armAngle } = standard.attachment;
  function bone(name: string, parent: Object3D, x = 0, y = 0) {
    const node = new Bone();
    node.name = name.replace('.', '_');
    node.position.set(x, y, 0);
    parent.add(node);
    bones.set(name, node);
    return node;
  }
  const hips = bone('hips', root);
  const torso = bone('torso', hips);
  bone('head', torso, 0, neckY);
  for (const [side, sign] of [['L', 1], ['R', -1]] as const) {
    const arm = bone('upper_arm.' + side, torso, 0, shoulderY);
    arm.rotation.z = sign * armAngle;
    const elbow = bone('forearm.' + side, arm, 0, -upperArm);
    bone('hand.' + side, elbow, 0, -forearm);
    const thigh = bone('thigh.' + side, hips, sign * hipX);
    const shin = bone('shin.' + side, thigh);
    bone('foot.' + side, shin);
  }
  function fit(parts: Loadout) {
    const leg = standard.profiles[itemById.get(parts.legs)?.profile ?? 'standard'];
    const body = standard.profiles[itemById.get(parts.torso)?.profile ?? 'standard'];
    hips.position.y = ankleY + leg.shin + leg.thigh;
    for (const [side, sign] of [['L', 1], ['R', -1]] as const) {
      bones.get('upper_arm.' + side)!.position.x = sign * body.shoulderX;
      bones.get('shin.' + side)!.position.y = -leg.thigh;
      bones.get('foot.' + side)!.position.y = -leg.shin;
    }
  }
  fit(starter);
  return { root, bones, fit };
}

type Rig = ReturnType<typeof createRig>;

export function mountModel(rig: Rig, model: Object3D, item: Cosmetic, parts: Loadout): Object3D[] {
  function stageCopy(node: Object3D) {
    const copy = node.clone();
    copy.traverse(part => {
      if (!(part instanceof Mesh)) return;
      part.castShadow = true;
      part.receiveShadow = true;
    });
    return copy;
  }
  if (item.kind === 'accessory') {
    const socket = socketFor(item, parts);
    if (!socket) return [];
    const anchor = new Group();
    anchor.position.fromArray(socket.position);
    if (socket.rotation) anchor.rotation.set(...socket.rotation);
    const copy = stageCopy(model);
    if (item.offset) copy.position.fromArray(item.offset);
    if (item.rotation) copy.rotation.set(...item.rotation);
    anchor.add(copy);
    rig.bones.get(socket.bone)!.add(anchor);
    return [anchor];
  }
  const root = model.children[0];
  return root.children.map(segment => {
    const copy = stageCopy(segment);
    rig.bones.get(segment.userData.segment)!.add(copy);
    return copy;
  });
}

export async function assemble(rig: Rig, parts: Loadout, mounted: Map<string, { item: Cosmetic; nodes: Object3D[] }>,
  isCurrent: () => boolean = () => true, modelFor = loadModel) {
  const desired = Object.values(parts).map(id => itemById.get(id)).filter((item): item is Cosmetic => !!item);
  const missing = desired.filter(item => !mounted.has(item.id) || item.kind === 'accessory');
  const loaded = await Promise.all(missing.map(async item => [item, await modelFor(item.model)] as const));
  if (!isCurrent()) return;
  rig.fit(parts);
  const desiredIds = new Set(desired.map(item => item.id));
  // Accessories rebind even when their item ID stays the same because the host can change.
  for (const [id, entry] of mounted) {
    if (desiredIds.has(id) && entry.item.kind === 'primary') continue;
    entry.nodes.forEach(node => node.removeFromParent());
    mounted.delete(id);
  }
  for (const [item, model] of loaded) mounted.set(item.id, { item, nodes: mountModel(rig, model, item, parts) });

}

const track = (bone: string, axis: string, times: number[], values: number[]) =>
  new NumberKeyframeTrack(bone + '.rotation[' + axis + ']', times, values);

const seatedLegs = ['L', 'R'].flatMap(side => [
  track('thigh_' + side, 'x', [0], [-1.36]), track('shin_' + side, 'x', [0], [1.44]),
]);
const puff = new AnimationClip('Smoke break', 5, [
  track('upper_arm_R', 'x', [0, 1.2, 2.7, 4, 5], [-.13, -1.56, -1.56, -.13, -.13]),
  track('upper_arm_R', 'z', [0, 1.2, 2.7, 4, 5], [-.22, .66, .66, -.22, -.22]),
  track('forearm_R', 'x', [0, 1.2, 2.7, 4, 5], [-.65, -1.49, -1.49, -.65, -.65]),
  track('forearm_R', 'z', [0, 1.2, 2.7, 4, 5], [.18, .09, .09, .18, .18]),
  track('head', 'x', [0, 1.4, 2.8, 4, 5], [0, .12, .12, -.12, 0]),
]);
const poses: Record<Pose, AnimationClip> = {
  smoke: puff, blunt: puff,
  sit: new AnimationClip('On the ledge', 4, [...seatedLegs,
    track('torso', 'x', [0, 2, 4], [.14, .18, .14]),
    track('forearm_L', 'x', [0], [-.8]), track('forearm_R', 'x', [0], [-.88]),
    track('head', 'y', [0, 2, 4], [-.22, .16, -.22]),
  ]),
  sleep: new AnimationClip('Dozing', 4.4, [...seatedLegs,
    track('hips', 'z', [0], [1.4]), track('head', 'z', [0, 2.2, 4.4], [.2, .26, .2]),
    track('forearm_L', 'x', [0], [-1.6]), track('torso', 'x', [0, 2.2, 4.4], [.27, .32, .27]),
  ]),
  dice: new AnimationClip('Shoot dice', 3.2, [...seatedLegs,
    track('torso', 'x', [0, .9, 1.45, 3.2], [.17, .1, .37, .17]),
    track('upper_arm_R', 'x', [0, .8, 1.35, 2.3, 3.2], [-.28, -.18, -1.02, -.62, -.28]),
    track('forearm_R', 'x', [0, .35, .65, .9, 1.35, 3.2], [-1, -1.6, -1, -1.65, -.17, -1]),
    track('head', 'x', [0, 1, 1.8, 3.2], [.08, .1, .31, .08]),
  ]),
  still: new AnimationClip('Still', 1, []),
  idle: new AnimationClip('Idle', 4, [
    track('torso', 'z', [0, 1, 3, 4], [0, .014, -.014, 0]),
    track('head', 'y', [0, 1, 3, 4], [0, -.08, .08, 0]),
  ]),
  dance: new AnimationClip('FM shuffle', 1.6, [
    track('hips', 'z', [0, .4, .8, 1.2, 1.6], [0, .08, 0, -.08, 0]),
    track('torso', 'z', [0, .4, .8, 1.2, 1.6], [0, -.13, 0, .13, 0]),
    track('head', 'x', [0, .4, .8, 1.2, 1.6], [0, .22, 0, .22, 0]),
    track('upper_arm_L', 'z', [0, .4, .8, 1.2, 1.6], [.62, .94, .62, .41, .62]),
    track('upper_arm_R', 'z', [0, .4, .8, 1.2, 1.6], [-.62, -.41, -.62, -.94, -.62]),
    track('shin_L', 'x', [0, .4, .8, 1.2, 1.6], [0, .25, 0, .04, 0]),
    track('shin_R', 'x', [0, .4, .8, 1.2, 1.6], [0, .04, 0, .25, 0]),
  ]),
  wave: new AnimationClip('Wave', 2.6, [
    track('upper_arm_L', 'z', [0, .45, 2.15, 2.6], [.22, 1.13, 1.13, .22]),
    track('forearm_L', 'z', [0, .45, .8, 1.12, 1.44, 1.76, 2.15, 2.6], [0, .7, 1.05, .7, 1.05, .7, .7, 0]),
    track('head', 'z', [0, .45, 2.15, 2.6], [0, -.075, -.075, 0]),
  ]),
  walk: new AnimationClip('Walk', 1.2, [
    ...(['L', 'R'] as const).flatMap((side, i) => [
      track('thigh_' + side, 'x', [0, .3, .6, .9, 1.2], [0, i ? .28 : -.28, 0, i ? -.28 : .28, 0]),
      track('shin_' + side, 'x', [0, .3, .6, .9, 1.2], [0, i ? .12 : .34, 0, i ? .34 : .12, 0]),
      track('upper_arm_' + side, 'x', [0, .3, .6, .9, 1.2], [0, i ? -.24 : .24, 0, i ? .24 : -.24, 0]),
    ]),
  ]),
};

export function rigPlayer(root: Group) {
  const mixer = new AnimationMixer(root);
  let action: AnimationAction | undefined;
  function play(clip: AnimationClip, once = false) {
    mixer.stopAllAction();
    action = mixer.clipAction(clip).reset().setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity);
    action.clampWhenFinished = once;
    action.play();
    mixer.update(0);
  }
  return {
    set(pose: Pose) { play(poses[pose]); },
    play,
    get time() { return action?.time ?? 0; },
    get playing() { return action?.isRunning() ?? false; },
    tick: (elapsed: number) => mixer.update(elapsed),
    seek: (seconds: number) => mixer.setTime(seconds),
    dispose() { mixer.stopAllAction(); mixer.uncacheRoot(root); },
  };
}
