import type { CosmeticBehaviors } from './cosmeticMotion';
import { experimentalCosmeticBehaviors } from './rouletteMotion';

export const cosmeticBehaviors: CosmeticBehaviors = {
  ...experimentalCosmeticBehaviors,
  'rigid-spin': module => {
    const { spinNode, spinAxis, spinRate } = module.userData;
    if (typeof spinNode !== 'string' || !['x', 'y', 'z'].includes(spinAxis) ||
        typeof spinRate !== 'number' || !Number.isFinite(spinRate) || Math.abs(spinRate) > 20 || !spinRate) return;
    const node = module.getObjectByName(spinNode);
    if (!node || node === module) return;
    const axis = spinAxis as 'x' | 'y' | 'z';
    return {
      advance(seconds) {
        if (seconds <= 0) return false;
        node.rotation[axis] = (node.rotation[axis] + Math.min(seconds, .25) * spinRate) % (2 * Math.PI);
        return true;
      },
    };
  },
};
