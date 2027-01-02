import { parseManifest, stationAssetUrl } from './manifest.js';

export const stationPreferenceKey = 'crashout.station.v1';
const defaults = { enabled: true, volume: .52, muted: false, playlistId: null };

function preferences(input = {}) {
  return {
    enabled: input.enabled !== false,
    volume: Number.isFinite(input.volume) ? Math.min(1, Math.max(0, input.volume)) : defaults.volume,
    muted: input.muted === true,
    playlistId: typeof input.playlistId === 'string' ? input.playlistId : null
  };
}

function read(adapter) {
  try { return preferences(adapter.read() || {}); } catch { return defaults; }
}

function localPreferences() {
  return {
    read: () => ({
      ...JSON.parse(globalThis.localStorage.getItem(stationPreferenceKey)),
      playlistId: globalThis.sessionStorage.getItem(stationPreferenceKey)
    }),
    write: ({ playlistId, ...mix }) => {
      globalThis.localStorage.setItem(stationPreferenceKey, JSON.stringify(mix));
      if (playlistId) globalThis.sessionStorage.setItem(stationPreferenceKey, playlistId);
      else globalThis.sessionStorage.removeItem(stationPreferenceKey);
    }
  };
}

export function createStation({
  manifestUrl, baseUrl = globalThis.location?.href, fetcher = globalThis.fetch,
  createMedia = () => new Audio(), preferenceAdapter = localPreferences(), getAudioContext, defaultPlaylistId
}) {
  const listeners = new Set();
  const initialPreferences = read(preferenceAdapter);
  let state = { status: 'idle', error: '', playlists: [], playlistId: null, track: null, index: -1,
    duration: null, elapsed: 0, preferences: initialPreferences, outputMode: null };
  let media, context, output, ownedContext, pendingLoad, controller, bufferTimer;
  let disposed = false, intended = false, attempt = 0, playlist = null, sourceIndex = 0;
  let autoplayPending = true;
  let sources = [], loadedTrack = null, masterLevel = 1, duckLevel = 1;

  function publish(changes) {
    if (Object.entries(changes).every(([key, value]) => Object.is(state[key], value))) return;
    state = { ...state, ...changes };
    if (state.status !== 'buffering') {
      clearTimeout(bufferTimer);
      bufferTimer = null;
    }
    for (const listener of listeners) listener();
  }

  function level() {
    const { volume, muted } = state.preferences;
    return muted ? 0 : volume * masterLevel * duckLevel;
  }

  function applyLevel() {
    if (!media) return;
    const gain = level();
    media.muted = gain === 0;
    if (output) {
      output.gain.setTargetAtTime(gain, context.currentTime, .065);
    } else {
      media.volume = gain;
    }
  }

  function updatePosition() {
    if (media.paused && !intended) return;
    const duration = Number.isFinite(media.duration) ? media.duration : state.track?.duration ?? null;
    publish({ elapsed: Math.floor(media.currentTime), duration });
  }

  function resumeContext() {
    if (context?.state !== 'running') Promise.resolve(context?.resume()).catch(() => {});
  }

  function waitForAudio() {
    publish({ status: 'buffering' });
    if (bufferTimer) return;
    bufferTimer = setTimeout(() => {
      bufferTimer = null;
      if (intended) sourceFailed();
    }, 16000);
  }

  function contextChanged() {
    if (context.state === 'interrupted' && intended) {
      pause();
      publish({ error: 'Audio was interrupted. Press Play to resume.' });
    }
  }

  const mediaEvents = {
    playing: () => {
      if (intended && !media.paused) publish({ status: 'playing', error: '' });
    },
    waiting: () => { if (intended) waitForAudio(); },
    stalled: () => { if (intended && media.readyState < 3) waitForAudio(); },
    pause: () => {
      if (media.paused && !media.ended && state.status === 'playing') {
        intended = false;
        publish({ status: 'paused' });
      }
    },
    ended: () => { if (intended && media.ended) move(1); },
    error: () => {
      if (intended && media.error) {
        // The play() rejection and the media error can describe the same failed source.
        // Defer the event so the rejected attempt is handled only once.
        const current = attempt;
        queueMicrotask(() => { if (current === attempt && intended && media.error) sourceFailed(); });
      }
    },
    timeupdate: updatePosition,
    durationchange: updatePosition
  };

  function prepareMedia() {
    if (media) return;
    media = createMedia();
    media.preload = 'none';
    media.setAttribute?.('playsinline', '');
    for (const [event, handler] of Object.entries(mediaEvents)) media.addEventListener(event, handler);

    try {
      const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
      context = getAudioContext ? getAudioContext() : AudioContext ? new AudioContext() : null;
      ownedContext = getAudioContext ? null : context;
      if (context) {
        const gain = context.createGain();
        gain.gain.value = level();
        context.createMediaElementSource(media).connect(gain);
        gain.connect(context.destination);
        output = gain;
        media.crossOrigin = 'anonymous';
      }
    } catch {
      output = null;
    }
    context?.addEventListener?.('statechange', contextChanged);
    publish({ outputMode: output ? 'web-audio' : 'media' });
    applyLevel();
  }

  function pause() {
    intended = false;
    attempt++;
    media?.pause();
    if (state.track) publish({ status: 'paused', error: '' });
  }

  function selectTrack(index) {
    const track = playlist?.tracks[index] ?? null;
    if (media && loadedTrack) {
      media.pause();
      media.removeAttribute('src');
      media.load();
    }
    loadedTrack = null;
    sourceIndex = 0;
    publish({ track, index: track ? index : -1,
      duration: track?.duration ?? null, elapsed: 0, status: track ? 'ready' : 'empty', error: '' });
  }

  function choosePlaylist(id) {
    pause();
    playlist = state.playlists.find(item => item.id === id) ?? null;
    publish({ playlistId: playlist?.id ?? null });
    selectTrack(0);
  }

  function sourceFailed() {
    if (!intended) return;
    if (sourceIndex + 1 < sources.length) {
      sourceIndex++;
      playSource();
      return;
    }
    intended = false;
    attempt++;
    media.pause();
    publish({ status: 'error', error: 'This audio could not be loaded. Retry or skip to the next track.' });
  }

  function playSource() {
    const current = ++attempt;
    clearTimeout(bufferTimer);
    bufferTimer = null;
    publish({ error: '' });
    waitForAudio();
    if (media.src !== sources[sourceIndex].url) media.src = sources[sourceIndex].url;
    if (media.ended) media.currentTime = 0;
    // Both operations start within the click activation. Awaiting a fetch here can lose it on Safari.
    resumeContext();
    Promise.resolve(media.play()).then(() => {
      if (intended && current === attempt && !media.paused) publish({ status: 'playing', error: '' });
    }).catch(error => {
      if (current !== attempt || !intended) return;
      if (error?.name === 'NotAllowedError') {
        intended = false;
        publish({ status: 'blocked', error: 'Playback needs a tap. Press Play to try again.' });
      } else {
        sourceFailed();
      }
    });
  }

  function play() {
    if (disposed || !state.preferences.enabled || !state.track) return false;
    if (intended) return true;
    prepareMedia();
    if (loadedTrack !== state.track) {
      loadedTrack = state.track;
      sources = state.track.sources.filter(source => media.canPlayType(source.type));
      sourceIndex = 0;
    }
    if (!sources.length) {
      publish({ status: 'error', error: 'This browser does not support the published audio formats.' });
      return false;
    }
    if (state.status === 'error') {
      sourceIndex = 0;
      media.load();
    }
    intended = true;
    playSource();
    return true;
  }

  function move(direction) {
    if (!playlist?.tracks.length) return;
    const continuePlaying = intended || state.status === 'error';
    const wasPaused = state.status === 'paused';
    pause();
    selectTrack((state.index + direction + playlist.tracks.length) % playlist.tracks.length);
    if (continuePlaying) play();
    else if (wasPaused) publish({ status: 'paused' });
  }

  async function load() {
    if (disposed) return;
    if (pendingLoad) return pendingLoad;
    controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    publish({ status: 'loading', error: '' });
    pendingLoad = Promise.resolve().then(async () => {
      try {
        const url = stationAssetUrl(manifestUrl, baseUrl);
        const response = await fetcher(url, { signal: controller.signal, credentials: 'omit', cache: 'no-cache' });
        if (!response.ok) throw new Error('Catalog unavailable.');
        const catalog = parseManifest(await response.json(), response.url || url);
        if (disposed) return;
        publish({ playlists: catalog.playlists });
        const preferred = state.preferences.playlistId;
        const selected = catalog.playlists.find(item => item.id === preferred && item.tracks.length)
          ?? catalog.playlists.find(item => item.id === defaultPlaylistId && item.tracks.length)
          ?? catalog.playlists.find(item => item.id === catalog.defaultPlaylist && item.tracks.length)
          ?? catalog.playlists.find(item => item.tracks.length);
        choosePlaylist(selected?.id);
      } catch {
        if (!disposed) publish({ status: 'error', error: 'The station catalog is unavailable. Try reloading it.' });
      } finally {
        clearTimeout(timeout);
        pendingLoad = null;
      }
    });
    return pendingLoad;
  }

  function setPreferences(changes, { persist = true } = {}) {
    const values = preferences({ ...state.preferences, ...changes });
    if (Object.keys(values).every(key => Object.is(state.preferences[key], values[key]))) return;
    const playlistChanged = state.preferences.playlistId !== values.playlistId;
    publish({ preferences: values });
    if (playlistChanged && state.playlists.some(item => item.id === values.playlistId)) choosePlaylist(values.playlistId);
    if (!values.enabled && intended) pause();
    applyLevel();
    if (persist) {
      try { preferenceAdapter.write(values); } catch { /* Session settings still apply. */ }
    }
  }

  function startAutoplay() {
    if (state.status === 'idle') void load();
    const onGesture = event => {
      if (!event.isTrusted || !autoplayPending || state.status !== 'ready' || !level()) return;
      if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
      if (event.target?.closest?.('[data-fm-controls], input, select, textarea, [contenteditable]')) return;
      if (play()) autoplayPending = false;
    };
    window.addEventListener('click', onGesture, true);
    window.addEventListener('keydown', onGesture, true);
    return () => {
      window.removeEventListener('click', onGesture, true);
      window.removeEventListener('keydown', onGesture, true);
    };
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => state,
    load, startAutoplay,
    play() { autoplayPending = false; return play(); },
    pause() { autoplayPending = false; pause(); },
    next: () => move(1), previous: () => move(-1), setPreferences,
    setPlaylist(id) {
      if (id === state.playlistId || !state.playlists.some(item => item.id === id)) return;
      const continuePlaying = intended;
      const wasPaused = state.status === 'paused';
      setPreferences({ playlistId: id });
      if (id !== state.playlistId) choosePlaylist(id);
      if (continuePlaying) play();
      else if (wasPaused && state.track) publish({ status: 'paused' });
    },
    setMix({ master = 1, duck = 1 } = {}) {
      masterLevel = Math.min(1, Math.max(0, master));
      duckLevel = Math.min(1, Math.max(0, duck));
      applyLevel();
    },
    destroy() {
      disposed = true;
      controller?.abort();
      pause();
      if (media) {
        for (const [event, handler] of Object.entries(mediaEvents)) media.removeEventListener(event, handler);
        media.removeAttribute('src');
        media.load();
      }
      context?.removeEventListener?.('statechange', contextChanged);
      output?.disconnect();
      Promise.resolve(ownedContext?.close()).catch(() => {});
      listeners.clear();
    }
  };
}
