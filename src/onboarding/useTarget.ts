import { useEffect, useState } from 'react';
import type { Stop } from './stops';

type Geometry = { x: number; y: number; width: number; height: number };
type Target = { stop: Stop; bounds?: Geometry; available: boolean; audioPlaying: boolean };

function findTarget(stop: Stop) {
  for (const selector of stop.targets) {
    const target = document.querySelector<HTMLElement>(selector);
    if (target?.getClientRects().length && !target.closest('[inert], [hidden]')) return target;
  }
}

export function scrollToTarget(stop: Stop) {
  const target = findTarget(stop);
  if (!target || target.closest('.resident-range, .deoen-radial, .deoen-life-window')) return;
  target.scrollIntoView({ block: 'center', behavior: 'instant' });
}

export function useTarget(stop?: Stop) {
  const [value, setValue] = useState<Target>();
  useEffect(() => {
    if (!stop) return;
    const active = stop;
    let frame = 0;
    let target: HTMLElement | undefined;
    let shown = false;
    const main = document.getElementById('main-content');
    const size = new ResizeObserver(schedule);
    function measure() {
      frame = 0;
      const element = findTarget(active);
      if (element !== target) {
        if (target) size.unobserve(target);
        target = element;
        if (target) size.observe(target);
      }
      if (target && !shown) {
        shown = true;
        const rect = target.getBoundingClientRect();
        if (rect.top < 64 || rect.bottom > innerHeight - 60) scrollToTarget(active);
      }
      const rect = target?.getBoundingClientRect();
      const x = Math.max(0, Math.round(rect?.left ?? 0));
      const y = Math.max(60, Math.round(rect?.top ?? 0));
      const width = Math.min(innerWidth, Math.round(rect?.right ?? 0)) - x;
      const height = Math.min(innerHeight, Math.round(rect?.bottom ?? 0)) - y;
      const bounds = width > 0 && height > 0 ? { x, y, width, height } : undefined;
      const audioPlaying = active.id === 'radio' && !!document.querySelector('.fm-panel[data-playing="true"]');
      setValue(previous => previous?.stop === active && previous.available === !!target && previous.audioPlaying === audioPlaying &&
        previous.bounds?.x === bounds?.x && previous.bounds?.y === bounds?.y &&
        previous.bounds?.width === bounds?.width && previous.bounds?.height === bounds?.height
        ? previous : { stop: active, bounds, available: !!target, audioPlaying });
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    const changes = new MutationObserver(schedule);
    if (main) {
      size.observe(main);
      changes.observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'data-playing'] });
    }
    // The life menu and app drawer can change outside main.
    if (stop.id === 'life') changes.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    document.addEventListener('play', schedule, true);
    document.addEventListener('pause', schedule, true);
    document.addEventListener('ended', schedule, true);
    const first = requestAnimationFrame(schedule);
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(frame);
      size.disconnect();
      changes.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      document.removeEventListener('play', schedule, true);
      document.removeEventListener('pause', schedule, true);
      document.removeEventListener('ended', schedule, true);
    };
  }, [stop]);
  return value?.stop === stop ? value : undefined;
}
