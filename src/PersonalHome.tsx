import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight } from 'lucide-react';
import { readAnnouncements, type Announcement, type Profile } from './NetworkHub';
import { experienceArt } from './experienceArt';
import { LifeAtmosphere } from './motion/Life';
import { useMotion } from './motion/Motion';
import { routes } from './navigation';
import { gameCopy, useDestinationCatalog, type DestinationCard } from './useListedGames';
import { HomeFigure } from './degen/ActiveFigure';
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
    <SectionHeading id="home-live-heading" title="NETWØRK LIVE" href={routes.news} action="Studio news" />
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
            <a href={routes.news + '/' + item.id} tabIndex={i === index ? undefined : -1}>Read article <ArrowUpRight size={15} aria-hidden="true" /></a>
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
    <section className="member-home-hero" aria-labelledby="member-handle">
      <div className="member-home-copy"><span className="eyebrow">Your DeØen</span>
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
        <a className="hub-button solid" href={routes.degen}>Customize DeØen <ArrowUpRight size={15} /></a>
      </div>
      <HomeFigure />
    </section>
    <NewsReel />
  </div>;
}
