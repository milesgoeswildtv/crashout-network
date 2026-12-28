import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, CalendarDays, Gamepad2, Medal, SlidersHorizontal, UserRound, Users } from 'lucide-react';
import { useBrandCopy } from './brandLanguage';
import { readAnnouncements, readGameVisits, type Announcement, type Profile, type Visit } from './NetworkHub';
import { economyRequest, format, styleColor, type EconomyState } from './NetworkEconomy';
import { CosmeticLayer } from './ProfilePresentation';
import { RepEmblem } from './RepExperience';
import { DestinationPoster } from './DestinationPoster';
import { experienceArt } from './experienceArt';
import { friendProfileIds, readAcceptedFriendships, readPlayerSummaries, type PlayerSummary } from './friendships';
import { eventKinds, eventTime, feedThread, useHangout, type Challenge, type NetworkEvent } from './hangout';
import { LifeAtmosphere } from './motion/Life';
import { useMotion } from './motion/Motion';
import { routes } from './navigation';
import { ObjectiveActivity } from './Objectives';
import { supabase } from './lib';
import { gameCopy, gameRouteKey, gameStatus, useDestinationCatalog, type DestinationCard } from './useListedGames';
import './personal-home.css';
import PlayerDegenPortrait from './degen/PlayerPortrait';

function HomeIdentity({ profile, economy }: { profile: Profile | null; economy: EconomyState }) {
  const welcome = useBrandCopy('login');
  const data = economy.data?.enabled ? economy.data : undefined;
  const rep = data?.rep;
  const equipped = (category: string) => data?.stash?.find(item => item.category === category &&
    item.equipped.includes('network') && !item.placeholder);
  const banner = equipped('banner');
  const theme = equipped('profile-theme');
  const border = equipped('profile-border');
  const frame = equipped('avatar-frame');
  const avatar = equipped('avatar')?.asset ?? profile?.avatar_url;
  const title = equipped('title');
  const accent = theme?.color ?? banner?.color ?? rep?.rank.color ?? '#c9df9d';

  return <header className="personal-hero life-surface" style={styleColor(accent)}>
    <img className="personal-hero-art" src={experienceArt.community} alt="" />
    {theme?.asset && <CosmeticLayer key={theme.asset} className="personal-theme" source={theme.asset} />}
    {banner?.asset && <CosmeticLayer key={banner.asset} className="personal-banner" source={banner.asset} />}
    {border?.asset && <CosmeticLayer key={border.asset} className="personal-border" source={border.asset} />}
    <LifeAtmosphere feature={!!(theme?.asset || banner?.asset)} />
    <div className="personal-identity">
      <div className="personal-avatar" aria-hidden="true">
        <span>{profile?.display_name.slice(0, 2) || <UserRound size={28} />}</span>
        {avatar && <CosmeticLayer key={avatar} className="personal-avatar-image" source={avatar} />}
        {frame?.asset && <CosmeticLayer key={frame.asset} className="personal-avatar-frame" source={frame.asset} />}
      </div>
      <div className="personal-name">
        <p>{welcome}</p>
        <h1>{profile?.display_name ?? 'Welcome home'}</h1>
        {profile && <span>@{profile.username}{title && <> <i aria-hidden="true">/</i> <strong>{title.name}</strong></>}</span>}
      </div>
    </div>
    <div className="personal-hero-footer">
      {rep && <a className="personal-rep" href={routes.rankings}>
        <RepEmblem level={rep.level} />
        <span><strong>REP {rep.level}</strong><small>{rep.rank.name} · {format(rep.xp)} XP</small>
          {rep.next !== null && <span className="rep-progress" role="progressbar" aria-label="XP toward the next REP level"
            aria-valuenow={rep.xp - rep.floor} aria-valuemin={0} aria-valuemax={rep.next - rep.floor}>
            <i style={{ width: ((rep.xp - rep.floor) / (rep.next - rep.floor) * 100) + '%' }} /></span>}
        </span>
      </a>}
      <a className="personal-customize personal-degen" href={routes.degen}>
        <PlayerDegenPortrait playerId={profile?.player_id} /> DEGEN Workshop
      </a>
      <a className="personal-customize" href={routes.account + '/customize'}><SlidersHorizontal size={17} aria-hidden="true" /> Customize profile</a>
    </div>
  </header>;
}

function SectionHeading({ id, title, href, action }: { id: string; title: string; href?: string; action?: string }) {
  return <div className="personal-section-heading"><h2 id={id}>{title}</h2>
    {href && <a href={href}>{action}<ArrowUpRight size={14} aria-hidden="true" /></a>}
  </div>;
}

function studioArt(headline: string, games: DestinationCard[]) {
  const current = gameCopy(headline, games).toLowerCase();
  return games.find(game => current.includes(game.name.toLowerCase()))?.cover_url ??
    (/collection|exchange/i.test(current) ? experienceArt.exchange : experienceArt.community);
}

function NewsReel() {
  const { games } = useDestinationCatalog();
  const [news, setNews] = useState<Announcement[] | null>();
  const [index, setIndex] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const motion = useMotion();
  useEffect(() => {
    let current = true;
    async function load() {
      try {
        const response = await readAnnouncements(8);
        if (current) setNews(response?.error ? null : response?.data ?? null);
      } catch {
        if (current) setNews(null);
      }
    }
    void load();
    return () => { current = false; };
  }, []);
  const select = (next: number) => {
    const carousel = strip.current;
    if (!carousel || !news?.[next]) return;
    carousel.scrollTo({ left: next * carousel.clientWidth,
      behavior: motion?.reduced || motion?.settings.profile === 'dead' || motion?.settings.switches.interface === false ? 'instant' : 'smooth' });
  };
  return <section className="personal-news" aria-labelledby="home-live-heading">
    <SectionHeading id="home-live-heading" title="NETWØRK LIVE" href={routes.dashboard} action="Studio news" />
    {news?.length ? <>
      <div className="personal-reel" ref={strip} onScroll={event => {
        setIndex(Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth));
      }}>
        {news.map((item, i) => <article className="personal-story life-surface" key={item.id} aria-hidden={i !== index}>
          <img src={studioArt(item.title, games)} alt="" loading={i === 0 ? 'eager' : 'lazy'} decoding="async" />
          {i === index && <LifeAtmosphere feature />}
          <div className="personal-story-copy">
            <time dateTime={item.published_at}>{new Date(item.published_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</time>
            <h3>{gameCopy(item.title, games)}</h3>
            <a href={'/hangout/news/' + item.id} tabIndex={i === index ? undefined : -1}>Read article <ArrowUpRight size={15} aria-hidden="true" /></a>
          </div>
        </article>)}
      </div>
      {news.length > 1 && <div className="personal-reel-controls" aria-label="News carousel controls">
        <span aria-live="polite">{index + 1} / {news.length}</span>
        <button type="button" onClick={() => select(index - 1)} disabled={!index} aria-label="Previous story"><ArrowLeft size={19} /></button>
        <button type="button" onClick={() => select(index + 1)} disabled={index >= news.length - 1} aria-label="Next story"><ArrowRight size={19} /></button>
      </div>}
    </> : <div className="personal-story personal-news-empty life-surface">
      <img src={experienceArt.community} alt="" /><LifeAtmosphere />
      <p>{news === undefined ? 'Loading studio news…' : news === null ? 'Studio news is unavailable.' : 'You’re caught up with the studio.'}</p>
    </div>}
  </section>;
}

function HomeEvents() {
  const { games } = useDestinationCatalog();
  const { upcoming, past, now, accepted, eventError } = useHangout();
  const events = [...upcoming?.slice(0, 3) ?? [], ...past?.slice(0, 2) ?? []];
  function eventCard(event: NetworkEvent) {
    const complete = Date.parse(event.ends_at) <= now;
    const live = !complete && Date.parse(event.starts_at) <= now;
    const recap = complete && event.recap_post_id;
    const direct = live && event.join_url;
    return <li key={event.id} className="personal-event">
      <img src={studioArt(event.title, games)} alt="" loading="lazy" />
      <div>
        <p className="personal-meta" data-live={live || undefined}>{live ? 'Live now' : complete ? 'Recently ended' : eventKinds[event.kind]}</p>
        <h3>{gameCopy(event.title, games)}</h3>
        <time dateTime={event.starts_at}>{eventTime(event)}</time>
        {accepted.has(event.id) && !complete && <small>On your calendar</small>}
      </div>
      <a href={recap ? feedThread(recap) : direct || routes.events + '/' + event.id}>
        {recap ? 'Read recap' : direct ? 'Join event' : 'Details'}<ArrowUpRight size={14} aria-hidden="true" />
      </a>
    </li>;
  }
  return <section className="personal-events" aria-labelledby="home-events-heading">
    <SectionHeading id="home-events-heading" title="WHAT’S HAPPENING." href={routes.events} action="Calendar" />
    {events.length ? <ul>{events.map(eventCard)}</ul> : <p className="personal-empty">{eventError || (!upcoming && !past ? 'Loading the calendar…' : 'Nothing scheduled just yet.')}</p>}
  </section>;
}

type HomeActivity = { id: string; name: string; label: string; href: string; date?: string };
type EarnedAchievement = { id: string; name: string; awarded_at: string | null };

function HomeDetails({ userId, economy, pending }: { userId: string; economy: EconomyState; pending: Challenge[] }) {
  const [visits, setVisits] = useState<Visit[]>();
  const [friends, setFriends] = useState<PlayerSummary[] | null>();
  const [awards, setAwards] = useState<EarnedAchievement[]>([]);
  const { games } = useDestinationCatalog();
  useEffect(() => {
    let current = true;
    async function loadFriends() {
      if (!supabase) return;
      try {
        const { data, error } = await readAcceptedFriendships(supabase, userId);
        if (error) throw error;
        const ids = friendProfileIds(data ?? [], userId).slice(0, 6);
        const people = ids.length ? await readPlayerSummaries(supabase, ids) : { data: [], error: null };
        if (people.error) throw people.error;
        if (current) setFriends(people.data ?? []);
      } catch {
        if (current) setFriends(null);
      }
    }
    void Promise.resolve(readGameVisits(userId)).then(result => {
      if (current) setVisits(result?.data ?? []);
    }).catch(() => { if (current) setVisits([]); });
    void loadFriends();
    void economyRequest<{ achievements: EarnedAchievement[] }>('get_network_progress')
      .then(data => { if (current) setAwards((data?.achievements ?? []).filter(award => award.awarded_at)); })
      .catch(() => { /* The other account activity remains available. */ });
    return () => { current = false; };
  }, [userId]);

  const recentGames = (visits ?? []).flatMap(visit => {
    const game = games.find(candidate => candidate.slug === visit.slug);
    return game ? [game] : [];
  });
  const picks = games;
  const data = economy.data;
  const earned: HomeActivity[] = [
    ...awards.map(award => ({
      id: award.id, name: award.name, label: 'Achievement earned', href: routes.street, date: award.awarded_at ?? undefined,
    })),
    ...(data?.stash ?? []).filter(item => !item.placeholder && item.acquired_at).map(item => ({
      id: item.id, name: item.name, label: 'Added to your collection', href: routes.stash, date: item.acquired_at ?? undefined,
    })),
  ];
  earned.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  const milestones = (data?.milestones ?? []).filter(item => item.level > 1 && (item.status === 'unlocked' || item.status === 'equipped'));
  const latestMilestone = milestones.reduce<typeof milestones[number] | undefined>((best, item) => !best || item.level > best.level ? item : best, undefined);
  const mission = data?.missions?.find(item => item.category !== 'street' && item.status === 'claimed');
  const activity = earned.slice(0, 3);
  if (latestMilestone) activity.push({ id: latestMilestone.id, name: 'Level ' + latestMilestone.level, label: 'REP milestone earned', href: routes.rankings });
  if (mission) activity.push({ id: mission.id ?? mission.name, name: mission.name, label: 'Objective reward claimed', href: routes.missions });

  return <>
    <section className="personal-games" aria-labelledby="home-games-heading">
      <SectionHeading id="home-games-heading" title="YOUR GAMES" href={routes.destinations} action="Game Library" />
      {picks.length ? <div className="personal-games-grid">{picks.map(game => <article key={game.slug} className="personal-game">
        <DestinationPoster destination={game} />
        <div><span>{recentGames.includes(game) && game.availability === 'available' ? 'Recently opened · ' + gameStatus(game) : gameStatus(game)}</span>
          <h3>{game.name}</h3>
          <a href={routes.destinations + '/' + encodeURIComponent(gameRouteKey(game))}>View game <ArrowUpRight size={14} aria-hidden="true" /></a>
        </div>
      </article>)}</div> : <p className="personal-empty">{visits ? 'Find a game in the Game Library.' : 'Loading your games…'}</p>}
    </section>
    <section className="personal-objectives" aria-labelledby="home-objectives-heading">
      <SectionHeading id="home-objectives-heading" title="SOMETHING TO DO." href={routes.missions} action="Objectives" />
      <ObjectiveActivity state={economy} fallback={<p className="personal-empty">You’re caught up with your objectives.</p>} />
    </section>
    <section className="personal-people" aria-labelledby="home-people-heading">
      <SectionHeading id="home-people-heading" title="YOUR PEOPLE." href={routes.players} action="People" />
      {pending.length > 0 && <a className="personal-invite" href={routes.challenges}>
        {pending.length === 1 ? pending[0].player_name + ' sent a game invitation' : pending.length + ' game invitations'} <ArrowUpRight size={15} />
      </a>}
      {friends?.length ? <ul className="personal-friends">{friends.map(person => <li key={person.player_id}>
        {person.avatar_url ? <img src={person.avatar_url} alt="" referrerPolicy="no-referrer" loading="lazy" />
          : <span aria-hidden="true">{person.display_name.slice(0, 1)}</span>}
        <strong>{person.display_name}</strong>
      </li>)}</ul> : <p className="personal-empty">{friends ? 'Add friends to see them here.' : friends === null ? 'Friends are unavailable.' : 'Loading friends…'}</p>}
    </section>
    <section className="personal-activity" aria-labelledby="home-activity-heading">
      <SectionHeading id="home-activity-heading" title="RECENT ACTIVITY" href={routes.street} action="Legacy" />
      {activity.length ? <ul>{activity.map(item => <li key={item.href + item.id}><a href={item.href}>
        <Medal size={19} aria-hidden="true" /><span><strong>{gameCopy(item.name, games)}</strong><small>{item.label}</small></span>
        {item.date && <time dateTime={item.date}>{new Date(item.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</time>}
      </a></li>)}</ul> : <p className="personal-empty">Your accomplishments and new cosmetics will appear here.</p>}
    </section>
  </>;
}

export default function PersonalHome({ userId, profile, economy, pending }: {
  userId: string; profile: Profile | null; economy: EconomyState; pending: Challenge[];
}) {
  const shortcuts: [string, ReactNode, string][] = [
    [routes.destinations, <Gamepad2 size={18} />, 'Game Library'],
    [routes.events, <CalendarDays size={17} />, 'Calendar'],
    [routes.hangout, <Users size={18} />, 'The Hangout'],
  ];
  return <div className="personal-home">
    <div className="personal-opening">
      <HomeIdentity profile={profile} economy={economy} />
      <nav className="personal-shortcuts" aria-label="Home shortcuts">
        {shortcuts.map(([href, icon, label]) => <a key={href} href={href}><span aria-hidden="true">{icon}</span>{label}</a>)}
      </nav>
    </div>
    <NewsReel />
    <HomeEvents />
    <HomeDetails userId={userId} economy={economy} pending={pending} />
  </div>;
}
