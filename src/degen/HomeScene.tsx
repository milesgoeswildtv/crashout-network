import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Pause, Play } from 'lucide-react';
import { useMotion } from '../motion/Motion';
import { useActiveFigure } from './ActiveFigure';
import { loadoutPresentation, type Loadout, type Pose } from './domain';
import FigureFallback from './FigureFallback';

const Viewport = lazy(() => import('./Viewport'));
const activities = ['sit', 'wave', 'idle', 'smoke', 'dice', 'sleep', 'blunt'] as const;
const home = { x: 63, depth: .96, facing: 1, pose: 'idle' as Pose };

// Use a fresh bag each time through so every resident eventually does all seven things.
function Resident({ parts, moving, staticScene }: { parts: Loadout; moving: boolean; staticScene: boolean }) {
  const [spot, setSpot] = useState(home);
  const { poster } = loadoutPresentation(parts);
  useEffect(() => {
    if (!moving) return;
    const bag: Pose[] = [];
    let x = home.x;
    let timer: number;
    function wander() {
      if (!bag.length) bag.push(...activities);
      const action = bag.splice(Math.floor(Math.random() * bag.length), 1)[0];
      let nextX = x < 50 ? 55 + Math.random() * 20 : 24 + Math.random() * 18;
      if (action === 'sit') nextX = x < 50 ? 78 : 22;
      if (action === 'wave') nextX = 50;
      const depth = action === 'wave' ? 1.54 : .84 + Math.random() * .21;
      setSpot({ x: nextX, depth, facing: nextX < x ? -1 : 1, pose: 'walk' });
      x = nextX;
      timer = window.setTimeout(() => {
        setSpot(current => ({ ...current, pose: action }));
        timer = window.setTimeout(wander, 4500 + Math.random() * 4000);
      }, 2350);
    }
    timer = window.setTimeout(wander, 2100);
    return () => window.clearTimeout(timer);
  }, [moving]);
  const current = moving ? spot : { ...spot, pose: 'still' as Pose };
  return <div className="resident-range" role="img" aria-label="Your Workshop figure">
    <div className="resident" data-pose={current.pose} style={{ '--x': current.x + '%', '--depth': current.depth, '--facing': current.facing } as CSSProperties}>
      {staticScene ? <FigureFallback parts={parts} poster={poster} /> : <Suspense fallback={<FigureFallback parts={parts} poster={poster} />}>
        <Viewport ambient facing={current.facing} parts={parts} pose={current.pose} poster={poster} />
      </Suspense>}
    </div>
  </div>;
}

export function HomeScene({ children }: { children: ReactNode }) {
  const { account, parts, error, refresh } = useActiveFigure();
  const equipped = account?.loadouts.some(row => row.active);
  const motion = useMotion();
  const canAnimate = !motion?.reduced && motion?.settings.profile !== 'dead' && motion?.settings.switches.atmosphere !== false;
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(false);
  const scene = useRef<HTMLElement>(null);
  useEffect(() => {
    let intersecting = false;
    const sync = () => setVisible(intersecting && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => { intersecting = entry.isIntersecting; sync(); });
    observer.observe(scene.current!);
    document.addEventListener('visibilitychange', sync);
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', sync); };
  }, []);
  const moving = canAnimate && !paused && visible;
  return <section ref={scene} className="member-home-hero" aria-labelledby="member-handle" data-moving={moving}>
    <div className="home-room" aria-hidden="true" />
    <div className="home-sign" aria-hidden="true"><i /></div>
    {equipped && parts && <Resident parts={parts} moving={moving} staticScene={!canAnimate} />}
    {children}
    {error && <div className="home-load-error" role="status">Couldn’t load your DeØen. <button onClick={refresh}>Retry</button></div>}
    {canAnimate && <button className="scene-motion" aria-label={paused ? 'Resume scene motion' : 'Pause scene motion'}
      onClick={() => setPaused(!paused)}>{paused ? <Play size={15} /> : <Pause size={15} />}</button>}
  </section>;
}
