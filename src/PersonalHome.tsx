import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, X } from 'lucide-react';
import { readAnnouncements, type Announcement, type Profile } from './NetworkHub';
import { experienceArt } from './experienceArt';
import { LifeAtmosphere } from './motion/Life';
import { useMotion } from './motion/Motion';
import { routes } from './navigation';
import { gameCopy, useDestinationCatalog, type DestinationCard } from './useListedGames';
import { useActiveFigure } from './degen/ActiveFigure';
import { HomeScene } from './degen/HomeScene';
import { networkHome, type Look } from './deoen/services';
import './personal-home.css';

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

const tourStops = [
  { title: 'The Workshop', body: 'Pick your parts and hit Equip. The DeØen you build lives here on Home.', action: 'Visit the Workshop', href: routes.degen },
  { title: 'AFTERHØURS', body: 'Talk your shit, post a highlight, or watch someone else’s. Open a FØlded clip with a linked table to jump into the game.', action: 'Visit AFTERHØURS', href: routes.feed },
  { title: 'Game Library', body: 'Pick a game when you feel like playing. Home is here whenever you come back.', action: 'Browse games', href: routes.destinations },
];

function NewsReel() {
  const { games } = useDestinationCatalog();
  const [news, setNews] = useState<Announcement[]>([]);
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState(0);
  const [automatic, setAutomatic] = useState(true);
  const [inView, setInView] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const tourButton = useRef<HTMLButtonElement>(null);
  const motion = useMotion();
  const still = motion?.reduced || motion?.settings.profile === 'dead' || motion?.settings.switches.interface === false;
  useEffect(() => {
    let current = true;
    Promise.resolve(readAnnouncements(8)).then(result => {
      if (current && result?.data) setNews(result.data);
    }).catch(() => { /* The launch slides are always available. */ });
    return () => { current = false; };
  }, []);
  useEffect(() => {
    let intersecting = false;
    const sync = () => setInView(intersecting && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => { intersecting = entry.isIntersecting; sync(); }, { threshold: .35 });
    observer.observe(strip.current!);
    document.addEventListener('visibilitychange', sync);
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', sync); };
  }, []);
  useEffect(() => {
    if (still || !automatic || !inView || index !== 0) return;
    const timer = window.setTimeout(() => {
      const reel = strip.current;
      reel?.scrollTo({ left: reel.clientWidth, behavior: 'smooth' });
      setAutomatic(false);
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [still, automatic, inView, index]);
  const select = (next: number) => {
    const reel = strip.current;
    setAutomatic(false);
    reel?.scrollTo({ left: next * reel.clientWidth, behavior: still ? 'instant' : 'smooth' });
  };
  const stop = tourStops[step];
  const count = news.length + 2;
  return <section className="personal-news" aria-labelledby="home-live-heading"
    onFocusCapture={() => setAutomatic(false)} onPointerDown={() => setAutomatic(false)}>
    <SectionHeading id="home-live-heading" title="NETWØRK LIVE" href={routes.news} action="Studio news" />
    <div className="personal-reel" ref={strip} onScroll={event => {
      setIndex(Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth));
    }}>
      <article className="personal-story launch-poster" aria-hidden={index !== 0}>
        <div className="personal-story-copy"><span className="personal-meta">Launch broadcast</span>
          <h3>WELCOME FUCKERS.</h3><p>The doors are open. Make yourself at home.</p></div>
      </article>
      <article className="personal-story tour-poster" aria-hidden={index !== 1}>
        <img src={experienceArt.community} alt="" />
        <div className="personal-story-copy"><span className="personal-meta">Around the NetwØrk</span>
          <h3>Find your way around.</h3>
          <button ref={tourButton} tabIndex={index === 1 ? 0 : -1} onClick={() => {
            setStep(0); dialog.current?.showModal();
          }}>Take the tour <ArrowUpRight size={16} /></button>
        </div>
      </article>
      {news.map((item, i) => <article className="personal-story life-surface" key={item.id} aria-hidden={i + 2 !== index}>
        <img src={studioArt(item.title, games)} alt="" loading="lazy" decoding="async" />
        {i + 2 === index && <LifeAtmosphere feature />}
        <div className="personal-story-copy">
          <time dateTime={item.published_at}>{new Date(item.published_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</time>
          <h3>{gameCopy(item.title, games)}</h3>
          <a href={routes.news + '/' + item.id} tabIndex={i + 2 === index ? 0 : -1}>Read article <ArrowUpRight size={15} aria-hidden="true" /></a>
        </div>
      </article>)}
    </div>
    <div className="personal-reel-controls" aria-label="News carousel controls">
      <span>{index + 1} / {count}</span>
      <button onClick={() => select(index - 1)} disabled={!index} aria-label="Previous story"><ArrowLeft size={19} /></button>
      <button onClick={() => select(index + 1)} disabled={index >= count - 1} aria-label="Next story"><ArrowRight size={19} /></button>
    </div>
    <dialog className="network-tour" ref={dialog} aria-labelledby="tour-title" onClose={() => tourButton.current?.focus()}>
      <button className="tour-close" aria-label="Close tour" onClick={() => dialog.current?.close()}><X size={20} /></button>
      <div aria-live="polite"><span className="personal-meta">NetwØrk tour · {step + 1} / {tourStops.length}</span>
        <h2 id="tour-title">{stop.title}</h2><p>{stop.body}</p>
        <a href={stop.href}>{stop.action} <ArrowUpRight size={15} /></a></div>
      <div className="tour-controls"><button disabled={!step} onClick={() => setStep(step - 1)}>Back</button>
        {step < tourStops.length - 1 ? <button onClick={() => setStep(step + 1)}>Next <ArrowRight size={16} /></button>
          : <button onClick={() => dialog.current?.close()}>Finish tour</button>}</div>
    </dialog>
  </section>;
}

export function StudioNews({ id }: { id?: string }) {
  const { games } = useDestinationCatalog();
  const [items, setItems] = useState<Announcement[] | null>();
  useEffect(() => {
    let current = true;
    Promise.resolve(readAnnouncements(id ? 1 : 50, id)).then(result => {
      if (current) setItems(result?.data ?? null);
    }).catch(() => { if (current) setItems(null); });
    return () => { current = false; };
  }, [id]);
  const article = id ? items?.find(item => item.id === id) : undefined;
  return <section className="hub-module">
    {id && <a className="hub-link" href={routes.news}>All studio news</a>}
    <h1>{article ? gameCopy(article.title, games) : 'Studio news'}</h1>
    {items === undefined ? <p role="status">Loading studio news…</p> : !items ? <p>Studio news is unavailable.</p> :
      article ? <><time dateTime={article.published_at}>{new Date(article.published_at).toLocaleDateString()}</time>
        <p className="feed-body">{gameCopy(article.body, games)}</p></> :
      id ? <p>This article is unavailable.</p> : items.length ? <ul className="hub-news">{items.map(item =>
        <li key={item.id}><a href={routes.news + '/' + item.id}>{gameCopy(item.title, games)}</a></li>)}</ul> : <p>No announcements yet.</p>}
  </section>;
}

export default function PersonalHome({ profile }: { profile: Profile | null }) {
  const { account } = useActiveFigure();
  const equipped = account?.loadouts.some(row => row.active);
  const [look, setLook] = useState<Look>();
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    networkHome.readLook().then(value => { if (live) setLook(value); }).catch(() => {
      if (live) setError('Your status could not be loaded.');
    });
    return () => { live = false; };
  }, []);
  return <div className="personal-home">
    <HomeScene>
      <div className="member-home-copy"><span className="eyebrow">THE Ø</span>
        <h1 id="member-handle">{profile?.username}</h1>
        {editing && look ? <form onSubmit={async event => {
          event.preventDefault(); if (busy) return;
          setBusy(true); setError('');
          try { setLook(await networkHome.saveLook(look.finish, status)); setEditing(false); }
          catch { setError('Your status could not be saved. Try again.'); } finally { setBusy(false); }
        }}><label>Short status <input autoFocus maxLength={80} value={status} onChange={e => setStatus(e.target.value)} /></label>
          <button disabled={busy}>Save status</button><button type="button" disabled={busy} onClick={() => setEditing(false)}>Cancel</button>
        </form> : <><p>{look?.status || 'Hanging out.'}</p><button disabled={!look} onClick={() => { setStatus(look?.status ?? ''); setEditing(true); }}>Edit status</button></>}
        {error && <p role="alert">{error}</p>}
        {account && <a className="hub-button solid" href={routes.degen}>{equipped ? 'Customize DeØen' : 'Add your DeØen'} <ArrowUpRight size={15} /></a>}
      </div>
    </HomeScene>
    <NewsReel />
  </div>;
}
