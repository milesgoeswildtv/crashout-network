import type { ComponentType, ReactNode } from 'react';
import type { EconomyState } from './NetworkEconomy';
import type { Profile } from './NetworkHub';

export const previewRooms = {
  network: { title: 'Afterhours', description: 'Posts from the Network' },
  friends: { title: 'The lounge', description: 'Posts from your circle' },
} as const;
export type PreviewRoom = keyof typeof previewRooms;
export type PreviewFrameProps = {
  active: string;
  routeKey: string;
  room: PreviewRoom | null;
  profile: Profile | null;
  signedIn: boolean;
  staff: boolean;
  unreadCount: number | null;
  economy: EconomyState;
  leftCollapsed: boolean;
  toggleLeft: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  children: ReactNode;
};
export type PreviewRailProps = {
  active: string;
  userId?: string;
  onSignIn: () => void;
  children: ReactNode;
};
export type AppPreview = {
  Frame: ComponentType<PreviewFrameProps>;
  Rail: ComponentType<PreviewRailProps>;
  ArenaIntro: ComponentType;
};
