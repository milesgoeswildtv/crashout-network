import type { CommunityCue, Effect } from './config';

type Source =
  | { format: 'png-sequence'; frames: readonly string[]; fps: number }
  | { format: 'spritesheet'; src: string; columns: number; rows: number; frames: number; fps: number }
  | { format: 'webp' | 'apng' | 'svg'; src: string }
  | { format: 'video'; sources: readonly { src: string; type: string }[] }
  | { format: 'audio'; src: string; volume?: number };

export type AssetSpec = {
  source: Source;
  duration: number;
  fallback?: string;
  anchor?: readonly [number, number];
  origin?: readonly [number, number];
  width?: number;
  ratio?: number;
  scale?: number;
  opacity?: number;
  glow?: string;
  blend?: string;
  speed?: number;
  loop?: boolean;
};

export type PlaybackReason = 'completed' | 'cancelled' | 'fallback' | 'unavailable';
export type PlaybackClock = {
  schedule: (key: string, delay: number, task: () => void) => void;
  unschedule: (key: string) => void;
};

type Decoder = {
  tracks: { ready: Promise<unknown>; selectedTrack: { frameCount: number } | null };
  close: () => void;
  decode: (options: { frameIndex: number }) => Promise<{ image: VideoFrame }>;
};
type DecoderConstructor = new (options: { data: ArrayBuffer; type: string }) => Decoder;

function localSource(value: string) {
  const url = new URL(value, location.href);
  if (url.origin !== location.origin || !['https:', 'http:'].includes(url.protocol)) throw new Error('Asset URLs must be same-origin.');
  return url.href;
}

const bounded = (value: number, min: number, max: number, fallback: number) =>
  Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;

export function playAsset(
  clock: PlaybackClock, key: string, parent: HTMLElement, asset: AssetSpec,
  completed: (result: PlaybackReason) => void,
) {
  const abort = new AbortController();
  const overlay = document.createElement('div');
  const [left, top] = asset.anchor ?? [50, 50];
  const [originX, originY] = asset.origin ?? [50, 50];
  const scale = bounded(asset.scale ?? 1, .1, 3, 1);
  const speed = bounded(asset.speed ?? 1, .25, 3, 1);
  let running = true;
  let decoder: Decoder | undefined;
  let media: HTMLMediaElement | undefined;
  let timeline: Animation | undefined;
  overlay.className = 'vfx-custom-layer';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.inert = true;
  Object.assign(overlay.style, {
    left: left + '%', top: top + '%', width: (asset.width ?? 120) + 'px',
    aspectRatio: String(asset.ratio ?? 1), transform: `translate(${-originX}%, ${-originY}%) scale(${scale})`,
    opacity: String(bounded(asset.opacity ?? .65, 0, 1, .65)), mixBlendMode: asset.blend ?? 'normal',
    filter: asset.glow ? `drop-shadow(${asset.glow})` : 'none',
  });
  parent.append(overlay);

  function finish(reason: PlaybackReason) {
    if (!running) return;
    running = false;
    abort.abort();
    clock.unschedule(key);
    timeline?.cancel();
    decoder?.close();
    if (media) {
      media.pause();
      media.removeAttribute('src');
      media.load();
    }
    overlay.remove();
    completed(reason);
  }

  function display(image: HTMLElement) {
    if (running) overlay.replaceChildren(image);
  }
  function endAfter(duration: number, reason: PlaybackReason = 'completed') {
    clock.schedule(key, duration, () => finish(reason));
  }
  function fallback() {
    if (!running) return;
    if (!asset.fallback) { finish('unavailable'); return; }
    media?.pause();
    const image = new Image();
    image.alt = '';
    image.onerror = () => finish('unavailable');
    image.onload = () => {
      display(image);
      endAfter(Math.min(asset.duration || 700, 1500), 'fallback');
    };
    try { image.src = localSource(asset.fallback); }
    catch { finish('unavailable'); }
  }

  async function start() {
    const source = asset.source;
    if (source.format === 'audio' || source.format === 'video') {
      const player = document.createElement(source.format);
      media = player;
      player.preload = 'metadata';
      player.playbackRate = speed;
      player.loop = !!asset.loop;
      if (source.format === 'video') {
        const playable = source.sources.find(option => player.canPlayType(option.type));
        if (!playable) throw new Error('Unsupported video format.');
        (player as HTMLVideoElement).playsInline = true;
        player.muted = true;
        player.src = localSource(playable.src);
        display(player);
      } else {
        player.src = localSource(source.src);
        player.volume = bounded(source.volume ?? .12, 0, .2, .12);
      }
      player.addEventListener('error', fallback, { once: true, signal: abort.signal });
      player.addEventListener('ended', () => finish('completed'), { once: true, signal: abort.signal });
      await player.play();
      return;
    }
    if (source.format === 'spritesheet') {
      const sheet = new Image();
      sheet.src = localSource(source.src);
      await sheet.decode();
      if (!running) return;
      const count = Math.min(source.frames, source.columns * source.rows, 500);
      if (count < 1 || source.fps <= 0) throw new Error('Invalid sprite metadata.');
      const frame = document.createElement('div');
      frame.className = 'vfx-sprite';
      frame.style.backgroundImage = `url(${JSON.stringify(sheet.src)})`;
      frame.style.backgroundSize = `${source.columns * 100}% ${source.rows * 100}%`;
      const keyframes = Array.from({ length: count + 1 }, (_, index) => {
        const cell = Math.min(index, count - 1);
        return {
          offset: index / count, easing: 'steps(1,end)',
          backgroundPosition: `${(cell % source.columns) * 100 / Math.max(source.columns - 1, 1)}% ${Math.floor(cell / source.columns) * 100 / Math.max(source.rows - 1, 1)}%`,
        };
      });
      display(frame);
      timeline = frame.animate(keyframes, { duration: count * 1000 / source.fps / speed, iterations: asset.loop ? Infinity : 1 });
      timeline.onfinish = () => finish('completed');
      return;
    }
    if (source.format === 'png-sequence') {
      if (!source.frames.length || source.frames.length > 120 || source.fps <= 0) throw new Error('Invalid frame sequence.');
      const frames = await Promise.all(source.frames.map(async path => {
        const image = new Image();
        image.alt = '';
        image.src = localSource(path);
        await image.decode();
        return image;
      }));
      const frameDelay = Math.max(16, 1000 / source.fps / speed);
      let index = 0;
      function next() {
        if (!running) return;
        display(frames[index]);
        index += 1;
        clock.schedule(key, frameDelay, () => {
          if (index >= frames.length && !asset.loop) finish('completed');
          else { index %= frames.length; next(); }
        });
      }
      next();
      return;
    }
    if (source.format === 'svg') {
      const image = new Image();
      image.alt = '';
      image.src = localSource(source.src);
      await image.decode();
      display(image);
      if (running && !asset.loop) endAfter(asset.duration / speed);
      return;
    }
    const FrameDecoder = (globalThis as unknown as { ImageDecoder?: DecoderConstructor }).ImageDecoder;
    if (!FrameDecoder) throw new Error('Frame-controlled decoding is unavailable.');
    const response = await fetch(localSource(source.src), { signal: abort.signal });
    if (!response.ok) throw new Error('Could not load visual clip.');
    const bytes = await response.arrayBuffer();
    if (!running) return;
    decoder = new FrameDecoder({ data: bytes, type: source.format === 'webp' ? 'image/webp' : 'image/png' });
    await decoder.tracks.ready;
    const count = decoder.tracks.selectedTrack?.frameCount ?? 0;
    if (!count || count > 120) throw new Error('Unsupported visual clip length.');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is unavailable.');
    let index = 0;
    async function next() {
      if (!running || !decoder || !context) return;
      const { image } = await decoder.decode({ frameIndex: index });
      try {
        if (!running) return;
        if (canvas.width !== image.displayWidth || canvas.height !== image.displayHeight) {
          canvas.width = image.displayWidth;
          canvas.height = image.displayHeight;
        }
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0);
        if (!canvas.isConnected) display(canvas);
        index += 1;
        const delay = Math.max(16, (image.duration ? image.duration / 1000 : asset.duration / count) / speed);
        clock.schedule(key, delay, () => {
          if (index >= count && !asset.loop) finish('completed');
          else { index %= count; void next().catch(fallback); }
        });
      } finally {
        image.close();
      }
    }
    await next();
  }

  void start().catch(fallback);
  return () => finish('cancelled');
}

type AssetSlot = { target: string; trigger: Effect | CommunityCue; asset: AssetSpec | null };

// Delivery slots. The supplied asset bundle has no authored media for these effects.
export const assetSlots: Record<string, AssetSlot> = {
  'liquid-deformation': { target: 'wordmark', trigger: 'drip', asset: null },
  'drop-separation': { target: 'wordmark', trigger: 'drip', asset: null },
  'liquid-bubbles': { target: 'arena', trigger: 'arena-focus', asset: null },
  'bubble-burst': { target: 'arena', trigger: 'launch-ignition', asset: null },
  'toxic-impact': { target: 'arena', trigger: 'match-start', asset: null },
  'electrical-discharge': { target: 'fixture', trigger: 'sparks', asset: null },
  'glass-fracture': { target: 'arena', trigger: 'callout-incoming', asset: null },
  'tube-rupture': { target: 'fixture', trigger: 'power-loss', asset: null },
  'environmental-audio': { target: 'field', trigger: 'control', asset: null },
};
