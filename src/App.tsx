import { useEffect, useRef, useState, type FormEvent } from 'react';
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
  LoaderCircle,
  Bell,
  Settings,
  LayoutDashboard,
} from 'lucide-react';
import { supabase, telegramAuthEnabled } from './lib';
import SocialPanel from './SocialPanel';
import AccountPanel from './AccountPanel';
import AdminPanel from './AdminPanel';
import ShopPanel from './ShopPanel';
import ProgressPanel from './ProgressPanel';
import NetworkHub, { type Profile } from './NetworkHub';
import type { Session } from '@supabase/supabase-js';

const nav = [
  { id: 'home', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'destinations', label: 'Destinations', icon: Gamepad2 },
  { id: 'players', label: 'Players', icon: Users },
  { id: 'rankings', label: 'Progression', icon: Trophy },
  { id: 'shop', label: 'Shop', icon: Store },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'account', label: 'Account', icon: Settings },
  { id: 'admin', label: 'Admin', icon: Shield },
] as const;

function currentPage() {
  const hash = window.location.hash.slice(1);
  return nav.find((item) => item.id === hash)?.id ?? 'home';
}

type AuthMode = 'signin' | 'signup' | 'reset' | 'update';
type AppRole = 'player' | 'moderator' | 'admin' | 'superadmin';

export default function App() {
  const [active, setActive] = useState(currentPage);
  const [menu, setMenu] = useState(false);
  const [notice, setNotice] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [identity, setIdentity] = useState<{ userId: string; profile: Profile | null; role: AppRole }>();
  const [unreadCount, setUnreadCount] = useState<number | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const userId = session?.user.id;
  const ownIdentity = identity?.userId === userId ? identity : undefined;
  const profile = ownIdentity?.profile ?? null;
  const role = ownIdentity?.role ?? 'player';
  const staff = role !== 'player';

  useEffect(() => {
    const onNavigate = () => {
      setActive(currentPage());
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
    } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === 'PASSWORD_RECOVERY') openAuth('update');
    });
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
    setPassword('');
    setAuthError('');
    setAuthMessage('');
    setAuthOpen(true);
  }
  function getOAuthReturnPath() {
    const value = sessionStorage.getItem('crashout.oauth.return');
    return value && value.startsWith('/oauth/consent?authorization_id=') ? value : null;
  }
  function continueOAuthReturn() {
    const value = getOAuthReturnPath();
    if (!value) return false;
    sessionStorage.removeItem('crashout.oauth.return');
    window.location.assign(value);
    return true;
  }
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('oauth') !== 'signin') return;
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
  async function submitAuth(e: FormEvent) {
    e.preventDefault();
    if (!supabase) {
      setAuthError(
        'Authentication is not connected yet. Configure the Supabase URL and anon key to activate accounts.',
      );
      return;
    }
    setBusy(true);
    setAuthError('');
    setAuthMessage('');
    try {
      if (authMode === 'update') {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        setAuthOpen(false);
        setPassword('');
        setNotice('Password updated successfully.');
      } else if (authMode === 'signup') {
        const oauthReturn = getOAuthReturnPath();
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { username: username.trim(), display_name: displayName.trim() },
            ...(oauthReturn ? { emailRedirectTo: window.location.origin + oauthReturn } : {}),
          },
        });
        if (error) throw error;
        if (data.session) {
          setSession(data.session);
          setAuthOpen(false);
          setPassword('');
          continueOAuthReturn();
        } else
          setAuthMessage(
            'Check your email to confirm your account. Your player profile is provisioned automatically by the database.',
          );
      } else if (authMode === 'signin') {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        setSession(data.session);
        setAuthOpen(false);
        setPassword('');
        continueOAuthReturn();
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
        if (error) throw error;
        setAuthMessage('If an account exists for that email, a password-reset link is on its way.');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  async function signInWithDiscord() {
    if (!supabase) {
      setAuthError('Authentication is not connected yet.');
      return;
    }
    setBusy(true);
    setAuthError('');
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'discord',
        options: { redirectTo: window.location.origin + (getOAuthReturnPath() || '/') },
      });
      if (error) throw error;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Discord sign-in could not start.');
    } finally {
      setBusy(false);
    }
  }
  async function signInWithTelegram() {
    if (!supabase) {
      setAuthError('Authentication is not connected yet.');
      return;
    }
    setBusy(true);
    setAuthError('');
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'custom:telegram',
        options: { redirectTo: window.location.origin + (getOAuthReturnPath() || '/') },
      });
      if (error) throw error;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Telegram sign-in could not start.');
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
          {session ? (
            <a className="user-chip" href="#account">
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
          setPassword('');
        }}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <button className="modal-close" onClick={() => setAuthOpen(false)} aria-label="Close" disabled={busy}>
          <X />
        </button>
        <div className="eyebrow">PLAYER ACCESS / {authMode.toUpperCase()}</div>
        <h2 id="auth-heading">
          {authMode === 'signup'
            ? 'JOIN THE NETWORK'
            : authMode === 'reset'
              ? 'RESET PASSWORD'
              : authMode === 'update'
                ? 'SET NEW PASSWORD'
                : 'WELCOME BACK.'}
        </h2>
        <p className="auth-intro">
          {authMode === 'signup'
            ? 'Claim your identity. Your six-character Player ID is generated securely by the database.'
            : authMode === 'reset'
              ? 'We will send a secure reset link if the account exists.'
              : authMode === 'update'
                ? 'Choose a new password for your CRASHOUT account.'
                : 'Get back in. Your network identity is waiting.'}
        </p>
        <form onSubmit={submitAuth}>
          {authMode === 'signup' && (
            <>
              <label>
                DISPLAY NAME
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                  minLength={1}
                  maxLength={32}
                  autoComplete="nickname"
                  placeholder="What players see"
                />
              </label>
              <label>
                USERNAME
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  minLength={3}
                  maxLength={20}
                  pattern="[A-Za-z0-9_]+"
                  autoComplete="username"
                  placeholder="3–20 letters, numbers or _"
                />
              </label>
            </>
          )}
          {authMode !== 'update' && (
            <label>
              EMAIL ADDRESS
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                placeholder="you@example.com"
              />
            </label>
          )}
          {authMode !== 'reset' && (
            <label>
              PASSWORD
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={authMode === 'signin' ? undefined : 8}
                autoComplete={authMode === 'signup' || authMode === 'update' ? 'new-password' : 'current-password'}
                placeholder="At least 8 characters"
              />
            </label>
          )}
          {authMode !== 'update' && authMode !== 'reset' && (
            <>
              <button type="button" className="social-action" onClick={signInWithDiscord} disabled={busy}>
                CONTINUE WITH DISCORD <ArrowUpRight size={15} />
              </button>
              {telegramAuthEnabled && (
                <button type="button" className="social-action" onClick={signInWithTelegram} disabled={busy}>
                  CONTINUE WITH TELEGRAM <ArrowUpRight size={15} />
                </button>
              )}
            </>
          )}
          {authError && (
            <div className="auth-error" role="alert">
              {authError}
            </div>
          )}
          {authMessage && (
            <div className="auth-message" role="status">
              {authMessage}
            </div>
          )}
          <button className="primary auth-submit" disabled={busy}>
            {busy ? (
              <>
                <LoaderCircle className="spin" size={16} /> WORKING...
              </>
            ) : authMode === 'signup' ? (
              'CREATE PLAYER ACCOUNT'
            ) : authMode === 'reset' ? (
              'SEND RESET LINK'
            ) : authMode === 'update' ? (
              'UPDATE PASSWORD'
            ) : (
              'SIGN IN'
            )}{' '}
            <ArrowUpRight size={16} />
          </button>
        </form>
        <div className="auth-switch">
          {authMode === 'signin' ? (
            <>
              <button onClick={() => openAuth('reset')}>FORGOT PASSWORD?</button>
              <span>NEW HERE?</span>
              <button onClick={() => openAuth('signup')}>CREATE ACCOUNT</button>
            </>
          ) : (
            <button onClick={() => openAuth('signin')}>BACK TO SIGN IN</button>
          )}
        </div>
      </dialog>
    </div>
  );
}
