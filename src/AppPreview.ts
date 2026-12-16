import type { ComponentType, ReactNode } from 'react';

export type AppAppearance = {
  Brand: ComponentType;
  ArrivalBrand: ComponentType;
  Backdrop: ComponentType;
  HangoutFixture: ComponentType;
  HangoutRail: ComponentType<{ userId?: string; onSignIn: () => void; children: ReactNode }>;
  ArenaIntro: ComponentType;
};
