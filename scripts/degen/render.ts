import { Box3, Group, Vector3 } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { assemble, createRig, loadModel, mountModel } from '../../src/degen/rig';
import { allItems, collectionLoadout, items, socketFor, starter, type Loadout, type Pose } from '../../src/degen/domain';
import { createStage } from '../../src/degen/stage';
import standard from '../../src/degen/standard.json';

const canvas = document.querySelector('canvas')!;
const stage = createStage(canvas, false);

const dimensions = (node: ReturnType<typeof createRig>['root']) => new Box3().setFromObject(node);
const position = (rig: ReturnType<typeof createRig>, bone: string) => rig.bones.get(bone)!.getWorldPosition(new Vector3());

Object.assign(window, {
  async degenFitTile(id: string) {
    const item = items.find(entry => entry.id === id)!;
    for (const bone of stage.rig.bones.values()) for (const node of [...bone.children]) if (node.type !== 'Bone') node.removeFromParent();
    const full = { ...starter, ...collectionLoadout(item.collection, allItems) };
    stage.player.set('still'); stage.player.seek(0);
    stage.rig.fit({ ...starter, ...(item.slot === 'legs' ? { legs: full.legs } : {}) });
    mountModel(stage.rig, await loadModel(item.model), item, full);
    stage.camera.fov = 31;
    stage.resize(180,256);
    stage.frame(new Vector3(.16,1.13,4.74),new Vector3(0,1.13,0));
    stage.draw();
    return canvas.toDataURL('image/webp', .93);
  },
  async degenFallbackSheet() {
    // All tiles share one camera. A mixed loadout can overlay its actual parts without WebGL.
    const w = 180, h = 256, columns = 6;
    const sheet = document.createElement('canvas');
    sheet.width = w * columns;
    sheet.height = h * Math.ceil(items.filter(i => i.assetVersion < 4).length / columns);
    const painter = sheet.getContext('2d')!;
    stage.resize(w, h);
    stage.frame(new Vector3(.16, 1.13, 4.74), new Vector3(0, 1.13, 0));
    stage.player.set('still');
    for (const [index, item] of items.filter(i => i.assetVersion < 4).entries()) {
      const full = { ...starter, ...collectionLoadout(item.collection, allItems) };
      // Heads and torsos are baked at the standard hip height. The compositor
      // offsets them by the equipped legs' actual bone lengths.
      stage.rig.fit({ ...starter, ...(item.slot === 'legs' ? { legs: full.legs } : {}) });
      const nodes = mountModel(stage.rig, await loadModel(item.model), item, full);
      stage.draw();
      painter.drawImage(canvas, index % columns * w, Math.floor(index / columns) * h);
      nodes.forEach(node => node.removeFromParent());
    }
    return sheet.toDataURL('image/webp', .94);
  },
  async degenRender({ id, collection, parts, pose = 'still', time = 0, size = 512, angle = 0.32 }: {
    id?: string; collection?: string; parts?: Loadout; pose?: Pose; time?: number; size?: number; angle?: number;
  }) {
    stage.player.set('still');
    for (const bone of stage.rig.bones.values()) {
      for (const child of [...bone.children]) if (child.type !== 'Bone') child.removeFromParent();
    }
    if (id) {
      const item = items.find(entry => entry.id === id)!;
      const full = { ...starter, ...collectionLoadout(item.collection, allItems) };
      stage.rig.fit(full);
      mountModel(stage.rig, await loadModel(item.model), item, full);
    } else {
      await assemble(stage.rig, parts ?? collectionLoadout(collection!, allItems, false), new Map());
    }
    stage.player.set(pose);
    stage.player.seek(time);
    const box = dimensions(stage.rig.root);
    const center = box.getCenter(new Vector3());
    const extent = box.getSize(new Vector3());
    const distance = Math.max(extent.x, extent.y, extent.z) * 2.29;
    const direction = new Vector3(Math.sin(angle), .10, Math.cos(angle)).normalize();
    const side = stage.camera.fov;
    stage.camera.fov = id ? 38 : 31;
    stage.resize(size, size);
    if (distance < 1.25) {
      // Frame small standalone accessories by adjusting field of view.
      stage.camera.fov = Math.max(4, 34 * distance / 1.25);
      stage.camera.updateProjectionMatrix();
    }
    stage.frame(center.clone().addScaledVector(direction, Math.max(distance, 1.25)), center);
    stage.draw();
    stage.camera.fov = side;
    return canvas.toDataURL('image/png');
  },
  async degenTemplate() {
    const rig = createRig();
    await assemble(rig, starter, new Map());
    rig.root.name = 'DEGEN_RIGID_V1_AUTHORING';
    for (const id of Object.values(starter)) {
      const item = items.find(entry => entry.id === id)!;
      for (const socket of item.sockets ?? []) {
        const node = new Group();
        node.name = 'socket_' + socket.id;
        node.userData = { socket: socket.id, fit: socket.fit };
        node.position.fromArray(socket.position);
        if (socket.rotation) node.rotation.set(...socket.rotation);
        rig.bones.get(socket.bone)!.add(node);
      }
    }
    const bytes = await new GLTFExporter().parseAsync(rig.root, { binary: true }) as ArrayBuffer;
    return Array.from(new Uint8Array(bytes));
  },
  async degenMatrix(selected?: string[]) {
    const candidates = standard.slots.map(slot => items.filter(item => item.slot === slot && item.kind === 'primary' && (!selected || selected.includes(item.collection))));
    // Exhaust small drops. At full catalog scale every pair of slots is fitted
    // in both orders of profile variation without allocating millions of builds.
    const large = candidates.some(group => group.length > 6);
    const pairs = new Map<string, Loadout>();
    if (large) for (let a=0; a<5; a++) for (let b=a+1; b<5; b++) {
      for (let i=0; i<candidates[a].length; i++) for (let j=0; j<candidates[b].length; j++) {
        const chosen = candidates.map((group,k) => group[k===a ? i : k===b ? j : (i*(k+1)+j+k)%group.length]);
        pairs.set(chosen.map(item=>item.id).join('|'),Object.fromEntries(chosen.map(item=>[item.slot,item.id])));
      }
    }
    const combinations = large ? [...pairs.values()] : candidates.reduce<Loadout[]>((all, group) => all.flatMap(part => group.map(item => ({ ...part, [item.slot]: item.id }))), [{}]);
    const rig = createRig();
    const mounted: Parameters<typeof assemble>[2] = new Map();
    // Keep the finite QA fixture in memory for this run; production uses the bounded LRU.
    const fixtures = new Map<string, ReturnType<typeof loadModel>>();
    const fixture = (path: string) => {
      if (!fixtures.has(path)) fixtures.set(path,loadModel(path));
      return fixtures.get(path)!;
    };
    let wide = 0;
    for (const parts of combinations) {
      await assemble(rig, parts, mounted, undefined, fixture);
      rig.root.updateMatrixWorld(true);
      if (mounted.size !== 5) throw new Error('Incomplete assembly');
      for (const side of ['L', 'R']) {
        const foot = position(rig, 'foot.' + side);
        const shoulder = position(rig, 'upper_arm.' + side);
        const leg = position(rig, 'thigh.' + side);
        if (Math.abs(foot.y - standard.attachment.ankleY) > .00001 || Math.abs(foot.x - leg.x) > .00001 ||
          shoulder.y <= leg.y || Math.abs(shoulder.x) > .40 || Math.abs(shoulder.x) < .33) throw new Error('Invalid joint location');
        wide = Math.max(wide, shoulder.x);
      }
      const boxes = new Map<string, Box3>();
      for (const entry of mounted.values()) for (const node of entry.nodes) {
        const box = new Box3().setFromObject(node);
        boxes.set(node.userData.segment, box);
        const size = box.getSize(new Vector3());
        if (box.isEmpty() || !size.toArray().every(Number.isFinite)) throw new Error('Invalid mesh for ' + entry.item.id);
      }
      const seams = [['head','torso'],['torso','hips']];
      for (const side of ['L', 'R']) seams.push(['torso','upper_arm.' + side], ['upper_arm.' + side,'forearm.' + side],
        ['forearm.' + side,'hand.' + side], ['hips','thigh.' + side], ['thigh.' + side,'shin.' + side], ['shin.' + side,'foot.' + side]);
      for (const [a, b] of seams) {
        if (!boxes.get(a)!.clone().expandByScalar(.006).intersectsBox(boxes.get(b)!)) {
          throw new Error('Neutral joint gap: ' + a + ' → ' + b + ' ' + JSON.stringify(parts));
        }
      }
      if (dimensions(rig.root).min.y < -.025) throw new Error('Neutral pose penetrates floor');
    }
    let accessoryFits = 0;
    for (const accessory of items.filter(item => item.kind === 'accessory')) {
      for (const host of items.filter(item => item.kind === 'primary' && item.slot === accessory.slot)) {
        const parts = { ...starter, [host.slot]: host.id, [accessory.category!]: accessory.id };
        await assemble(rig, parts, mounted, undefined, fixture);
        const socket = socketFor(accessory, parts);
        const [anchor] = mounted.get(accessory.id)!.nodes;
        if (!socket) {
          if (anchor) throw new Error('Accessory mounted without compatible socket: ' + accessory.id);
          continue;
        }
        rig.root.updateMatrixWorld(true);
        const hostNode = mounted.get(host.id)!.nodes.find(node => node.userData.segment === socket.bone)!;
        if (!anchor || anchor.parent !== rig.bones.get(socket.bone)) throw new Error('Missing mount: ' + accessory.id);
        const fit = new Box3().setFromObject(anchor);
        if (fit.isEmpty() || !fit.expandByScalar(.006).intersectsBox(new Box3().setFromObject(hostNode))) {
          throw new Error('Detached accessory: ' + accessory.id + ' on ' + host.id);
        }
        accessoryFits++;
      }
    }
    return { combinations: combinations.length, accessoryFits, maxShoulderHalfWidth: wide };
  },
});
