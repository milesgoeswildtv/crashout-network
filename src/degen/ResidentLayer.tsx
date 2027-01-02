import { createContext, lazy, Suspense, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Backpack, Bell, MessageCircle, Pause, Play, Wrench } from 'lucide-react';
import { useMotion } from '../motion/Motion';
import { useActiveFigure } from './ActiveFigure';
import { loadoutPresentation, type Loadout, type Pose } from './domain';
import { emotes, type EmoteSelection } from './emotes/library';
import FigureFallback from './FigureFallback';
import { useTour, type Direction } from '../onboarding/Onboarding';
import { navigate, routes } from '../navigation';
import { economySchemaMissing } from '../NetworkEconomy';
import { requestError } from '../hangout';
import { lifeRequest, useCompanion, type Companion } from './life/api';
import { AdventurePanel, D2DPanel } from './life/Panels';
import './resident.css';
import './life/life.css';

const Viewport = lazy(() => import('./Viewport'));
const activities = ['sit', 'wave', 'idle', 'smoke', 'dice', 'sleep', 'blunt'] as const;
type ResidentSpot = { x: number; y: number; depth: number; facing: number; pose: Pose; emote?: EmoteSelection };
const home: ResidentSpot = { x: 72, y: 23, depth: .96, facing: 1, pose: 'idle' };

// Use a fresh bag each time through so every resident eventually does all seven things.
type FigurePhase = 'guided' | 'roaming' | 'idle' | 'interacting' | 'departing' | 'returned' | 'awaiting-reward' | 'notification';
function Resident({ parts, moving, staticScene, phase, pose, direction, guideMotion, children }: {
  parts: Loadout; moving: boolean; staticScene: boolean; phase: FigurePhase; pose?: Pose;
  direction?: Direction; guideMotion: boolean;
  children: (pauseAtCurrentPosition: () => void) => ReactNode;
}) {
  const [spot, setSpot] = useState(home);
  const lastX = useRef(home.x);
  const lastGuide = useRef<Direction>();
  const [walking, setWalking] = useState(false);
  const guideId = direction?.id;
  const emoteId = direction?.emote;
  const guideEmote = useMemo<EmoteSelection | undefined>(() => emoteId ? { id: emoteId } : undefined, [emoteId]);
  const figure = useRef<HTMLDivElement>(null);
  const { poster } = loadoutPresentation(parts);
  const possum = parts.head === 'starter-pavement-possum-head';
  useEffect(() => {
    if (!moving) return;
    const bag: Pose[] = [];
    let x = lastX.current;
    let timer: number;
    function wander() {
      if (!bag.length) bag.push(...activities);
      const emote: EmoteSelection | undefined = possum && Math.random() < .12 ? { id: 'play-dead' } : undefined;
      const action = emote ? 'still' : bag.splice(Math.floor(Math.random() * bag.length), 1)[0];
      let nextX = x < 50 ? 55 + Math.random() * 20 : 24 + Math.random() * 18;
      if (action === 'sit') nextX = x < 50 ? 96 : 4;
      if (action === 'wave') nextX = 50;
      const depth = action === 'wave' ? 1.54 : .84 + Math.random() * .21;
      const y = action === 'sleep' || action === 'dice' ? 86 : 18 + Math.random() * 62;
      setSpot({ x: nextX, y, depth, facing: nextX < x ? -1 : 1, pose: 'walk' });
      x = nextX;
      lastX.current = nextX;
      timer = window.setTimeout(() => {
        setSpot(current => ({ ...current, pose: action, emote }));
        timer = window.setTimeout(wander, (emote ? emotes[emote.id].duration * 1000 : 4500) + Math.random() * 4000);
      }, 2350);
    }
    timer = window.setTimeout(wander, 2100);
    return () => window.clearTimeout(timer);
  }, [moving, possum]);
  useLayoutEffect(() => {
    if (direction) {
      lastGuide.current = direction;
    } else if (lastGuide.current) {
      const { x, y, facing } = lastGuide.current;
      lastGuide.current = undefined;
      lastX.current = x;
      setSpot({ x, y, facing, depth: 1, pose: 'idle' });
    }
  }, [direction]);

  useEffect(() => {
    if (!guideId || !guideMotion) { setWalking(false); return; }
    setWalking(true);
    const timer = window.setTimeout(() => setWalking(false), 720);
    return () => window.clearTimeout(timer);
  }, [guideId, guideMotion]);

  function pauseAtCurrentPosition() {
    const element = figure.current;
    const range = element?.parentElement;
    if (!moving || !element || !range?.clientWidth || !range.clientHeight) return;
    const style = getComputedStyle(element);
    const x = 100 * parseFloat(style.left) / range.clientWidth;
    const y = 100 * parseFloat(style.top) / range.clientHeight;
    const depth = style.transform === 'none' ? spot.depth : new DOMMatrixReadOnly(style.transform).a;
    lastX.current = x;
    setSpot({ ...spot, x, y, depth });
  }
  const current: ResidentSpot = direction ? {
    x: direction.x, y: direction.y, facing: direction.facing, depth: .82,
    pose: !guideMotion ? 'still' : walking ? 'walk' : direction.pose,
    emote: guideMotion && !walking ? guideEmote : undefined,
  } : moving ? spot : { ...spot, pose: pose ?? 'still', emote: undefined };
  return <div className="resident-range" data-moving={moving} data-companion-phase={phase} data-guide-motion={guideMotion || undefined} role="group" aria-label="Your Workshop figure">
    <div ref={figure} className="resident" data-pose={current.pose} style={{ '--x': current.x + '%', '--y': current.y + '%', '--depth': current.depth, '--facing': current.facing } as CSSProperties}>
      {staticScene && !direction ? <FigureFallback parts={parts} poster={poster} /> : <Suspense fallback={<FigureFallback parts={parts} poster={poster} />}>
        <Viewport ambient facing={current.facing} parts={parts} pose={current.pose} emote={current.emote} poster={poster} reducedMotion={!!direction && !guideMotion} />
      </Suspense>}
      {children(pauseAtCurrentPosition)}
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
  const { direction } = useTour();
  const guidedStep = direction?.id;
  const interactive = !guidedStep || guidedStep === 'life';
  const equipped = account?.loadouts.some(row => row.active) ?? false;
  const motion = useMotion();
  const canAnimate = !motion?.reduced && motion?.settings.profile !== 'dead' && motion?.settings.switches.atmosphere !== false;
  const [legacyPaused, setLegacyPaused] = useState(false);
  const [optimisticPause, setOptimisticPause] = useState<boolean>();
  const [departing, setDeparting] = useState(false);
  const [surface, setSurface] = useState<'radial' | 'adventure' | 'd2d'>();
  const [visible, setVisible] = useState(() => !document.hidden);
  const [pauseError, setPauseError] = useState('');
  const departureTimer = useRef<number>();
  const pausePending = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { state, accept, refresh, error } = useCompanion(equipped);
  const paused = optimisticPause ?? (state ? !state.roaming : legacyPaused);
  const away = state?.trip?.phase === 'away' && !departing;
  const readyToRender = !!state || !!error;
  const returned = state?.trip?.phase === 'returned';
  const moving = !direction && canAnimate && !paused && visible && !surface && !state?.trip && !departing;

  useEffect(() => {
    const sync = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      window.clearTimeout(departureTimer.current);
    };
  }, []);

  useEffect(() => { setSurface(undefined); }, [guidedStep]);

  useEffect(() => {
    if (away || !equipped) setSurface(undefined);
  }, [away, equipped]);

  useEffect(() => {
    if (!surface) return;
    function outside(event: PointerEvent) {
      if (!(event.target instanceof Element) || !event.target.closest('[data-deoen-interaction]')) setSurface(undefined);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      setSurface(undefined);
      trigger.current?.focus();
    }
    const close = () => setSurface(undefined);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    window.addEventListener('crashout:navigate', close);
    window.addEventListener('popstate', close);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('crashout:navigate', close);
      window.removeEventListener('popstate', close);
    };
  }, [surface]);

  function close() {
    setSurface(undefined);
    trigger.current?.focus();
  }

  async function toggle() {
    if (pausePending.current) return;
    const next = !paused;
    setPauseError('');
    if (economySchemaMissing(error)) {
      setLegacyPaused(next);
      return;
    }
    pausePending.current = true;
    setOptimisticPause(next);
    try { accept(await lifeRequest<Companion>('deoen_preferences_v1', { p_roaming: !next })); }
    catch (cause) {
      if (economySchemaMissing(cause)) setLegacyPaused(next);
      else setPauseError(requestError(cause));
    } finally {
      setOptimisticPause(undefined);
      pausePending.current = false;
    }
  }

  function depart(next: Companion) {
    setSurface(undefined);
    if (canAnimate) {
      setDeparting(true);
      departureTimer.current = window.setTimeout(() => setDeparting(false), 440);
    }
    accept(next);
  }

  const phase: FigurePhase = direction ? 'guided' : departing ? 'departing' :
    returned ? (surface === 'adventure' ? 'awaiting-reward' : 'returned') :
    surface ? 'interacting' : state?.unread ? 'notification' : moving ? 'roaming' : 'idle';

  return <ScenePlaybackContext.Provider value={{ canAnimate, moving, paused, toggle }}>
    {children}
    {equipped && parts && (readyToRender || direction) && createPortal(<>
      {(!away || direction) && <Resident parts={parts} moving={moving} staticScene={!canAnimate} phase={phase}
        direction={direction} guideMotion={!!direction && canAnimate && !paused && visible}
        pose={departing ? 'walk' : returned && !surface && state?.unlocks.some(item => item.id === 'return-wave') ? 'wave' : undefined}>
        {hold => interactive && <>
          <button type="button" ref={trigger} className="deoen-hit" data-deoen-interaction
            aria-label="Interact with your DeØen" aria-expanded={!!surface} disabled={departing}
            onClick={() => { hold(); setSurface(surface ? undefined : returned || away ? 'adventure' : 'radial'); }} />
          {!departing && returned && <button type="button" className="deoen-signal deoen-return" data-deoen-interaction
            onClick={() => setSurface('adventure')}><Backpack size={14} /> Your DeØen is back</button>}
          {!departing && state?.unread && <button type="button" className="deoen-signal deoen-mail" data-deoen-interaction
            aria-label="Unread D2D delivery" onClick={() => { hold(); setSurface('d2d'); }}><Bell size={15} /></button>}
        </>}
      </Resident>}
      <div className="deoen-sr" role="status">{!away && returned ? 'Your DeØen is back.' : ''}</div>
      {pauseError && <p className="deoen-life-error" role="alert">{pauseError}</p>}
      {!away && interactive && surface === 'radial' && <Radial anchor={trigger} paused={paused} choose={action => {
        if (action === 'workshop') { setSurface(undefined); navigate(routes.degen); }
        if (action === 'adventure' || action === 'd2d') setSurface(action);
        if (action === 'idle') { void toggle(); close(); }
      }} />}
      {(!away || guidedStep === 'life') && interactive && surface === 'adventure' && <AdventurePanel state={state} accept={accept} depart={depart} close={close} refresh={refresh} />}
      {!away && interactive && surface === 'd2d' && <D2DPanel state={state} accept={accept} close={close} refresh={refresh} />}
    </>, document.body)}
  </ScenePlaybackContext.Provider>;
}

type Action = 'workshop' | 'adventure' | 'd2d' | 'idle';
function Radial({ anchor, paused, choose }: {
  anchor: { current: HTMLButtonElement | null }; paused: boolean; choose: (action: Action) => void;
}) {
  const [geometry, setGeometry] = useState({ x: 0, y: 0, dx: 0, dy: 0 });
  const group = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    function place() {
      const rect = anchor.current?.getBoundingClientRect();
      if (!rect) return;
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const width = document.documentElement.clientWidth;
      const height = document.documentElement.clientHeight;
      setGeometry({
        x, y, dx: Math.max(134, Math.min(width - 134, x)) - x,
        dy: Math.max(63, Math.min(height - 63, y)) - y,
      });
    }
    place();
    group.current?.querySelector('button')?.focus({ preventScroll: true });
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [anchor]);

  const actions = [
    { id: 'workshop', label: 'WORKSHOP', icon: Wrench, x: -66, y: -36 },
    { id: 'adventure', label: 'BAD DECISIØNS', icon: Backpack, x: 66, y: -36 },
    { id: 'd2d', label: 'D2D', icon: MessageCircle, x: 66, y: 36 },
    { id: 'idle', label: 'IDLE TOGGLE', icon: paused ? Play : Pause, x: -66, y: 36 },
  ] as const;
  return <div className="deoen-radial" ref={group} style={{ left: geometry.x, top: geometry.y }}
    role="group" aria-label="DeØen interactions" data-deoen-interaction onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
      const buttons = Array.from(group.current?.querySelectorAll('button') ?? []);
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 :
        (horizontal ? [1, 0, 3, 2] : [3, 2, 1, 0])[Math.max(index, 0)];
      event.preventDefault();
      buttons[next]?.focus();
    }}>
    {actions.map(({ id, label, icon: Icon, x, y }) => <button key={id} type="button"
      style={{ '--life-x': x + geometry.dx + 'px', '--life-y': y + geometry.dy + 'px' } as CSSProperties}
      aria-pressed={id === 'idle' ? paused : undefined} onClick={() => choose(id)}>
      <Icon size={14} aria-hidden="true" />{label}
    </button>)}
  </div>;
}

export function ResidentPlaybackControl() {
  const { account } = useActiveFigure();
  const { canAnimate, paused, toggle } = useScenePlayback();
  const { direction } = useTour();
  if (direction || !canAnimate || !account?.loadouts.some(row => row.active)) return null;
  const label = paused ? 'Resume DeØen motion' : 'Pause DeØen motion';
  return <button type="button" className="app-nav-link" title={label} aria-label={label} onClick={toggle}>
    {paused ? <Play size={19} /> : <Pause size={19} />}<span className="app-nav-label">{label}</span>
  </button>;
}
