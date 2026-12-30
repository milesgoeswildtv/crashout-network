import assert from 'node:assert/strict';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { simplify } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const [raw, output, targetText = '29500'] = process.argv.slice(2);
const target = Number(targetText);
assert(raw && output && target > 0, 'Usage: geometry-control.mjs raw.glb output.glb [target]');
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(raw);
const count = () => doc.getRoot().listMeshes().flatMap(mesh => mesh.listPrimitives())
  .reduce((n,p) => n + p.getIndices().getCount()/3,0);
const original = count();
await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(.999,target/original),
  error: .012, lockBorder: false }));
await io.write(output,doc);
console.log(JSON.stringify({ original, triangles: count(), target }));
