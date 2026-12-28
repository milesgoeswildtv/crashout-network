import { useEffect, useState } from 'react';
import { economyRequest } from '../NetworkEconomy';
import DegenPortrait from './Portrait';

export default function PlayerDegenPortrait({ playerId }: { playerId?: string }) {
  const [result, setResult] = useState<{ id: string; head?: string }>();
  useEffect(() => {
    if (!playerId) return;
    let live = true;
    void economyRequest<Record<string, string>>('network_degen_portraits_v1', { p_players: [playerId] })
      .then(data => { if (live) setResult({ id: playerId, head: data[playerId] }); })
      .catch(() => { if (live) setResult(undefined); });
    return () => { live = false; };
  }, [playerId]);
  if (!result?.head || result.id !== playerId) return null;
  return <DegenPortrait head={result.head} className="network-degen-portrait" />;
}
