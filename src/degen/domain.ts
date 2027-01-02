import standard from './standard.json';
import catalog from './catalog.json';
import launchStaging from './launch/staging';

export type Slot = 'head' | 'arms' | 'torso' | 'legs' | 'feet';
export type Pose = 'idle' | 'walk' | 'wave' | 'still' | 'sit' | 'sleep' | 'dice' | 'smoke' | 'blunt' | 'dance';
export type Vector = readonly [number, number, number];
export type Loadout = Record<string, string>;
export type Socket = { id: string; bone: string; position: Vector; rotation?: Vector; fit: string };
export type Cosmetic = {
  id: string; name: string; collection: string; kind: 'primary' | 'accessory'; slot: Slot;
  tier?: 'Ð' | 'A' | 'Ø'; rarity: string; description: string; model: string; preview: string; rig: string;
  profile: keyof typeof standard.profiles; assetVersion: number; materials: string; unlock: string;
  animationRefs?: string[]; effectRefs?: string[];
  sockets?: Socket[]; category?: string; socket?: string; fit?: string; offset?: Vector; rotation?: Vector; excludes?: string[];
};
export const slots = standard.slots as Slot[];
const staging = import.meta.env.VITE_DEOEN_LAUNCH_REVIEW === 'true' ? launchStaging : { items: [], collections: [] };
const stagedItems = new Map((staging.items as Cosmetic[]).map(item => [item.id, item]));
export const items = [...new Map([
  ...(catalog.items as unknown as Cosmetic[]).map(item => [item.id, item] as const), ...stagedItems,
]).values()];
type Collection = {
  id: string; name: string; number: string; character: string; color: string;
  description: string; rarity: string; poster: string; basePoster?: string; setItems: string[];
};
const stagedCollections = new Map((staging.collections as Collection[]).map(collection => [collection.id, collection]));
export const collections: Collection[] =
  [...new Map([...catalog.collections.map(collection => [collection.id, collection] as const), ...stagedCollections]).values()];
export const itemById = new Map(items.map(item => [item.id, item]));

export function itemFromModelPath(path?: string | null) {
  const match = path?.match(/^\/assets\/degen\/v[1-9]\d*\/([a-z0-9-]+)\.glb$/);
  return match ? itemById.get(match[1]) : undefined;
}

export const equipKey = (item: Cosmetic) => item.kind === 'primary' ? item.slot : item.category!;

export function collectionLoadout(id: string, available: ReadonlySet<string>, includeAccessories = true): Loadout {
  const setItems = collections.find(collection => collection.id === id)?.setItems ?? [];
  return Object.fromEntries(setItems.map(key => itemById.get(key)!).filter(item => available.has(item.id) &&
    (includeAccessories || item.kind === 'primary')).map(item => [equipKey(item), item.id]));
}

export const allItems = new Set(items.map(item => item.id));
export const starterCollection = collections.find(collection => collection.id === 'no-change')!;
export const starter = collectionLoadout(starterCollection.id, allItems, false);

export function loadoutWithFallback(parts?: Loadout): Loadout {
  const equipped = Object.entries(parts ?? {}).filter(([key, id]) => {
    const item = itemById.get(id);
    return item && equipKey(item) === key;
  });
  return { ...starter, ...Object.fromEntries(equipped) };
}

export function socketFor(item: Cosmetic, parts: Loadout) {
  return itemById.get(parts[item.slot])?.sockets?.find(socket => socket.id === item.socket &&
    (item.fit === 'universal' || item.fit === socket.fit));
}

export function tryEquip(parts: Loadout, item: Cosmetic): { parts: Loadout; error?: string; removed?: string[] } {
  const key = equipKey(item);
  const next = { ...parts, [key]: item.id };
  if (item.kind === 'accessory' && !socketFor(item, parts)) {
    return { parts, error: 'This accessory needs a compatible attachment on your equipped part.' };
  }
  const removed: string[] = [];
  for (const [otherKey, id] of Object.entries(next)) {
    const other = itemById.get(id);
    if (!other || otherKey === key || other.kind !== 'accessory') continue;
    if (!socketFor(other, next) || item.excludes?.includes(otherKey) || other.excludes?.includes(key) ||
        (item.kind === 'accessory' && item.slot === other.slot && item.socket === other.socket)) {
      delete next[otherKey];
      removed.push(other.name);
    }
  }
  return { parts: next, removed };
}

// A shop try-on may borrow a host for a fitted accessory. Never mutate the member's active loadout.
export function previewFit(base: Loadout, item: Cosmetic) {
  if (item.kind === 'primary' || socketFor(item, base)) return { ...tryEquip(base, item), host: undefined };
  const candidates = items.filter(host => host.kind === 'primary' && host.slot === item.slot &&
    socketFor(item, { [host.slot]: host.id }));
  const host = candidates.find(host => host.collection === item.collection) ?? candidates[0];
  if (!host) return { parts: base, host: undefined, error: 'No compatible preview part is available.' };
  return { ...tryEquip(tryEquip(base, host).parts, item), host };
}

export function randomize(owned: ReadonlySet<string>, current: Loadout): Loadout {
  const next = { ...current };
  for (const slot of slots) {
    const options = items.filter(item => item.kind === 'primary' && item.slot === slot && owned.has(item.id));
    const item = options[Math.floor(Math.random() * options.length)];
    if (item) next[slot] = item.id;
  }
  for (const key of Object.keys(next)) {
    const item = itemById.get(next[key]);
    if (item?.kind === 'accessory' && !socketFor(item, next)) delete next[key];
  }
  return next;
}

export function loadoutPresentation(parts: Loadout) {
  const matchedSet = collections.find(collection => {
    const base = collectionLoadout(collection.id, allItems, false);
    return slots.every(slot => base[slot] && base[slot] === parts[slot]);
  });
  const displayedIds = Object.values(parts);
  const poster = matchedSet && (displayedIds.length === slots.length ? matchedSet.basePoster :
    displayedIds.length === matchedSet.setItems.length && displayedIds.every(id => matchedSet.setItems.includes(id))
      ? matchedSet.poster : undefined);
  return { matchedSet, poster };
}
