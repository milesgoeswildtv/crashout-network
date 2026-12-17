export const layouts = [
  { id: 'original', name: 'THE ORIGINAL', rarity: 'common', description: 'A wide header and an overlapping avatar.',
    desktop: ['art art', 'portrait identity', 'showcase showcase'], mobile: ['art', 'portrait', 'identity', 'showcase'],
    columns: '9rem minmax(0, 1fr)', artwork: 'wide', ratio: '3 / 1', size: '108px', shape: 'circle', showcases: ['game', 'achievement'] },
  { id: 'centerstage', name: 'CENTERSTAGE', rarity: 'common', description: 'A symmetrical stage with an oversized, centered avatar.',
    desktop: ['art', 'portrait', 'identity', 'showcase'], mobile: ['art', 'portrait', 'identity', 'showcase'],
    columns: 'minmax(0, 1fr)', artwork: 'square', ratio: '2 / 1', size: '152px', shape: 'circle', showcases: ['achievement'] },
  { id: 'monolith', name: 'MONOLITH', rarity: 'rare', description: 'Portrait artwork beside a vertical identity column.',
    desktop: ['art portrait', 'art identity', 'art showcase'], mobile: ['art', 'identity', 'portrait', 'showcase'],
    columns: 'minmax(0, 1.13fr) minmax(0, 1fr)', artwork: 'portrait', ratio: '3 / 4', size: '112px', shape: 'square', showcases: ['game', 'rep'] },
  { id: 'off-kilter', name: 'OFF KILTER', rarity: 'rare', description: 'An editorial grid with an offset image and a right-aligned avatar.',
    desktop: ['identity art art', 'showcase art art', 'showcase . portrait'], mobile: ['identity', 'art', 'portrait', 'showcase'],
    columns: 'minmax(0, 1.2fr) minmax(0, .65fr) 8rem', artwork: 'wide', ratio: '16 / 9', size: '116px', shape: 'circle', showcases: ['game', 'collectible'] },
  { id: 'immersion', name: 'IMMERSION', rarity: 'legendary', description: 'Full-profile environmental artwork with identity layered over it.',
    desktop: ['art art art', 'portrait identity identity', 'showcase showcase showcase'], mobile: ['art', 'portrait', 'identity', 'showcase'],
    columns: '9rem minmax(0, 1fr) minmax(0, 1fr)', artwork: 'background', ratio: '16 / 9', size: '120px', shape: 'circle', showcases: ['achievement', 'rep'] },
  { id: 'obsession', name: 'OBSESSION', rarity: 'legendary', description: 'A split-profile gallery for personal highlights and verified accomplishments.',
    desktop: ['portrait art', 'identity art', 'showcase showcase'], mobile: ['portrait', 'identity', 'art', 'showcase'],
    columns: 'minmax(0, .8fr) minmax(0, 1.3fr)', artwork: 'showcase', ratio: '4 / 3', size: '96px', shape: 'square', showcases: ['game', 'achievement', 'collectible', 'rep'] },
] as const;

export type Layout = typeof layouts[number];
export type LayoutId = Layout['id'];
export const layoutById = (id?: string | null): Layout => layouts.find(layout => layout.id === id) ?? layouts[0];
export const studioArt = '/assets/profile/layout-study.svg';

export const cosmeticSlots = [
  ['profile-layout', 'Layout'], ['avatar', 'Avatar'], ['avatar-frame', 'Avatar ring'], ['banner', 'Feature artwork'],
  ['profile-background', 'Background'], ['profile-theme', 'Theme'], ['profile-border', 'Profile border'],
  ['profile-ambient', 'Ambient effect'], ['profile-entrance', 'Entrance effect'], ['profile-foreground', 'Foreground effect'],
  ['nameplate', 'Nameplate'], ['title', 'Title'], ['profile-badge', 'Badge'],
] as const;

export type Slot = typeof cosmeticSlots[number][0];
export const isProfileSlot = (category: string): category is Slot => cosmeticSlots.some(([key]) => key === category);

export const artRoles = ['wide', 'portrait', 'square', 'background', 'overlay', 'showcase', 'foreground', 'avatar', 'ring', 'nameplate', 'badge'] as const;
export type ArtRole = typeof artRoles[number];
export type Media = {
  role: ArtRole; kind: 'image' | 'animated-image' | 'video' | 'sprite' | 'effect'; src?: string;
  fallback?: string; alternate?: string; layouts?: LayoutId[]; focus?: [number, number];
  fit?: 'contain' | 'cover'; shape?: 'circle' | 'square'; frames?: number; fps?: number; effect?: 'haze' | 'embers' | 'illumination';
  scale?: number; dimensions?: [number, number]; priority?: number; safe?: [number, number, number, number];
};

export type Manifest = { version: 1; variants: Media[] };
export type SlotItem = { name: string; asset: string | null; manifest?: Manifest | null; layout_key?: string | null };
export type ProfileSlots = Partial<Record<Slot, SlotItem>>;
export type Showcase = { kind: 'game' | 'achievement' | 'collectible' | 'rep'; title: string; description?: string; asset?: string };
export type ShowcaseSelection = { game?: string; achievement?: string; collectible?: string; rep?: boolean };
export type LayoutProduct = { id: string; key: LayoutId; name: string; description: string; rarity: string; rarity_name: string; color: string };
export const roleForSlot: Partial<Record<Slot, ArtRole>> = {
  avatar: 'avatar', 'avatar-frame': 'ring', banner: 'wide', 'profile-background': 'background',
  'profile-theme': 'background', 'profile-border': 'overlay', 'profile-ambient': 'overlay',
  'profile-entrance': 'overlay', 'profile-foreground': 'foreground', nameplate: 'nameplate', 'profile-badge': 'badge',
};

export function selectMedia(item: SlotItem | undefined, role: ArtRole, layout: Layout, slot: Slot): Media | undefined {
  if (!item) return;
  if (!item.manifest) {
    // Legacy HTTP images have no declared orientation. Horizontal banners stay horizontal.
    if (item.asset && roleForSlot[slot] === role && !(slot === 'avatar-frame' && layout.shape !== 'circle')) {
      const animated = /\.(gif|apng)(?:\?|$)/i.test(item.asset);
      return { role, kind: animated ? 'animated-image' : 'image', src: item.asset };
    }
    return;
  }
  return item.manifest.variants.filter(variant => variant.role === role &&
    (!variant.layouts?.length || variant.layouts.includes(layout.id)) &&
    (!variant.shape || variant.shape === layout.shape))
    .sort((a, b) => Number(!!b.layouts?.length) - Number(!!a.layouts?.length) || (b.priority ?? 0) - (a.priority ?? 0))[0];
}
