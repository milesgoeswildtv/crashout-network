import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useMotion, useVfxTarget } from './Motion';

export function LifeAtmosphere({ feature = false, ooze = false, children }: {
  feature?: boolean; ooze?: boolean; children?: ReactNode;
}) {
  const target = useVfxTarget<HTMLDivElement>('scene');
  const layer = useRef<HTMLDivElement | null>(null);
  const attach = useCallback((node: HTMLDivElement | null) => { layer.current = node; target(node); }, [target]);
  const motion = useMotion();
  const parallax = feature && motion && !motion.reduced && motion.settings.profile !== 'dead'
    && motion.settings.profile !== 'residual' && motion.settings.switches.atmosphere !== false;

  useEffect(() => {
    const scene = layer.current;
    const host = scene?.parentElement;
    if (!scene || !host || !parallax) return;
    const fine = matchMedia('(hover: hover) and (pointer: fine)');
    let bounds: DOMRect | undefined;
    let frame = 0;
    const reset = () => {
      cancelAnimationFrame(frame);
      bounds = undefined;
      scene.style.removeProperty('--life-x');
      scene.style.removeProperty('--life-y');
    };
    const move = (event: PointerEvent) => {
      if (!fine.matches || event.pointerType !== 'mouse'
          || scene.closest('[data-vfx-quality="constrained"], [data-vfx-state="static"]')) return;
      bounds ??= host.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const x = Math.max(-6, Math.min(6, ((event.clientX - bounds.left) / bounds.width - .5) * 12));
      const y = Math.max(-4, Math.min(4, ((event.clientY - bounds.top) / bounds.height - .5) * 8));
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        scene.style.setProperty('--life-x', x + 'px');
        scene.style.setProperty('--life-y', y + 'px');
      });
    };
    host.addEventListener('pointermove', move, { passive: true });
    host.addEventListener('pointerleave', reset);
    fine.addEventListener('change', reset);
    window.addEventListener('resize', reset);
    return () => {
      reset();
      host.removeEventListener('pointermove', move);
      host.removeEventListener('pointerleave', reset);
      fine.removeEventListener('change', reset);
      window.removeEventListener('resize', reset);
    };
  }, [parallax]);

  return <div className="life-atmosphere" aria-hidden="true" data-life-feature={feature}
    ref={attach}>
    <div className="life-depth">
      {children}
      <i className="life-light" data-vfx-part="scene-light" />
      {feature && <>
        <i className="life-grain" data-vfx-part="scene-grain" /><i className="life-led" data-vfx-part="scene-led" />
        <i className="life-dust" data-vfx-part="dust" /><i className="life-dust" data-vfx-part="dust" /><i className="life-dust" data-vfx-part="dust" />
        {ooze && <i className="life-drip" data-vfx-part="drop" />}
      </>}
    </div>
  </div>;
}

export function useLifeReveal() {
  const motion = useMotion();
  const [node, setNode] = useState<HTMLElement | null>(null);
  const enabled = motion && !motion.reduced && motion.settings.profile !== 'dead' && motion.settings.switches.interface !== false;
  useEffect(() => {
    if (!node || !enabled || node.hasAttribute('data-revealed')) return;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      if (!document.hidden) node.dataset.revealed = '';
      observer.disconnect();
    }, { threshold: .12 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [node, enabled]);
  return setNode;
}

export function SignatureO() {
  const symbol = useRef<HTMLSpanElement>(null);
  const { reduced, settings } = useMotion() ?? {};
  const animate = !!settings && !reduced && (settings.profile === 'alive' || settings.profile === 'overload')
    && settings.switches.drips !== false && settings.switches.atmosphere !== false;

  useEffect(() => {
    const target = symbol.current;
    if (!target || !animate) return;
    const observer = new IntersectionObserver(([entry]) => {
      target.toggleAttribute('data-life-visible', entry.isIntersecting);
    });
    observer.observe(target);
    return () => { observer.disconnect(); target.removeAttribute('data-life-visible'); };
  }, [animate]);

  return <span className="life-signature" ref={symbol}>Ø</span>;
}
