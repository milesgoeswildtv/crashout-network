import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, Map, ScanLine } from 'lucide-react';
import { brand, useBrandCopy } from '../brandLanguage';
import { useActiveFigure } from '../degen/ActiveFigure';
import { canChooseOriginal } from '../degen/originals/catalog';
import type { EmoteId } from '../degen/emotes/library';
import type { Pose } from '../degen/domain';
import { requestError } from '../hangout';
import { useMotion } from '../motion/Motion';
import { economyRequest, economySchemaMissing } from '../NetworkEconomy';
import { navigate, type Route } from '../navigation';
import { stops, type TourStep } from './stops';
import { scrollToTarget, useTarget } from './useTarget';
import './onboarding.css';

type TourState = {
  status: 'idle' | 'welcome' | 'guided' | 'skipped' | 'completed';
  step: TourStep | null;
  revision: number;
  completedAt: string | null;
};
type Action = 'start' | 'move' | 'skip' | 'replay' | 'finish';
export type Direction = { id: TourStep; x: number; y: number; facing: number; pose: Pose; emote?: EmoteId };
type TourContext = {
  step?: TourStep;
  direction?: Direction;
  status?: TourState['status'];
  busy: boolean;
  error: string;
  start: () => void;
  resume: () => void;
  retry?: () => void;
};
const Tour = createContext<TourContext>({ busy: false, error: '', start() {}, resume() {} });
export const useTour = () => useContext(Tour);

export function OnboardingProvider({ route, username, identityReady, children }: {
  route: Route; username?: string; identityReady: boolean; children: ReactNode;
}) {
  const [state, setState] = useState<TourState>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const pending = useRef(false);
  const live = useRef(false);
  const lastStop = useRef<TourStep>();
  const heading = useRef<HTMLHeadingElement>(null);
  const welcome = useRef<HTMLDialogElement>(null);
  const { account, error: figureError, refresh } = useActiveFigure();
  const motion = useMotion();
  const closing = useBrandCopy('welcome');
  const title = useBrandCopy('tourWelcome');
  const invitation = useBrandCopy('tourInvite');
  const accept = useBrandCopy('tourAccept');
  const nextLabel = useBrandCopy('tourFinish');
  const index = state?.status === 'guided' ? stops.findIndex(stop => stop.id === state.step) : -1;
  const stop = stops[index];
  const onRoute = !!stop && route.path === stop.path && (stop.id !== 'adopt' || !route.search);
  const target = useTarget(onRoute ? stop : undefined);
  const equipped = account?.loadouts.some(loadout => loadout.active) ?? false;
  const original = account?.starterOriginals;
  const needsStarter = !equipped && !original?.selected && canChooseOriginal(original?.choices);
  const adopting = stop?.id === 'adopt';
  const waitingForStarter = adopting && ((!account && !figureError) || needsStarter);

  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);

  useEffect(() => {
    let current = true;
    async function read() {
      if (document.hidden || pending.current) return;
      try {
        const next = await economyRequest<TourState | null>('network_onboarding_v1');
        if (!current || !next?.status) return;
        setLoadError('');
        setState(previous => !previous || next.revision >= previous.revision ? next : previous);
      } catch (cause) {
        if (current && !economySchemaMissing(cause)) setLoadError(requestError(cause));
      }
    }
    void read();
    const timer = window.setInterval(read, 30_000);
    window.addEventListener('focus', read);
    document.addEventListener('visibilitychange', read);
    return () => {
      current = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', read);
      document.removeEventListener('visibilitychange', read);
    };
  }, [attempt]);

  useEffect(() => {
    if (!stop) {
      lastStop.current = undefined;
      return;
    }
    if (lastStop.current === stop.id) return;
    lastStop.current = stop.id;
    if (!onRoute) navigate(stop.path, true);
  }, [stop, onRoute]);

  useEffect(() => {
    if (!onRoute) return;
    let next = 0;
    const frame = requestAnimationFrame(() => {
      next = requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
    });
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(next); };
  }, [stop, onRoute]);

  const invited = state?.status === 'welcome' && identityReady;
  useEffect(() => {
    const dialog = welcome.current;
    if (invited && dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, [invited]);

  async function transition(action: Action, step?: TourStep) {
    if (!state || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const next = await economyRequest<TourState>('network_onboarding_v1', {
        p_action: action, p_revision: state.revision, p_step: step ?? null,
      });
      if (!next || next.revision <= state.revision) throw new Error('Your tour could not be saved. Try again.');
      if (!live.current) return;
      setState(previous => !previous || next.revision >= previous.revision ? next : previous);
      if (next.status === 'completed' || next.status === 'skipped') {
        requestAnimationFrame(() => document.getElementById('main-content')?.focus({ preventScroll: true }));
      }
    } catch (cause) {
      if (live.current) setError(requestError(cause));
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
  }

  function resume() {
    if (!stop) return;
    if (!onRoute) navigate(stop.path);
    else heading.current?.focus({ preventScroll: true });
  }

  const bounds = target?.bounds;
  const top = !!bounds && bounds.y + bounds.height / 2 > window.innerHeight * .57;
  const left = !!bounds && bounds.x + bounds.width / 2 > window.innerWidth * .54;
  const targetX = bounds ? (bounds.x + bounds.width / 2) / window.innerWidth * 100 : undefined;
  const targetY = bounds ? (bounds.y + bounds.height / 2) / window.innerHeight * 100 : undefined;
  const life = stop?.id === 'life';
  const mobile = window.innerWidth <= 640;
  const direction: Direction | undefined = onRoute && stop && equipped ? {
    id: stop.id,
    x: mobile ? (life ? 55 : 80) : life || targetX === undefined ? stop.waypoint[0]
      : Math.max(18, Math.min(86, targetX + (left ? -15 : 15))),
    y: mobile ? (life ? 40 : top ? 53 : 44) : life || targetY === undefined ? stop.waypoint[1]
      : Math.max(25, Math.min(72, targetY + (top ? -15 : 15))),
    facing: left ? 1 : -1,
    pose: stop.id === 'radio' && target?.audioPlaying ? 'dance' : stop.pose ?? 'idle',
    emote: stop.emote,
  } : undefined;
  const copy = adopting && equipped
    ? 'I’m your equipped DeØen. I’ll be showing you around. Try to keep up.'
    : adopting && account && !needsStarter
      ? 'Starter adoption is unavailable for this account right now. You can still visit the WØrkshop and come back to adoption when it opens.'
      : stop?.copy;

  return <Tour.Provider value={{
    step: onRoute ? stop?.id : undefined, direction, status: state?.status, busy, error: error || loadError,
    start: () => void transition('replay'), resume,
    retry: loadError && !state ? () => setAttempt(value => value + 1) : undefined,
  }}>
    {children}
    {invited && createPortal(<dialog ref={welcome} className="onboarding-welcome" data-fm-controls aria-labelledby="tour-welcome-title"
      data-still={!!motion?.reduced || motion?.settings.profile === 'dead' || motion?.settings.switches.interface === false}
      onCancel={event => { event.preventDefault(); void transition('skip'); }}>
      <p className="onboarding-kicker">{brand.initiation}</p>
      <h1 id="tour-welcome-title">{title}</h1>
      <p>{invitation.replace('{name}', () => username || 'new blood')}</p>
      <p><strong>Want a quick tour?</strong></p>
      {error && <p role="alert">{error}</p>}
      <div className="onboarding-actions">
        <button className="primary" autoFocus disabled={busy} onClick={() => void transition('start')}>{accept}<ArrowRight size={16} /></button>
        <button className="social-muted" disabled={busy} onClick={() => void transition('skip')}>I’LL FIGURE IT OUT.</button>
      </div>
    </dialog>, document.body)}
    {stop && createPortal(<>
      {onRoute && bounds && <div className="onboarding-highlight" data-target={stop.id} aria-hidden="true"
        style={{ left: bounds.x, top: bounds.y, width: bounds.width, height: bounds.height }} />}
      <aside className="onboarding-bubble" data-fm-controls aria-label="Guided tour" data-top={top} data-left={left}
        data-narrator={!!direction} data-adopting={waitingForStarter} data-step={stop.id}>
        <header>
          <span className="onboarding-kicker">{direction ? 'YOUR DEØEN' : 'GUIDED TOUR'} · {index + 1}/{stops.length}</span>
          <button className="social-muted" disabled={busy} onClick={() => void transition('skip')}>Skip tour</button>
        </header>
        <h2 ref={heading} tabIndex={-1}>{onRoute ? stop.title : 'Tour paused'}</h2>
        <p>{onRoute ? copy : 'Wander as long as you like. I’ll wait right here.'}</p>
        {onRoute && stop.id === 'home' && <p className="onboarding-closing">{closing}</p>}
        {onRoute && adopting && figureError && !account && <button className="social-muted" onClick={refresh}>Retry loading your DeØen</button>}
        {error && <p role="alert">{error}</p>}
        <div className="onboarding-actions">
          {!onRoute ? <button className="primary" onClick={resume}>Return to tour <ArrowRight size={16} /></button> : <>
            {index > 0 && <button className="social-muted" disabled={busy} onClick={() => void transition('move', stops[index - 1].id)}>
              <ArrowLeft size={16} /> Back
            </button>}
            {target?.available && stop.id !== 'life' && stop.id !== 'home' && <button className="social-muted onboarding-point"
              onClick={() => scrollToTarget(stop)} title="Scroll to this feature"><ScanLine size={16} /> Show me</button>}
            <button className="primary" disabled={busy || waitingForStarter} onClick={() =>
              void (stop.id === 'home' ? transition('finish') : transition('move', stops[index + 1].id))}>
              {stop.id === 'home' ? nextLabel : 'Next'} <ArrowRight size={16} />
            </button>
          </>}
        </div>
      </aside>
    </>, document.body)}
  </Tour.Provider>;
}

export function TourPreference() {
  const tour = useTour();
  if (!tour.status && !tour.retry) return null;
  const guided = tour.status === 'guided';
  if (tour.status === 'welcome') return null;
  return <section className="onboarding-preference" aria-label="NetwØrk guided tour">
    <button type="button" className="social-action" disabled={tour.busy} onClick={tour.retry ?? (guided ? tour.resume : tour.start)}>
      <Map size={17} /> {tour.retry ? 'Retry loading the tour' : guided ? 'Resume the guided tour' : 'Replay the guided tour'}
    </button>
    {tour.error && <p role="alert">{tour.error}</p>}
  </section>;
}
