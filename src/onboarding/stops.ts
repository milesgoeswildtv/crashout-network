import { routes } from '../navigation';
import type { Pose } from '../degen/domain';
import type { EmoteId } from '../degen/emotes/library';

export type TourStep = 'adopt' | 'workshop' | 'life' | 'coin' | 'exchange' | 'rarity' | 'feed' | 'community' | 'games' | 'radio' | 'home';

export type Stop = {
  id: TourStep;
  path: string;
  title: string;
  copy: string;
  targets: string[];
  waypoint: [number, number];
  pose?: Pose;
  emote?: EmoteId;
};

export const stops: Stop[] = [
  {
    id: 'adopt', path: routes.degen, title: 'Meet your DeØen',
    copy: 'Pick your Starter Original here. Inspect the real builds in 3D, then claim one. Its five pieces go into your Vault and equip for 0 CØin. Choose carefully. This thing lives with you now.',
    targets: ['.originals-picker', '.degen-stage'], waypoint: [78, 54], pose: 'wave',
  },
  {
    id: 'workshop', path: routes.degen, title: 'The WØrkshop',
    copy: 'I clean up surprisingly well. Mix body parts and accessories in the WØrkshop, save a loadout, and equip it to change what I wear across the NetwØrk.',
    targets: ['.degen-loadout'], waypoint: [49, 43], emote: 'the-double',
  },
  {
    id: 'life', path: routes.degen, title: 'Bad DecisiØns',
    copy: 'Tap me for Bad DecisiØns. I start at Level 1 and trips earn me XP. Some bring back CØin or cosmetics. D2D is how I deliver messages to friends’ DeØens. Use Idle Toggle when you want me to sit still.',
    targets: ['.deoen-life-window .life-progress', '.deoen-radial button:nth-child(2)', '.deoen-hit'], waypoint: [58, 42], pose: 'wave',
  },
  {
    id: 'coin', path: routes.degen, title: 'CØin',
    copy: 'CØin is your shared account currency across CRASHØUT NETWØRK and supported games. Your balance lives up here. I prefer the term “our money.”',
    targets: ['.app-header .economy-balance'], waypoint: [82, 32], pose: 'wave',
  },
  {
    id: 'exchange', path: routes.shop, title: 'The Exchange',
    copy: 'Spend CØin on DeØen pieces, profile cosmetics, game-specific gear and collectibles. Bought items are bound to your account and show up in your Vault. I’m just looking. Mostly.',
    targets: ['.launch-feature-content', '.exchange-hero-copy', '.exchange-page .experience-tabs'], waypoint: [32, 53], emote: 'the-double',
  },
  {
    id: 'rarity', path: routes.shop + '/all', title: 'Rarity and fashion tiers',
    copy: 'The Exchange labels cosmetics CØMMØN, RARE, LEGENDARY or DeØen. Collections also show their fashion tiers, Ð, A and Ø. Open Filters to narrow the catalog. If I stare at something long enough, does that count as owning it?',
    targets: ['.collection-tools [aria-controls="collection-filters"]', '.launch-kicker', '.exchange-page .experience-tabs'], waypoint: [68, 47], emote: 'bad-call',
  },
  {
    id: 'feed', path: routes.feed, title: 'AfterhØurs',
    copy: 'This is the heart of the NetwØrk. Write a post, choose who sees it, or attach an MP4 or WebM reel. Bring your best game highlights. Your most humiliating ones will also do.',
    targets: ['.feed-composer .hangout-file', '.feed-composer', '.feed-header h1'], waypoint: [68, 38], pose: 'wave',
  },
  {
    id: 'community', path: routes.feed, title: 'Find your people',
    copy: 'React or open a post’s replies to get into the conversation. Friends shows posts from your circle, and Clips has gameplay reels. Come for the highlights. Stay for the questionable commentary.',
    targets: ['.feed-stream article .feed-post-actions', '.feed-tabs'], waypoint: [50, 46], emote: 'the-double',
  },
  {
    id: 'games', path: routes.destinations, title: 'The Ø',
    copy: 'Here’s the current game lineup. Check the live badges for what you can play today. Supported games use your NetwØrk account, shared CØin and compatible account-bound progression. I call dibs on your chair.',
    targets: ['.the-o-lineup .the-o-status', '#directory-heading'], waypoint: [72, 43], pose: 'sit',
  },
  {
    id: 'radio', path: routes.radio, title: 'CrashØut FM',
    copy: 'Need a soundtrack for your bad ideas? Hit play on CrashØut FM or skip to another track. It keeps playing while you roam. I’ll spare you the dance moves until you press play.',
    targets: ['.fm-panel .fm-controls', '.fm-panel summary'], waypoint: [76, 50], pose: 'idle',
  },
  {
    id: 'home', path: routes.home, title: 'Release the menace',
    copy: 'That’s it. You’re one of us now. Go make friends, earn CØin, get into a game or send me out to cause problems. I’m off the leash now. You’ve been warned.',
    targets: ['.personal-home h1'], waypoint: [72, 38], pose: 'wave',
  },
];
