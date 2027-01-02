export const STATION_NAME: string;
export const stationManifestUrl: string;

export interface StationTrack {
  id: string;
  title: string;
  creator: string;
  program: string;
  duration: number | null;
}
export interface StationPlaylist { id: string; title: string; tracks: StationTrack[] }
export interface StationPreferences { enabled: boolean; volume: number; muted: boolean; playlistId: string | null }
export interface StationState {
  status: 'idle' | 'loading' | 'ready' | 'buffering' | 'playing' | 'paused' | 'blocked' | 'error' | 'empty';
  error: string;
  playlists: StationPlaylist[];
  playlistId: string | null;
  track: StationTrack | null;
  index: number;
  duration: number | null;
  elapsed: number;
  preferences: StationPreferences;
}
export interface Station {
  subscribe(listener: () => void): () => void;
  getSnapshot(): StationState;
  load(): Promise<void>;
  startAutoplay(): () => void;
  play(): boolean;
  pause(): void;
  previous(): void;
  next(): void;
  setPlaylist(id: string): void;
  setPreferences(values: Partial<StationPreferences>): void;
  destroy(): void;
}
export function createStation(options: { manifestUrl: string; defaultPlaylistId?: string }): Station;
