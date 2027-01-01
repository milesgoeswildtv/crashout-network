import reference from './reference.json';
import production from './production.json';
import staging from './staging';
import { originalCollections } from '../originals/catalog';
import type { Item } from '../../NetworkEconomy';
import type { Slot } from '../domain';

export const collections = [
  ...reference.map(collection => ({ ...collection, tier: 'A' as const })),
  ...originalCollections.map(collection => ({ ...collection, tier: 'Ð' as const,
    surface: '#282126', pieces: collection.pieces })),
];
export type LaunchCollection = typeof collections[number];
export type LaunchPiece = LaunchCollection['pieces'][number];
export const approvedCollections = new Set<string>(production.approvedCollections);
export const readyParts = new Set<string>(import.meta.env.VITE_DEOEN_LAUNCH_REVIEW === 'true'
  ? (staging.items as { id: string }[]).map(piece => piece.id)
  : [...production.readyParts, ...originalCollections.flatMap(set => set.pieces.map(piece => piece.id))]);
export const fashion = {
  A: { piece: 1300, set: 5200, separately: 6500, savings: 1300 },
  'Ð': { piece: 500, set: 2000, separately: 2500, savings: 500 },
} as const;
export const shopArt = (id: string, card = false) => originalCollections.some(set => set.id === id)
  ? '/art/deoen-originals/' + id + (card ? '-card' : '-hero') + '.webp'
  : '/art/deoen-launch/' + id + (card ? '-card' : '') + '.webp';
export const labels: Record<Slot, string> = { head: 'Head', arms: 'Arms', torso: 'Torso', legs: 'Legs', feet: 'Feet' };

export function bodyId(item: Item) {
  return item.asset?.match(/\/([a-z0-9-]+)\.glb$/)?.[1];
}

export function completeOffer(collection: LaunchCollection, inventory: Item[]) {
  return inventory.find(item => item.category === 'bundle' && item.collection_id === 'degen-' + collection.id);
}
