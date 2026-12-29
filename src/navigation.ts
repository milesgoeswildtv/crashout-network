import { avatarName } from './degen/brand';
import {
  Bell, Box, CalendarDays, ClipboardList, Gamepad2, House, Radio, Medal, MessageCircle, Newspaper,
  Package, Settings, Shield, SlidersHorizontal, Store, Swords, TrendingUp, Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';

export const routes = {
  entry: '/',
  login: '/login',
  home: '/home',
  hangout: '/hangout',
  players: '/people',
  feed: '/afterhours',
  radio: '/radio',
  news: '/news',
  messages: '/messages',
  missions: '/objectives',
  rankings: '/rep',
  street: '/legacy',
  stash: '/vault',
  degen: '/degen',
  shop: '/exchange',
  destinations: '/games',
  account: '/settings/account',
  notifications: '/notifications',
  preferences: '/settings',
  admin: '/administration',
  events: '/events',
  challenges: '/challenges',
  dashboard: '/hangout/community',
} as const;

export type Page = keyof typeof routes;
export type Route = { page: Page; detail?: string; path: string; search?: string };

export const navigation = [
  { id: 'network', label: 'NETWØRK', links: [
    { page: 'home', label: 'Home', icon: House },
    { page: 'feed', label: 'AFTERHØURS', icon: Newspaper },
    { page: 'players', label: 'People', icon: Users },
    { page: 'messages', label: 'Messages', icon: MessageCircle },
    { page: 'events', label: 'Events', icon: CalendarDays },
    { page: 'radio', label: 'CrashØut FM', icon: Radio },
  ] },
  { id: 'rep', label: 'MY NETWØRK', links: [
    { page: 'missions', label: 'OBJECTIVES', icon: ClipboardList },
    { page: 'rankings', label: 'REP', icon: TrendingUp },
    { page: 'street', label: 'LEGACY', icon: Medal },
    { page: 'stash', label: 'THE VAULT', icon: Package },
    { page: 'degen', label: 'My ' + avatarName, icon: Box },
    { page: 'shop', label: 'THE EXCHANGE', icon: Store },
  ] },
  { id: 'games', label: 'THE Ø', links: [
    { page: 'challenges', label: 'Call Øuts', icon: Swords },
    { page: 'destinations', label: 'Game Library', icon: Gamepad2 },
  ] },
  { id: 'preferences', label: 'PREFERENCES', links: [
    { page: 'account', label: 'Account Settings', icon: Settings },
    { page: 'notifications', label: 'Notifications', icon: Bell },
    { page: 'preferences', label: 'Application Preferences', icon: SlidersHorizontal },
    { page: 'admin', label: 'Administration', icon: Shield },
  ] },
] as const;

export const socialLinks = [
  { page: 'events', label: 'Events', icon: CalendarDays },
  { page: 'challenges', label: 'Call Øuts', icon: Swords },
] as const;

const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const slug = '[a-z0-9][a-z0-9-]{0,79}';
const details = [
  ['feed', '/afterhours/post/', uuid],
  ['events', '/events/', uuid],
  ['challenges', '/challenges/player/', '[a-z0-9]{6}'],
  ['news', '/news/', uuid],
  ['destinations', '/games/', slug],
  ['shop', routes.shop + '/', slug],
  ['stash', routes.stash + '/', slug],
  ['players', routes.players + '/', '[a-z0-9]{6}'],
  ['admin', routes.admin + '/', 'profile-studio'],
  ['account', routes.account + '/', 'customize|wallet|game-purchases'],
] as const;

function matchRoute(pathname: string): Route | undefined {
  const aliases: Record<string, string> = {
    '/rap-sheet': routes.missions, '/progression': routes.rankings, '/street-cred': routes.street,
    '/feed': routes.feed, '/stash': routes.stash, '/black-market': routes.shop,
  };
  const original = pathname.replace(/\/$/, '') || '/';
  if (original.startsWith('/hangout/news/')) return matchRoute(original.replace('/hangout/news/', '/news/'));
  if (original === '/hangout') return { page: 'feed', path: routes.feed };
  if (original === '/enter') return { page: 'entry', path: routes.entry };
  const first = '/' + original.split('/')[1];
  const path = aliases[first] ? aliases[first] + original.slice(first.length) : original;
  const exact = (Object.entries(routes) as [Page, string][]).find(([, url]) => url === path);
  if (exact) return { page: exact[0], path };
  for (const [page, prefix, pattern] of details) {
    const match = path.match(new RegExp('^' + prefix + '(?:(' + pattern + '))$', 'i'));
    if (match) return { page, detail: match[1], path };
  }
}

function legacyPath(hash: string) {
  const [name, ...tail] = hash.slice(1).split('/');
  if (name === 'home' && tail[0] === 'lounge') return routes.messages;
  if (name === 'home' && tail[0] === 'news') return '/hangout/news/' + tail[1];
  if (!Object.prototype.hasOwnProperty.call(routes, name)) return undefined;
  const base = name === 'home' ? routes.hangout : routes[name as Page];
  return tail.length ? base + '/' + tail.join('/') : base;
}

function readRoute(): Route {
  const location = window.location;
  const alias = location.pathname === '/' || location.pathname === '/asset-08' ? legacyPath(location.hash) : undefined;
  const route = (alias && matchRoute(alias)) || matchRoute(location.pathname) || { page: 'feed' as const, path: routes.feed };
  const highlight = new URLSearchParams(location.search).get('highlight');
  if (route.page === 'home' && highlight && new RegExp('^' + uuid + '$', 'i').test(highlight)) {
    return { page: 'feed', detail: highlight, path: routes.feed + '/post/' + highlight, search: '' };
  }
  return { ...route, search: location.search };
}

const locationEvent = 'crashout:navigate';

export function navigate(path: string, replace = false) {
  if (window.location.pathname + window.location.search !== path || window.location.hash) {
    if (replace) window.history.replaceState(null, '', path);
    else window.history.pushState(null, '', path);
  }
  window.dispatchEvent(new Event(locationEvent));
}

export function validatedReturnPath(value: string | null) {
  if (!value?.startsWith('/') || value.startsWith('//') || value.includes('\\')) return;
  const url = new URL(value, window.location.origin);
  if (url.origin !== window.location.origin) return;
  const route = matchRoute(url.pathname);
  if (route && route.page !== 'entry' && route.page !== 'login') return route.path + url.search;
}

export function useAppRoute() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    function sync() {
      const next = readRoute();
      const legacyHash = (location.pathname === '/' || location.pathname === '/asset-08') && legacyPath(location.hash);
      if (legacyHash || next.path !== location.pathname) {
        history.replaceState(history.state, '', next.path + (next.search ?? ''));
      }
      setRoute(previous => previous.path === next.path && previous.search === next.search ? previous : next);
    }
    function follow(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target || anchor.hasAttribute('download')) return;
      const target = new URL(anchor.href);
      if (target.origin !== location.origin || target.hash || !matchRoute(target.pathname)) return;
      event.preventDefault();
      navigate(target.pathname + target.search);
    }
    sync();
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    window.addEventListener(locationEvent, sync);
    document.addEventListener('click', follow);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
      window.removeEventListener(locationEvent, sync);
      document.removeEventListener('click', follow);
    };
  }, []);
  return route;
}

const oldLabels: [RegExp, string][] = [
  [/\b(?:the )?black market\b/gi, 'THE EXCHANGE'],
  [/\b(?:the )?rap sheet\b/gi, 'OBJECTIVES'],
  [/\bthe stash\b/gi, 'THE VAULT'],
  [/\bstreet cred\b/gi, 'LEGACY'],
  [/\bprØgressiØn\b/gi, 'REP'],
];

export function currentExperienceNames(text: string) {
  return oldLabels.reduce((label, [pattern, name]) => label.replace(pattern, name), text);
}
