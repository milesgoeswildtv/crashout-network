import { useEffect, useState } from 'react';
import { readDestinations } from './NetworkHub';

type ListedGame = { slug: string; game_key: string; name: string };

export default function useListedGames() {
  const [games, setGames] = useState<ListedGame[]>([]);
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
      else setGames((data ?? []).filter(row => row.game_key));
    });
    return () => { active = false; };
  }, []);
  return { games, error };
}
