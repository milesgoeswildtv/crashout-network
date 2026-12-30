import { appendDrop } from './drop/catalog.mjs';
import { halo } from './exit-halo.mjs';

export const collections = [
  {
    id: 'designer-vinyl', name: 'Designer Vinyl', number: '01', character: 'Static Wraith',
    color: '#d5fb62', profile: 'standard', rarity: 'common',
    description: 'Bone-white resin, oversized hardware and a signal that never quite comes through.',
    body: ['Static Wraith', 'Dead-Air Sleeves', 'Signal Bomber', 'Concrete Cargos', 'Grave Runners'],
    extras: ['Dead Frequency', 'Copper Cuff', 'Signal Pack', 'Utility Pouch', 'Lucky Bolt'],
  },
  {
    id: 'street-icons', name: 'Street Icons', number: '02', character: 'Vanta Riot',
    color: '#ae90ff', profile: 'street', rarity: 'rare',
    description: 'After-dark streetwear with sharp edges and a violet streak.',
    body: ['Vanta Riot', 'Riot Sleeves', 'Midnight Vest', 'Rift Trousers', 'Alley Stompers'],
    extras: ['Night Visor', 'Voltage Watch', 'Crossbody Rig', 'Drop Chain', 'Violet Tag'],
  },
  {
    id: 'little-menaces', name: 'Little Menaces', number: '03', character: 'Muckjaw',
    color: '#ffaa72', profile: 'compact', rarity: 'legendary',
    description: 'Short fuse, reinforced limbs and enough teeth to void the warranty.',
    body: ['Muckjaw', 'Scrap Claws', 'Hazard Shell', 'Junkyard Shorts', 'Swamp Crushers'],
    extras: ['Scrap Antenna', 'Hazard Band', 'Sludge Cell', 'Scrap Case', 'Fang Charm'],
  },
];

export const sockets = {
  head: ['crown', 'head', [0, .67, 0]],
  arms: ['wrist', 'hand.R', [0, .025, 0]],
  torso: ['back', 'torso', [0, .34, -.18]],
  legs: ['thigh', 'thigh.L', [.115, -.16, .03]],
  feet: ['ankle', 'foot.R', [-.07, -.015, .063]],
};

const slug = name => name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-');
export function createCatalog(standard) {
  const { slots, rig } = standard;
  const catalog = {
    collections: collections.map(({ id, name, number, character, color, description, rarity }) =>
      ({ id, name, number, character, color, description, rarity,
        poster: `/assets/degen/v2/${id}.webp`, basePoster: `/assets/degen/v2/${id}-base.webp` })),
    items: collections.flatMap((collection, index) => slots.flatMap((slot, part) => ['primary', 'accessory'].map(kind => {
      const accessory = kind === 'accessory';
      const name = (accessory ? collection.extras : collection.body)[part];
      const id = `${collection.number}-${slot}-${slug(name)}`;
      const [category, bone, position] = sockets[slot];
      return {
        id, name, collection: collection.id, kind, slot, rarity: collection.rarity,
        description: accessory ? `A ${category} collectible from ${collection.name}.` : collection.description,
        model: `/assets/degen/v2/${id}.glb`, preview: `/assets/degen/v2/${id}.webp`,
        rig, profile: collection.profile, assetVersion: 2, materials: 'embedded-pbr',
        unlock: index === 0 ? 'starter' : 'exchange',
        ...(accessory ? { category: `${slot}-${category}`, socket: category, fit: slot === 'head' ? collection.id : 'universal', offset: [0, 0, 0], excludes: [] } :
          { sockets: [{ id: category, bone, position: slot === 'head' ? [0, [.64, .74, .63][index], 0] : position,
            fit: slot === 'head' ? collection.id : 'universal' }] }),
      };
    }))),
  };
  for (const collection of catalog.collections) {
    collection.setItems = catalog.items.filter(item => item.collection === collection.id).map(item => item.id);
  }
  catalog.items.push(halo);
  return appendDrop(catalog, standard);
}
