import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useMotion } from './motion/Motion';
import { Swords } from 'lucide-react';
import { feedRequest, requestError, useHangout, type Challenge } from './hangout';
import { readDestinations, type DestinationCard } from './NetworkHub';

export function useChallenges(userId?: string, unread?: number | null) {
  const { revision } = useHangout();
  const [result, setResult] = useState<{ owner: string; items?: Challenge[]; error?: string }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!userId) return;
    let current = true;
    void feedRequest<Challenge[]>('read_network_challenges_v1').then(items => {
      if (current) setResult({ owner: userId, items });
    }).catch(cause => { if (current) setResult({ owner: userId, error: requestError(cause) }); });
    return () => { current = false; };
  }, [attempt, revision, unread, userId]);
  const own = result?.owner === userId ? result : undefined;
  return { items: own?.items, error: own?.error, reload: () => setAttempt(value => value + 1) };
}

export function ChallengeCard({ item, reload }: { item: Challenge; reload: () => void }) {
  const motion = useMotion()?.engine;
  const card = useRef<HTMLElement>(null);
  const [status, setStatus] = useState(item.status);
  const pending = item.incoming && status === 'pending';
  useLayoutEffect(() => {
    if (card.current) return motion?.target('challenge', card.current);
  }, [motion]);
  useEffect(() => {
    if (pending && card.current) motion?.emit('challenge-incoming', { id: item.id, target: card.current });
  }, [item.id, motion, pending]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function respond(accept: boolean) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await feedRequest('respond_network_challenge_v1', { p_id: item.id, p_accept: accept });
      setStatus(accept ? 'accepted' : 'declined');
      if (accept && card.current) motion?.emit('challenge-accepted', { id: item.id, target: card.current });
      reload();
    } catch (cause) { setError(requestError(cause)); } finally { setBusy(false); }
  }

  async function enter() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const target = new URL(await feedRequest<string>('launch_network_destination_v1', { p_slug: item.destination_slug }));
      if (target.protocol !== 'https:') throw new Error('The game launch is unavailable.');
      location.assign(target);
    } catch (cause) { setError(requestError(cause)); setBusy(false); }
  }

  return <article ref={card} className={'challenge-card' + (pending ? ' challenge-incoming' : '')}>
    <Swords size={21} aria-hidden="true" />
    <div>
      <h3>{item.incoming ? item.player_name + ' challenged you to ' : 'You challenged ' + item.player_name + ' to '}
        {item.destination_name ?? 'a game'}</h3>
      <p className="hangout-body">{item.message}</p>
      {status !== 'pending' && <p role="status" className="hangout-label">{status[0].toUpperCase() + status.slice(1)}</p>}
      {pending && <div className="hangout-actions" aria-label="Respond to challenge">
        <button className="hangout-action challenge-accept" disabled={busy} onClick={() => void respond(true)}>Accept</button>
        <button className="hangout-action" disabled={busy} onClick={() => void respond(false)}>Decline</button>
      </div>}
      {status === 'accepted' && (item.launch_url ? <button className="hangout-action" data-vfx-action="launch" disabled={busy} onClick={() => void enter()}>Enter game</button>
        : <p>The game is currently unavailable.</p>)}
      {error && <p role="alert">{error}</p>}
    </div>
  </article>;
}

export default function NetworkChallenges({ data, target }: {
  data: ReturnType<typeof useChallenges>; target: string;
}) {
  const { signedIn, onSignIn } = useHangout();
  const [destinations, setDestinations] = useState<DestinationCard[]>();
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!signedIn) return;
    let current = true;
    void readDestinations()?.then(({ data, error }) => {
      if (!current) return;
      if (error) setError(requestError(error));
      else setDestinations(data?.filter(game => game.availability === 'available' && game.launch_url));
    });
    return () => { current = false; };
  }, [signedIn]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    setFeedback('');
    setError('');
    setBusy(true);
    try {
      await feedRequest('send_network_challenge_v1', {
        p_player_id: values.get('player'), p_slug: values.get('game'), p_message: values.get('message'),
      });
      form.reset();
      setFeedback('Challenge sent.');
      data.reload();
    } catch (cause) { setError(requestError(cause)); } finally { setBusy(false); }
  }

  return <section className="feed-page hangout-detail">
    <header className="feed-header"><h1>Challenges<span>.</span></h1></header>
    {!signedIn ? <button className="hangout-action" onClick={onSignIn}>Sign in to send a challenge</button> : <>
      <form className="hangout-panel-section challenge-form" onSubmit={event => void send(event)}>
        <h2>Call someone out</h2>
        <label>Player ID<input name="player" required minLength={6} maxLength={6} pattern="[A-Za-z0-9]{6}" defaultValue={target} /></label>
        <label>Game<select name="game" required defaultValue="">
          <option value="" disabled>{destinations ? 'Choose a game' : 'Loading games…'}</option>
          {destinations?.map(game => <option key={game.slug} value={game.slug}>{game.name}</option>)}
        </select></label>
        <label>Your message<textarea name="message" required maxLength={500} rows={3} /></label>
        <button className="hangout-action" disabled={busy || !destinations?.length}>Send challenge</button>
        {feedback && <p role="status">{feedback}</p>}
        {error && <p role="alert">{error}</p>}
      </form>
      {data.error ? <div><p role="alert">{data.error}</p><button className="hangout-action" onClick={data.reload}>Try again</button></div>
        : data.items?.length ? <div className="challenge-list">{data.items.map(item =>
          <ChallengeCard key={item.id + item.status} item={item} reload={data.reload} />)}</div>
        : <p className="hangout-empty">{data.items ? 'No challenges yet.' : 'Loading challenges…'}</p>}
    </>}
  </section>;
}
