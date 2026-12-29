import { avatarName } from './brand';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { assemble } from './rig';
import { createStage } from './stage';
import { collections, type Loadout, type Pose } from './domain';
import DegenPortrait from './Portrait';

export type ViewportActions = { reset(): void; orbit(angle: number): void; zoom(factor: number): void };

export default forwardRef<ViewportActions, { parts: Loadout; pose: Pose; poster?: string }>(
  function Viewport({ parts, pose, poster }, ref) {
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
      try { preview = createStage(element); }
      catch { setStatus('unavailable'); return; }
      stage.current = preview;
      mounted.current = new Map();
      let onScreen = true;
      const visibility = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; });
      visibility.observe(element);
      const resize = new ResizeObserver(([entry]) => preview.resize(entry.contentRect.width, entry.contentRect.height));
      resize.observe(element);
      function lost(event: Event) { event.preventDefault(); setStatus('unavailable'); }
      function restored() { setStatus('loading'); setRetry(value => value + 1); }
      element.addEventListener('webglcontextlost', lost);
      element.addEventListener('webglcontextrestored', restored);
      let frame = 0;
      let last = performance.now();
      function draw(now: number) {
        if (onScreen && !document.hidden) preview.draw(Math.min(.05, (now - last) / 1000));
        last = now;
        frame = requestAnimationFrame(draw);
      }
      frame = requestAnimationFrame(draw);
      return () => {
        cancelAnimationFrame(frame);
        visibility.disconnect();
        resize.disconnect();
        element.removeEventListener('webglcontextlost', lost);
        element.removeEventListener('webglcontextrestored', restored);
        preview.dispose();
        stage.current = undefined;
      };
    }, [retry]);
    useEffect(() => {
      const preview = stage.current;
      if (!preview) return;
      let current = true;
      void assemble(preview.rig, parts, mounted.current, () => current)
        .then(() => {
          if (!current) return;
          preview.modelsChanged();
          setStatus('ready');
        })
        .catch(() => { if (current) setStatus('unavailable'); });
      return () => { current = false; };
    }, [parts, retry]);
    useEffect(() => { stage.current?.setPose(pose); }, [pose, retry]);
    return <>
      <canvas ref={canvas} data-state={status} aria-label={`Interactive 3D ${avatarName}`} />
      {status !== 'ready' && <div className="degen-fallback">
        {poster || !parts.head ? <img src={poster ?? collections[0].poster} alt="" /> : <DegenPortrait head={parts.head} decorative />}
        {status === 'unavailable' && <button type="button" onClick={() => { setStatus('loading'); setRetry(v => v + 1); }}>Retry 3D preview</button>}
      </div>}
    </>;
  },
);
