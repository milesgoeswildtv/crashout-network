import { useEffect, useRef } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { brand, useBrandCopy } from './brandLanguage';
import { useMotion } from './motion/Motion';
import './arrival.css';

export function WebsiteArrival({ Mark, Backdrop, onContinue }: {
  Mark: ComponentType; Backdrop: ComponentType; onContinue: () => void;
}) {
  const community = useBrandCopy('community');
  const engine = useMotion()?.engine;
  useEffect(() => engine?.beginWebsiteArrival(), [engine]);
  return <main className="arrival-scene" aria-label="CRASHØUT NETWØRK entrance">
    <Backdrop />
    <div className="arrival-copy">
      <div className="arrival-mark"><Mark /></div>
      <h1>{community}</h1>
      <button type="button" className="arrival-enter" onClick={onContinue}>
        {brand.enter}<ArrowRight size={17} aria-hidden="true" />
      </button>
      <p>{brand.tagline}</p>
    </div>
  </main>;
}

export function FirstArrival({ onContinue, starterEligible }: { onContinue: () => void; starterEligible?: boolean }) {
  const welcome = useBrandCopy('welcome');
  useEffect(() => {
    if (starterEligible === undefined) return;
    const next = window.setTimeout(onContinue, 2_600);
    return () => window.clearTimeout(next);
  }, [onContinue, starterEligible]);
  return <main className="arrival-scene initiation-scene">
    <div className="arrival-copy">
      <p className="initiation-first">{brand.initiation}</p>
      <h1>{welcome}</h1>
      <button type="button" className="arrival-enter" onClick={onContinue} disabled={starterEligible === undefined}>
        {starterEligible ? 'Choose your DeØen' : 'Continue to Home'}<ArrowRight size={17} aria-hidden="true" />
      </button>
    </div>
  </main>;
}

export function SignInStage({ Brand, children }: { Brand: ComponentType; children: ReactNode }) {
  const main = useRef<HTMLElement>(null);
  useEffect(() => { main.current?.focus({ preventScroll: true }); }, []);
  return <main className="signin-stage" ref={main} tabIndex={-1}>
    <div className="signin-identity"><Brand /><p>{brand.editorial}</p></div>
    <div className="signin-content">{children}</div>
  </main>;
}
