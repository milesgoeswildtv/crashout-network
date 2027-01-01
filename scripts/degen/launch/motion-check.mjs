import assert from 'node:assert/strict';
import { Group } from 'three';
import specs from './mechanisms.json' with { type: 'json' };
import { timelineBehavior } from '../../../src/degen/launch/timelineMotion.ts';

const rig = new Group();
const motions = [];
for (const [id, definition] of Object.entries(specs)) {
  const owner = new Group();
  owner.name = id;
  rig.add(owner);
  const names = new Set(definition.tracks.map(track => track.node));
  for (const name of names) {
    const pivot = new Group();
    pivot.name = name;
    owner.add(pivot);
  }
  owner.userData.timelineJson = JSON.stringify(definition);
  const animate = timelineBehavior(owner, () => .3);
  assert(animate, 'Invalid motion metadata for ' + id);
  motions.push({ owner, animate, moved: false });
}
for (let n = 0; n < 180; n++) for (const entry of motions) {
  if (entry.animate.advance(.05)) entry.moved = true;
  assert.equal(entry.owner.position.lengthSq(), 0);
  assert.equal(entry.owner.rotation.x, 0);
}
assert(motions.every(entry => entry.moved));
console.log('Six cosmetic-local motion definitions advance together with stationary segment owners.');
