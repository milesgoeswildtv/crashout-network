import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowUpRight,
  Gamepad2,
  Users,
  Trophy,
  Store,
  Shield,
  Menu,
  X,
  Radio,
  ChevronRight,
  LogOut,
  UserRound,
  Bell,
  Settings,
  LayoutDashboard,
  Newspaper,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightOpen,
  CalendarDays,
  Swords,
} from 'lucide-react';
import { supabase, telegramAuthEnabled } from './lib';
import SocialPanel from './SocialPanel';
import FeedPanel from './FeedPanel';
import AccountPanel from './AccountPanel';
import AdminPanel from './AdminPanel';
import ShopPanel from './ShopPanel';
import ProgressPanel from './ProgressPanel';
import NetworkHub, { type Profile } from './NetworkHub';
import HangoutProvider from './HangoutProvider';
import HangoutSide from './HangoutSide';
import NetworkEvents from './NetworkEvents';
import NetworkChallenges, { ChallengeCard, useChallenges } from './NetworkChallenges';
import type { Session } from '@supabase/supabase-js';
import type { AppPreview, PreviewRoom } from './AppPreview';
import { useMotion } from './motion/Motion';
import { CosmeticMarket, EconomyBalance, RapSheet, RepBadge, RepRoadmap, useNetworkEconomy } from './NetworkEconomy';

const nav = [
  { id: 'home', label: 'Home', icon: LayoutDashboard },
  { id: 'destinations', label: 'The Ø', icon: Gamepad2 },
  { id: 'feed', label: 'Feed', icon: Newspaper },
  { id: 'events', label: 'Events', icon: CalendarDays },
  { id: 'challenges', label: 'Challenges', icon: Swords },
  { id: 'missions', label: 'THE RAP SHEET', icon: Trophy },
  { id: 'stash', label: 'THE STASH', icon: Store },
  { id: 'players', label: 'Players', icon: Users },
  { id: 'rankings', label: 'Progression', icon: Trophy },
  { id: 'shop', label: 'Shop', icon: Store },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'account', label: 'Account', icon: Settings },
  { id: 'admin', label: 'Admin', icon: Shield },
] as const;

const mobileNav = [
  { id: 'home', label: 'Home', icon: LayoutDashboard },
  { id: 'destinations', label: 'Games', icon: Gamepad2 },
  { id: 'feed', label: 'Feed', icon: Newspaper },
  { id: 'account', label: 'Profile', icon: UserRound },
] as const;

function currentPage(hash: string) {
  const page = hash.slice(1).split('/')[0];
  return nav.find((item) => item.id === page)?.id ?? 'home';
}

type AuthMode = 'signin' | 'signup';
type AppRole = 'player' | 'moderator' | 'admin' | 'superadmin';

function usePanelPreference(name: string) {
  const key = 'crashout.panel.' + name;
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(key) === 'collapsed'; } catch { return false; }
  });
  function toggle() {
    setCollapsed(!collapsed);
    try { localStorage.setItem(key, collapsed ? 'open' : 'collapsed'); } catch { /* private browsing */ }
  }
  return [collapsed, toggle] as const;
}

export default function App({ preview }: { preview?: AppPreview }) {
  const motion = useMotion()?.engine;
  const [hash, setHash] = useState(() => window.location.hash);
  const active = preview && (hash === '#dashboard' || hash.startsWith('#home/news/'))
    ? 'dashboard' : currentPage(hash);
  const room: PreviewRoom | null = preview && active === 'home'
    ? hash === '#home/lounge' ? 'friends' : 'network' : null;
  const postId = hash.match(/^#feed\/post\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i)?.[1] ?? null;
  const eventId = hash.match(/^#events\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i)?.[1] ?? null;
  const challengeTarget = hash.match(/^#challenges\/player\/([a-z0-9]{6})$/i)?.[1] ?? '';
  const [menu, setMenu] = useState(false);
  const [leftCollapsed, toggleLeft] = usePanelPreference(preview ? 'asset08.left' : 'left');
  const [rightCollapsed, toggleRight] = usePanelPreference(preview ? 'asset08.right' : 'right');
  const [mobileHangout, setMobileHangout] = useState(false);
  const mobileHangoutButton = useRef<HTMLButtonElement>(null);
  function closeMobileHangout() {
    setMobileHangout(false);
    mobileHangoutButton.current?.focus();
  }

  useEffect(() => {
    if (!mobileHangout) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) closeMobileHangout();
    };
    const wide = window.matchMedia('(min-width: 1100px)');
    const closeOnWiden = () => { if (wide.matches) setMobileHangout(false); };
    window.addEventListener('keydown', closeOnEscape);
    wide.addEventListener('change', closeOnWiden);
    return () => {
      window.removeEventListener('keydown', closeOnEscape);
      wide.removeEventListener('change', closeOnWiden);
    };
  }, [mobileHangout]);
  const [notice, setNotice] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [identity, setIdentity] = useState<{ userId: string; profile: Profile | null; role: AppRole }>();
  const [unreadCount, setUnreadCount] = useState<number | null>(null);
  const unreadSnapshot = useRef<{ userId: string; since: string | null; ids: Set<string> }>();
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const userId = session?.user.id;
  const economy = useNetworkEconomy(userId);
  const economyEnabled = economy.data?.enabled === true;
  const ownIdentity = identity?.userId === userId ? identity : undefined;
  const profile = ownIdentity?.profile ?? null;
  const role = ownIdentity?.role ?? 'player';
  const staff = role !== 'player';

  useEffect(() => {
    const onNavigate = () => {
      setHash(window.location.hash);
      setMenu(false);
      setMobileHangout(false);
      if (!window.location.hash.startsWith('#home/news/')) window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onNavigate);
    return () => window.removeEventListener('hashchange', onNavigate);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (authOpen && dialog && !dialog.open) dialog.showModal();
    if (!authOpen && dialog?.open) dialog.close();
  }, [authOpen]);

  useEffect(() => {
    if (!supabase) return;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client || !userId) {
      setIdentity(undefined);
      setUnreadCount(null);
      unreadSnapshot.current = undefined;
      return;
    }
    let current = true;
    let revision = 0;
    const refreshUnread = async () => {
      const request = ++revision;
      const { data, count, error } = await client
        .from('notifications')
        .select('id,title,created_at', { count: 'exact' })
        .is('read_at', null)
        .order('created_at', { ascending: false })
        .limit(8);
      if (!current || request !== revision) return;
      setUnreadCount(error ? null : count);
      if (!data || error) return;
      const previous = unreadSnapshot.current;
      const sameUser = previous?.userId === userId;
      const watermark = sameUser ? previous.since : null;
      const latest = data[0]?.created_at ?? watermark;
      if (sameUser) {
        const recent = data.find(row => (!watermark || row.created_at >= watermark) && !previous.ids.has(row.id));
        if (recent) motion?.notify(recent.id, recent.title);
      }
      const since = watermark && latest && watermark > latest ? watermark : latest;
      unreadSnapshot.current = { userId, since, ids: new Set(data.map(row => row.id)) };
    };
    void refreshUnread();
    const channel = client
      .channel('crashout-unread-' + userId)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: 'user_id=eq.' + userId,
        },
        payload => {
          if (current && payload.eventType === 'INSERT' && payload.new.user_id === userId) {
            const { title, id } = payload.new;
            if (typeof id === 'string' && typeof title === 'string') motion?.notify(id, title);
          }
          void refreshUnread();
        },
      )
      .subscribe();
    window.addEventListener('focus', refreshUnread);
    void Promise.all([
      client
        .from('profiles')
        .select('player_id,username,display_name,avatar_url,created_at')
        .eq('id', userId)
        .maybeSingle(),
      client.from('user_roles').select('role').eq('user_id', userId).maybeSingle(),
    ]).then(([player, permissions]) => {
      if (!current) return;
      setIdentity({ userId, profile: player.data, role: (permissions.data?.role ?? 'player') as AppRole });
      if (player.error || permissions.error) setNotice('Some account details could not be loaded.');
    });
    return () => {
      current = false;
      window.removeEventListener('focus', refreshUnread);
      void client.removeChannel(channel);
    };
  }, [userId, active, motion]);
  function openAuth(mode: AuthMode) {
    setAuthMode(mode);
    setAuthError('');
    setAuthOpen(true);
  }
  function getOAuthReturnPath() {
    if (new URLSearchParams(window.location.search).get('oauth') !== 'signin') return null;
    const value = sessionStorage.getItem('crashout.oauth.return');
    return value && value.startsWith('/oauth/consent?authorization_id=') ? value : null;
  }
  useEffect(() => {
    const returnPath = getOAuthReturnPath();
    if (!returnPath) return;
    if (!supabase) {
      openAuth('signin');
      return;
    }
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (data.session) window.location.replace(returnPath);
        else openAuth('signin');
      })
      .catch(() => openAuth('signin'));
  }, []);
  async function continueWithProvider(provider: 'discord' | 'custom:telegram') {
    if (!supabase) {
      setAuthError('Authentication is temporarily unavailable.');
      return;
    }
    setBusy(true);
    setAuthError('');
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: window.location.origin + (getOAuthReturnPath() || '/') },
      });
      if (error) throw error;
    } catch (cause) {
      setAuthError(cause instanceof Error ? cause.message : 'Sign-in could not start.');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) setNotice(error.message);
    else {
      setIdentity(undefined);
      setNotice('Signed out. See you after dark.');
    }
  }
  const route = (
    <>
    {room ? (
      <FeedPanel key={room + ':' + (userId ?? 'guest')} signedIn={!!session} profile={profile}
        postId={null} room={room} onSignIn={() => openAuth('signin')} onRegister={() => openAuth('signup')} />
    ) : active === 'home' || active === 'destinations' || active === 'dashboard' ? (
      <NetworkHub
        key={userId ?? 'guest'}
        directory={active === 'destinations'}
        directoryIntro={preview && active === 'destinations' ? <preview.ArenaIntro /> : undefined}
        session={session}
        profile={profile}
        unreadCount={unreadCount}
        announcementId={hash.startsWith('#home/news/') ? hash.slice('#home/news/'.length) : null}
        onRegister={() => openAuth('signup')}
      />
    ) : active === 'events' ? (
      <NetworkEvents key={(eventId ?? 'calendar') + (userId ?? 'guest')} id={eventId} />
    ) : active === 'missions' ? (
      <RapSheet key={userId ?? 'guest'} state={economy} signedIn={!!session} onSignIn={() => openAuth('signin')} />
    ) : active === 'stash' ? (
      <CosmeticMarket key={userId ?? 'guest'} mode="stash" state={economy} signedIn={!!session} onSignIn={() => openAuth('signin')} />
    ) : active === 'challenges' ? null : active === 'feed' ? (
      <FeedPanel key={userId ?? 'guest'} signedIn={!!session} profile={profile}
        postId={postId} onSignIn={() => openAuth('signin')} />
    ) : active === 'players' || active === 'notifications' ? (
      <SocialPanel
        key={userId ?? 'guest'}
        session={session}
        mode={active === 'players' ? 'PLAYERS' : 'NOTIFICATIONS'}
      />
    ) : active === 'account' ? (
      <><RepBadge state={economy} /><AccountPanel
        key={userId ?? 'guest'}
        session={session}
        profile={profile}
        onProfileUpdated={(next) =>
          setIdentity(
            (previous) =>
              previous && { ...previous, profile: { ...next, created_at: previous.profile?.created_at } },
          )
        }
      /></>
    ) : active === 'shop' ? (
      <>
        {economyEnabled &&
          <CosmeticMarket key={hash + (userId ?? 'guest')} mode="market" state={economy} signedIn={!!session}
            initialGame={hash.split('/')[1]} onSignIn={() => openAuth('signin')} />}
        <ShopPanel key={userId ?? 'guest'} session={session} />
      </>
    ) : active === 'rankings' ? (
      <><RepRoadmap state={economy} /><ProgressPanel key={userId ?? 'guest'} session={session} role={role} /></>
    ) : staff ? (
      <AdminPanel key={userId} role={role} />
    ) : (
      <section className="social-page">
        <h1>Administration</h1>
        <p>Staff access is required.</p>
      </section>
    )}
    </>
  );

  return (
    <HangoutProvider userId={userId} onSignIn={() => openAuth('signin')}>
    <div className={preview ? 'shell asset08-root' : 'shell'}>
      {preview ? <preview.Frame active={active} routeKey={hash || '#home'} room={room} profile={profile} signedIn={!!session}
        staff={staff} unreadCount={unreadCount} economy={economy} leftCollapsed={leftCollapsed} toggleLeft={toggleLeft}
        onSignIn={() => openAuth('signin')} onSignOut={() => void signOut()}>
        <HangoutMain active={active} userId={userId} unreadCount={unreadCount} challengeTarget={challengeTarget}
          rightCollapsed={rightCollapsed} mobileHangout={false} toggleRight={toggleRight}
          closeMobileHangout={closeMobileHangout} preview={preview} onSignIn={() => openAuth('signin')}>
          {route}
        </HangoutMain>
      </preview.Frame> : <>
      <header className="top">
        <a className="brand" href="#home" onClick={() => setMenu(false)}>
          <span className="brand-mark">C</span>
          <span>
            CRASHØUT<span className="brand-dot">.</span>
          </span>
        </a>
        <div className="top-right">
          <EconomyBalance state={economy} />
          {session && (
            <a className="header-inbox" href="#notifications" aria-label="Open notification inbox">
              <Bell size={19} aria-hidden="true" />
              {!!unreadCount && <span>{unreadCount > 99 ? '99+' : unreadCount}</span>}
            </a>
          )}
          {session ? (
            <a className="user-chip" href="#account" aria-label="Your account">
              <span className="user-avatar">
                {profile?.avatar_url ? <img src={profile.avatar_url} alt="" /> : <UserRound size={14} />}
              </span>
              <span>{profile?.display_name || 'Your account'}</span>
            </a>
          ) : (
            <button className="login" onClick={() => openAuth('signin')}>
              Sign in
            </button>
          )}
          <button ref={mobileHangoutButton} className="hangout-icon hangout-mobile-toggle"
            onClick={() => { setMenu(false); setMobileHangout(value => !value); }}
            aria-label="Open hangout panel" aria-expanded={mobileHangout} aria-controls="hangout-side">
            <PanelRightOpen size={21} />
          </button>
          <button
            className="menu-btn"
            onClick={() => { setMobileHangout(false); setMenu(!menu); }}
            aria-label={menu ? 'Close navigation' : 'Open navigation'}
            aria-expanded={menu}
            aria-controls="network-navigation"
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <div className="layout hangout-layout" data-left-collapsed={leftCollapsed} data-right-collapsed={rightCollapsed}>
        {mobileHangout && <button className="hangout-backdrop" aria-label="Close hangout panel background" tabIndex={-1} onClick={closeMobileHangout} />}
        <aside className={menu ? 'sidebar open' : 'sidebar'} id="network-navigation">
          <div className="hangout-nav-top">
            <button className="hangout-icon" onClick={toggleLeft} aria-expanded={!leftCollapsed}
              aria-controls="network-side-links" aria-label={leftCollapsed ? 'Expand left panel' : 'Minimize left panel'}>
              {leftCollapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
            </button>
          </div>
          <nav aria-label="Network" id="network-side-links">
            {nav
              .filter(item => (item.id !== 'admin' || staff) && (item.id !== 'challenges' || !!session)
                && (economyEnabled || (item.id !== 'missions' && item.id !== 'stash')))
              .map((item) => {
                const label = item.id === 'missions' ? economy.names.missions : item.id === 'stash' ? economy.names.stash
                  : economyEnabled && item.id === 'shop' ? economy.names.market
                    : economyEnabled && item.id === 'rankings' ? economy.names.rep : item.label;
                return <a
                  key={item.id}
                  href={'#' + item.id}
                  onClick={() => setMenu(false)}
                  aria-current={active === item.id ? 'page' : undefined}
                  aria-label={label}
                  title={leftCollapsed ? label : undefined}
                  className={'nav-item ' + (active === item.id ? 'selected' : '')}
                >
                  <item.icon size={17} aria-hidden="true" />
                  <span className="nav-label">{label}</span>
                  {item.id === 'missions' && !!economy.data?.unclaimed && <span className="nav-unread" aria-label="Unclaimed missions">{economy.data.unclaimed}</span>}
                  {item.id === 'notifications' && !!unreadCount && (
                    <span className="nav-unread">{unreadCount > 99 ? '99+' : unreadCount}</span>
                  )}
                  <ChevronRight className="nav-arrow" size={14} aria-hidden="true" />
                </a>;
              })}
          </nav>
          <div className="side-bottom">
            {session ? (
              <button className="create-account" onClick={signOut}>
                Sign out <LogOut size={16} />
              </button>
            ) : (
              <button className="create-account" onClick={() => openAuth('signup')}>
                Create account <ArrowUpRight size={16} />
              </button>
            )}
          </div>
        </aside>
        <HangoutMain active={active} userId={userId} unreadCount={unreadCount} challengeTarget={challengeTarget}
          rightCollapsed={rightCollapsed} mobileHangout={mobileHangout} toggleRight={toggleRight}
          closeMobileHangout={closeMobileHangout}>
          {route}
          <footer>
            <div className="brand">
              <span className="brand-mark">C</span>
              <span>
                CRASHØUT<span className="brand-dot">.</span>
              </span>
            </div>
            <span>© 2026 CRASHØUT NETWORK</span>
          </footer>
        </HangoutMain>
      </div>
      {!menu && (
        <nav className="mobile-navigation" aria-label="Quick navigation">
          {mobileNav.map(item => (
            <a key={item.id} href={'#' + item.id} aria-current={active === item.id ? 'page' : undefined}>
              <item.icon size={19} aria-hidden="true" />
              {item.label}
            </a>
          ))}
        </nav>
      )}
      </>}
      {notice && (
        <div className="notice" role="status">
          <Radio size={17} />
          <span>{notice}</span>
          <button onClick={() => setNotice('')} aria-label="Dismiss">
            <X size={16} />
          </button>
        </div>
      )}
      <dialog
        ref={dialogRef}
        className="auth-modal"
        aria-labelledby="auth-heading"
        onClose={() => setAuthOpen(false)}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <button className="modal-close" onClick={() => setAuthOpen(false)} aria-label="Close" disabled={busy}>
          <X />
        </button>
        <div className="eyebrow">PLAYER ACCESS</div>
        <h2 id="auth-heading">{authMode === 'signup' ? 'Join the network' : 'Sign in to CRASHØUT'}</h2>
        <p className="auth-intro">Use Discord or Telegram to access your CRASHØUT Network account.</p>
        <div className="auth-providers">
          <button className="primary" onClick={() => void continueWithProvider('discord')} disabled={busy}>
            Continue with Discord
          </button>
          {telegramAuthEnabled ? (
            <button className="social-action" onClick={() => void continueWithProvider('custom:telegram')} disabled={busy}>
              Continue with Telegram
            </button>
          ) : <p className="settings-note">Telegram sign-in is pending setup.</p>}
        </div>
        {authError && <div className="auth-error" role="alert">{authError}</div>}
      </dialog>
    </div>
    </HangoutProvider>
  );
}


function HangoutMain({ active, userId, unreadCount, challengeTarget, rightCollapsed, mobileHangout, toggleRight,
  closeMobileHangout, children, preview, onSignIn }: {
  active: string; userId?: string; unreadCount: number | null; challengeTarget: string;
  rightCollapsed: boolean; mobileHangout: boolean; toggleRight: () => void;
  closeMobileHangout: () => void; children: ReactNode;
  preview?: AppPreview; onSignIn?: () => void;
}) {
  const challenges = useChallenges(userId, unreadCount);
  const pending = challenges.items?.filter(item => item.incoming && item.status === 'pending') ?? [];
  const side = <HangoutSide collapsed={rightCollapsed} mobileOpen={mobileHangout} onToggle={toggleRight}
    onCloseMobile={closeMobileHangout} pending={pending.length} embedded={!!preview} />;
  return <>
    <main className="hangout-main" id="main-content">
      {active === 'home' && pending[0] && <div className="challenge-alert" aria-live="polite">
        <ChallengeCard key={pending[0].id} item={pending[0]} reload={challenges.reload} />
      </div>}
      {active === 'challenges' && <NetworkChallenges key={challengeTarget + (userId ?? '')} data={challenges} target={challengeTarget} />}
      {children}
    </main>
    {preview && onSignIn ? <preview.Rail active={active} userId={userId} onSignIn={onSignIn}>{side}</preview.Rail> : side}
  </>;
}
