import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState,
  type ReactNode } from 'react';
import { Zap } from 'lucide-react';
import { controls, profiles, readMotionSettings, settingsKey, wordmarkChannels, type MotionProfile, type MotionSettings } from './config';
import { MotionEngine } from './engine';
import { assetSlots } from './playback';
import './vfx.css';
import './life.css';

const preference = '(prefers-reduced-motion: reduce)';
const MotionContext = createContext<{
  engine: MotionEngine;
  settings: MotionSettings;
  reduced: boolean;
  update: (change: (previous: MotionSettings) => MotionSettings) => void;
} | null>(null);

export function MotionProvider({ children }: { children: ReactNode }) {
  const [engine] = useState(() => new MotionEngine());
  const [settings, update] = useState(readMotionSettings);
  const [reduced, setReduced] = useState(() => matchMedia(preference).matches);
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    engine.configure(settings, reduced);
    try { localStorage.setItem(settingsKey, JSON.stringify(settings)); }
    catch { /* Preferences still apply in this tab. */ }
  }, [engine, settings, reduced]);
  useLayoutEffect(() => {
    const query = matchMedia(preference);
    const sync = () => setReduced(query.matches);
    query.addEventListener('change', sync);
    const disconnect = engine.connect(root.current!);
    sync();
    return () => { disconnect(); query.removeEventListener('change', sync); };
  }, [engine]);
  return <MotionContext.Provider value={{ engine, settings, reduced, update }}>
    <div className="vfx-root" ref={root}>{children}</div>
  </MotionContext.Provider>;
}

export function useMotion() { return useContext(MotionContext); }

export function useVfxTarget<T extends HTMLElement>(role: string) {
  const engine = useMotion()?.engine;
  const cleanup = useRef<() => void>();
  return useCallback((node: T | null) => {
    cleanup.current?.();
    cleanup.current = node ? engine?.target(role, node) : undefined;
  }, [engine, role]);
}

export function MotionControls() {
  const motion = useMotion()!;
  const dialog = useRef<HTMLDialogElement>(null);
  const { settings, reduced, update } = motion;
  const active = settings.profile !== 'dead';
  const selectProfile = (profile: MotionProfile) => update(previous => ({
    ...previous, profile, lastActive: profile === 'dead' ? previous.lastActive : profile,
  }));
  const switches = { ...controls, ...wordmarkChannels };
  const audioAvailable = Object.values(assetSlots).some(slot => slot.asset?.source.format === 'audio');
  return <div className="vfx-controls">
    <button className="a08-icon a08-effects" type="button" onClick={() => selectProfile(active ? 'dead' : settings.lastActive)}
      aria-pressed={active}><Zap size={15} aria-hidden="true" /> Effects {active ? 'on' : 'off'}</button>
    <button className="a08-icon a08-effects" type="button" onClick={() => dialog.current?.showModal()}>Motion settings</button>
    <dialog ref={dialog} className="vfx-dialog" aria-labelledby="motion-settings-title">
      <form method="dialog" className="vfx-dialog-header">
        <h2 id="motion-settings-title">Motion settings</h2><button className="a08-icon a08-effects">Close</button>
      </form>
      <label className="vfx-profile">Intensity <select value={settings.profile}
        onChange={event => selectProfile(event.target.value as MotionProfile)}>
        {Object.keys(profiles).map(name => <option key={name} value={name}>{name.toUpperCase()}</option>)}
      </select></label>
      {reduced && <p role="status">Reduced motion is enabled on your device. Decorative motion is paused.</p>}
      <fieldset>
        <legend>Effects</legend>
        {Object.entries(switches).map(([name, label]) => {
          const key = name as keyof typeof switches;
          return <label key={key}><input type="checkbox"
            checked={settings.switches[key] ?? key !== 'audio'} disabled={key === 'audio' && !audioAvailable}
            onChange={event => {
              const checked = event.target.checked;
              update(previous => ({ ...previous, switches: { ...previous.switches, [key]: checked } }));
            }}
          />{label}{key === 'audio' && !audioAvailable && <small>Awaiting audio</small>}</label>;
        })}
      </fieldset>
    </dialog>
  </div>;
}
