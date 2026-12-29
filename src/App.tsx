import { avatarName } from './degen/brand';
import ProfileStudio from './profile/ProfileStudio';
import CreatorStudio from './profile/CreatorStudio';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Radio, X } from 'lucide-react';
import ApplicationShell from './ApplicationShell';
import { navigate, routes, socialLinks, useAppRoute, validatedReturnPath, type Route } from './navigation';
import { supabase, telegramAuthEnabled } from './lib';
import SocialPanel from './SocialPanel';
import FeedPanel from './FeedPanel';
import AccountPanel from './AccountPanel';
import AdminPanel from './AdminPanel';
import ShopPanel from './ShopPanel';
import { RoyaltyPreference } from './ProgressPanel';
import CosmeticCollection, { WalletExperience } from './CosmeticCollection';
import Objectives from './Objectives';
import RepExperience, { RepFeedback } from './RepExperience';
import LegacyExperience from './LegacyExperience';
import NetworkHub, { type Profile } from './NetworkHub';
import HangoutProvider from './HangoutProvider';
import HangoutSide from './HangoutSide';
import NetworkEvents from './NetworkEvents';
import NetworkChallenges, { ChallengeCard, useChallenges } from './NetworkChallenges';
import type { Session } from '@supabase/supabase-js';
import type { AppAppearance } from './AppPreview';
import { MotionControls, useMotion } from './motion/Motion';
import { BrandLanguagePreference, brand, useBrandCopy } from './brandLanguage';
import { FirstArrival, SignInStage, WebsiteArrival } from './BrandSurfaces';
import PersonalHome from './PersonalHome';
import { LifeAtmosphere } from './motion/Life';
import { useNetworkEconomy, type EconomyState } from './NetworkEconomy';

const DegenWorkshop = lazy(() => import('./degen/Workshop'));

const signupIntent = 'crashout.brand.signup.v1';
const arrivalSeen = 'crashout_arrival_v2';
const authReturn = 'crashout.brand.auth-return.v2';

function arrivalAlreadySeen() {
  const query = new URLSearchParams(location.search);
  if (query.has('code') || query.has('error') || query.get('oauth') === 'signin') return true;
  if (/(?:^#|&)(?:access_token|type|error_description)=/.test(location.hash)) return true;
  try {
    return document.cookie.split(';').some(value => value.trim() === arrivalSeen + '=1')
      || sessionStorage.getItem(arrivalSeen) === '1';
  } catch { return false; }
}
function rememberArrival() {
  try {
    document.cookie = arrivalSeen + '=1; Path=/; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
  } catch { /* The session storage fallback is tab-local. */ }
  try { sessionStorage.setItem(arrivalSeen, '1'); } catch { /* The current page still continues. */ }
}

const signupWindow = 15 * 60_000;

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

export default function App({ appearance }: { appearance: AppAppearance }) {
  const motion = useMotion()?.engine;
  const route = useAppRoute();
  const [notice, setNotice] = useState('');
  const [session, setSession] = useState<Session | null | undefined>(() => supabase ? undefined : null);
  const [arrived, setArrived] = useState(arrivalAlreadySeen);
  const completeArrival = useCallback(() => {
    rememberArrival();
    setArrived(true);
  }, []);
  const [identity, setIdentity] = useState<{ userId: string; profile: Profile | null; role: AppRole }>();
  const [unreadCount, setUnreadCount] = useState<number | null>(null);
  const unreadSnapshot = useRef<{ userId: string; since: string | null; ids: Set<string> }>();
  const [authOpen, setAuthOpen] = useState(false);
  const [initiated, setInitiated] = useState<string>();
  const finishInitiation = useCallback(() => setInitiated(undefined), []);
  const authCommunity = useBrandCopy('community');
  const authLogin = useBrandCopy('login');
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const userId = session?.user.id;
  const economy = useNetworkEconomy(userId);
  const ownIdentity = identity?.userId === userId ? identity : undefined;
  const profile = ownIdentity?.profile ?? null;
  const role = ownIdentity?.role ?? 'player';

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
    const user = session?.user;
    if (!user) return;
    try {
      const intent = Number(sessionStorage.getItem(signupIntent));
      if (!intent) return;
      sessionStorage.removeItem(signupIntent);
      const created = Date.parse(user.created_at);
      if (Date.now() - intent > signupWindow || created < intent - 10_000 || created > intent + signupWindow || !Number.isFinite(created)) return;
      const welcomed = 'crashout.arrival.welcomed.' + user.id;
      try {
        if (localStorage.getItem(welcomed)) return;
        localStorage.setItem(welcomed, '1');
      } catch { /* The sign-in intent has already been consumed. */ }
      setInitiated(user.id);
    } catch { /* The standard welcome remains available. */ }
  }, [session?.user]);

  useEffect(() => {
    const arrival = route.page === 'entry';
    if (session === undefined || (arrival && !arrived)) return;
    const consent = (arrival || route.page === 'login') && getOAuthReturnPath();
    if (consent && session) {
      window.location.replace(consent);
      return;
    }
    if (!arrival && route.page !== 'login' && (route.page !== 'home' || session)) return;
    if (arrival) rememberArrival();
    if (!session) {
      if (route.page !== 'login') navigate(routes.login + (arrival ? route.search ?? '' : ''), true);
      return;
    }
    let next: string | undefined;
    try {
      next = validatedReturnPath(sessionStorage.getItem(authReturn));
      sessionStorage.removeItem(authReturn);
    } catch { /* HOME is the default after sign-in. */ }
    navigate(next ?? routes.home, true);
  }, [arrived, route.page, route.search, session]);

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
  }, [userId, route.page, motion]);
  function openAuth(mode: AuthMode) {
    setAuthMode(mode);
    setAuthError('');
    if (route.page !== 'login' && route.page !== 'entry') setAuthOpen(true);
  }
  function getOAuthReturnPath() {
    if (new URLSearchParams(window.location.search).get('oauth') !== 'signin') return null;
    try {
      const value = sessionStorage.getItem('crashout.oauth.return');
      return value && value.startsWith('/oauth/consent?authorization_id=') ? value : null;
    } catch { return null; }
  }
  async function continueWithProvider(provider: 'discord' | 'custom:telegram') {
    if (!supabase) {
      setAuthError('Authentication is temporarily unavailable.');
      return;
    }
    setBusy(true);
    setAuthError('');
    try {
      const returnPath = getOAuthReturnPath();
      rememberArrival();
      try {
        if (!returnPath) {
          sessionStorage.setItem(signupIntent, String(Date.now()));
          // Keep explicit content deep links after provider authentication.
          const keep = route.detail || ['shop', 'events', 'account', 'missions', 'stash', 'degen'].includes(route.page);
          if (keep) sessionStorage.setItem(authReturn, route.path + (route.search ?? ''));
          else sessionStorage.removeItem(authReturn);
        } else {
          sessionStorage.removeItem(signupIntent);
          sessionStorage.removeItem(authReturn);
        }
      } catch { /* Sign-in also works without the optional welcome marker. */ }
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: window.location.origin + (returnPath || '/') },
      });
      if (error) throw error;
    } catch (cause) {
      try {
        sessionStorage.removeItem(signupIntent);
        sessionStorage.removeItem(authReturn);
      } catch { /* Optional preferences for the authentication return. */ }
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
      setInitiated(undefined);
      setNotice('Signed out. See you after dark.');
    }
  }
  const signIn = () => openAuth('signin');
  const register = () => openAuth('signup');
  const fullSignIn = route.page === 'login' || route.page === 'entry';
  const AuthHeading = fullSignIn ? 'h1' : 'h2';
  const authControls = <>
        <div className="eyebrow">{brand.tagline}</div>
        <AuthHeading id="auth-heading">{authMode === 'signup' ? 'Join the network' : 'Sign in to CRASHØUT'}</AuthHeading>
        <p className="life-auth-copy">{authMode === 'signup' ? authCommunity : authLogin}</p>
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
  </>;

  if (route.page === 'entry' && !arrived) return <WebsiteArrival Mark={appearance.ArrivalBrand}
    Backdrop={appearance.Backdrop} onContinue={completeArrival} />;
  if (userId && initiated === userId && (fullSignIn || route.page === 'home')) {
    return <FirstArrival onContinue={finishInitiation} />;
  }
  if (fullSignIn || (route.page === 'home' && !userId)) {
    return <SignInStage Brand={appearance.Brand}>
      {session === undefined || session ? <p role="status">Opening your account…</p> : <>
        {authControls}
        <div className="signin-options">
          <button type="button" className="social-muted" onClick={authMode === 'signup' ? signIn : register}>
            {authMode === 'signup' ? 'Already a member? Sign in' : 'Create an account'}
          </button>
          <a href={routes.hangout}>Browse The Hangout</a>
        </div>
        {notice && <p role="status">{notice}</p>}
      </>}
    </SignInStage>;
  }
  return (
    <HangoutProvider userId={userId} onSignIn={signIn}>
    <div className="asset08-root">
      <AppContent route={route} appearance={appearance} session={session ?? null} profile={profile} role={role}
        unreadCount={unreadCount} economy={economy} signIn={signIn} register={register}
        onSignOut={() => void signOut()} onProfileUpdated={next =>
          setIdentity(previous => previous && { ...previous, profile: { ...next, created_at: previous.profile?.created_at } })} />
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
        className="auth-modal life-surface"
        aria-labelledby="auth-heading"
        onClose={() => setAuthOpen(false)}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <button className="modal-close" onClick={() => setAuthOpen(false)} aria-label="Close" disabled={busy}>
          <X />
        </button>
        {authOpen && <LifeAtmosphere feature />}
        {authControls}
      </dialog>
    </div>
    </HangoutProvider>
  );
}

function AppContent({
  route, appearance, session, profile, role, unreadCount, economy, signIn, register, onSignOut, onProfileUpdated,
}: {
  route: Route; appearance: AppAppearance; session: Session | null; profile: Profile | null; role: AppRole;
  unreadCount: number | null; economy: EconomyState; signIn: () => void; register: () => void;
  onSignOut: () => void; onProfileUpdated: (profile: Profile) => void;
}) {
  const active = route.page;
  const userId = session?.user.id;
  const memberKey = userId ?? 'guest';
  const staff = role !== 'player';
  const [rightCollapsed, toggleRight] = usePanelPreference('asset08.right');
  const challenges = useChallenges(userId, unreadCount);
  const pending = challenges.items?.filter(item => item.incoming && item.status === 'pending') ?? [];
  const { HangoutFixture, HangoutRail, ArenaIntro } = appearance;
  const rail = <HangoutRail userId={userId} onSignIn={signIn}>
    <HangoutSide collapsed={rightCollapsed} onToggle={toggleRight} pending={pending.length} />
  </HangoutRail>;

  let page;
  switch (active) {
    case 'home':
      page = session && <PersonalHome key={memberKey} userId={session.user.id} profile={profile} economy={economy}
        pending={pending} />;
      break;
    case 'hangout':
      page = <>
        <header className="app-page-title"><h1>The Hangout</h1><HangoutFixture /></header>
        <div className="app-home-links">
          <a href={routes.dashboard}>Community bulletin</a>
          {socialLinks.filter(link => link.page !== 'challenges' || session).map(link =>
            <a key={link.page} href={routes[link.page]}><link.icon size={15} aria-hidden="true" /> {link.label}</a>)}
        </div>
        {pending[0] && <div className="challenge-alert" aria-live="polite">
          <ChallengeCard key={pending[0].id} item={pending[0]} reload={challenges.reload} />
        </div>}
        <FeedPanel key={memberKey} signedIn={!!session} profile={profile} postId={null} conversation="network"
          onSignIn={signIn} onRegister={register} />
      </>;
      break;
    case 'dashboard':
    case 'destinations':
      page = <NetworkHub
        key={active + ':' + memberKey}
        directory={active === 'destinations'}
        destinationSlug={active === 'destinations' ? route.detail : undefined}
        directoryIntro={active === 'destinations' && !route.detail ? <ArenaIntro /> : undefined}
        session={session}
        profile={profile}
        unreadCount={unreadCount}
        announcementId={active === 'dashboard' ? route.detail ?? null : null}
        onRegister={register}
      />;
      break;
    case 'events':
      page = <NetworkEvents key={(route.detail ?? 'calendar') + memberKey} id={route.detail ?? null} />;
      break;
    case 'missions':
      page = <Objectives key={memberKey} state={economy} signedIn={!!session} onSignIn={signIn} />;
      break;
    case 'degen':
      page = <Suspense fallback={<p role="status">Loading {avatarName} Workshop…</p>}>
        <DegenWorkshop key={memberKey + route.search} search={route.search} signedIn={!!session} economy={economy} onSignIn={signIn} />
      </Suspense>;
      break;
    case 'stash':
      page = <CosmeticCollection key={route.path + memberKey} mode="vault" detail={route.detail} state={economy} signedIn={!!session} onSignIn={signIn} profile={profile} />;
      break;
    case 'challenges':
      page = <NetworkChallenges key={(route.detail ?? '') + memberKey} data={challenges} target={route.detail ?? ''} />;
      break;
    case 'messages':
      page = <>
        <header className="app-page-title"><h1>Messages</h1></header>
        <FeedPanel key={memberKey} signedIn={!!session} profile={profile} postId={null} conversation="friends"
          onSignIn={signIn} onRegister={register} />
      </>;
      break;
    case 'feed':
      page = <FeedPanel key={memberKey} signedIn={!!session} profile={profile}
        postId={route.detail ?? null} onSignIn={signIn} />;
      break;
    case 'players':
    case 'notifications':
      page = <SocialPanel key={memberKey} session={session}
        playerId={route.detail} ownPlayerId={profile?.player_id} mode={active === 'players' ? 'PLAYERS' : 'NOTIFICATIONS'} />;
      break;
    case 'account':
      page = route.detail === 'customize' ? <>
        <ProfileStudio key={memberKey} economy={economy} signedIn={!!session} onSignIn={signIn} profile={profile} />
        {userId && <RoyaltyPreference userId={userId} />}
      </> : route.detail === 'wallet' ? <WalletExperience state={economy} signedIn={!!session} onSignIn={signIn} />
        : route.detail === 'game-purchases' ? <ShopPanel key={memberKey} session={session} mode="account" />
        : <AccountPanel key={memberKey} session={session} profile={profile} onProfileUpdated={onProfileUpdated} />;
      break;
    case 'preferences':
      page = <section className="app-preferences">
        <header className="app-page-title"><h1>Application Preferences</h1></header>
        <MotionControls />
        <BrandLanguagePreference />
      </section>;
      break;
    case 'shop':
      page = <CosmeticCollection key={route.path + (route.search ?? '') + memberKey} mode="exchange" state={economy}
        signedIn={!!session} detail={route.detail} initialCollection={new URLSearchParams(route.search).get('collection') ?? undefined} onSignIn={signIn} profile={profile}>
        {route.detail && !['featured', 'new', 'network', 'games', 'all', 'profile-layouts', 'degen'].includes(route.detail) &&
          <ShopPanel key={route.detail + memberKey} session={session} initialGame={route.detail} mode="store" />}
      </CosmeticCollection>;
      break;
    case 'rankings':
      page = <RepExperience key={memberKey} state={economy} signedIn={!!session} onSignIn={signIn} />;
      break;
    case 'street':
      page = <LegacyExperience key={memberKey} state={economy} userId={userId} onSignIn={signIn} />;
      break;
    case 'admin':
      page = route.detail === 'profile-studio'
        ? role === 'admin' || role === 'superadmin' ? <CreatorStudio /> : <section className="social-page"><h1>Creator Studio</h1><p>Administrator access is required.</p></section>
        : staff ? <AdminPanel key={memberKey} role={role} /> : <section className="social-page">
        <h1>Administration</h1><p>Staff access is required.</p>
      </section>;
      break;
  }

  return <ApplicationShell route={route} appearance={appearance} profile={profile} signedIn={!!session} staff={staff}
        unreadCount={unreadCount} economy={economy} onSignIn={signIn} onSignOut={onSignOut} rail={rail} showRail={active === 'hangout'}>
        {page}
        <RepFeedback key={'feedback:' + memberKey} state={economy} member={userId} />
      </ApplicationShell>;
}
