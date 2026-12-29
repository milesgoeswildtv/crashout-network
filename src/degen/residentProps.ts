import { BoxGeometry, CanvasTexture, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, SphereGeometry, SRGBColorSpace, Vector3 } from 'three';
import type { Pose } from './domain';
import type { createRig } from './rig';

function dieFace(pips: number[]) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 64;
  const ctx = tile.getContext('2d')!;
  ctx.fillStyle = '#fff2d2';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#291832';
  for (const pip of pips) {
    ctx.beginPath();
    ctx.arc(14 + pip % 3 * 18, 14 + Math.floor(pip / 3) * 18, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  const map = new CanvasTexture(tile);
  map.colorSpace = SRGBColorSpace;
  return new MeshStandardMaterial({ map, roughness: .38 });
}

export function residentProps(rig: ReturnType<typeof createRig>, scene: Group) {
  const hand = rig.bones.get('hand.R')!;
  const paper = new MeshStandardMaterial({ color: '#f4e4c8' });
  const stick = new Mesh(new CylinderGeometry(.022, .024, .22, 12), paper);
  stick.rotation.x = Math.PI / 2;
  stick.position.set(0, -.05, .09);
  const ember = new Mesh(new SphereGeometry(.023, 8, 6), new MeshBasicMaterial({ color: '#ff6031' }));
  ember.position.y = .11;
  stick.add(ember);
  hand.add(stick);
  const vaporGeometry = new SphereGeometry(.033, 8, 6);
  const vapor = Array.from({ length: 3 }, () => new Mesh(vaporGeometry,
    new MeshBasicMaterial({ color: '#eedcf6', transparent: true, depthWrite: false })));
  const diceGeometry = new BoxGeometry(.12, .12, .12);
  const faces = [[4], [0,8], [0,4,8], [0,2,6,8], [0,2,4,6,8], [0,2,3,5,6,8]].map(dieFace);
  const dice = [new Mesh(diceGeometry, faces), new Mesh(diceGeometry, faces)];
  scene.add(...dice, ...vapor);
  let pose: Pose = 'still';
  let time = 0;
  function set(next: Pose) {
    pose = next;
    time = 0;
    const smoking = next === 'smoke' || next === 'blunt';
    stick.visible = smoking;
    stick.scale.setScalar(next === 'blunt' ? 1.4 : 1);
    paper.color.set(next === 'blunt' ? '#895035' : '#f4e4c8');
    vapor.forEach(wisp => { wisp.visible = smoking; });
    dice.forEach(die => { die.visible = next === 'dice'; });
  }
  set(pose);
  const tip = new Vector3();
  const handRotation = new Quaternion();
  const axis = new Vector3();
  const outward = new Vector3(-.66, .08, .74).normalize();
  const up = new Vector3(0, 1, 0);
  return { set, tick(elapsed: number) {
    time += elapsed;
    if (stick.visible) {
      hand.getWorldQuaternion(handRotation);
      axis.copy(outward).applyQuaternion(handRotation.invert());
      stick.quaternion.setFromUnitVectors(up, axis);
      stick.position.copy(axis).multiplyScalar(.1);
      ember.getWorldPosition(tip);
      scene.worldToLocal(tip);
      vapor.forEach((wisp, i) => {
        const t = (time * .75 + i / 3) % 1;
        wisp.position.copy(tip);
        wisp.position.x += Math.sin(t * 5 + i) * .05;
        wisp.position.y += t * .46;
        wisp.scale.setScalar(.4 + t * 1.9);
        wisp.material.opacity = (1 - t) * .34;
      });
    }
    if (pose === 'dice') dice.forEach((die, i) => {
      const t = Math.min(1, Math.max(0, (time % 3.2 - 1.18) / .75));
      die.visible = t > 0;
      die.position.set(-.3 + t * (.42 + i * .24), .37 + (1 - t) * .55 + Math.sin(t * Math.PI) * .26, .5 + t * (.48 + i * .12));
      die.rotation.set(t * Math.PI * (2 + i), t * 3.7 + i, t * Math.PI * 2);
    });
  }, dispose() {
    stick.removeFromParent();
    stick.geometry.dispose(); paper.dispose();
    ember.geometry.dispose(); ember.material.dispose();
    vaporGeometry.dispose();
    vapor.forEach(wisp => wisp.material.dispose());
    diceGeometry.dispose();
    faces.forEach(face => { face.map?.dispose(); face.dispose(); });
  } };
}
