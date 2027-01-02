import { useEffect, useId, useSyncExternalStore } from 'react';
import { AudioLines, Radio, SkipBack, SkipForward } from 'lucide-react';
import { createStation, STATION_NAME, stationManifestUrl } from '../packages/crashout-station/index.js';

// The shell owns playback. The radio route and any secondary view subscribe to the same player.
const station = createStation({
  manifestUrl: import.meta.env.VITE_CRASHOUT_STATION_MANIFEST || stationManifestUrl,
  defaultPlaylistId: 'crashout-network',
});

if (import.meta.hot) import.meta.hot.dispose(() => station.destroy());

export const startStationAutoplay = () => station.startAutoplay();

export default function CrashoutFM() {
  const panelId = useId();
  const state = useSyncExternalStore(station.subscribe, station.getSnapshot);
  const { track, preferences } = state;
  const playing = state.status === 'playing' || state.status === 'buffering';
  const current = state.playlists.find(playlist => playlist.id === state.playlistId);

  useEffect(() => { if (station.getSnapshot().status === 'idle') void station.load(); }, []);

  return <section className="hangout-panel-section fm-panel" data-fm-controls data-playing={state.status === 'playing'} aria-label={STATION_NAME}>
    <details className="fm-chooser">
      <summary><Radio size={18} aria-hidden="true" /> {STATION_NAME}
        {current && <span className="fm-selection">{current.title}</span>}
        {playing && <AudioLines size={20} className="fm-signal" aria-hidden="true" />}
      </summary>
      <fieldset>
        <legend>Playlist</legend>
        {state.playlists.map(item => <label key={item.id}>
          <input type="radio" name={panelId + '-playlist'} checked={item.id === state.playlistId}
            disabled={!item.tracks.length} onChange={() => station.setPlaylist(item.id)} />
          {item.title}
        </label>)}
      </fieldset>
    </details>
    {track && <>
      <div className="fm-track"><strong>{track.title}</strong><small>{track.creator}</small></div>
      <span role="status" className="fm-status">{state.status === 'playing' ? 'Now playing' : state.status === 'buffering'
        ? 'Buffering audio…' : state.status === 'paused' ? 'Paused' : 'Ready to play'}</span>
      {state.duration && <progress className="fm-progress" aria-label="Track progress"
        value={Math.min(state.elapsed, state.duration)} max={state.duration} />}
      <div className="hangout-actions fm-controls">
        <button type="button" className="hangout-icon" aria-label="Previous track" onClick={station.previous}>
          <SkipBack size={17} aria-hidden="true" />
        </button>
        <button type="button" className="hangout-action" disabled={!preferences.enabled}
          onClick={playing ? station.pause : station.play}>
          {playing ? 'Pause FM' : state.status === 'error' ? 'Retry track' : 'Play FM'}
        </button>
        <button type="button" className="hangout-icon" aria-label="Next track" onClick={station.next}>
          <SkipForward size={17} aria-hidden="true" />
        </button>
      </div>
      <div className="hangout-actions fm-controls">
        <button type="button" className="hangout-action" aria-pressed={preferences.muted}
          onClick={() => station.setPreferences({ muted: !preferences.muted })}>Mute FM</button>
        <label>FM volume <input type="range" min="0" max="100" value={Math.round(preferences.volume * 100)}
          onChange={event => station.setPreferences({ volume: Number(event.target.value) / 100 })} /></label>
      </div>
    </>}
    {!track && !state.error && <p className="hangout-empty" role="status">
      {state.status === 'empty' ? 'Off air. The first tracks are on the way.' : 'Tuning in…'}
    </p>}
    {state.error && <div className="hangout-empty">
      <p role="alert">{state.error}</p>
      {!track && <button type="button" className="hangout-action" onClick={() => void station.load()}>Reload catalog</button>}
    </div>}
  </section>;
}
