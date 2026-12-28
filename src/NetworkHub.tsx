import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { ArrowUpRight, Bell, UserRound } from 'lucide-react';
import { supabase } from './lib';
import { DestinationPoster, gamePalette } from './DestinationPoster';
import { gameCopy, gameRouteKey, gameStatus, matchesGame, useDestinationCatalog, type DestinationCard } from './useListedGames';
import { LifeAtmosphere } from './motion/Life';
import './the-o.css';
export { readDestinations, availabilityLabels, type DestinationCard } from './useListedGames';
import HangoutHome from './HangoutHome';

export type Announcement = { id: string; title: string; body: string; published_at: string };
export type Profile = { player_id: string; username: string; display_name: string; avatar_url: string | null; created_at?: string };
export type Visit = { slug: string; launch_count: number; last_launched_at: string };
export function readAnnouncements(limit = 10) {
  return supabase?.from('network_announcements').select('id,title,body,published_at').order('published_at', { ascending: false }).limit(limit);
}

export function readGameVisits(userId: string) {
  return supabase?.from('network_destination_visits')
    .select('slug,launch_count,last_launched_at').eq('user_id', userId)
    .order('last_launched_at', { ascending: false });
}

export default function NetworkHub({ directory, destinationSlug, directoryIntro, session, profile, unreadCount, announcementId, onRegister }: {
  directory: boolean;
  destinationSlug?: string;
  directoryIntro?: ReactNode;
  session: Session | null;
  profile: Profile | null;
  unreadCount: number | null;
  announcementId: string | null;
  onRegister: () => void;
}) {
  const { games: destinations, loading, error: catalogError, reload: refreshCatalog } = useDestinationCatalog();
  const [news, setNews] = useState<Announcement[] | null>();
  const [visits, setVisits] = useState<Visit[] | null>();
  const [launching, setLaunching] = useState<string | null>(null);
  const [launchError, setLaunchError] = useState('');
  const userId = session?.user.id;

  useEffect(() => {
    let current = true;
    if (directory) return;
    void Promise.resolve(readAnnouncements()).then(result => {
      if (current) setNews(result?.data ?? null);
    }).catch(() => { if (current) setNews(null); });
    return () => { current = false; };
  }, [directory]);

  useEffect(() => {
    const client = supabase;
    if (!client || !userId) return;
    let current = true;
    const load = async () => {
      try {
        const response = await readGameVisits(userId);
        if (current) setVisits(response?.error ? null : response?.data);
      } catch {
        if (current) setVisits(null);
      }
    };
    void load();
    const restore = () => { setLaunching(null); void load(); };
    window.addEventListener('pageshow', restore);
    return () => { current = false; window.removeEventListener('pageshow', restore); };
  }, [userId]);

  async function launch(event: MouseEvent<HTMLAnchorElement>, destination: DestinationCard) {
    if (!session || !supabase || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (launching) return;
    setLaunching(destination.slug);
    setLaunchError('');
    try {
      const { data, error } = await supabase.rpc('launch_network_destination_v1', { p_slug: destination.slug });
      if (error || typeof data !== 'string') throw new Error('No game link was returned.');
      const target = new URL(data);
      if (target.protocol !== 'https:') throw new Error('The URL is not HTTPS.');
      window.location.assign(target);
    } catch {
      setLaunchError('The game could not be opened. Refresh and try again.');
      setLaunching(null);
      refreshCatalog();
    }
  }

  function openDestination(destination: DestinationCard, className = 'game-launch', text = 'Play') {
    if (destination.availability !== 'available' || !destination.launch_url) return null;
    return <a className={className} href={destination.launch_url} onClick={event => void launch(event, destination)}
      aria-label={`Enter ${destination.name}`}>
      {launching === destination.slug ? 'Opening…' : text} <ArrowUpRight size={15} aria-hidden="true" />
    </a>;
  }

  useEffect(() => {
    if (!announcementId || !news) return;
    const item = document.getElementById('network-news-' + announcementId);
    item?.focus({ preventScroll: true });
    item?.scrollIntoView({ block: 'center' });
  }, [announcementId, news]);

  const selected = destinationSlug ? destinations.find(game => matchesGame(game, destinationSlug)) : undefined;
  const recentGames = visits?.flatMap(visit => {
    const game = destinations.find(item => item.slug === visit.slug);
    return game ? [{ visit, game }] : [];
  });
  const continueGame = recentGames?.find(({ game }) => game.launch_url)?.game;
  const featured = destinations.find(game => game.featured) ?? destinations[0];
  const lineup = featured ? [featured, ...destinations.filter(game => game !== featured)] : [];

  function gameCard(game: DestinationCard, hero: boolean) {
    const name = <GameWordmark game={game} />;
    return <article key={game.slug} className="destination-card the-o-world life-surface"
      data-featured={hero} data-world={game.artwork_theme ?? ''} style={gamePalette(game)}>
      <div className="the-o-visual">
        <DestinationPoster destination={game} hero={hero} eager={hero} />
      </div>
      <LifeAtmosphere feature={hero} />
      <div className="destination-content">
        <span className="the-o-status" data-availability={game.availability}>{gameStatus(game)}</span>
        {!destinationSlug && <h2><a href={'/games/' + gameRouteKey(game)}>{name}</a></h2>}
        <p className="the-o-genre">{game.category}</p>
        <p className="the-o-description">{game.description}</p>
        <div className="the-o-actions">
          {openDestination(game, 'game-launch', game.release_stage === 'playtest' ? 'Join playtest' : 'Enter club')}
          {game.launch_url && game.website_network_sign_in && <small>NetwØrk sign-in</small>}
        </div>
      </div>
    </article>;
  }

  function catalogState() {
    if (loading) return <p className="hub-empty" role="status">Loading games…</p>;
    if (catalogError) return <div className="hub-empty"><p>{catalogError}</p>
      <button className="social-muted" onClick={refreshCatalog}>Try again</button></div>;
    return <p className="hub-empty">{destinationSlug ? 'That game is unavailable.' : 'No games are listed.'}</p>;
  }

  return (
    <div className="network-hub">
      {launchError && <p className="hub-alert" role="alert">{launchError}</p>}
      {directory ? (
        <section className="hub-directory the-o-library" aria-labelledby="directory-heading">
          {destinationSlug ? <header className="the-o-detail-heading">
            <a className="hub-link" href="/games">← Game Library</a>
            <h1 id="directory-heading">{selected ? <GameWordmark game={selected} /> : 'Game details'}</h1>
          </header> : directoryIntro}
          {destinationSlug ? selected ? gameCard(selected, true) : catalogState() : lineup.length
            ? <div className="the-o-lineup">{lineup.map(game => gameCard(game, game === featured))}</div>
            : catalogState()}
          {selected?.exchange_visible && <p><a className="hub-link" href={'/exchange/' + gameRouteKey(selected)}>Browse game cosmetics</a></p>}
        </section>
      ) : (
        <div className="hub-home">
          <HangoutHome news={news} onRegister={onRegister} />

          <section className="home-games" aria-labelledby="home-games-heading">
            <div className="home-section-heading">
              <h2 id="home-games-heading">The Ø<span>.</span></h2>
              <a className="hub-link" href="/games">View Game Library</a>
            </div>
            {continueGame && <div className="hub-resume">
              <span>Continue playing</span><strong>{continueGame.name}</strong>
              {openDestination(continueGame, 'hub-button solid', 'Resume')}
            </div>}
            {destinations.length ? <div className="hub-cards compact-cards">{destinations.map(game => <article className="destination-card" key={game.slug}>
              <div className="destination-cover"><DestinationPoster destination={game} /></div>
              <div className="destination-content">
                <h3>{game.name}</h3><p>{gameStatus(game)}</p>
                <a className="hub-link" href={'/games/' + gameRouteKey(game)}>Game details</a>
              </div>
            </article>)}</div> : catalogState()}
          </section>

          <div className="hub-activity">
            {session && <>
              <section className="hub-module">
                <div className="hub-identity">
                  <div className="hub-pass-avatar">
                    {profile?.avatar_url ? <img src={profile.avatar_url} alt="" /> : <UserRound aria-hidden="true" />}
                  </div>
                  <div>
                    <h2>{profile?.display_name ?? 'Player profile'}</h2>
                    {profile && <p>@{profile.username}</p>}
                  </div>
                </div>
                {profile
                  ? <p className="hub-player-id"><span>PLAYER ID</span> {profile.player_id}</p>
                  : <p>Player details are unavailable.</p>}
                <a className="hub-link" href="/settings/account">Manage account</a>
              </section>
              <section className="hub-module">
                <h2>Network activity</h2>
                {visits === undefined ? <p role="status">Loading activity…</p> : visits === null ? <p>Activity is unavailable.</p> : <>
                  <dl className="hub-stats">
                    <div><dt>Hub launches</dt><dd>{visits.reduce((total, visit) => total + visit.launch_count, 0)}</dd></div>
                    <div><dt>Games opened</dt><dd>{(recentGames?.length ?? 0)}</dd></div>
                  </dl>
                  <h3>Recently visited</h3>
                  {recentGames?.length ? <ul className="hub-list">{recentGames.slice(0, 4).map(({ game, visit }) =>
                    <li key={game.slug}>
                      <span>{game.name}<small>{new Date(visit.last_launched_at).toLocaleDateString()}</small></span>
                      {openDestination(game)}
                    </li>)}</ul> : <p>Games you open from the hub will appear here.</p>}
                </>}
                <a className="hub-link" href="/rep">REP</a>
              </section>
            </>}
            <section className="hub-module">
              <h2>Network announcements</h2>
              {news === undefined ? <p role="status">Loading announcements…</p> : !news ? <p>Announcements are unavailable.</p> :
                news.length ? <ul className="hub-news">{news.map(item => <li key={item.id} id={'network-news-' + item.id} tabIndex={-1}>
                  <time dateTime={item.published_at}>{new Date(item.published_at).toLocaleDateString()}</time>
                  <h3>{gameCopy(item.title, destinations)}</h3><p>{gameCopy(item.body, destinations)}</p>
                </li>)}</ul> : <p>No announcements yet.</p>}
            </section>
            {session && <section className="hub-module">
              <h2>Notifications</h2>
              <p>{unreadCount === null ? 'Unread count unavailable.' : `${unreadCount} unread ${unreadCount === 1 ? 'notification' : 'notifications'}`}</p>
              <a className="hub-link" href="/notifications"><Bell size={16} aria-hidden="true" /> Open inbox</a>
            </section>}
          </div>
        </div>
      )}
    </div>
  );
}

function GameWordmark({ game }: { game: DestinationCard }) {
  if (game.wordmark_url) return <img className="the-o-wordmark" src={game.wordmark_url} alt={game.name} />;
  const space = game.artwork_theme === 'horror' ? game.name.indexOf(' ') : -1;
  return space > 0 ? <>{game.name.slice(0, space)} <span>{game.name.slice(space + 1)}</span></> : <>{game.name}</>;
}
