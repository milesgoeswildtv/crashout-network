import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useMotion } from './Motion';
import './acid-trip.css';

type Scene = 'gate' | 'signin' | 'network' | 'quiet';

export default function NetworkLayout({ scene, children }: { scene: Scene; children: ReactNode }) {
  const motion = useMotion();
  const paused = motion?.settings.profile === 'dead' || motion?.settings.switches.atmosphere === false;
  const backdrop = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const node = backdrop.current!;
    const sync = () => node.toggleAttribute('data-page-hidden', document.hidden);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);

  return <>
    <div ref={backdrop} className="co-atmosphere" data-scene={scene}
      data-motion={paused ? 'paused' : undefined} aria-hidden="true">
      <span className="co-atmosphere__light co-atmosphere__light--violet" />
      <span className="co-atmosphere__light co-atmosphere__light--lime" />
      <span className="co-atmosphere__symbol" />
      <span className="co-atmosphere__finish" />
    </div>
    <div className="network-foreground">{children}</div>
  </>;
}
