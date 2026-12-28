import type { CSSProperties } from 'react';
import type { DestinationCard } from './useListedGames';

export const headquartersArt = '/art/network/headquarters.webp';

export function gamePalette(game: DestinationCard) {
  return { '--game-accent': game.accent ?? '#c9ed77' } as CSSProperties;
}

export function DestinationPoster({ destination, eager = false, hero = false }: {
  destination: DestinationCard; eager?: boolean; hero?: boolean;
}) {
  const scene = (hero ? destination.hero_url : destination.cover_url) ?? destination.cover_url;
  const loading = eager ? 'eager' : 'lazy';
  return <div className="game-poster" aria-hidden="true" data-world={destination.artwork_theme ?? ''} data-hero={hero}
    style={gamePalette(destination)}>
    {scene && <img className="poster-scene" src={scene} alt="" loading={loading}
      fetchPriority={eager && hero ? 'high' : undefined} decoding="async" referrerPolicy="no-referrer" />}
    {destination.foreground_url && <img className="poster-piece" src={destination.foreground_url} alt=""
      loading={loading} decoding="async" referrerPolicy="no-referrer" />}
    {!scene && <span className="poster-mark">Ø</span>}
    <div className="poster-frame" />
  </div>;
}
