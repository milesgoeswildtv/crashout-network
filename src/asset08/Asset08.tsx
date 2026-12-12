import { useEffect, useLayoutEffect, useState, type CSSProperties } from 'react';
import {
  Bell, House, LogIn, MessagesSquare, PanelLeftClose, PanelLeftOpen, Search, UserRound, Users,
} from 'lucide-react';
import App from '../App';
import { previewRooms, type AppPreview, type PreviewFrameProps, type PreviewRailProps } from '../AppPreview';
import { friendProfileIds, readAcceptedFriendships, readPlayerSummaries, type PlayerSummary } from '../friendships';
import { EconomyBalance, equippedAvatar, RepBadge } from '../NetworkEconomy';
import { supabase } from '../lib';
import './wordmark.css';
import './asset08.css';
import { MotionControls, MotionProvider, useMotion, useVfxTarget } from '../motion/Motion';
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
import fracture from './art/a5-glass-hairline-fracture.webp';
import toxicArc from './art/a1-arc-toxic.webp';
import dripEdge from './art/a2-drip-edge-02.webp';

const wordmarkLayers = [
  ['base', baseHousing], ['c', cUpperLeft], ['a', aCrossbar], ['t', tLowerSpike], ['e', eBottom],
  ['o', primaryO], ['ooze', contamination], ['spill', spill],
] as const;
const droplets = [['61.4%', '62%', '0s'], ['68%', '72%', '-3s'], ['53.7%', '86%', '-6s']] as const;

function Wordmark({ effects }: { effects: boolean }) {
  const target = useVfxTarget<HTMLDivElement>('wordmark');
  return <div ref={target} className="cn-wordmark" aria-hidden="true" data-state="residual" data-motion={effects ? 'on' : 'off'}>
    {wordmarkLayers.map(([layer, image]) => <img key={layer} data-vfx-part={layer === 'ooze' || layer === 'spill' ? 'reflection-' + layer : 'word-' + layer} className={'cn-layer cn-' + layer} src={image} alt="" draggable={false} />)}
    {droplets.map(([x, y, delay]) => <img key={x} data-vfx-part="drop" className="cn-drop" src={droplet} alt=""
      style={{ '--x': x, '--y': y, '--delay': delay } as CSSProperties} />)}
    <i data-vfx-part="led" /><ElectricalDetails />
  </div>;
}

const navigation = [
  { id: 'home', label: 'The hangout', icon: House },
  { id: 'players', label: 'People', icon: Users },
  { id: 'feed', label: 'Feed', icon: MessagesSquare },
  { id: 'destinations', label: 'The Ø' },
] as const;

function Frame({
  active, routeKey, room, profile, signedIn, staff, unreadCount, economy, leftCollapsed, toggleLeft, onSignIn, onSignOut, children,
}: PreviewFrameProps) {
  const { engine, settings } = useMotion()!;
  const avatar = equippedAvatar(economy) ?? profile?.avatar_url;
  const economyEnabled = economy.data?.enabled === true;
  const effects = settings.profile !== 'dead';
  const fixture = useVfxTarget<HTMLSpanElement>('fixture');
  const inbox = useVfxTarget<HTMLAnchorElement>('inbox');
  const arena = active === 'destinations';
  useLayoutEffect(() => { engine.setRoute(routeKey, arena ? 'arena' : 'network'); }, [engine, routeKey, arena]);
  const showMast = active === 'home' || arena;
  const rooms = [
    { href: '#home', title: previewRooms.network.title, description: previewRooms.network.description, selected: room === 'network' },
    { href: '#home/lounge', title: previewRooms.friends.title, description: previewRooms.friends.description, selected: room === 'friends' },
    { href: '#events', title: 'Side quests', description: 'Events and giveaways', selected: active === 'events' },
    { href: '#missions', title: economy.names.missions, description: '', selected: active === 'missions' },
    { href: '#challenges', title: 'Call Øuts', description: 'Settle it in The Ø', selected: active === 'challenges' },
  ];

  return <div className="a08" data-effects={effects ? 'on' : 'off'}>
    <Environment />
    <header className="a08-top">
      <a className="a08-brand" href="#home" aria-label="CRASHØUT NETWØRK home"><Wordmark effects={effects} /></a>
      <nav className="a08-mainnav" aria-label="Main navigation">
        {navigation.map(item => <a key={item.id} href={'#' + item.id} aria-label={item.label}
          aria-current={item.id === active ? 'page' : undefined} className={item.id === 'destinations' ? 'a08-nav-arena' : undefined}>
          {'icon' in item && item.icon ? <item.icon size={18} aria-hidden="true" /> : <b aria-hidden="true">Ø</b>}
          <span>{item.label}</span>
        </a>)}
      </nav>
      <div className="a08-top-actions">
        <EconomyBalance state={economy} />
        <RepBadge state={economy} compact />
        <a className="a08-icon" href="#players" aria-label="Find players" title="Find players"><Search size={18} /></a>
        <a ref={inbox} className="a08-icon a08-inbox" href="#notifications" aria-label="Notifications" title="Notifications">
          <Bell size={18} />{!!unreadCount && <span>{unreadCount > 99 ? '99+' : unreadCount}</span>}
        </a>
        {signedIn ? <a href="#account" className="a08-avatar a08-me" aria-label="Your account">
          {avatar ? <img src={avatar} alt="" referrerPolicy="no-referrer" /> : profile?.display_name.slice(0, 1) || <UserRound size={18} />}
        </a> : <button className="a08-icon a08-me" aria-label="Sign in" title="Sign in" onClick={onSignIn}><LogIn size={18} /></button>}
      </div>
    </header>

    <div className={showMast ? 'a08-shell' : 'a08-shell a08-utility'}>
      {showMast && <header className="a08-mast">
        <div><div className="a08-kicker">CRASHØUT NETWØRK</div>
          <h1>{arena ? 'The Ø' : 'The hangout'}<span>.</span></h1>
          <p>{arena ? 'The conversation ends here.' : 'The usual suspects. The usual bad decisions.'}</p>
        </div>
        <div className="a08-mast-right">
          <span className="a08-kicker">THE CALM<br />BEFORE THE Ø.</span>
          <span ref={fixture} className="vfx-fixture" aria-hidden="true">
            <span data-vfx-part="tube-halo" />
            <img className="a08-mast-tube" data-vfx-part="tube" src={violetTube} alt="" />
            <ElectricalDetails />
          </span>
        </div>
      </header>}

      <div className="a08-layout" data-left-collapsed={leftCollapsed} data-wide={active !== 'home'}>
        <aside className="a08-left" aria-label="Rooms and Network tools">
          <section className="a08-panel">
            <div className="a08-panel-head">
              <h2>Rooms</h2>
              <div className="a08-room-controls">
                <details className="a08-tools">
                  <summary aria-label="Network tools">Tools</summary>
                  <nav aria-label="Network tools">
                    <a href="#dashboard">Network dashboard</a>
                    <a href="#rankings">{economyEnabled ? economy.names.rep : 'Progression'}</a>
                    {economyEnabled && <>
                      <a href="#missions">{economy.names.missions}</a>
                      <a href="#stash">{economy.names.stash}</a>
                    </>}
                    <a href="#shop">{economyEnabled ? economy.names.market : 'Shop'}</a>
                    <a href="#account">Account</a>
                    {staff && <a href="#admin">Administration</a>}
                    {signedIn && <button onClick={onSignOut}>Sign out</button>}
                  </nav>
                </details>
                <button className="a08-icon a08-room-toggle" onClick={toggleLeft} aria-expanded={!leftCollapsed}
                  aria-controls="a08-room-links" aria-label={leftCollapsed ? 'Expand rooms' : 'Minimize rooms'}>
                  {leftCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
                </button>
              </div>
            </div>
            <nav className="a08-rooms" id="a08-room-links" aria-label="Rooms">
              {rooms.filter(room => economyEnabled || room.href !== '#missions').map(({ href, title, description, selected }) => <a href={href} key={href} className="a08-room-link"
                aria-label={title} title={title} aria-current={selected ? 'page' : undefined}>
                <span className="a08-room-mark" aria-hidden="true">{href === '#challenges' ? 'Ø' : '#'}</span>
                {href === '#missions' && !!economy.data?.unclaimed && <span aria-label="Unclaimed missions" className="economy-nav-count">{economy.data.unclaimed}</span>}
                <span className="a08-room-text"><strong>{title}</strong>{description && <small>{description}</small>}</span>
              </a>)}
            </nav>
          </section>
          <section className="a08-panel a08-side-note" aria-label="Welcome">
            <strong>Bad decisions.<br />Good company.</strong>
            <p>Make yourself at home.</p>
            <img src={fracture} className="a08-fx" alt="" loading="lazy" />
          </section>
        </aside>
        {children}
      </div>

      <footer className="a08-footer">
        <span>CRASHØUT NETWØRK <b>/</b> THE CALM BEFORE THE Ø.</span>
        <MotionControls />
      </footer>
    </div>
  </div>;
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
    <div className="a08-panel-head"><h2 id="a08-circle-title">Your circle</h2><a href="#players">All people</a></div>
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

function Rail({ active, userId, onSignIn, children }: PreviewRailProps) {
  const arena = useVfxTarget<HTMLElement>('arena');
  return <div className="a08-rail" hidden={active !== 'home'}>
    <Circle key={userId ?? 'guest'} userId={userId} onSignIn={onSignIn} />
    <section ref={arena} className="a08-panel a08-arena-tile" aria-labelledby="a08-arena-tile-title">
      <img className="a08-arc" src={toxicArc} alt="" />
      <span className="vfx-arena-energy" data-vfx-part="arena-energy" aria-hidden="true" /><ElectricalDetails />
      <img className="a08-drip a08-fx" src={dripEdge} alt="" />
      <h2 id="a08-arena-tile-title">The <span>Ø</span></h2>
      <p>Got beef? You know where to go.</p>
      <a className="a08-primary" href="#destinations">Enter The Ø</a>
    </section>
    {children}
  </div>;
}

function ArenaIntro() {
  const arena = useVfxTarget<HTMLElement>('arena');
  return <section ref={arena} className="a08-arena-banner" aria-label="Competitive access">
    <img className="a08-arc" src={toxicArc} alt="" />
      <span className="vfx-arena-energy" data-vfx-part="arena-energy" aria-hidden="true" /><ElectricalDetails />
    <p className="a08-kicker">Competitive access</p>
    <h3>THE Ø.</h3>
    <p>Talk is cheap. Take it outside, then bring the bragging rights back home.</p>
    <div className="a08-arena-links"><a href="#home">Back to the hangout</a><a href="#challenges">Call Øuts</a></div>
  </section>;
}

const appearance: AppPreview = { Frame, Rail, ArenaIntro };

export default function Asset08() {
  return <MotionProvider><App preview={appearance} /></MotionProvider>;
}
