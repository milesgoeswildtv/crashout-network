import {
  Bell, CalendarDays, ClipboardList, Gamepad2, House, Medal, MessageCircle, Newspaper,
  Package, Settings, Shield, SlidersHorizontal, Store, Swords, TrendingUp, Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';

export const routes = {
  home: '/',
  players: '/people',
  feed: '/feed',
  messages: '/messages',
  missions: '/rap-sheet',
  rankings: '/progression',
  street: '/street-cred',
  stash: '/stash',
  shop: '/black-market',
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
export type Route = { page: Page; detail?: string; path: string };

export const navigation = [
  { id: 'network', label: 'NETWØRK', links: [
    { page: 'home', label: 'The Hangout', icon: House },
    { page: 'players', label: 'People', icon: Users },
    { page: 'feed', label: 'Feed', icon: Newspaper },
    { page: 'messages', label: 'Messages', icon: MessageCircle },
  ] },
  { id: 'rep', label: 'YOUR REP', links: [
    { page: 'missions', label: 'The Rap Sheet', icon: ClipboardList },
    { page: 'rankings', label: 'Progression', icon: TrendingUp },
    { page: 'street', label: 'Street Cred', icon: Medal },
    { page: 'stash', label: 'The Stash', icon: Package },
    { page: 'shop', label: 'Black Market', icon: Store },
  ] },
  { id: 'games', label: 'THE Ø', links: [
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
  { page: 'events', label: 'Side Quests', icon: CalendarDays },
  { page: 'challenges', label: 'Call Øuts', icon: Swords },
] as const;

const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const slug = '[a-z0-9][a-z0-9-]{0,79}';
const details = [
  ['feed', '/feed/post/', uuid],
  ['events', '/events/', uuid],
  ['challenges', '/challenges/player/', '[a-z0-9]{6}'],
  ['dashboard', '/hangout/news/', uuid],
  ['destinations', '/games/', slug],
  ['shop', '/black-market/', slug],
] as const;

function matchRoute(pathname: string): Route | undefined {
  const path = pathname.replace(/\/$/, '') || '/';
  const exact = (Object.entries(routes) as [Page, string][]).find(([, url]) => url === path);
  if (exact) return { page: exact[0], path };
  for (const [page, prefix, pattern] of details) {
    const match = path.match(new RegExp('^' + prefix + '(' + pattern + ')$', 'i'));
    if (match) return { page, detail: match[1], path };
  }
}

function legacyPath(hash: string) {
  const [name, ...tail] = hash.slice(1).split('/');
  if (name === 'home' && tail[0] === 'lounge') return routes.messages;
  if (name === 'home' && tail[0] === 'news') return '/hangout/news/' + tail[1];
  if (!Object.prototype.hasOwnProperty.call(routes, name)) return undefined;
  const base = routes[name as Page];
  return tail.length ? base + '/' + tail.join('/') : base;
}

function readRoute(): Route {
  const location = window.location;
  const alias = location.pathname === '/' || location.pathname === '/asset-08' ? legacyPath(location.hash) : undefined;
  return (alias && matchRoute(alias)) || matchRoute(location.pathname) || { page: 'home', path: '/' };
}

const locationEvent = 'crashout:navigate';

export function navigate(path: string) {
  if (window.location.pathname + window.location.search !== path || window.location.hash) {
    window.history.pushState(null, '', path);
  }
  window.dispatchEvent(new Event(locationEvent));
}

export function useAppRoute() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    function sync() {
      const next = readRoute();
      if ((location.pathname === '/' || location.pathname === '/asset-08') && legacyPath(location.hash)) {
        history.replaceState(history.state, '', next.path + location.search);
      }
      setRoute(previous => previous.path === next.path ? previous : next);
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
