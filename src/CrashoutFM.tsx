import { useEffect, useRef, useState } from 'react';
import { AudioLines, Radio, SkipBack, SkipForward } from 'lucide-react';
import { requestError } from './hangout';

type Track = { title: string; artist: string; src: string };

function validTracks(data: unknown): Track[] {
  if (!Array.isArray(data)) throw new Error('The station playlist is invalid.');
  return data.map(track => {
    if (!track || typeof track.title !== 'string' || !track.title.trim()
      || typeof track.artist !== 'string' || typeof track.src !== 'string'
      || !(track.src.startsWith('/audio/') && !track.src.includes('..') || /^https:\/\/[^\s]+$/.test(track.src))) {
      throw new Error('The station playlist contains an invalid track.');
    }
    return { title: track.title, artist: track.artist, src: track.src };
  });
}

export default function CrashoutFM() {
  const [tracks, setTracks] = useState<Track[]>();
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const audio = useRef<HTMLAudioElement>(null);
  const playNext = useRef(false);
  const track = tracks?.[index];

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/audio/playlist.json', { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error('The station playlist could not be loaded.');
      return response.json() as Promise<unknown>;
    }).then(data => setTracks(validTracks(data))).catch(cause => {
      if (!controller.signal.aborted) setError(requestError(cause));
    });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (!playNext.current || !track || !audio.current) return;
    playNext.current = false;
    void audio.current.play().catch(() => setError('Playback could not start. Press play to retry.'));
  }, [track]);

  function move(direction: number, autoplay = playing) {
    if (!tracks || tracks.length < 2) return;
    playNext.current = autoplay;
    setError('');
    setIndex(current => (current + direction + tracks.length) % tracks.length);
  }

  return <section className="hangout-panel-section fm-panel" aria-labelledby="fm-title">
    <div className="hangout-section-heading">
      <h2 id="fm-title"><Radio size={18} aria-hidden="true" /> CrashØut FM</h2>
      {playing && <AudioLines size={20} className="fm-signal" aria-hidden="true" />}
    </div>
    {track ? <>
      <div className="fm-track"><strong>{track.title}</strong><small>{track.artist}</small></div>
      <audio ref={audio} aria-label="CrashØut FM playback" src={track.src} controls preload="metadata"
        onPlay={() => { setPlaying(true); setError(''); }} onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); move(1, true); }}
        onError={() => { setPlaying(false); setError('This track could not be loaded.'); }} />
      {tracks && tracks.length > 1 && <div className="hangout-actions fm-controls">
        <button className="hangout-icon" aria-label="Previous track" onClick={() => move(-1)}><SkipBack size={17} /></button>
        <span>{index + 1} / {tracks.length}</span>
        <button className="hangout-icon" aria-label="Next track" onClick={() => move(1)}><SkipForward size={17} /></button>
      </div>}
    </> : !error && <p className="hangout-empty">{tracks ? 'Off air. The first tracks are on the way.' : 'Tuning in…'}</p>}
    {error && <div className="hangout-empty"><p role="alert">{error}</p>
      <button className="hangout-action" onClick={() => {
        setError('');
        if (track && audio.current) audio.current.load();
        else setAttempt(value => value + 1);
      }}>Try again</button>
    </div>}
  </section>;
}
