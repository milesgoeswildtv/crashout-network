import { itemById } from '../domain';
import approvedCollections from './collections.json';

export const originalCollections = approvedCollections;
export const originalLoadoutSlot = 6;

export function hasOriginalModels(collection: typeof originalCollections[number]) {
  return collection.pieces.every(piece => {
    const item = itemById.get(piece.id);
    return item?.unlock === 'starter-original' && item.slot === piece.slot && item.collection === collection.id
      && item.model === '/assets/degen/v5/' + piece.id + '.glb';
  });
}

export function canChooseOriginal(choices?: string[]) {
  return choices?.length === originalCollections.length &&
    originalCollections.every(collection => choices.includes(collection.id) && hasOriginalModels(collection));
}
