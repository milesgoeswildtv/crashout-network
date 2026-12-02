import { useEffect, useRef, useState } from 'react';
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
} from 'lucide-react';
import { supabase, telegramAuthEnabled } from './lib';
import SocialPanel from './SocialPanel';
import FeedPanel from './FeedPanel';
import AccountPanel from './AccountPanel';
import AdminPanel from './AdminPanel';
import ShopPanel from './ShopPanel';
import ProgressPanel from './ProgressPanel';
import NetworkHub, { type Profile } from './NetworkHub';
import type { Session } from '@supabase/supabase-js';

const nav = [
  { id: 'home', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'destinations', label: 'Destinations', icon: Gamepad2 },
  { id: 'feed', label: 'Feed', icon: Newspaper },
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

export default function App() {
  const [hash, setHash] = useState(() => window.location.hash);
  const active = currentPage(hash);
  const postId = hash.match(/^#feed\/post\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i)?.[1] ?? null;
  const [menu, setMenu] = useState(false);
  const [notice, setNotice] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [identity, setIdentity] = useState<{ userId: string; profile: Profile | null; role: AppRole }>();
  const [unreadCount, setUnreadCount] = useState<number | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const userId = session?.user.id;
  const ownIdentity = identity?.userId === userId ? identity : undefined;
  const profile = ownIdentity?.profile ?? null;
  const role = ownIdentity?.role ?? 'player';
  const staff = role !== 'player';

  useEffect(() => {
    const onNavigate = () => {
      setHash(window.location.hash);
      setMenu(false);
      window.scrollTo(0, 0);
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
      return;
    }
    let current = true;
    const refreshUnread = async () => {
      const { count, error } = await client
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .is('read_at', null);
      if (current) setUnreadCount(error ? null : count);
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
        () => {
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
  }, [userId, active]);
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
  return (
    <div className="shell">
      <header className="top">
        <a className="brand" href="#home" onClick={() => setMenu(false)}>
          <span className="brand-mark">C</span>
          <span>
            CRASHØUT<span className="brand-dot">.</span>
          </span>
        </a>
        <div className="top-right">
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
          <button
            className="menu-btn"
            onClick={() => setMenu(!menu)}
            aria-label={menu ? 'Close navigation' : 'Open navigation'}
            aria-expanded={menu}
            aria-controls="network-navigation"
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <div className="layout">
        <aside className={menu ? 'sidebar open' : 'sidebar'} id="network-navigation">
          <nav aria-label="Network">
            {nav
              .filter((item) => item.id !== 'admin' || staff)
              .map((item) => (
                <a
                  key={item.id}
                  href={'#' + item.id}
                  onClick={() => setMenu(false)}
                  aria-current={active === item.id ? 'page' : undefined}
                  className={'nav-item ' + (active === item.id ? 'selected' : '')}
                >
                  <item.icon size={17} aria-hidden="true" />
                  {item.label}
                  {item.id === 'notifications' && !!unreadCount && (
                    <span className="nav-unread">{unreadCount > 99 ? '99+' : unreadCount}</span>
                  )}
                  <ChevronRight className="nav-arrow" size={14} aria-hidden="true" />
                </a>
              ))}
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
        <main id="main-content">
          {active === 'home' || active === 'destinations' ? (
            <NetworkHub
              key={userId ?? 'guest'}
              directory={active === 'destinations'}
              session={session}
              profile={profile}
              unreadCount={unreadCount}
              onRegister={() => openAuth('signup')}
            />
          ) : active === 'feed' ? (
            <FeedPanel key={userId ?? 'guest'} signedIn={!!session} profile={profile}
              postId={postId} onSignIn={() => openAuth('signin')} />
          ) : active === 'players' || active === 'notifications' ? (
            <SocialPanel
              key={userId ?? 'guest'}
              session={session}
              mode={active === 'players' ? 'PLAYERS' : 'NOTIFICATIONS'}
            />
          ) : active === 'account' ? (
            <AccountPanel
              key={userId ?? 'guest'}
              session={session}
              profile={profile}
              onProfileUpdated={(next) =>
                setIdentity(
                  (previous) =>
                    previous && { ...previous, profile: { ...next, created_at: previous.profile?.created_at } },
                )
              }
            />
          ) : active === 'shop' ? (
            <ShopPanel key={userId ?? 'guest'} session={session} />
          ) : active === 'rankings' ? (
            <ProgressPanel key={userId ?? 'guest'} session={session} role={role} />
          ) : staff ? (
            <AdminPanel key={userId} role={role} />
          ) : (
            <section className="social-page">
              <h1>Administration</h1>
              <p>Staff access is required.</p>
            </section>
          )}
          <footer>
            <div className="brand">
              <span className="brand-mark">C</span>
              <span>
                CRASHØUT<span className="brand-dot">.</span>
              </span>
            </div>
            <span>© 2026 CRASHØUT NETWORK</span>
          </footer>
        </main>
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
        onClose={() => {
          setAuthOpen(false);
              }}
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
  );
}
