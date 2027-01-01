import { Euler, Group, MathUtils, Quaternion, Vector3, type Object3D } from 'three';
import type { Loadout } from '../domain';
import type { createRig } from '../rig';
import standard from '../standard.json';
import type { EmoteId } from './library';
import { disposeProps, furniture, gestureHand, phone, remote, type HandStyle } from './props';

type Rig = ReturnType<typeof createRig>;
type Side = 'L' | 'R';
const down = new Vector3(0,-1,0);
const zAxis = new Vector3(0,0,1);
const uprightWrist = new Quaternion().setFromAxisAngle(zAxis, Math.PI);
const phoneWrist = new Quaternion().setFromEuler(new Euler(-.25, .22, 2.9));
const smooth = MathUtils.smoothstep;

function animateArm(rig: Rig, side: Side, target: Vector3, grip: Quaternion, amount: number) {
  const arm = rig.bones.get('upper_arm.'+side)!;
  const elbow = rig.bones.get('forearm.'+side)!;
  const hand = rig.bones.get('hand.'+side)!;
  const first = -elbow.position.y, second = -hand.position.y;
  const sign = side === 'L' ? 1 : -1;
  const delta = target.clone().sub(arm.position);
  const distance = MathUtils.clamp(delta.length(), Math.abs(first-second)+.01, first+second-.012);
  const direction = delta.normalize();
  const guide = new Vector3(sign,-.76,.36);
  guide.addScaledVector(direction,-guide.dot(direction)).normalize();
  const projection = (first*first - second*second + distance*distance) / (2*distance);
  const toElbow = direction.clone().multiplyScalar(projection)
    .addScaledVector(guide, Math.sqrt(Math.max(0, first*first - projection*projection)));
  const armRotation = new Quaternion().setFromUnitVectors(down,toElbow.clone().normalize());
  const forearmDirection = direction.multiplyScalar(distance).sub(toElbow).normalize()
    .applyQuaternion(armRotation.clone().invert());
  const elbowRotation = new Quaternion().setFromUnitVectors(down,forearmDirection);
  const handRotation = armRotation.clone().multiply(elbowRotation).invert().multiply(grip);
  arm.quaternion.setFromAxisAngle(zAxis, sign * standard.attachment.armAngle).slerp(armRotation,amount);
  elbow.quaternion.identity().slerp(elbowRotation,amount);
  hand.quaternion.identity().slerp(handRotation,amount);
}

function restoreArm(rig: Rig, side: Side) {
  rig.bones.get('upper_arm.'+side)!.rotation.set(0,0,(side === 'L' ? 1 : -1) * standard.attachment.armAngle);
  rig.bones.get('forearm.'+side)!.quaternion.identity();
  rig.bones.get('hand.'+side)!.quaternion.identity();
}

export function createPerformance(rig: Rig, scene: Group) {
  const hips = rig.bones.get('hips')!;
  const head = rig.bones.get('head')!;
  const wrist = rig.bones.get('hand.R')!;
  const root = rig.root;
  const pivotOffset = new Vector3();
  const dropStart = new Vector3();
  const dropEnd = new Vector3(.56,.062,.65);
  const phonePocket = new Vector3(-.42,.12,.21);
  const phoneDisplay = new Vector3(-.32,.38,.38);
  const masked = new Map<Object3D, boolean>();
  let props: Object3D[] = [];
  let id: EmoteId | undefined;
  let hands: Record<Side, Group> | undefined;
  let seat: { object: Group; seatY: number } | undefined;
  let receiver: Group | undefined;
  let controller: Group | undefined;
  let outfit: Loadout = {};
  let lastTime = 0;
  let lastGrabbingRemote = false;

  function restoreHands() {
    for (const [node, visible] of masked) node.visible = visible;
    masked.clear();
  }
  function handStyle(): HandStyle {
    if (outfit.arms === 'starter-pavement-possum-arms') return 'possum';
    if (outfit.arms === 'starter-mold-money-arms') return 'root';
    return 'glove';
  }
  function makeHands() {
    restoreHands();
    if (hands) {
      disposeProps([hands.L,hands.R]);
      props = props.filter(prop => prop !== hands?.L && prop !== hands?.R);
    }
    const style = handStyle();
    hands = { L:gestureHand(style,true), R:gestureHand(style,false) };
    for (const side of ['L','R'] as const) rig.bones.get('hand.'+side)!.add(hands[side]);
    props.push(hands.L,hands.R);
  }

  function stop() {
    if (id === 'the-double') {
      restoreHands();
      restoreArm(rig,'L');
      restoreArm(rig,'R');
    }
    if (id === 'bad-call') restoreArm(rig,'R');
    if (id) root.position.set(0,0,0);
    disposeProps(props);
    props = [];
    seat = undefined;
    hands = undefined;
    receiver = undefined;
    controller = undefined;
    id = undefined;
    lastGrabbingRemote = false;
  }
  function start(next: EmoteId) {
    id = next;
    lastTime = 0;
    if (next === 'office-menace' || next === 'wrong-chair' || next === 'couch-coma') {
      seat = furniture[next]();
      scene.add(seat.object);
      props.push(seat.object);
    }
    if (next === 'bad-call') {
      receiver = phone();
      receiver.position.set(-.008, -.147, .073);
      receiver.rotation.set(.12, -.26, -.12);
      wrist.add(receiver);
      props.push(receiver);
    }
    if (next === 'couch-coma') {
      controller = remote();
      props.push(controller);
    }
    if (next === 'the-double') makeHands();
  }

  function outfitChanged(parts: Loadout) {
    const previousStyle = handStyle();
    outfit = parts;
    if (hands && previousStyle !== handStyle()) makeHands();
    else restoreHands();
    update(lastTime);
  }

  function moveHips(position: Vector3) {
    pivotOffset.copy(hips.position).applyQuaternion(root.quaternion);
    root.position.copy(position).sub(pivotOffset);
  }
  function sit(time: number, chair: NonNullable<typeof seat>) {
    const thigh = -rig.bones.get('shin.R')!.position.y;
    const shin = -rig.bones.get('foot.R')!.position.y;
    const seatedHip = standard.attachment.ankleY + thigh*Math.cos(1.54) + shin*Math.cos(.07);
    const seatHeight = seatedHip - .09;
    const easing = smooth(time,.65,1.7);
    const drop = id === 'wrong-chair' ? .56*smooth(time,2.86,3.7) : 0;
    const slide = id === 'wrong-chair' ? .24*smooth(time,2.95,3.76) : 0;
    const chairZ = id === 'office-menace' ? MathUtils.lerp(-.76,-.19,smooth(time,.2,.9)) : -.19;
    chair.object.position.set(slide,0,chairZ);
    chair.object.rotation.copy(root.rotation);
    chair.object.scale.y = seatHeight/chair.seatY*(1-drop);
    if (id === 'wrong-chair') {
      const folded = 1-smooth(time,0,.69)+drop;
      chair.object.scale.z = 1-.52*folded;
      const frontFrame = chair.object.getObjectByName('Front folding frame')!;
      frontFrame.rotation.x = -.19*folded;
    }
    const pelvis = new Vector3(0,seatHeight*(1-drop)+.09,.045).applyQuaternion(chair.object.quaternion);
    pelvis.add(chair.object.position);
    const hipPosition = new Vector3(0,hips.position.y,0).lerp(pelvis,easing);
    moveHips(hipPosition);
  }

  function leanOnCouch(time: number, sofa: NonNullable<typeof seat>, clicker: Group) {
    sofa.object.position.set(0,0,-.47);
    const drop = smooth(time,1.07,2.43);
    const hipsOnCouch = new Vector3(.23,sofa.seatY+.19,-.41);
    moveHips(new Vector3(.33,hips.position.y,.26).lerp(hipsOnCouch,drop));
    if (time < 2.96) {
      clicker.position.set(0,-.089,.035);
      clicker.rotation.set(.28,0,0);
      if (clicker.parent !== wrist) wrist.add(clicker);
      lastGrabbingRemote = true;
    } else {
      if (lastGrabbingRemote) {
        clicker.getWorldPosition(dropStart);
        scene.worldToLocal(dropStart);
        lastGrabbingRemote = false;
      } else if (lastTime < 2.96) {
        dropStart.set(.38,sofa.seatY+.34,-.1);
      }
      if (clicker.parent !== scene) scene.add(clicker);
      const falling = smooth(time,2.96,3.55);
      clicker.position.copy(dropStart).lerp(dropEnd,falling);
      clicker.position.y += Math.sin(Math.PI*falling)*.12;
      clicker.rotation.set(1.51*falling,.48*falling,Math.PI*2*falling);
    }
  }

  function showGesture(time: number, palms: NonNullable<typeof hands>) {
    for (const side of ['R','L'] as const) {
      const start = side === 'R' ? .19 : 1.06;
      const end = side === 'R' ? 2.78 : 2.85;
      const raised = smooth(time,start,start+.46)*(1-smooth(time,end,end+.54));
      const sign = side === 'L' ? 1 : -1;
      animateArm(rig, side, new Vector3(sign*(.51-.024*raised), .62, .39), uprightWrist, raised);
      palms[side].visible = raised > .77;
      const bone = rig.bones.get('hand.'+side)!;
      for (const mount of bone.children) {
        if (mount.userData.segment !== 'hand.'+side) continue;
        if (palms[side].visible) {
          if (!masked.has(mount)) masked.set(mount,mount.visible);
          mount.visible = false;
        } else if (masked.has(mount)) {
          mount.visible = masked.get(mount)!;
          masked.delete(mount);
        }
      }
    }
  }

  function handleCall(time: number, handset: Group) {
    const earX = outfit.head === 'starter-mold-money-head' ? -.44 : -.36;
    const ear = new Vector3(earX,.25,.072).applyQuaternion(head.quaternion).add(head.position);
    const lift = smooth(time,.58,1.36) * (1-smooth(time,4.44,4.99));
    const aim = phonePocket.clone().lerp(phoneDisplay,smooth(time,.16,.44)*(1-smooth(time,5.52,5.91)))
      .lerp(ear,lift);
    aim.z += Math.sin(time*10)*.019*smooth(time,2.83,3.3)*(1-smooth(time,3.7,4.13));
    handset.visible = time > .16 && time < 5.84;
    animateArm(rig,'R',aim,phoneWrist,smooth(time,.02,.38)*(1-smooth(time,5.65,6.1)));
  }

  function update(time: number) {
    if (hands) showGesture(time,hands);
    if (receiver) handleCall(time,receiver);
    if (seat && controller) leanOnCouch(time,seat,controller);
    else if (seat) sit(time,seat);
    if (id === 'play-dead') {
      const fall = smooth(time,1.08,2.06);
      const height = outfit.head === 'starter-mold-money-head' ? .43 : .36;
      moveHips(new Vector3(.29*fall,MathUtils.lerp(hips.position.y,height,fall),.04*fall));
    }
    lastTime = time;
  }

  return { start, stop, update, outfitChanged };
}
