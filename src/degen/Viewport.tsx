import { avatarName } from './brand';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { assemble } from './rig';
import { createStage } from './stage';
import { type Loadout, type Pose } from './domain';
import type { EmoteSelection } from './emotes/library';
import FigureFallback from './FigureFallback';

export type ViewportActions = { reset(): void; orbit(angle: number): void; zoom(factor: number): void };

export default forwardRef<ViewportActions, {
  parts: Loadout; pose: Pose; poster?: string; ambient?: boolean; facing?: number;
  emote?: EmoteSelection; reducedMotion?: boolean;
}>(
  function Viewport({ parts, pose, poster, ambient = false, facing = 1, emote, reducedMotion = false }, ref) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
    const [retry, setRetry] = useState(0);
    const stage = useRef<ReturnType<typeof createStage>>();
    const mounted = useRef<Parameters<typeof assemble>[2]>(new Map());
    useImperativeHandle(ref, () => ({
      reset: () => stage.current?.frame(),
      orbit: angle => stage.current?.orbit(angle),
      zoom: factor => stage.current?.zoom(factor),
    }), []);
    useEffect(() => {
      const element = canvas.current!;
      let preview: ReturnType<typeof createStage>;
      try { preview = createStage(element, true, ambient); }
      catch { setStatus('unavailable'); return; }
      stage.current = preview;
      mounted.current = new Map();
      let onScreen = false;
      let contextLost = false;
      let frame = 0;
      let last = 0;
      function draw(now: number) {
        if (!ambient || now - last >= 1000 / 30) {
          preview.draw(Math.min(.1, (now - last) / 1000));
          last = now;
        }
        frame = requestAnimationFrame(draw);
      }
      function sync() {
        cancelAnimationFrame(frame);
        if (!onScreen || document.hidden || contextLost) return;
        last = performance.now();
        frame = requestAnimationFrame(draw);
      }
      const visibility = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; sync(); });
      visibility.observe(element);
      document.addEventListener('visibilitychange', sync);
      const resize = new ResizeObserver(([entry]) => preview.resize(entry.contentRect.width, entry.contentRect.height));
      resize.observe(element);
      function lost(event: Event) { event.preventDefault(); contextLost = true; sync(); setStatus('unavailable'); }
      function restored() { setStatus('loading'); setRetry(value => value + 1); }
      element.addEventListener('webglcontextlost', lost);
      element.addEventListener('webglcontextrestored', restored);
      return () => {
        cancelAnimationFrame(frame);
        visibility.disconnect();
        document.removeEventListener('visibilitychange', sync);
        resize.disconnect();
        element.removeEventListener('webglcontextlost', lost);
        element.removeEventListener('webglcontextrestored', restored);
        preview.dispose();
        stage.current = undefined;
      };
    }, [retry, ambient]);
    useEffect(() => {
      const preview = stage.current;
      if (!preview) return;
      let current = true;
      void assemble(preview.rig, parts, mounted.current, () => current)
        .then(() => {
          if (!current) return;
          preview.modelsChanged(parts);
          setStatus('ready');
        })
        .catch(() => { if (current) setStatus('unavailable'); });
      return () => { current = false; };
    }, [parts, retry, ambient]);
    useEffect(() => {
      if (emote && status === 'ready') stage.current?.setEmote(emote.id, reducedMotion);
      else stage.current?.setPose(pose, facing);
    }, [pose, facing, retry, ambient, emote, reducedMotion, status]);
    return <>
      <canvas ref={canvas} data-state={status} data-emote={emote?.id} aria-hidden={ambient || undefined} aria-label={ambient ? undefined : `Interactive 3D ${avatarName}`} />
      {status !== 'ready' && <div className="degen-fallback">
        <FigureFallback parts={parts} poster={poster} />
        {status === 'unavailable' && !ambient && <button type="button" onClick={() => { setStatus('loading'); setRetry(v => v + 1); }}>Retry 3D preview</button>}
      </div>}
    </>;
  },
);
