import { useEffect, useState, type MouseEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { ArrowUpRight, Bell, Gamepad2, Newspaper, UserRound } from 'lucide-react';
import { supabase } from './lib';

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
  launch_mode: 'network' | 'standalone' | null;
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

const integrationLabels: Record<DestinationCard['integration_state'], string> = {
  ready: 'Identity adapter verified',
  adapter_required: 'Identity adapter pending',
  maintenance: 'Identity integration in maintenance',
  disabled: 'Identity integration disabled',
  unconfigured: 'Identity integration unconfigured',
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

  function openDestination(destination: DestinationCard) {
    if (!destination.launch_url) return null;
    return <a className="enter" href={destination.launch_url} onClick={event => void launch(event, destination)}
      aria-label={`Enter ${destination.name}`}>
      {launching === destination.slug ? 'Opening…' : 'Enter destination'} <ArrowUpRight size={16} aria-hidden="true" />
    </a>;
  }

  const destinations = hub?.destinations;
  const news = hub?.announcements;
  const shown = destinations?.filter(destination => filter === 'all' || destination.availability === filter);
  const refresh = () => setReload(value => value + 1);

  return <>
    {launchError && <p className="hub-alert" role="alert">{launchError}</p>}
    {directory ? <section className="hub-directory">
      <p className="eyebrow">CRASHØUT NETWORK</p>
      <div className="hub-section-title">
        <h1>Destinations<span>.</span></h1>
        <label>Availability <select value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="all">All destinations</option>
          {Object.entries(availabilityLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
      </div>
      {!hub ? <p role="status">Loading destinations…</p>
        : !shown ? <div className="hub-empty"><p>Destination status is unavailable.</p><button className="social-muted" onClick={refresh}>Try again</button></div>
          : !shown.length ? <p className="hub-empty">No destinations match this filter.</p>
            : <div className="hub-cards">{shown.map(destination => {
              const visit = visits?.find(item => item.slug === destination.slug);
              return <article className="destination-card" key={destination.slug}>
                <div className="destination-cover">
                  {destination.cover_url && <img src={destination.cover_url} alt="" loading="lazy" referrerPolicy="no-referrer" />}
                  <span>{destination.category}</span>
                </div>
                <div className="destination-content">
                  <span className="destination-status" data-available={destination.availability === 'available'}>{availabilityLabels[destination.availability]}</span>
                  <h2>{destination.name}</h2>
                  <p>{destination.description}</p>
                  <small>{destination.launch_mode === 'standalone' ? 'Network sign-in pending' : integrationLabels[destination.integration_state]}</small>
                  {visit && <small>{visit.launch_count} hub {visit.launch_count === 1 ? 'launch' : 'launches'}</small>}
                  <small>Game statistics unavailable</small>
                  {openDestination(destination)}
                </div>
              </article>;
            })}</div>}
    </section> : <>
      <section className="hub-hero">
        <div className="hub-hero-copy">
          <p className="eyebrow">THE CENTRAL HUB</p>
          <h1>{session ? <>Player<br />dashboard<span>.</span></> : <>CRASHØUT<br />Network<span>.</span></>}</h1>
          {!session && <p>Explore the arcade, card room, and independent games in the CRASHØUT network.</p>}
          <div className="hub-actions">
            <a className="primary" href="#destinations"><Gamepad2 size={17} /> Browse destinations</a>
            <a className="social-action" href="#feed"><Newspaper size={17} /> Open feed</a>
            {!session && <button className="social-action" onClick={onRegister}>Create account</button>}
          </div>
        </div>
        {session ? <article className="hub-pass">
          <div className="hub-pass-avatar">{profile?.avatar_url ? <img src={profile.avatar_url} alt="" /> : <UserRound aria-hidden="true" />}</div>
          <p className="eyebrow">PLAYER IDENTITY</p>
          <h2>{profile?.display_name ?? 'Player profile'}</h2>
          {profile ? <>
            <p>@{profile.username}</p>
            <p className="hub-player-id"><span>PLAYER ID</span> {profile.player_id}</p>
            {profile.created_at && <p>Joined {new Date(profile.created_at).toLocaleDateString()}</p>}
          </> : <p>Player details are unavailable.</p>}
          <a className="hub-link" href="#account">Manage account <ArrowUpRight size={15} /></a>
        </article> : <div className="hub-emblem" aria-hidden="true"><span>Ø</span></div>}
      </section>
      {session && <div className="hub-activity">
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
              return <li key={visit.slug}><span>{destination?.name ?? visit.slug}<small>{new Date(visit.last_launched_at).toLocaleDateString()}</small></span>
                {destination && openDestination(destination)}</li>;
            })}</ul> : <p>Destinations you open from the hub will appear here.</p>}
          </>}
        </section>
        <section className="hub-module">
          <h2>Notifications</h2>
          <p>{unreadCount === null ? 'Unread count unavailable.' : `${unreadCount} unread ${unreadCount === 1 ? 'notification' : 'notifications'}`}</p>
          <a className="hub-link" href="#notifications"><Bell size={16} /> Open inbox</a>
          <a className="hub-link" href="#rankings">Player progression <ArrowUpRight size={15} /></a>
        </section>
      </div>}
      <div className="hub-activity">
        <section className="hub-module">
          <h2>Available destinations</h2>
          {!hub ? <p role="status">Loading destinations…</p> : !destinations ? <p>Destination status is unavailable.</p> :
            destinations.some(destination => destination.availability === 'available')
              ? <ul className="hub-list">{destinations.filter(destination => destination.availability === 'available').map(destination =>
                <li key={destination.slug}><span>{destination.name}<small>{destination.category}</small></span>{openDestination(destination)}</li>)}</ul>
              : <p>No destinations are available right now.</p>}
        </section>
        <section className="hub-module">
          <h2>Network announcements</h2>
          {!hub ? <p role="status">Loading announcements…</p> : !news ? <p>Announcements are unavailable.</p> :
            news.length ? <ul className="hub-news">{news.map(item => <li key={item.id}>
              <time dateTime={item.published_at}>{new Date(item.published_at).toLocaleDateString()}</time>
              <h3>{item.title}</h3><p>{item.body}</p>
            </li>)}</ul> : <p>No announcements have been published.</p>}
        </section>
      </div>
    </>}
  </>;
}
