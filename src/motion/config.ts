export const profiles = {
  dead: { strength: 0, interval: 3, ambientBudget: 0, particles: 0 },
  residual: { strength: .38, interval: 1.65, ambientBudget: 1, particles: 1 },
  alive: { strength: .76, interval: 1, ambientBudget: 2, particles: 3 },
  overload: { strength: 1, interval: .68, ambientBudget: 3, particles: 5 },
} as const;

export type MotionProfile = keyof typeof profiles;

export const controls = {
  cinematics: 'Cinematic sequences',
  particles: 'Dust and debris',
  flicker: 'Electrical instability',
  atmosphere: 'Atmospheric movement',
  automatic: 'Local-time atmosphere',
  interface: 'Control and navigation feedback',
  community: 'Community and challenge feedback',
  rare: 'Rare electrical events',
  drips: 'Toxic drips',
  custom: 'Custom visual assets',
  audio: 'Environmental audio',
} as const;

export const wordmarkChannels = {
  'word-c': 'C · upper left',
  'word-a': 'A · crossbar',
  'word-t': 'T · lower spike',
  'word-e': 'NETWØRK E · bottom stroke',
  'word-o': 'Primary Ø · source and reflections',
} as const;

export type Control = keyof typeof controls;
export type WordmarkChannel = keyof typeof wordmarkChannels;
type Switch = Control | WordmarkChannel;
export type MotionSettings = {
  profile: MotionProfile;
  lastActive: Exclude<MotionProfile, 'dead'>;
  switches: Partial<Record<Switch, boolean>>;
};

export const atmosphere = {
  daylight: { violet: .22, green: .14, cadence: 1.26 },
  evening: { violet: .41, green: .19, cadence: .98 },
  afterhours: { violet: .37, green: .24, cadence: .82 },
  fixed: { violet: .31, green: .17, cadence: 1 },
} as const;

export function localAtmosphere(hour: number) {
  return hour < 6 ? 'afterhours' : hour < 18 ? 'daylight' : 'evening';
}

export const defaults: MotionSettings = { profile: 'alive', lastActive: 'alive', switches: {} };
export const settingsKey = 'crashout.motion.v1';

export function readMotionSettings(): MotionSettings {
  try {
    const stored = localStorage.getItem(settingsKey);
    if (!stored) return localStorage.getItem('crashout.asset08.effects') === 'off'
      ? { ...defaults, profile: 'dead' } : defaults;
    const value = JSON.parse(stored) as Partial<MotionSettings>;
    const profile = value.profile && Object.hasOwn(profiles, value.profile) ? value.profile : defaults.profile;
    const lastActive = value.lastActive && value.lastActive !== ('dead' as MotionProfile) && Object.hasOwn(profiles, value.lastActive)
      ? value.lastActive : defaults.lastActive;
    const switches = Object.fromEntries(
      [...Object.keys(controls), ...Object.keys(wordmarkChannels)]
        .filter(key => typeof value.switches?.[key as Switch] === 'boolean')
        .map(key => [key, value.switches?.[key as Switch]]),
    );
    return { profile, lastActive, switches };
  } catch {
    return defaults;
  }
}

// Fixed effect IDs make individual installations and QA overrides explicit.
export const effectRules = {
  ignition: ['cinematics', 1800, 0],
  'enter-arena': ['cinematics', 820, 0],
  'return-network': ['cinematics', 640, 0],
  'launch-ignition': ['cinematics', 650, 900],
  'match-ignition': ['cinematics', 650, 900],
  navigation: ['interface', 470, 180],
  control: ['interface', 340, 170],
  'arena-focus': ['interface', 530, 700],
  dialog: ['interface', 250, 180],
  'social-notice': ['community', 560, 1300],
  'competitive-notice': ['community', 590, 1300],
  'callout-incoming': ['community', 590, 1600],
  'callout-accepted': ['community', 620, 900],
  'community-activity': ['community', 620, 2300],
  'community-milestone': ['community', 690, 2300],
  tube: ['flicker', 1450, 1600],
  led: ['flicker', 1100, 1300],
  'word-c': ['flicker', 1550, 0],
  'word-a': ['flicker', 1340, 0],
  'word-t': ['flicker', 1580, 0],
  'word-e': ['flicker', 1430, 0],
  'word-o': ['flicker', 1640, 0],
  drift: ['atmosphere', 17500, 0],
  dust: ['particles', 5300, 0],
  sparks: ['rare', 660, 2400],
  seam: ['rare', 950, 2400],
  'power-loss': ['rare', 1760, 2400],
  'failed-ignition': ['rare', 1520, 2400],
  'line-interference': ['rare', 840, 2400],
  drip: ['drips', 1740, 8000],
} satisfies Record<string, readonly [Control, number, number]>;

export type Effect = keyof typeof effectRules;

export type CommunityCue =
  | 'member-online' | 'member-offline' | 'member-idle' | 'private-message' | 'typing'
  | 'notification' | 'community-activity' | 'occupancy' | 'challenge-incoming' | 'challenge-accepted'
  | 'match-start' | 'match-end' | 'community-milestone';

export type MotionTier = 'identity' | 'content' | 'utility';
