import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const tau = 2 * Math.PI;
const vector = xyz => new T.Vector3(...xyz);
const sphere = new T.SphereGeometry(1, 28, 20);
const detailSphere = new T.SphereGeometry(1, 14, 10);

function normalTile(name, repeat, surface) {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  const sample = (x, y) => surface((x + size) % size, (y + size) % size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = sample(x - 1, y) - sample(x + 1, y);
      const dy = sample(x, y - 1) - sample(x, y + 1);
      const length = Math.hypot(dx, dy, 1);
      pixels.set([128 + 127 * dx / length, 128 + 127 * dy / length, 128 + 127 / length, 255], (y * size + x) * 4);
    }
  }
  const texture = new T.DataTexture(pixels, size, size);
  texture.name = name;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.needsUpdate = true;
  return texture;
}

const noise = (x, y) => ((Math.imul(x + 17, 134775813) ^ Math.imul(y + 93, 1103515245)) >>> 18) / 16384;
const textures = {
  twill: normalTile('Diagonal twill', 5, (x, y) => .27 * Math.sin((x + y * 2) * tau / 8) + .14 * Math.cos(y * tau / 4)),
  knit: normalTile('Broken rib knit', 3, (x, y) => .38 * Math.cos(x * tau / 8) +
    .17 * Math.cos(y * tau / 8 + Math.sin(x * tau / 8))),
  leather: normalTile('Tumbled leather', 3, (x, y) => .18 * Math.cos(x * tau / 8 + .7 * Math.sin(y * tau / 8)) +
    .13 * Math.sin(y * tau / 16 + Math.cos(x * tau / 8)) + .11 * noise(x, y)),
  resin: normalTile('Cast resin texture', 2, (x, y) => .1 * noise(x, y) + .06 * Math.sin((x * 12 + y * 9) * tau / 64)),
};

export function mat(name, color, roughness = .65, metalness = 0, surface) {
  const result = new T.MeshStandardMaterial({ name, color, roughness, metalness, vertexColors: true });
  if (surface) {
    result.normalMap = textures[surface];
    const depth = surface === 'resin' ? .17 : .32;
    result.normalScale.set(depth, -depth);
  }
  return result;
}

export function put(group, material, geometry, position = [0, 0, 0], rotation) {
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(...position);
  if (rotation) mesh.rotation.set(...rotation);
  group.add(mesh);
  return mesh;
}

export function block(g, m, position, dimensions, bevel = .015, rotation) {
  const steps = Math.min(...dimensions) > .1 ? 2 : 1;
  return put(g, m, new RoundedBoxGeometry(...dimensions, steps, bevel), position, rotation);
}

export function oval(g, m, position, radii, rotation) {
  const sample = Math.max(...radii) < .12 ? detailSphere : sphere;
  return put(g, m, sample.clone().scale(...radii), position, rotation);
}

export function ring(g, m, position, radius, gauge, rotation, scale = [1, 1, 1]) {
  return put(g, m, new T.TorusGeometry(radius, gauge, 8, 24).scale(...scale), position, rotation);
}

export function rod(g, m, from, to, radius, taper = radius, sides = 14) {
  const a = vector(from), b = vector(to);
  const delta = b.clone().sub(a);
  const mesh = put(g, m, new T.CylinderGeometry(taper, radius, delta.length(), sides), a.lerp(b, .5).toArray());
  mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), delta.normalize());
  return mesh;
}

export function stitch(g, m, points, radius = .003, segments = 10) {
  const curve = new T.CatmullRomCurve3(points.map(vector));
  return put(g, m, new T.TubeGeometry(curve, segments, radius, 6, false));
}

function interpolation(p0, p1, p2, p3, t) {
  return p1 + .5 * t * ((p2 - p0) + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
}

// Closed cross sections with independent front/back fullness and garment folds.
export function loft(g, material, rings, options = {}) {
  const { steps = 28, axial = 3, squareness = 1, folds = 0, shade = .10, position, rotation } = options;
  const levels = (rings.length - 1) * axial;
  const vertices = [], uvs = [], colors = [], indices = [];
  for (let row = 0; row <= levels; row++) {
    const level = Math.min(Math.floor(row / axial), rings.length - 2);
    const t = row / axial - level;
    const samples = [-1, 0, 1, 2].map(delta => rings[Math.max(0, Math.min(rings.length - 1, level + delta))]);
    const [left, right] = samples.slice(1, 3);
    const y = T.MathUtils.lerp(left[0], right[0], t);
    const [wide, deep, offsetX, offsetZ] = [1, 2, 3, 4].map(channel =>
      interpolation(...samples.map(ring => ring[channel] ?? 0), t));
    const v = row / levels;
    for (let side = 0; side <= steps; side++) {
      const theta = side / steps * tau;
      const cos = Math.cos(theta), sin = Math.sin(theta);
      const wrinkle = 1 + folds * (Math.sin(theta * 3 + v * 14) * .60 + Math.cos(theta * 6 - v * 30) * .36) *
        Math.sin(Math.PI * v);
      vertices.push(offsetX + Math.sign(cos) * Math.pow(Math.abs(cos), squareness) * Math.max(.0005, wide) * wrinkle,
        y, offsetZ + Math.sign(sin) * Math.pow(Math.abs(sin), squareness) * Math.max(.0005, deep) * wrinkle);
      uvs.push(side / steps, v);
      const color = 1 - shade * (.5 + .5 * Math.cos(v * Math.PI)) - shade * .35 * Math.max(-sin, 0);
      colors.push(color, color, color);
      if (row === levels || side === steps) continue;
      const index = row * (steps + 1) + side, next = index + steps + 1;
      indices.push(index, next, index + 1, next, next + 1, index + 1);
    }
  }
  // Finish the end rings with tiny flat end caps.
  for (const [row, flipped] of [[0, false], [levels, true]]) {
    const base = row * (steps + 1);
    for (let side = 1; side < steps - 1; side++) {
      indices.push(base, base + side + (flipped ? 1 : 0), base + side + (flipped ? 0 : 1));
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute('normal');
  for (let row = 0; row <= levels; row++) {
    const first = row * (steps + 1), last = first + steps;
    const across = new T.Vector3().fromBufferAttribute(normals, first)
      .add(new T.Vector3().fromBufferAttribute(normals, last)).normalize();
    normals.setXYZ(first, across.x, across.y, across.z);
    normals.setXYZ(last, across.x, across.y, across.z);
  }
  return put(g, material, geometry, position, rotation);
}

// Narrow tapered hair locks with a continuous curved ridge through the center.
export function lock(g, material, points, width, depth) {
  const curve = new T.CatmullRomCurve3(points.map(vector));
  const steps = 13, sides = 9;
  const frame = curve.computeFrenetFrames(steps, false);
  const xyz = [], uv = [], index = [];
  for (let row = 0; row <= steps; row++) {
    const t = row / steps;
    const center = curve.getPointAt(t);
    const profile = Math.max(.015, Math.pow(1 - t, .72) * (.495 + .77 * Math.sin(Math.PI * Math.min(1, t * 1.65))));
    for (let side = 0; side <= sides; side++) {
      const a = tau * side / sides;
      const curveP = center.clone().addScaledVector(frame.normals[row], Math.cos(a) * width * profile)
        .addScaledVector(frame.binormals[row], Math.sin(a) * depth * profile);
      xyz.push(...curveP);
      uv.push(side / sides, t);
      if (row === steps || side === sides) continue;
      const j = row * (sides + 1) + side;
      index.push(j, j + 1, j + sides + 1, j + 1, j + sides + 2, j + sides + 1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return put(g, material, geometry);
}

export function plate(g, material, position, outline, depth = .006, bevel = .003, rotation) {
  const shape = new T.Shape();
  shape.moveTo(...outline[0]);
  outline.slice(1).forEach(point => shape.lineTo(...point));
  shape.closePath();
  return put(g, material, new T.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1,
  }), position, rotation);
}

export function batch(group) {
  const passes = new Map();
  for (const mesh of [...group.children]) {
    mesh.updateMatrix();
    const geometry = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry).applyMatrix4(mesh.matrix);
    if (!mesh.material.normalMap) geometry.deleteAttribute('uv');
    if (!geometry.hasAttribute('color')) {
      const verts = geometry.getAttribute('position');
      const colors = new Float32Array(verts.count * 3);
      for (let i = 0; i < verts.count; i++) {
        const value = .93 + .07 * Math.sin(verts.getY(i) * 3.9 + 1);
        colors.fill(value, i * 3, i * 3 + 3);
      }
      geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
    }
    if (!passes.has(mesh.material)) passes.set(mesh.material, []);
    passes.get(mesh.material).push(geometry);
    mesh.geometry.dispose();
    group.remove(mesh);
  }
  for (const [material, fragments] of passes) {
    const joined = mergeGeometries(fragments);
    group.add(new T.Mesh(mergeVertices(joined), material));
    joined.dispose();
    fragments.forEach(geometry => geometry.dispose());
  }
}
