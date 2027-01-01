import {
  ACESFilmicToneMapping, DirectionalLight, Group, HemisphereLight,
  PerspectiveCamera, PMREMGenerator, Scene, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Loadout, Pose } from './domain';
import { cosmeticBehaviors } from './cosmeticBehaviors';
import { createCosmeticMotion, type CosmeticMotionOptions } from './cosmeticMotion';
import { residentProps } from './residentProps';
import { createRig, rigPlayer } from './rig';
import { clips } from './emotes/clips';
import { emotes, type EmoteId } from './emotes/library';
import { createPerformance } from './emotes/performance';

export function createStage(canvas: HTMLCanvasElement, live = true, ambient = false, motion?: CosmeticMotionOptions) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: !live });
  renderer.setClearColor(0, 0);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  const scene = new Scene();
  const camera = new PerspectiveCamera(31, 1, .05, 30);
  const pivot = new Group();
  const rig = createRig();
  const cosmeticMotion = createCosmeticMotion(rig.root, canvas, motion ?? { behaviors: cosmeticBehaviors });
  pivot.add(rig.root);
  scene.add(pivot);
  // A generated softbox studio gives leather, glass and metal real reflections at every angle.
  const studio = new RoomEnvironment();
  const pmrem = new PMREMGenerator(renderer);
  const reflection = pmrem.fromScene(studio, .055, .1, 100, { size: 128 });
  scene.environment = reflection.texture;
  scene.environmentIntensity = .63;
  studio.dispose();
  pmrem.dispose();

  scene.add(new HemisphereLight('#d0d2e7', '#4b382d', .62));
  const light = (color: string, intensity: number, position: [number, number, number]) => {
    const source = new DirectionalLight(color, intensity);
    source.position.set(...position);
    source.target.position.y = .8;
    scene.add(source, source.target);
    return source;
  };
  light('#ffe7ce', 2.52, [2.9, 5.2, 3.8]);
  light('#d4c2ff', .94, [-4, 2.3, 2.8]);
  light('#dbf4ad', 2.75, [-1.75, 3, -3.7]);

  const controls = new OrbitControls(camera, canvas);
  controls.enabled = !ambient;
  controls.enablePan = false;
  controls.enableDamping = live;
  controls.rotateSpeed = .65;
  controls.minDistance = 1.25;
  controls.maxDistance = 8;
  controls.minPolarAngle = .38;
  controls.maxPolarAngle = 1.62;
  const player = rigPlayer(rig.root);
  const props = ambient ? residentProps(rig, pivot) : undefined;
  const performance = createPerformance(rig,pivot);
  let sceneEmote: EmoteId | undefined;
  let stillFrame = false;
  let pose: Pose = 'still';
  let dirty = true;
  const invalidate = () => { dirty = true; };
  controls.addEventListener('change', invalidate);
  const avatarFocus = new Vector3(0, ambient ? .95 : 1.06, 0);
  const avatarCamera = new Vector3(1.12, 1.42, ambient ? 4.96 : 4.71);
  function frame(position?: Vector3, target?: Vector3) {
    const wide = sceneEmote && emotes[sceneEmote].wide;
    const focus = wide ? new Vector3(0,.87,0) : avatarFocus;
    const angle = wide ? new Vector3(1.58,1.73,5.4) : avatarCamera;
    if (wide && camera.aspect < .95) angle.sub(focus).multiplyScalar(Math.min(1.39,.95/camera.aspect)).add(focus);
    camera.position.copy(position ?? angle);
    controls.target.copy(target ?? focus);
    controls.update();
    invalidate();
  }
  frame();
  function resize(width: number, height: number) {
    const oldAspect = camera.aspect;
    renderer.setPixelRatio(live ? Math.min(window.devicePixelRatio, 1.6) : 1);
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    if (sceneEmote && emotes[sceneEmote].wide && Math.abs(oldAspect-camera.aspect) > .15) frame();
    invalidate();
  }
  function setPose(next: Pose, facing = 1) {
    const wasEmote = sceneEmote;
    performance.stop();
    sceneEmote = undefined;
    stillFrame = false;
    pose = next;
    player.set(next);
    if (ambient) {
      const angle = next === 'walk' ? 1.1 : next === 'sit' || next === 'dice' ? .89 : .16;
      pivot.rotation.y = facing * angle;
      pivot.position.y = next === 'sleep' ? -.48 : next === 'dice' || next === 'sit' ? -.31 : 0;
      pivot.position.x = next === 'sleep' ? .24 : 0;
    }
    props?.set(next);
    if (wasEmote) frame();
    invalidate();
  }
  function setEmote(next: EmoteId, reducedMotion = false) {
    const reframe = !sceneEmote || emotes[next].wide !== emotes[sceneEmote].wide;
    performance.stop();
    sceneEmote = next;
    stillFrame = reducedMotion;
    props?.set('still');
    pivot.rotation.set(0,0,0);
    pivot.position.set(0,0,0);
    player.play(clips[next],true);
    performance.start(next);
    if (reducedMotion) player.seek(emotes[next].still);
    performance.update(player.time);
    if (reframe) frame();
    invalidate();
  }
  function draw(elapsed = 0) {
    controls.update();
    const cosmeticChanged = cosmeticMotion?.tick(elapsed);
    const moving = (sceneEmote ? !stillFrame && player.playing : pose !== 'still') || cosmeticChanged;
    if (live && !dirty && !moving) return;
    if (!stillFrame) player.tick(elapsed);
    if (sceneEmote) performance.update(player.time);
    else props?.tick(elapsed);
    renderer.render(scene, camera);
    dirty = false;
  }
  const orbit = (angle: number) => {
    const offset = camera.position.clone().sub(controls.target).applyAxisAngle(new Vector3(0, 1, 0), angle);
    camera.position.copy(controls.target).add(offset);
    controls.update();
  };
  const zoom = (factor: number) => {
    const offset = camera.position.clone().sub(controls.target);
    const distance = Math.max(controls.minDistance, Math.min(controls.maxDistance, offset.length() * factor));
    camera.position.copy(controls.target).add(offset.setLength(distance));
    controls.update();
  };
  return { rig, player, setPose, setEmote, draw, frame, resize, orbit, zoom, camera, cosmeticMotion,
    renderStats: () => ({ ...renderer.info.render, ...renderer.info.memory }), modelsChanged(parts?: Loadout) {
    if (parts) performance.outfitChanged(parts);
    cosmeticMotion?.sync();
    invalidate();
  }, dispose() {
    cosmeticMotion?.dispose();
    performance.stop();
    player.dispose();
    controls.dispose();
    props?.dispose();
    reflection.dispose();
    renderer.dispose();
    if (!canvas.isConnected) renderer.forceContextLoss();
  } };
}
