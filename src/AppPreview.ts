import type { ComponentType, ReactNode } from 'react';

export type AppAppearance = {
  Brand: ComponentType;
  Backdrop: ComponentType;
  HangoutFixture: ComponentType;
  HangoutRail: ComponentType<{ userId?: string; onSignIn: () => void; children: ReactNode }>;
  ArenaIntro: ComponentType;
};
