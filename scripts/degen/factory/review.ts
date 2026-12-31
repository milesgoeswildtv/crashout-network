import { Box3, MathUtils, Vector3 } from 'three';
import { cosmeticBehaviors } from '../../../src/degen/cosmeticBehaviors';
import { allItems, collectionLoadout, collections, items, itemById, socketFor, slots, starter,
  type Loadout, type Pose } from '../../../src/degen/domain';
import { assemble, loadModel, mountModel } from '../../../src/degen/rig';
import { createStage } from '../../../src/degen/stage';

const canvas = document.querySelector('canvas')!;
const stage = createStage(canvas, false, false, { behaviors: cosmeticBehaviors, random: () => .27, observeVisibility: false });
const mounted: Parameters<typeof assemble>[2] = new Map();
const candidates = new Set<string>();
const views = { front: 0, left: Math.PI / 2, rear: Math.PI, hero: .42 };
const poses: Record<Pose, number[]> = {
  still: [0], idle: [0, 1, 2, 3], walk: [0, .15, .3, .6, .9], wave: [.45, .8, 1.76, 2.4],
  sit: [0, 2], sleep: [0, 2.2], dice: [.35, .9, 1.35], smoke: [1.2, 2.2, 4], blunt: [1.2, 2.2, 4],
};
const seams = [['head', 'torso'], ['torso', 'hips'], ...['L', 'R'].flatMap(s => [
  ['torso', 'upper_arm.' + s], ['upper_arm.' + s, 'forearm.' + s], ['forearm.' + s, 'hand.' + s],
  ['hips', 'thigh.' + s], ['thigh.' + s, 'shin.' + s], ['shin.' + s, 'foot.' + s],
])];
const pathToItem = new Map(items.map(item => [item.model, item.id]));
const model = (path: string) => {
  const id = pathToItem.get(path)!;
  return loadModel(candidates.has(id) ? '/__factory__/' + id + '.glb' : path);
};
const base = (id: string) => ({ ...starter, ...collectionLoadout(id, allItems, false) });
const box = (node: Parameters<typeof stage.rig.root.add>[0]) => new Box3().setFromObject(node);

function clear() {
  for (const entry of mounted.values()) entry.nodes.forEach(node => node.removeFromParent());
  mounted.clear();
  stage.modelsChanged();
}

async function outfit(parts: Loadout) {
  await assemble(stage.rig, parts, mounted, undefined, model);
  stage.modelsChanged();
}

function pose(name: Pose, time: number) {
  stage.setPose(name);
  stage.player.seek(time);
  stage.rig.root.updateMatrixWorld(true);
}

function scan(parts: Loadout, neutral: boolean, watched: Set<string>) {
  const issues: string[] = [];
  const boxes = new Map<string, { bounds: Box3; id: string }>();
  for (const { item, nodes } of mounted.values()) {
    if (item.kind === 'accessory') {
      const socket = socketFor(item, parts);
      if (Boolean(socket) !== Boolean(nodes.length) || (socket && nodes[0]?.parent !== stage.rig.bones.get(socket.bone))) {
        issues.push('Accessory socket contract: ' + item.id);
      }
    }
    for (const node of nodes) {
      const bounds = box(node);
      if (bounds.isEmpty() || ![...bounds.min, ...bounds.max].every(Number.isFinite)) issues.push('Invalid mesh: ' + item.id);
      if (item.kind === 'primary') boxes.set(node.userData.segment, { bounds, id: item.id });
      if (neutral && item.kind === 'primary' && item.slot === 'feet' && watched.has(item.id) && Math.abs(bounds.min.y) > .025) {
        issues.push('Neutral sole height: ' + node.userData.segment);
      }
    }
  }
  for (const [a, b] of seams) {
    const first = boxes.get(a), second = boxes.get(b);
    if (!first || !second) continue;
    const tolerance = neutral ? .006 : .02;
    if ((watched.has(first.id) || watched.has(second.id)) && !first.bounds.clone().expandByScalar(tolerance).intersectsBox(second.bounds)) {
      issues.push('Joint envelope gap: ' + a + ' / ' + b);
    }
  }
  return issues;
}

function attachments() {
  return [...mounted.values()].map(({ item, nodes }) => ({
    id: item.id, path: item.model, nodes: nodes.map(node => ({
      segment: node.userData.segment ?? 'accessory',
      matrix: (item.kind === 'accessory' ? node.children[0] : node).matrixWorld.toArray(),
    })),
  }));
}

function capture(view: keyof typeof views, fixed?: Box3) {
  const bounds = fixed ?? box(stage.rig.root);
  const center = bounds.getCenter(new Vector3());
  const extent = bounds.getSize(new Vector3()).length();
  const direction = new Vector3(Math.sin(views[view]), view === 'hero' ? .14 : 0, Math.cos(views[view])).normalize();
  stage.resize(480, 480);
  const distance = Math.max(1.3, extent * 1.86);
  stage.camera.fov = MathUtils.radToDeg(2 * Math.atan(extent * .25 / distance)) * 1.48;
  stage.camera.updateProjectionMatrix();
  stage.frame(center.clone().addScaledVector(direction, distance), center);
  stage.draw();
  return canvas.toDataURL('image/png').split(',')[1];
}

async function standalone(id: string, useCandidate: boolean) {
  clear();
  stage.setPose('still');
  const item = itemById.get(id)!;
  const parts = base(item.collection);
  parts[item.slot] = id;
  stage.rig.fit(parts);
  const nodes = mountModel(stage.rig, await (useCandidate ? model(item.model) : loadModel(item.model)), item, parts);
  mounted.set(id, { item, nodes });
  stage.modelsChanged();
  stage.rig.root.updateMatrixWorld(true);
  return box(stage.rig.root);
}

Object.assign(window, {
  async factoryReview(id: string, motion: boolean) {
    candidates.add(id);
    const start = performance.now();
    const candidateBounds = await standalone(id, true);
    const loadMs = performance.now() - start;
    const oldBounds = await standalone(id, false);
    const comparisonFrame = candidateBounds.clone().union(oldBounds);
    const renders: Record<string, string> = {};
    for (const view of Object.keys(views) as (keyof typeof views)[]) renders['current-' + view] = capture(view, comparisonFrame);
    await standalone(id, true);
    for (const view of Object.keys(views) as (keyof typeof views)[]) renders['runtime-' + view] = capture(view, comparisonFrame);

    clear();
    const item = itemById.get(id)!;
    const watched = new Set([id]);
    const findings: { context: string; issues: string[] }[] = [];
    let catalogueLooks = 0;
    for (const collection of collections.filter(entry => entry.setItems.length)) {
      const parts = { ...base(collection.id), [item.slot]: id };
      await outfit(parts);
      pose('still', 0);
      const issues = scan(parts, true, watched);
      if (issues.length) findings.push({ context: collection.id, issues });
      catalogueLooks++;
    }

    let accessories = 0;
    let incompatibleAccessories = 0;
    for (const accessory of items.filter(entry => entry.kind === 'accessory' && entry.slot === item.slot)) {
      const parts = { ...base(item.collection), [item.slot]: id, [accessory.category!]: accessory.id };
      await outfit(parts);
      const socket = socketFor(accessory, parts);
      if (socket) accessories++; else incompatibleAccessories++;
      for (const [name, time] of [['still', 0], ['wave', .8], ['walk', .3], ['sit', 2]] as [Pose, number][]) {
        pose(name, time);
        const issues = scan(parts, name === 'still', watched);
        if (socket) {
          const anchor = mounted.get(accessory.id)?.nodes[0];
          const host = mounted.get(id)?.nodes.find(node => node.userData.segment === socket.bone);
          if (!anchor || !host || !box(anchor).expandByScalar(.025).intersectsBox(box(host))) {
            issues.push('Accessory contact envelope: ' + accessory.id);
          }
        }
        if (issues.length) findings.push({ context: accessory.id + '/' + name, issues });
      }
    }

    const surfaceSamples: { context: string; attachments: ReturnType<typeof attachments> }[] = [];
    const motionFrames: Record<string, number[]>[] = [];
    let poseSamples = 0;
    let profilePairs = 0;
    const byProfile = ['standard', 'street', 'compact'].map(profile =>
      collections.find(entry => entry.setItems.some(id => itemById.get(id)?.slot === 'torso' &&
        itemById.get(id)?.profile === profile))!.id);
    const motionFailures: string[] = [];
    let motionSamples = 0;
    for (const body of byProfile) for (const legs of byProfile) {
      const parts = { ...base(body), legs: base(legs).legs, [item.slot]: id };
      const bodyProfile = itemById.get(parts.torso)!.profile;
      const legProfile = itemById.get(parts.legs)!.profile;
      const profile = bodyProfile + '-' + legProfile;
      await outfit(parts);
      profilePairs++;
      for (const [name, samples] of Object.entries(poses) as [Pose, number[]][]) {
        for (const time of samples) {
          pose(name, time);
          const issues = scan(parts, name === 'still', watched);
          if (issues.length) findings.push({ context: profile + '/' + name + '/' + time, issues });
          poseSamples++;
        }
        if (profilePairs === 1 || profilePairs === 9) {
          surfaceSamples.push({ context: profile + '/' + name, attachments: attachments() });
        }
        if (profilePairs === 1) {
          const previewFrame = box(stage.rig.root);
          renders['mixed-' + name] = capture('hero', previewFrame);
          if (name === 'still') for (const view of ['front', 'left', 'rear'] as const) {
            renders['mixed-' + view] = capture(view, previewFrame);
          }
          if (motion) {
            const node = mounted.get(id)!.nodes.find(wrapper => wrapper.userData.cosmeticMotion);
            if (!node) {
              motionFailures.push(name + ': missing behavior owner');
              continue;
            }
            const movable = node.userData.cosmeticMotion === 'rigid-spin' ?
              [node.getObjectByName(node.userData.spinNode)] :
              ['zero_hour_rotor', 'zero_hour_ball_race', 'zero_hour_ball'].map(name => node.getObjectByName(name));
            const before = movable.map(part => part?.matrix.clone());
            const owner = node.matrix.clone();
            const moving = new Set<number>();
            for (let i = 0; i < 132; i++) {
              stage.cosmeticMotion.tick(.125);
              stage.rig.root.updateMatrixWorld(true);
              movable.forEach((part, index) => { if (part && before[index] && !part.matrix.equals(before[index]!)) moving.add(index); });
              if (name === 'still' && i >= 46 && i < 90 && movable.every(part => part)) {
                const inverse = node.matrixWorld.clone().invert();
                motionFrames.push(Object.fromEntries(movable.map(part => [
                  part!.name, inverse.clone().multiply(part!.matrixWorld).toArray(),
                ])));
              }
              if (i === 75) renders['motion-' + name] = capture('hero', previewFrame);
            }
            if (movable.some(part => !part) || moving.size !== movable.length || !owner.equals(node.matrix)) {
              motionFailures.push(name + ': moving meshes or fixed owner did not follow their contract');
            }
            motionSamples++;
          }
        }
      }
    }
    const frameTimes: number[] = [];
    for (let index = 0; index < 12; index++) {
      const begin = performance.now();
      stage.draw(1 / 60);
      stage.renderStats();
      frameTimes.push(performance.now() - begin);
    }
    return { renders, surfaceSamples, motionFrames, catalogueLooks, accessories, incompatibleAccessories, poseSamples, profilePairs,
      motionSamples, motionFailures, findings, loadMs, frameTimes, renderStats: stage.renderStats(),
      coverage: 'Joint and contact envelopes are heuristic. Inspect surface clipping and art fidelity in the preview.' };
  },
  async factoryFallback(id: string) {
    candidates.add(id);
    await standalone(id, true);
    stage.rig.fit({ ...starter, ...(itemById.get(id)?.slot === 'legs' ? { legs: id } : {}) });
    stage.camera.fov = 31;
    stage.resize(180, 256);
    stage.camera.updateProjectionMatrix();
    stage.frame(new Vector3(.16, 1.13, 4.74), new Vector3(0, 1.13, 0));
    stage.draw();
    return canvas.toDataURL('image/webp', .93).split(',')[1];
  },
  async factoryMatrix(ids: string[]) {
    for (const id of ids) candidates.add(id);
    const chosen = slots.map(slot => ids.filter(id => itemById.get(id)?.slot === slot));
    if (chosen.some(parts => parts.length !== 3)) throw new Error('Opening matrix requires exactly three pieces per slot');
    const combos = chosen.reduce<Loadout[]>((sets, parts, index) =>
      sets.flatMap(set => parts.map(id => ({ ...set, [slots[index]]: id }))), [{}]);
    clear();
    const failures = [];
    for (const parts of combos) {
      await outfit(parts);
      pose('still', 0);
      const issues = scan(parts, true, candidates);
      if (issues.length) failures.push({ parts, issues });
    }
    return { tested: combos.length, failures };
  },
});
