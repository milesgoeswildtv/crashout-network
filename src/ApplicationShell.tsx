import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Bell, ChevronDown, CircleUserRound, Gamepad2, LogIn, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Search, X } from 'lucide-react';
import type { AppAppearance } from './AppPreview';
import { availabilityLabels, type Profile } from './NetworkHub';
import { EconomyBalance, equippedAvatar, type EconomyState } from './NetworkEconomy';
import { navigation, routes, type Page, type Route } from './navigation';
import { useMotion, useVfxTarget } from './motion/Motion';
import type { MotionTier } from './motion/config';
import { useDestinationCatalog } from './useListedGames';
import './application-shell.css';

const routeTiers: Partial<Record<Page, MotionTier>> = {
  home: 'identity', hangout: 'content', shop: 'identity', destinations: 'identity', dashboard: 'identity',
  stash: 'content', missions: 'content', rankings: 'content', street: 'content', events: 'content',
  messages: 'content', feed: 'content', players: 'content', challenges: 'content',
};

const drawerQuery = '(max-width: 900px)';

function usePreference<T>(name: string, initial: T) {
  const key = 'crashout.navigation.' + name;
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key);
      const parsed: unknown = saved === null ? initial : JSON.parse(saved);
      return typeof parsed === typeof initial && parsed !== null && !Array.isArray(parsed) ? parsed as T : initial;
    } catch { return initial; }
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* The preference still applies in this tab. */ }
  }, [key, value]);
  return [value, setValue] as const;
}

type ShellProps = {
  route: Route;
  appearance: AppAppearance;
  profile: Profile | null;
  signedIn: boolean;
  staff: boolean;
  unreadCount: number | null;
  economy: EconomyState;
  onSignIn: () => void;
  onSignOut: () => void;
  children: ReactNode;
  rail: ReactNode;
  showRail: boolean;
};

const shortened = (value: number) => value > 99 ? '99+' : String(value);

function PlayerAvatar({ avatar, name }: { avatar?: string | null; name?: string }) {
  return <span className="app-avatar" aria-hidden="true">{avatar
    ? <img src={avatar} alt="" referrerPolicy="no-referrer" />
    : name?.trim().slice(0, 1).toUpperCase() || <CircleUserRound size={21} />}
  </span>;
}

export default function ApplicationShell({
  route, appearance, profile, signedIn, staff, unreadCount, economy, onSignIn, onSignOut, children, rail, showRail,
}: ShellProps) {
  const { games } = useDestinationCatalog();
  const { names, data } = economy;
  const motion = useMotion();
  const inbox = useVfxTarget<HTMLAnchorElement>('inbox');
  const avatar = equippedAvatar(economy) ?? profile?.avatar_url;
  const rep = data?.enabled ? data.rep : undefined;
  const unclaimedObjectives = data?.missions?.filter(mission => mission.category !== 'street' && mission.status === 'completed').length
    ?? data?.unclaimed;
  const [compact, setCompact] = usePreference('compact', false);
  const [closedGroups, setClosedGroups] = usePreference<Record<string, boolean>>('groups', {});
  const [mobile, setMobile] = useState(() => matchMedia(drawerQuery).matches);
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const header = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const main = useRef<HTMLElement>(null);
  const routePath = useRef(route.path);
  const drawer = mobile && open;
  const iconOnly = !mobile && compact;

  useEffect(() => {
    const query = matchMedia(drawerQuery);
    const sync = () => { setMobile(query.matches); if (!query.matches) setOpen(false); };
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  useLayoutEffect(() => {
    const sidebar = panel.current!;
    sidebar.inert = mobile && !drawer;
    if (!drawer) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    header.current!.inert = true;
    content.current!.inert = true;
    const closeButton = close.current;
    closeButton?.focus({ preventScroll: true });
    const focusFrame = document.activeElement !== closeButton ? requestAnimationFrame(() => {
      closeButton?.focus({ preventScroll: true });
    }) : undefined;
    return () => {
      if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previous;
      if (header.current) header.current.inert = false;
      if (content.current) content.current.inert = false;
    };
  }, [drawer, mobile]);

  useLayoutEffect(() => {
    const arena = route.page === 'destinations';
    const tier = route.detail === 'customize' ? 'identity' : routeTiers[route.page] ?? 'utility';
    motion?.engine.setRoute(route.path, arena ? 'arena' : 'network', tier);
    const contentNode = main.current;
    if (routePath.current === route.path) return;
    routePath.current = route.path;
    if (contentNode) contentNode.dataset.lifeRoute = contentNode.dataset.lifeRoute === '0' ? '1' : '0';
    setOpen(false);
    const frame = requestAnimationFrame(() => {
      if (!route.path.startsWith('/hangout/news/')) {
        window.scrollTo({ top: 0, behavior: 'instant' });
        main.current?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [route, motion?.engine]);

  function dismiss(restoreFocus = true) {
    setOpen(false);
    requestAnimationFrame(() => {
      if (restoreFocus) menu.current?.focus({ preventScroll: true });
      else main.current?.focus({ preventScroll: true });
    });
  }

  const labels: Partial<Record<Page, string>> = {
    missions: names.missions, stash: names.stash, shop: names.market, street: names.street,
  };
  const { Brand, Backdrop } = appearance;
  const effects = motion?.settings.profile !== 'dead';
  return <div className="a08 application-shell" data-compact={compact} data-effects={effects ? 'on' : 'off'}>
    <Backdrop />
    <header className="app-header" ref={header}>
      <a className="app-skip" href="#main-content">Skip to content</a>
      <button ref={menu} className="app-icon app-menu" type="button" aria-label="Open navigation"
        aria-expanded={drawer} aria-controls="global-sidebar" onClick={() => setOpen(true)}><Menu size={22} /></button>
      <a className="app-brand" href={routes.home} aria-label="CRASHØUT NETWØRK home"><Brand /></a>
      <div className="app-utilities">
        <EconomyBalance state={economy} />
        <a className="app-icon" href={routes.players} aria-label="Find players" title="Find players"><Search size={18} /></a>
        <a className="app-icon app-notifications" ref={inbox} href={routes.notifications} aria-label="Notifications" title="Notifications">
          <Bell size={18} />{!!unreadCount && <span aria-label="Unread notifications">{shortened(unreadCount)}</span>}
        </a>
        {signedIn ? <a className="app-icon" href={routes.account} aria-label="Your account" title="Your account">
          <PlayerAvatar avatar={avatar} name={profile?.display_name} />
        </a> : <button className="app-icon" type="button" onClick={onSignIn} aria-label="Sign in" title="Sign in"><LogIn size={19} /></button>}
      </div>
    </header>
    <div className="app-layout">
      <div className="app-scrim" aria-hidden="true" data-open={drawer} onClick={() => dismiss()} />
      <aside ref={panel} id="global-sidebar" className="app-sidebar" data-open={drawer}
        role={drawer ? 'dialog' : undefined} aria-modal={drawer || undefined} aria-label="NetwØrk navigation"
        onClick={event => {
          if (!drawer || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          if (event.target instanceof Element && event.target.closest('a[href]')) dismiss(false);
        }}
        onKeyDown={event => {
          if (!drawer) return;
          if (event.key === 'Escape') { event.preventDefault(); dismiss(); return; }
          if (event.key !== 'Tab') return;
          const stops = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)'))
            .filter(node => node.getClientRects().length > 0);
          if (event.shiftKey && event.target === stops[0]) { event.preventDefault(); stops.at(-1)?.focus(); }
          else if (!event.shiftKey && event.target === stops.at(-1)) { event.preventDefault(); stops[0]?.focus(); }
        }}>
        <div className="app-sidebar-head">
          <span className="app-sidebar-name">CRASHØUT NETWØRK</span>
          <button type="button" ref={close} className="app-icon app-drawer-close" onClick={() => dismiss()} aria-label="Close navigation"><X size={21} /></button>
          <button type="button" className="app-icon app-collapse" onClick={() => setCompact(value => !value)}
            aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'} title={compact ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-controls="primary-navigation" aria-expanded={!compact}>
            {compact ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
          </button>
        </div>
        <div className="app-sidebar-scroll">
          {signedIn ? <div className="app-member">
            <a href={routes.account} className="app-member-link" title={iconOnly ? 'Account settings' : undefined} aria-label="Member account">
              <PlayerAvatar avatar={avatar} name={profile?.display_name} />
              <span className="app-member-copy"><strong>{profile?.display_name || 'Member account'}</strong>
                {profile?.username && <small>@{profile.username}</small>}</span>
            </a>
            {rep && <a className="app-member-rep" href={routes.rankings}
              aria-label={names.rep + ' level ' + rep.level + ' · ' + rep.rank.name}
              title={iconOnly ? names.rep + ' ' + rep.level + ' · ' + rep.rank.name : undefined}>
              <span className="app-rep-level">{names.rep} {rep.level}</span><strong>{rep.rank.name}</strong>
              <progress aria-label="XP to next level" value={rep.next === null ? 1 : Math.max(0, rep.xp - rep.floor)}
                max={rep.next === null ? 1 : rep.next - rep.floor} />
            </a>}
          </div> : <button className="app-member app-guest" type="button" aria-label="Sign in to the NetwØrk"
            title={iconOnly ? 'Sign in to the NetwØrk' : undefined} onClick={() => { if (drawer) dismiss(); onSignIn(); }}>
            <span className="app-avatar"><CircleUserRound size={22} /></span><span className="app-member-copy"><strong>Sign in</strong><small>Access your NetwØrk account</small></span>
          </button>}
          <nav id="primary-navigation" aria-label="Main navigation">
            {navigation.map(group => {
              const closed = !iconOnly && closedGroups[group.id] === true;
              return <div className="app-nav-group" key={group.id}>
                <button type="button" className="app-nav-group-toggle" aria-expanded={!closed}
                  aria-controls={'app-nav-' + group.id}
                  onClick={() => setClosedGroups(previous => ({ ...previous, [group.id]: !previous[group.id] }))}>
                  {group.label}<ChevronDown size={14} aria-hidden="true" />
                </button>
                <div id={'app-nav-' + group.id} role="group" aria-label={group.label} hidden={closed}>
                  {group.links.filter(item => (item.page !== 'admin' || staff) && (data?.enabled || !['missions','stash'].includes(item.page))).map(item => {
                    const label = labels[item.page] ?? item.label;
                    const count = item.page === 'missions' ? unclaimedObjectives : item.page === 'notifications' ? unreadCount : null;
                    const selected = (route.page === item.page || route.page === 'dashboard' && item.page === 'hangout')
                      && (item.page !== 'destinations' || !route.detail);
                    return <a key={item.page} className="app-nav-link" href={routes[item.page]} aria-current={selected ? 'page' : undefined}
                      aria-label={label} title={iconOnly ? label : undefined} data-arena-link={item.page === 'destinations' ? true : undefined}>
                      <item.icon size={19} aria-hidden="true" /><span className="app-nav-label">{label}</span>
                      {!!count && <span className="app-nav-count" aria-label={item.page === 'missions' ? 'Unclaimed objectives' : 'Unread notifications'}>{shortened(count)}</span>}
                    </a>;
                  })}
                  {group.id === 'games' && games.map(game => <a className="app-nav-link app-game-link" key={game.slug}
                    href={routes.destinations + '/' + encodeURIComponent(game.slug)}
                    aria-current={route.page === 'destinations' && route.detail === game.slug ? 'page' : undefined}
                    aria-label={game.availability === 'available' ? game.name : game.name + ' · ' + availabilityLabels[game.availability]}
                    title={iconOnly ? game.name + ' · ' + availabilityLabels[game.availability] : undefined}>
                    <Gamepad2 size={17} aria-hidden="true" /><span className="app-nav-label">{game.name}
                      {game.availability !== 'available' && <small>{availabilityLabels[game.availability]}</small>}</span>
                  </a>)}
                </div>
              </div>;
            })}
          </nav>
          {signedIn && <button className="app-nav-link app-sign-out" title={iconOnly ? 'Sign out' : undefined}
            aria-label="Sign out" onClick={() => { if (drawer) dismiss(); onSignOut(); }}><LogOut size={19} /><span className="app-nav-label">Sign out</span></button>}
        </div>
      </aside>
      <div className="app-content" ref={content}>
        <div className="app-content-layout" data-social={showRail}>
          <main ref={main} className="app-main life-route" id="main-content" tabIndex={-1}>{children}</main>
          <div className="app-context" hidden={!showRail}>{rail}</div>
        </div>
      </div>
    </div>
  </div>;
}
