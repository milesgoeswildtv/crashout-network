import type { Effect } from './config';

export type LayerCue = {
  role: string;
  frames: Keyframe[];
  fraction?: number;
  offset?: number;
};

const rise = (peak: number): Keyframe[] => [
  { opacity: 0, transform: 'translate3d(-7%,0,0)' },
  { opacity: peak, transform: 'translate3d(0,0,0)', offset: .34 },
  { opacity: peak * .52, transform: 'translate3d(3%,0,0)', offset: .65 },
  { opacity: 0, transform: 'translate3d(10%,0,0)' },
];

export function sequence(id: Effect, strength: number): LayerCue[] {
  const bloom = (role: string, opacity: number, fraction = 1, offset = 0): LayerCue => ({
    role, frames: rise(opacity * strength), fraction, offset,
  });
  switch (id) {
    case 'ignition':
      return [bloom('boot-violet', .58, .66, .12), bloom('green-reflection', .55, .76, .19), bloom('seam', .67, .42, .51)];
    case 'enter-arena':
      return [bloom('arena-energy', .81), bloom('green-reflection', .51), bloom('seam', .61, .48, .25)];
    case 'return-network':
      return [bloom('boot-violet', .52), bloom('arena-energy', .19, .62)];
    case 'launch-ignition':
    case 'match-ignition':
      return [bloom('control', .84), bloom('arena-energy', .53), bloom('seam', .59, .6, .16)];
    case 'arena-focus':
      return [bloom('arena-energy', .45), bloom('control', .56)];
    case 'callout-incoming':
    case 'callout-accepted':
      return [bloom('challenge', .91)];
    case 'social-notice':
    case 'community-activity':
    case 'community-milestone':
      return [bloom(id === 'social-notice' ? 'inbox' : 'room', .62)];
    case 'competitive-notice':
      return [bloom('inbox', .8)];
    case 'control':
    case 'navigation':
      return [bloom('control', .67)];
    case 'seam':
    case 'line-interference':
      return [bloom('seam', id === 'seam' ? .63 : .38)];
    default:
      return [];
  }
}
