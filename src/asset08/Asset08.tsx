import { LifeAtmosphere, SignatureO } from '../motion/Life';
import { BrandLanguageProvider } from '../brandLanguage';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import App from '../App';
import type { AppAppearance } from '../AppPreview';
import { routes } from '../navigation';
import { friendProfileIds, readAcceptedFriendships, readPlayerSummaries, type PlayerSummary } from '../friendships';
import { supabase } from '../lib';
import './wordmark.css';
import './asset08.css';
import { MotionProvider, useMotion, useVfxTarget } from '../motion/Motion';
import { ElectricalDetails, Environment } from '../motion/Environment';

import baseHousing from './art/dead-housing.webp';
import cUpperLeft from './art/c-upper-left.webp';
import aCrossbar from './art/a-crossbar.webp';
import tLowerSpike from './art/t-lower-spike.webp';
import eBottom from './art/e-bottom.webp';
import primaryO from './art/primary-o.webp';
import contamination from './art/contamination-wo.webp';
import spill from './art/green-spill.webp';
import droplet from './art/droplet.webp';
import violetTube from './art/a1-tube-violet.webp';
import toxicArc from './art/a1-arc-toxic.webp';
import dripEdge from './art/a2-drip-edge-02.webp';

const wordmarkLayers = [
  ['base', baseHousing], ['c', cUpperLeft], ['a', aCrossbar], ['t', tLowerSpike], ['e', eBottom],
  ['o', primaryO], ['ooze', contamination], ['spill', spill],
] as const;
const droplets = [['61.4%', '62%', '0s'], ['68%', '72%', '-3s'], ['53.7%', '86%', '-6s']] as const;

function Wordmark({ effects, arrival = false }: { effects: boolean; arrival?: boolean }) {
  const target = useVfxTarget<HTMLDivElement>('wordmark');
  return <div ref={target} className="cn-wordmark" aria-hidden="true" data-state={arrival ? 'live' : 'residual'} data-motion={effects ? 'on' : 'off'}>
    {wordmarkLayers.map(([layer, image]) => <img key={layer} data-vfx-part={layer === 'ooze' || layer === 'spill' ? 'reflection-' + layer : 'word-' + layer} className={'cn-layer cn-' + layer} src={image} alt="" draggable={false} />)}
    {droplets.map(([x, y, delay]) => <img key={x} data-vfx-part="drop" className="cn-drop" src={droplet} alt=""
      style={{ '--x': x, '--y': y, '--delay': delay } as CSSProperties} />)}
    {arrival && <span className="arrival-ooze">
      <i data-vfx-part="arrival-neck" />
      <img data-vfx-part="arrival-drop" src={droplet} alt="" />
    </span>}
    <i data-vfx-part="led" /><ElectricalDetails />
  </div>;
}

function Brand() {
  return <Wordmark effects={useMotion()?.settings.profile !== 'dead'} />;
}

function ArrivalBrand() {
  return <Wordmark effects={useMotion()?.settings.profile !== 'dead'} arrival />;
}

function HangoutFixture() {
  const fixture = useVfxTarget<HTMLSpanElement>('fixture');
  return <span ref={fixture} className="app-home-fixture vfx-fixture" aria-hidden="true">
    <span data-vfx-part="tube-halo" />
    <img className="a08-mast-tube" data-vfx-part="tube" src={violetTube} alt="" />
    <ElectricalDetails />
  </span>;
}

function Circle({ userId, onSignIn }: { userId?: string; onSignIn: () => void }) {
  const [result, setResult] = useState<{ userId: string; items?: PlayerSummary[] }>();
  useEffect(() => {
    const client = supabase;
    if (!client || !userId) return;
    let live = true;
    async function load() {
      if (!client || !userId) return;
      try {
        const { data, error } = await readAcceptedFriendships(client, userId);
        if (error) throw error;
        const ids = friendProfileIds(data ?? [], userId).slice(0, 5);
        const people = ids.length ? await readPlayerSummaries(client, ids) : { data: [], error: null };
        if (people.error) throw people.error;
        if (live) setResult({ userId, items: people.data ?? [] });
      } catch {
        if (live) setResult({ userId });
      }
    }
    void load();
    return () => { live = false; };
  }, [userId]);
  const own = result?.userId === userId ? result : undefined;
  return <section className="a08-panel a08-circle" aria-labelledby="a08-circle-title">
    <div className="a08-panel-head"><h2 id="a08-circle-title">Your circle</h2><a href={routes.players}>All people</a></div>
    {!userId ? <div className="a08-circle-empty">
      <p>Sign in to see your friends.</p><button className="a08-link" onClick={onSignIn}>Sign in</button>
    </div> : own?.items?.length ? <ul className="a08-people">
      {own.items.map(person => <li key={person.player_id}>
        <span className="a08-avatar" aria-hidden="true">{person.avatar_url
          ? <img src={person.avatar_url} alt="" loading="lazy" /> : person.display_name.slice(0, 1)}</span>
        <span><strong>{person.display_name}</strong><small>@{person.username}</small></span>
      </li>)}
    </ul> : <p className="a08-circle-empty">{own ? own.items ? 'No friends added yet.' : 'Friends could not be loaded.' : 'Loading friends…'}</p>}
  </section>;
}

function HangoutRail({ userId, onSignIn, children }: { userId?: string; onSignIn: () => void; children: ReactNode }) {
  const arena = useVfxTarget<HTMLElement>('arena');
  return <div className="a08-rail">
    <Circle key={userId ?? 'guest'} userId={userId} onSignIn={onSignIn} />
    <section ref={arena} className="a08-panel a08-arena-tile" aria-labelledby="a08-arena-tile-title">
      <img className="a08-arc" src={toxicArc} alt="" />
      <span className="vfx-arena-energy" data-vfx-part="arena-energy" aria-hidden="true" /><ElectricalDetails />
      <img className="a08-drip a08-fx" src={dripEdge} alt="" />
      <h2 id="a08-arena-tile-title">The <SignatureO /></h2>
      <p>Got beef? You know where to go.</p>
      <a className="a08-primary" href={routes.destinations}>Browse Games</a>
    </section>
    {children}
  </div>;
}

function ArenaIntro() {
  const arena = useVfxTarget<HTMLElement>('arena');
  return <header ref={arena} className="a08-arena-banner the-o-intro">
    <img className="a08-arc" src={toxicArc} alt="" />
    <span className="vfx-arena-energy" data-vfx-part="arena-energy" aria-hidden="true" /><ElectricalDetails />
    <LifeAtmosphere feature />
    <div>
      <p className="the-o-kicker">Game Library</p>
      <h1 id="directory-heading">THE <SignatureO /><span>.</span></h1>
    </div>
    <div className="a08-arena-links"><a href={routes.hangout}>The Hangout</a><a href={routes.challenges}>Call Øuts</a></div>
  </header>;
}

const appearance: AppAppearance = { Brand, ArrivalBrand, Backdrop: Environment, HangoutFixture, HangoutRail, ArenaIntro };

export default function Asset08() {
  return <MotionProvider><BrandLanguageProvider><App appearance={appearance} /></BrandLanguageProvider></MotionProvider>;
}
