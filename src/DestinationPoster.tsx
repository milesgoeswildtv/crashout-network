import type { PointerEvent } from 'react';
import type { DestinationCard } from './NetworkHub';

const art = '/art/network/';

const scenes: Record<string, string> = {
  shyst: art + 'shyst-cover.webp',
  poker: art + 'poker-room.webp',
  'killer-among-us': art + 'killer-cover.webp',
};

const foregrounds: Record<string, string[]> = {
  'guest-list': [art + 'guest-romeo.webp', art + 'guest-baddie.webp'],
  poker: [art + 'poker-table.webp'],
};

export const headquartersArt = art + 'headquarters.webp';

export function trackDepth(event: PointerEvent<HTMLElement>) {
  if (event.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const surface = event.currentTarget;
  const { left, top, width, height } = surface.getBoundingClientRect();
  surface.style.setProperty('--depth-x', String((event.clientX - left) / width - 0.5));
  surface.style.setProperty('--depth-y', String((event.clientY - top) / height - 0.5));
}

export function resetDepth(event: PointerEvent<HTMLElement>) {
  event.currentTarget.style.removeProperty('--depth-x');
  event.currentTarget.style.removeProperty('--depth-y');
}

export function DestinationPoster({ destination, eager = false }: { destination: DestinationCard; eager?: boolean }) {
  const scene = destination.cover_url ?? scenes[destination.slug];
  const pieces = destination.cover_url ? [] : foregrounds[destination.slug] ?? [];
  const loading = eager ? 'eager' : 'lazy';

  return (
    <div className="game-poster" aria-hidden="true" data-game={destination.slug}>
      {scene && <img className="poster-scene" src={scene} alt="" loading={loading} decoding="async" referrerPolicy="no-referrer" />}
      {pieces.map(piece => (
        <img className="poster-piece" key={piece} src={piece} alt="" loading={loading} decoding="async" />
      ))}
      {!scene && !pieces.length && <span className="poster-mark">Ø</span>}
      <div className="poster-frame" />
    </div>
  );
}
