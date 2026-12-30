export const dropPrices = {
  'Ð': { primary: 500, accessory: 300 },
  'A': { primary: 1300, accessory: 780 },
  'Ø': { primary: 4500, accessory: 2700 },
};

export function dropSetPrice(members) {
  return Math.round(members.reduce((sum, item) => sum + dropPrices[item.tier][item.kind], 0) * .8);
}
