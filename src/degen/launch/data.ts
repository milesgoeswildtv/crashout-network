import reference from './reference.json';
import production from './production.json';
import staging from './staging';
import type { Item } from '../../NetworkEconomy';
import type { Slot } from '../domain';

export const collections = reference;
export type LaunchCollection = typeof collections[number];
export type LaunchPiece = LaunchCollection['pieces'][number];
export const approvedCollections = new Set<string>(production.approvedCollections);
export const readyParts = new Set<string>(import.meta.env.VITE_DEOEN_LAUNCH_REVIEW === 'true'
  ? (staging.items as { id: string }[]).map(piece => piece.id) : production.readyParts);
export const fashion = { piece: 1300, set: 5200, separately: 6500, savings: 1300 } as const;
export const shopArt = (id: string, card = false) => '/art/deoen-launch/' + id + (card ? '-card' : '') + '.webp';
export const labels: Record<Slot, string> = { head: 'Head', arms: 'Arms', torso: 'Torso', legs: 'Legs', feet: 'Feet' };

export function bodyId(item: Item) {
  return item.asset?.match(/\/([a-z0-9-]+)\.glb$/)?.[1];
}

export function completeOffer(collection: LaunchCollection, inventory: Item[]) {
  return inventory.find(item => item.category === 'bundle' && item.collection_id === 'degen-' + collection.id);
}
