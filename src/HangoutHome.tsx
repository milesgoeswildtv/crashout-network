import { gameCopy, useDestinationCatalog } from './useListedGames';
import { useEffect, useState, type ReactNode } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clapperboard, Heart, Pause, Play, Trophy } from 'lucide-react';
import { headquartersArt } from './DestinationPoster';
import { eventKinds, eventTime, feedRequest, feedThread, useHangout, type Royalty } from './hangout';
import type { Announcement } from './NetworkHub';
import NetworkClip from './NetworkClip';
import { useMotion } from './motion/Motion';
import { LifeAtmosphere } from './motion/Life';

type Slide = { id: string; label: string; render: (onPlayback: (playing: boolean) => void) => ReactNode };

function Showcase({ id, title, slides, empty, editorial }: {
  id: string; title: string; slides: Slide[]; empty: ReactNode; editorial?: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [playing, setPlaying] = useState(false);
  const motion = useMotion();
  const [systemReduced, setSystemReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const reducedMotion = motion ? motion.reduced || motion.settings.profile === 'dead' : systemReduced;
  const activeIndex = index % (slides.length || 1);
  const slide = slides[activeIndex];

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setSystemReduced(query.matches);
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  useEffect(() => {
    if (paused || hovered || focused || playing || reducedMotion || slides.length < 2) return;
    const timeout = window.setInterval(() => {
      if (!document.hidden) setIndex(value => (value + 1) % slides.length);
    }, editorial ? 9000 : 13_000);
    return () => window.clearInterval(timeout);
  }, [editorial, focused, hovered, paused, playing, reducedMotion, slides.length]);

  function go(direction: number) {
    setPlaying(false);
    setIndex((activeIndex + direction + slides.length) % slides.length);
  }

  return <section className={'hangout-showcase ' + (editorial ? 'showcase-events life-surface' : 'showcase-royalty')}
    aria-labelledby={id} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
    }}>
    {editorial && <><img className="showcase-art" src={headquartersArt} alt="" fetchPriority="high" width="1600" height="900" /><LifeAtmosphere feature /></>}
    <header className="hangout-section-heading">
      <h2 id={id}>{title}</h2>
      {editorial ? <CalendarDays size={20} aria-hidden="true" /> : <Trophy size={20} aria-hidden="true" />}
    </header>
    <div className="showcase-content life-slide" key={slide?.id ?? 'empty'}>
      {slide ? <><p className="hangout-label">{slide.label}</p>{slide.render(setPlaying)}</> : empty}
    </div>
    {slides.length > 1 && <div className="showcase-controls" aria-label={title + ' slideshow controls'}>
      <button className="hangout-icon" aria-label={title + ' previous slide'} onClick={() => go(-1)}><ChevronLeft size={18} /></button>
      <span aria-label={`Slide ${activeIndex + 1} of ${slides.length}`}>{activeIndex + 1} / {slides.length}</span>
      <button className="hangout-icon" aria-label={title + ' next slide'} onClick={() => go(1)}><ChevronRight size={18} /></button>
      {!reducedMotion && <button className="hangout-icon" onClick={() => setPaused(value => !value)}
        aria-label={paused ? 'Resume ' + title + ' rotation' : 'Pause ' + title + ' rotation'}>
        {paused ? <Play size={15} /> : <Pause size={15} />}
      </button>}
    </div>}
  </section>;
}

export default function HangoutHome({ news, onRegister }: { news: Announcement[] | null | undefined; onRegister: () => void }) {
  const { games } = useDestinationCatalog();
  const { upcoming, signedIn, revision, now, feedRevision } = useHangout();
  const [royalty, setRoyalty] = useState<Royalty | null>();
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!signedIn) return;
    let current = true;
    void feedRequest<Royalty>('read_network_royalty_v1').then(data => {
      if (current) { setRoyalty(data); setError(false); }
    }).catch(() => { if (current) setError(true); });
    return () => { current = false; };
  }, [feedRevision, revision, signedIn]);

  const features: Slide[] = [];
  const announcement = news?.[0];
  if (announcement) features.push({
    id: announcement.id,
    label: 'Network news',
    render: () => <><h3>{gameCopy(announcement.title, games)}</h3><p className="showcase-excerpt">{gameCopy(announcement.body, games)}</p>
      <a className="hangout-action" href={'/hangout/news/' + announcement.id}>Read announcement</a></>,
  });
  for (const event of upcoming?.slice(0, 6) ?? []) {
    const live = Date.parse(event.starts_at) <= now;
    features.push({
      id: event.id, label: live ? 'Live now · ' + eventKinds[event.kind] : eventKinds[event.kind],
      render: () => <><h3>{event.title}</h3><p><time dateTime={event.starts_at}>{eventTime(event)}</time></p>
        <p className="showcase-excerpt">{event.description}</p>
        <a className="hangout-action" href={'/events/' + event.id}>View event</a></>,
    });
  }

  const highlights: Slide[] = [];
  if (signedIn && royalty?.clip?.clip_path) {
    const clip = royalty.clip;
    highlights.push({ id: clip.id, label: 'Today’s top clip', render: onPlayback => <>
      <NetworkClip path={clip.clip_path!} label={`Top clip by ${clip.author.name}`}
        onPlay={() => onPlayback(true)} onPause={() => onPlayback(false)} />
      <p className="showcase-excerpt clip-caption">{clip.body}</p>
      <a className="hub-link" href={feedThread(clip.id)}><Heart size={15} /> {clip.reaction_count} · @{clip.author.username}</a>
    </> });
  }
  if (signedIn && royalty?.post) {
    const post = royalty.post;
    highlights.push({ id: post.id, label: 'Today’s top post', render: () => <>
      <h3>{post.author.name}</h3><p className="showcase-excerpt">{post.body}</p>
      <a className="hub-link" href={feedThread(post.id)}><Heart size={15} /> {post.reaction_count} · View post</a>
    </> });
  }
  if (signedIn && royalty?.stat) {
    const stat = royalty.stat;
    highlights.push({ id: 'achievement', label: 'Leaderboard', render: () => <>
      <h3>{stat.player_name}</h3><p>{gameCopy(stat.game_name, games)} · {gameCopy(stat.achievement, games)} · {stat.progress.toLocaleString()}</p>
      <a className="hub-link" href="/rep">View REP</a>
    </> });
  }

  return <>
    <header className="hangout-home-title">
      <div><h1>CrashØut NetwØrk<span>.</span></h1><p>Meet up before you take it to The Ø.</p></div>
      {!signedIn && <button className="hub-signup hangout-action" onClick={onRegister}>Sign up</button>}
    </header>
    <div className="hangout-showcases">
      <Showcase id="whats-happening" title="What’s Happening" slides={features} editorial empty={<>
        <h3>What’s on tonight?</h3><p>{upcoming ? 'No events on the calendar yet.' : 'Check the calendar for upcoming events.'}</p>
        <a className="hangout-action" href="/events">Open calendar</a>
      </>} />
      <Showcase id="crashout-royalty" title="CrashØut Royalty" slides={highlights} empty={<>
        <Clapperboard className="showcase-empty-icon" size={36} strokeWidth={1.3} />
        <h3>Today’s top clip</h3>
        <p>{signedIn ? error ? 'Highlights are unavailable.' : 'The best moments from the Network land here.' : 'Sign in to see today’s clips and posts.'}</p>
        <a className="hangout-action" href="/feed">{signedIn ? 'Open feed' : 'Explore the feed'}</a>
      </>} />
    </div>
  </>;
}
