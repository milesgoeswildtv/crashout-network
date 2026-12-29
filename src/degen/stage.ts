import {
  ACESFilmicToneMapping, CanvasTexture, Color, CylinderGeometry, DirectionalLight, Group, HemisphereLight,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator,
  RingGeometry, Scene, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Pose } from './domain';
import { createRig, rigPlayer } from './rig';

export function createStage(canvas: HTMLCanvasElement, live = true, platform = true) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: !live });
  renderer.setClearColor(0, 0);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = platform;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new Scene();
  const camera = new PerspectiveCamera(31, 1, .05, 30);
  const pivot = new Group();
  const rig = createRig();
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
  const key = light('#ffe7ce', 2.52, [2.9, 5.2, 3.8]);
  key.castShadow = platform;
  const shadowSize = live && matchMedia('(pointer: coarse)').matches ? 512 : 1024;
  key.shadow.mapSize.set(shadowSize, shadowSize);
  key.shadow.camera.left = -1.5;
  key.shadow.camera.right = 1.5;
  key.shadow.camera.top = 1.5;
  key.shadow.camera.bottom = -1.5;
  key.shadow.camera.near = .5;
  key.shadow.camera.far = 12;
  key.shadow.bias = -.00014;
  key.shadow.normalBias = .003;
  key.shadow.radius = 2;
  light('#d4c2ff', .94, [-4, 2.3, 2.8]);
  light('#dbf4ad', 2.75, [-1.75, 3, -3.7]);

  const floor = new Group();
  if (platform) {
    const image = document.createElement('canvas');
    image.width = image.height = 128;
    const ctx = image.getContext('2d')!;
    const gradient = ctx.createRadialGradient(64, 64, 9, 64, 64, 62);
    gradient.addColorStop(0, 'rgba(0,0,0,.88)');
    gradient.addColorStop(.47, 'rgba(0,0,0,.58)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
    const shadow = new Mesh(new PlaneGeometry(3, 2.2), new MeshBasicMaterial({
      map: new CanvasTexture(image), transparent: true, depthWrite: false,
    }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -.073;
    const base = new Mesh(new CylinderGeometry(.797, .779, .05, 80), new MeshStandardMaterial({
      color: '#1d1d22', roughness: .55, metalness: .44,
    }));
    base.position.y = -.043;
    const top = new Mesh(new CylinderGeometry(.773, .797, .018, 80), new MeshStandardMaterial({
      color: '#111115', roughness: .78, metalness: .08,
    }));
    top.position.y = -.009;
    top.receiveShadow = true;
    const edge = new Mesh(new RingGeometry(.744, .749, 80), new MeshBasicMaterial({
      color: new Color('#c3b99a'), opacity: .27, transparent: true, depthWrite: false,
    }));
    edge.position.y = .001;
    edge.rotation.x = -Math.PI / 2;
    floor.add(shadow, base, top, edge);
    scene.add(floor);
  }

  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = live;
  controls.rotateSpeed = .65;
  controls.minDistance = 1.25;
  controls.maxDistance = 8;
  controls.minPolarAngle = .38;
  controls.maxPolarAngle = 1.62;
  const player = rigPlayer(rig.root);
  let pose: Pose = 'still';
  let dirty = true;
  const invalidate = () => { dirty = true; };
  controls.addEventListener('change', invalidate);
  const avatarFocus = new Vector3(0, 1.06, 0);
  const avatarCamera = new Vector3(1.12, 1.42, 4.71);
  function frame(position = avatarCamera, target = avatarFocus) {
    camera.position.copy(position);
    controls.target.copy(target);
    controls.update();
    invalidate();
  }
  frame();
  function resize(width: number, height: number) {
    renderer.setPixelRatio(live ? Math.min(window.devicePixelRatio, 1.6) : 1);
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    invalidate();
  }
  function setPose(next: Pose) {
    pose = next;
    player.set(next);
    renderer.shadowMap.needsUpdate = true;
    invalidate();
  }
  function draw(elapsed = 0) {
    controls.update();
    const moving = pose !== 'still';
    if (live && !dirty && !moving) return;
    player.tick(elapsed);
    if (moving) renderer.shadowMap.needsUpdate = true;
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
  return { rig, player, setPose, draw, frame, resize, orbit, zoom, camera, floor, modelsChanged() {
    renderer.shadowMap.needsUpdate = true;
    invalidate();
  }, dispose() {
    player.dispose();
    controls.dispose();
    floor.traverse(node => {
      if (!(node instanceof Mesh)) return;
      node.geometry.dispose();
      node.material.map?.dispose();
      node.material.dispose();
    });
    key.shadow.dispose();
    reflection.dispose();
    renderer.dispose();
  } };
}
