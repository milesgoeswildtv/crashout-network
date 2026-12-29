import { avatarCopy } from './degen/brand';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from './lib';

export type DestinationCard = {
  slug: string;
  public_slug?: string | null;
  game_key: string | null;
  name: string;
  category: string;
  description: string;
  cover_url: string | null;
  hero_url?: string | null;
  foreground_url?: string | null;
  wordmark_url?: string | null;
  artwork_theme?: 'horror' | 'noir' | 'arcade' | null;
  accent?: string | null;
  release_stage?: 'live' | 'playtest' | 'coming_soon';
  featured?: boolean;
  exchange_visible?: boolean;
  availability: 'available' | 'coming_soon' | 'maintenance' | 'private' | 'disabled';
  integration_state: 'ready' | 'adapter_required' | 'maintenance' | 'disabled' | 'unconfigured';
  availability_override: 'automatic' | 'maintenance' | 'private' | 'disabled';
  launch_url: string | null;
  website_network_sign_in: boolean;
};

export function readDestinations() {
  return supabase?.from('network_destination_catalog_v1').select('*').order('sort_order').order('slug');
}

const Catalog = createContext({ games: [] as DestinationCard[], loading: true, error: '', reload: () => {} });

export function DestinationCatalogProvider({ children }: { children: ReactNode }) {
  const [games, setGames] = useState<DestinationCard[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    let latest = 0;
    const load = () => {
      const requestId = ++latest;
      const current = () => active && requestId === latest;
      const request = readDestinations();
      if (!request) {
        setError('Game availability is offline.');
        setLoading(false);
        return;
      }
      void Promise.resolve(request).then(({ data, error: failure }) => {
        if (!current()) return;
        setError(failure ? 'Game availability could not be loaded.' : '');
        if (!failure) setGames(data ?? []);
      }).catch(() => { if (current()) setError('Game availability could not be loaded.'); })
        .finally(() => { if (current()) setLoading(false); });
    };
    load();
    window.addEventListener('focus', load);
    return () => { active = false; window.removeEventListener('focus', load); };
  }, [revision]);
  return <Catalog.Provider value={{ games, loading, error, reload: () => setRevision(value => value + 1) }}>{children}</Catalog.Provider>;
}

export const useDestinationCatalog = () => useContext(Catalog);
export const gameRouteKey = (game: DestinationCard) => game.public_slug ?? game.slug;
export const matchesGame = (game: DestinationCard, key?: string | null) =>
  !!key && [game.slug, game.game_key, game.public_slug].includes(key);
export const gameLabel = (games: DestinationCard[], key?: string | null) =>
  !key || key === 'network' ? 'NetwØrk' : games.find(game => matchesGame(game, key))?.name ?? 'Archived game';

export const availabilityLabels: Record<DestinationCard['availability'], string> = {
  available: 'Available', coming_soon: 'Coming soon', maintenance: 'Maintenance', private: 'Private', disabled: 'Disabled',
};

export const gameStatus = (game: DestinationCard) => game.availability === 'available' && game.release_stage === 'playtest'
  ? 'Playtest' : availabilityLabels[game.availability];

// Only for previously stored, first-party copy. The visible name always comes from the catalog.
const legacyMentions: [RegExp, string][] = [
  [/(?<![\p{L}\p{N}])kill[eе][rя][ -]+am[oø][nп]g[ -]+us(?![\p{L}\p{N}])/giu, 'killer-among-us'],
  [/(?<![\p{L}\p{N}])p[øo]ke[rя](?![\p{L}\p{N}])/giu, 'poker'],
  [/(?<![\p{L}\p{N}])shyst(?![\p{L}\p{N}])/giu, 'shyst'],
  [/(?<![\p{L}\p{N}])(?:crash[oø]ut[ -]+)?guest[ -]+[lł]ist(?![\p{L}\p{N}])/giu, 'guest-list'],
];

export function gameCopy(value: string | null | undefined, games: DestinationCard[]) {
  return legacyMentions.reduce((copy, [pattern, key]) => copy.replace(pattern, match =>
    match === 'poker' ? match : gameLabel(games, key)), avatarCopy(value ?? ''));
}

export default function useListedGames() {
  const { games, ...state } = useDestinationCatalog();
  return { ...state, games: games.filter((game): game is DestinationCard & { game_key: string } => !!game.game_key) };
}
