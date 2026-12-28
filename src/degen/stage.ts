import {
  ACESFilmicToneMapping, AmbientLight, Color, DirectionalLight, Group, HemisphereLight,
  Mesh, MeshBasicMaterial, PerspectiveCamera, RingGeometry, Scene, Vector3, WebGLRenderer,
  CanvasTexture, PlaneGeometry,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createRig, rigPlayer } from './rig';

export function createStage(canvas: HTMLCanvasElement, live = true, platform = true) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: !live });
  renderer.setClearColor(0, 0);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.45;
  const scene = new Scene();
  const camera = new PerspectiveCamera(31, 1, .05, 30);
  const pivot = new Group();
  scene.add(pivot);
  const rig = createRig();
  pivot.add(rig.root);
  scene.add(new HemisphereLight('#c5ceeb', '#514036', 1.7), new AmbientLight('#bcb5b0', .42));
  const light = (color: string, intensity: number, p: [number, number, number]) => {
    const source = new DirectionalLight(color, intensity);
    source.position.set(...p);
    scene.add(source);
  };
  light('#fff0d7', 3.0, [3, 5, 4]);
  light('#c2ed87', 3.8, [-3, 3, -4]);
  light('#878bb8', 1.18, [-4, 1, 4]);
  const floor = new Group();
  if (platform) {
    const image = document.createElement('canvas');
    image.width = image.height = 128;
    const context = image.getContext('2d')!;
    const gradient = context.createRadialGradient(64, 64, 4, 64, 64, 62);
    gradient.addColorStop(0, 'rgba(0,0,0,.86)');
    gradient.addColorStop(.45, 'rgba(0,0,0,.62)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    const shadow = new Mesh(new PlaneGeometry(2.8, 2.1), new MeshBasicMaterial({ map: new CanvasTexture(image), transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -.008;
    floor.add(shadow);
    for (const [inner, width, opacity] of [[.67, .007, .59], [.75, .004, .23], [1.0, .006, .31]]) {
      const ring = new Mesh(new RingGeometry(inner, inner + width, 96), new MeshBasicMaterial({
        color: new Color('#9bbb62'), opacity, transparent: true, depthWrite: false,
      }));
      ring.rotation.x = -Math.PI / 2;
      floor.add(ring);
    }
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
  const avatarFocus = new Vector3(0, 1.14, 0);
  const avatarCamera = new Vector3(1.40, 1.57, 4.72);
  function frame(position = avatarCamera, target = avatarFocus) {
    camera.position.copy(position);
    controls.target.copy(target);
    controls.update();
  }
  frame();
  function resize(width: number, height: number) {
    renderer.setPixelRatio(live ? Math.min(window.devicePixelRatio, 1.6) : 1);
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
  }
  function draw(elapsed = 0) {
    player.tick(elapsed);
    controls.update();
    renderer.render(scene, camera);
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
  return { rig, player, draw, frame, resize, orbit, zoom, camera, floor, dispose() {
    player.dispose();
    controls.dispose();
    floor.traverse(node => {
      if (!(node instanceof Mesh)) return;
      node.geometry.dispose();
      node.material.map?.dispose();
      node.material.dispose();
    });
    renderer.dispose();
  } };
}
