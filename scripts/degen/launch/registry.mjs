import assert from 'node:assert/strict';
import legacy from '../../../src/degen/catalog.json' with { type: 'json' };
import reference from '../../../src/degen/launch/reference.json' with { type: 'json' };
import standard from '../../../src/degen/standard.json' with { type: 'json' };

const profiles = { 'block-boss': 'street', 'panic-mode': 'standard', 'bassline-bastard': 'standard',
  'doll-damage': 'compact', 'moth-mami': 'compact', 'junkyard-dog': 'standard' };
const template = new Map(legacy.items.filter(item => item.collection === 'coat-check').map(item => [item.slot, item]));
const previous = new Map(legacy.items.map(item => [item.id, item]));
const fittedSockets = {
  'drop-legs-brat-behavior': { thigh: [-.019, -.16, .03] },
  'drop-legs-nightcrawler': { thigh: [.009, -.16, .03] },
};
export const motionParts = {
  'drop-torso-zero-hour': 'zero-hour-roulette',
  'drop-torso-subhuman': 'speaker',
  'drop-head-dead-lens': 'aperture',
  'drop-torso-dead-inside': 'heart',
  'drop-head-four-eyes': 'antennae',
  'drop-torso-engine-trouble': 'engine',
  'drop-head-scrapjaw': 'jaw',
};
export const launchItems = reference.flatMap(collection => collection.pieces.map(piece => {
  const was = previous.get(piece.id);
  const sockets = (was?.sockets ?? template.get(piece.slot).sockets.map(socket => ({
    ...socket, fit: socket.id === 'crown' ? collection.id : socket.fit,
  }))).map(socket => {
    const position = fittedSockets[piece.id]?.[socket.id];
    return position ? { ...socket, position } : socket;
  });
  assert(!was || (was.slot === piece.slot && was.collection === collection.id), 'Registry collision: ' + piece.id);
  return { id: piece.id, name: piece.name, description: piece.description, collection: collection.id,
    kind: 'primary', slot: piece.slot, rarity: 'rare', tier: 'A', rig: standard.rig,
    profile: was?.profile ?? profiles[collection.id], assetVersion: 5, runtimeProfile: 'launch-hf', materials: 'embedded-pbr', unlock: 'exchange', sockets,
    model: '/assets/degen/v5/' + piece.id + '.glb', preview: '/assets/degen/v5/' + piece.id + '.webp' };
}));
export const launchCollections = reference.map(set => ({
  id: set.id, name: set.name, number: String(reference.indexOf(set) + 1).padStart(2, '0'),
  character: set.pieces[0].name, description: set.description, color: set.accent, rarity: 'rare',
  poster: '/assets/degen/v5/' + set.id + '.webp', basePoster: '/assets/degen/v5/' + set.id + '.webp',
  setItems: set.pieces.map(piece => piece.id),
}));
