import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pause, Play } from 'lucide-react';
import { useActiveFigure } from './ActiveFigure';
import { useScenePlayback } from './ResidentLayer';

export function HomeScene({ children }: { children: ReactNode }) {
  const { error, refresh } = useActiveFigure();
  const { canAnimate, moving, paused, toggle } = useScenePlayback();
  const [visible, setVisible] = useState(false);
  const scene = useRef<HTMLElement>(null);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(scene.current!);
    return () => observer.disconnect();
  }, []);
  return <section ref={scene} className="member-home-hero" aria-labelledby="member-handle" data-moving={moving && visible}>
    <div className="home-room" aria-hidden="true" />
    <div className="home-sign" aria-hidden="true"><i /></div>
    {children}
    {error && <div className="home-load-error" role="status">Couldn’t load your DeØen. <button onClick={refresh}>Retry</button></div>}
    {canAnimate && <button className="scene-motion" aria-label={paused ? 'Resume scene motion' : 'Pause scene motion'}
      onClick={toggle}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>}
  </section>;
}
