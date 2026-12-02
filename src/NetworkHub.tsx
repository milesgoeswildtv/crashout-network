import { useEffect, useState, type MouseEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Bell, Gamepad2, Newspaper, Play, SlidersHorizontal, UserRound } from 'lucide-react';
import { supabase } from './lib';
import { DestinationPoster, headquartersArt, resetDepth, trackDepth } from './DestinationPoster';

export type DestinationCard = {
  slug: string;
  game_key: string | null;
  name: string;
  category: string;
  description: string;
  cover_url: string | null;
  availability: 'available' | 'coming_soon' | 'maintenance' | 'private' | 'disabled';
  integration_state: 'ready' | 'adapter_required' | 'maintenance' | 'disabled' | 'unconfigured';
  availability_override: 'automatic' | 'maintenance' | 'private' | 'disabled';
  launch_url: string | null;
  website_network_sign_in: boolean;
};

export type Announcement = { id: string; title: string; body: string; published_at: string };
export type Profile = { player_id: string; username: string; display_name: string; avatar_url: string | null; created_at?: string };
type Visit = { slug: string; launch_count: number; last_launched_at: string };
type HubData = { destinations: DestinationCard[] | null; announcements: Announcement[] | null };

export const availabilityLabels: Record<DestinationCard['availability'], string> = {
  available: 'Available',
  coming_soon: 'Coming soon',
  maintenance: 'Maintenance',
  private: 'Private',
  disabled: 'Disabled',
};

export function readDestinations() {
  return supabase?.from('network_destination_catalog_v1').select('*').order('sort_order').order('slug');
}

export function readAnnouncements(limit = 10) {
  return supabase?.from('network_announcements').select('id,title,body,published_at').order('published_at', { ascending: false }).limit(limit);
}

export default function NetworkHub({ directory, session, profile, unreadCount, onRegister }: {
  directory: boolean;
  session: Session | null;
  profile: Profile | null;
  unreadCount: number | null;
  onRegister: () => void;
}) {
  const [hub, setHub] = useState<HubData | null>(null);
  const [visits, setVisits] = useState<Visit[] | null>();
  const [filter, setFilter] = useState('all');
  const [launching, setLaunching] = useState<string | null>(null);
  const [launchError, setLaunchError] = useState('');
  const [reload, setReload] = useState(0);
  const userId = session?.user.id;

  useEffect(() => {
    let current = true;
    async function load() {
      const [catalog, news] = await Promise.allSettled([readDestinations(), readAnnouncements()]);
      if (!current) return;
      setHub({
        destinations: catalog.status === 'fulfilled' ? catalog.value?.data ?? null : null,
        announcements: news.status === 'fulfilled' ? news.value?.data ?? null : null,
      });
    }
    void load();
    return () => { current = false; };
  }, [userId, reload]);

  useEffect(() => {
    const client = supabase;
    if (!client || !userId) return;
    let current = true;
    const load = async () => {
      try {
        const { data, error } = await client.from('network_destination_visits')
          .select('slug,launch_count,last_launched_at').eq('user_id', userId)
          .order('last_launched_at', { ascending: false });
        if (current) setVisits(error ? null : data);
      } catch {
        if (current) setVisits(null);
      }
    };
    void load();
    const restore = () => { setLaunching(null); void load(); };
    window.addEventListener('pageshow', restore);
    return () => { current = false; window.removeEventListener('pageshow', restore); };
  }, [userId, reload]);

  async function launch(event: MouseEvent<HTMLAnchorElement>, destination: DestinationCard) {
    if (!session || !supabase || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (launching) return;
    setLaunching(destination.slug);
    setLaunchError('');
    try {
      const { data, error } = await supabase.rpc('launch_network_destination_v1', { p_slug: destination.slug });
      if (error || typeof data !== 'string') throw new Error('No destination URL was returned.');
      const target = new URL(data);
      if (target.protocol !== 'https:') throw new Error('The URL is not HTTPS.');
      window.location.assign(target);
    } catch {
      setLaunchError('The destination could not be opened. Refresh its status and try again.');
      setLaunching(null);
      setReload(value => value + 1);
    }
  }

  function openDestination(destination: DestinationCard, className = 'game-launch', text = 'Play') {
    if (!destination.launch_url) return null;
    return <a className={className} href={destination.launch_url} onClick={event => void launch(event, destination)}
      aria-label={`Enter ${destination.name}`}>
      {launching === destination.slug ? 'Opening…' : text}
    </a>;
  }

  const destinations = hub?.destinations;
  const news = hub?.announcements;
  const shown = destinations?.filter(destination => filter === 'all' || destination.availability === filter);
  const continueGame = visits?.map(visit => destinations?.find(game => game.slug === visit.slug && game.launch_url)).find(Boolean);
  const featuredGame = destinations?.find(game => game.slug === 'killer-among-us' && game.launch_url);
  const refresh = () => setReload(value => value + 1);

  function games(cards: DestinationCard[] | null | undefined, compact: boolean) {
    if (!hub) return <p className="hub-empty" role="status">Loading games…</p>;
    if (!cards) return <div className="hub-empty"><p>Game availability could not be loaded.</p><button className="social-muted" onClick={refresh}>Try again</button></div>;
    if (!cards.length) return <p className="hub-empty">No games match this filter.</p>;

    return <div className={compact ? 'hub-cards compact-cards' : 'hub-cards'}>{cards.map(destination => {
      const available = destination.availability === 'available';
      const playtest = destination.slug === 'killer-among-us';
      const visit = visits?.find(item => item.slug === destination.slug);
      return (
        <article className="destination-card" key={destination.slug} onPointerMove={trackDepth} onPointerLeave={resetDepth}>
          <div className="destination-cover">
            <DestinationPoster destination={destination} eager={compact} />
            <span className="destination-status" data-available={available}>
              {available && playtest ? 'Playtest' : availabilityLabels[destination.availability]}
            </span>
          </div>
          <div className="destination-content">
            <p className="destination-category">{destination.category}</p>
            {compact ? <h3>{destination.name}</h3> : <h2>{destination.name}</h2>}
            {!compact && <>
              <p className="destination-description">{destination.description}</p>
              {destination.launch_url && <small>{destination.website_network_sign_in
                ? 'Sign in with CrashØut Network' : 'Network sign-in pending'}</small>}
              {visit && <small>{visit.launch_count} hub {visit.launch_count === 1 ? 'launch' : 'launches'}</small>}
            </>}
            {openDestination(destination, 'game-launch', playtest ? 'Join playtest' : 'Play')}
          </div>
        </article>
      );
    })}</div>;
  }

  return (
    <div className="network-hub">
      {launchError && <p className="hub-alert" role="alert">{launchError}</p>}
      {directory ? (
        <section className="hub-directory" aria-labelledby="directory-heading">
          <div className="hub-section-title">
            <h1 id="directory-heading">Destinations<span>.</span></h1>
            <label className="directory-filter">
              <span><SlidersHorizontal size={15} aria-hidden="true" /> Availability</span>
              <select value={filter} onChange={event => setFilter(event.target.value)}>
                <option value="all">All destinations</option>
                {Object.entries(availabilityLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
          </div>
          {games(shown, false)}
        </section>
      ) : (
        <div className="hub-home">
          <section className="hub-hero" onPointerMove={trackDepth} onPointerLeave={resetDepth}>
            <div className="hero-art" aria-hidden="true">
              <img src={headquartersArt} alt="" fetchPriority="high" width="1600" height="900" />
            </div>
            <div className="hero-ink" aria-hidden="true" />
            <div className="hero-frame" aria-hidden="true" />
            <div className="hub-hero-copy">
              <h1>{session ? <>Player<br />dashboard<span>.</span></> : <>CRASHØUT<br />Network<span>.</span></>}</h1>
              {continueGame ? (
                <div className="hub-resume">
                  <span>Continue playing</span>
                  <strong>{continueGame.name}</strong>
                  {openDestination(continueGame, 'hub-button solid', 'Resume')}
                </div>
              ) : <p>Find a game, meet other players, and see what’s happening across the Network.</p>}
              <div className="hub-actions">
                <a className={continueGame ? 'hub-button' : 'hub-button solid'} href="#destinations">
                  <Gamepad2 size={18} aria-hidden="true" /> Browse games
                </a>
                <a className="hub-button" href="#feed"><Newspaper size={17} aria-hidden="true" /> Open feed</a>
                {!session && <button className="hub-signup" onClick={onRegister}>Sign up</button>}
              </div>
            </div>
            {featuredGame && (
              <div className="hero-feature">
                <div><span>Featured playtest</span><h2>{featuredGame.name}</h2></div>
                <Play size={19} aria-hidden="true" />
                {openDestination(featuredGame, 'hero-feature-link', 'Join playtest')}
              </div>
            )}
          </section>

          <section className="home-games" aria-labelledby="home-games-heading">
            <div className="home-section-heading">
              <h2 id="home-games-heading">The games<span>.</span></h2>
              <a className="hub-link" href="#destinations">View directory</a>
            </div>
            {games(destinations?.filter(game => game.availability === 'available'), true)}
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
                <a className="hub-link" href="#account">Manage account</a>
              </section>
              <section className="hub-module">
                <h2>Network activity</h2>
                {visits === undefined ? <p role="status">Loading activity…</p> : visits === null ? <p>Activity is unavailable.</p> : <>
                  <dl className="hub-stats">
                    <div><dt>Hub launches</dt><dd>{visits.reduce((total, visit) => total + visit.launch_count, 0)}</dd></div>
                    <div><dt>Destinations visited</dt><dd>{visits.length}</dd></div>
                  </dl>
                  <h3>Recently visited</h3>
                  {visits.length ? <ul className="hub-list">{visits.slice(0, 4).map(visit => {
                    const destination = destinations?.find(item => item.slug === visit.slug);
                    return <li key={visit.slug}>
                      <span>{destination?.name ?? visit.slug}<small>{new Date(visit.last_launched_at).toLocaleDateString()}</small></span>
                      {destination && openDestination(destination)}
                    </li>;
                  })}</ul> : <p>Games you open from the hub will appear here.</p>}
                </>}
                <a className="hub-link" href="#rankings">Player progression</a>
              </section>
            </>}
            <section className="hub-module">
              <h2>Network announcements</h2>
              {!hub ? <p role="status">Loading announcements…</p> : !news ? <p>Announcements are unavailable.</p> :
                news.length ? <ul className="hub-news">{news.map(item => <li key={item.id}>
                  <time dateTime={item.published_at}>{new Date(item.published_at).toLocaleDateString()}</time>
                  <h3>{item.title}</h3><p>{item.body}</p>
                </li>)}</ul> : <p>No announcements yet.</p>}
            </section>
            {session && <section className="hub-module">
              <h2>Notifications</h2>
              <p>{unreadCount === null ? 'Unread count unavailable.' : `${unreadCount} unread ${unreadCount === 1 ? 'notification' : 'notifications'}`}</p>
              <a className="hub-link" href="#notifications"><Bell size={16} aria-hidden="true" /> Open inbox</a>
            </section>}
          </div>
        </div>
      )}
    </div>
  );
}
