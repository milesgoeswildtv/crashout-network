import { createContext, lazy, Suspense, useContext, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Pause, Play } from 'lucide-react';
import { useMotion } from '../motion/Motion';
import { useActiveFigure } from './ActiveFigure';
import { loadoutPresentation, type Loadout, type Pose } from './domain';
import FigureFallback from './FigureFallback';
import './resident.css';

const Viewport = lazy(() => import('./Viewport'));
const activities = ['sit', 'wave', 'idle', 'smoke', 'dice', 'sleep', 'blunt'] as const;
const home = { x: 72, y: 23, depth: .96, facing: 1, pose: 'idle' as Pose };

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
      if (action === 'sit') nextX = x < 50 ? 96 : 4;
      if (action === 'wave') nextX = 50;
      const depth = action === 'wave' ? 1.54 : .84 + Math.random() * .21;
      const y = action === 'sleep' || action === 'dice' ? 86 : 18 + Math.random() * 62;
      setSpot({ x: nextX, y, depth, facing: nextX < x ? -1 : 1, pose: 'walk' });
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
  return <div className="resident-range" data-moving={moving} role="img" aria-label="Your Workshop figure">
    <div className="resident" data-pose={current.pose} style={{ '--x': current.x + '%', '--y': current.y + '%', '--depth': current.depth, '--facing': current.facing } as CSSProperties}>
      {staticScene ? <FigureFallback parts={parts} poster={poster} /> : <Suspense fallback={<FigureFallback parts={parts} poster={poster} />}>
        <Viewport ambient facing={current.facing} parts={parts} pose={current.pose} poster={poster} />
      </Suspense>}
    </div>
  </div>;
}


type ScenePlayback = { canAnimate: boolean; moving: boolean; paused: boolean; toggle: () => void };
const ScenePlaybackContext = createContext<ScenePlayback>({ canAnimate: false, moving: false, paused: false, toggle() {} });
export const useScenePlayback = () => useContext(ScenePlaybackContext);

// The shell survives internal navigation. A body portal keeps the figure out of
// route transitions, scroll containers and the mobile drawer's stacking context.
export function ResidentLayer({ children }: { children: ReactNode }) {
  const { account, parts } = useActiveFigure();
  const equipped = account?.loadouts.some(row => row.active);
  const motion = useMotion();
  const canAnimate = !motion?.reduced && motion?.settings.profile !== 'dead' && motion?.settings.switches.atmosphere !== false;
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(() => !document.hidden);
  useEffect(() => {
    const sync = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);
  const moving = canAnimate && !paused && visible;
  return <ScenePlaybackContext.Provider value={{ canAnimate, moving, paused, toggle: () => setPaused(value => !value) }}>
    {children}
    {equipped && parts && createPortal(<Resident parts={parts} moving={moving} staticScene={!canAnimate} />, document.body)}
  </ScenePlaybackContext.Provider>;
}

export function ResidentPlaybackControl() {
  const { account } = useActiveFigure();
  const { canAnimate, paused, toggle } = useScenePlayback();
  if (!canAnimate || !account?.loadouts.some(row => row.active)) return null;
  const label = paused ? 'Resume DeØen motion' : 'Pause DeØen motion';
  return <button type="button" className="app-nav-link" title={label} aria-label={label} onClick={toggle}>
    {paused ? <Play size={19} /> : <Pause size={19} />}<span className="app-nav-label">{label}</span>
  </button>;
}
