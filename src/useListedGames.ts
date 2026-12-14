import { useEffect, useState } from 'react';
import { readDestinations, type DestinationCard } from './NetworkHub';

export function useDestinationCatalog() {
  const [games, setGames] = useState<DestinationCard[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const request = readDestinations();
    if (!request) {
      setError('The destination catalog is unavailable.');
      return;
    }
    void request.then(({ data, error: failure }) => {
      if (!active) return;
      if (failure) setError('The destination catalog could not be loaded.');
      else setGames(data ?? []);
    });
    return () => { active = false; };
  }, []);
  return { games, error };
}

export default function useListedGames() {
  const { games, error } = useDestinationCatalog();
  return { games: games.filter((row): row is DestinationCard & { game_key: string } => !!row.game_key), error };
}
