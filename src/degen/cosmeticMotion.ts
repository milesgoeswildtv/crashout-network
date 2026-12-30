import type { Object3D } from 'three';

export interface CosmeticBehavior {
  /** Advance visible time. Return true if a local transform changed. */
  advance(seconds: number): boolean;
  dispose?(): void;
}

export type CosmeticBehaviorFactory = (node: Object3D, random: () => number) => CosmeticBehavior | undefined;
export type CosmeticBehaviors = Readonly<Record<string, CosmeticBehaviorFactory>>;

export interface CosmeticMotionOptions {
  behaviors: CosmeticBehaviors;
  random?: () => number;
  /** Useful for a capture surface whose visibility is managed by its host. */
  observeVisibility?: boolean;
}

/** Bind asset-declared behaviors to mounted clones. The shared animation mixer owns the bones. */
export function createCosmeticMotion(root: Object3D, canvas: HTMLCanvasElement, options: CosmeticMotionOptions) {
  const mounted = new Map<Object3D, CosmeticBehavior>();
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const random = options.random ?? Math.random;
  const observing = options.observeVisibility !== false && typeof IntersectionObserver !== 'undefined';
  let onscreen = !observing;
  let enabled = true;
  const observer = observing ? new IntersectionObserver(([entry]) => {
    onscreen = entry.isIntersecting;
  }) : undefined;
  observer?.observe(canvas);

  return {
    sync() {
      const present = new Set<Object3D>();
      root.traverse(node => {
        const key: unknown = node.userData.cosmeticMotion;
        if (typeof key !== 'string' || !Object.hasOwn(options.behaviors, key)) return;
        present.add(node);
        if (mounted.has(node)) return;
        const behavior = options.behaviors[key](node, random);
        if (behavior) mounted.set(node, behavior);
      });
      for (const [node, behavior] of mounted) {
        if (present.has(node)) continue;
        behavior.dispose?.();
        mounted.delete(node);
      }
    },
    tick(seconds: number) {
      if (!enabled || preference.matches || !onscreen || document.hidden || !(seconds > 0) || !Number.isFinite(seconds)) return false;
      let changed = false;
      for (const behavior of mounted.values()) changed = behavior.advance(seconds) || changed;
      return changed;
    },
    setEnabled(value: boolean) { enabled = value; },
    dispose() {
      observer?.disconnect();
      for (const behavior of mounted.values()) behavior.dispose?.();
      mounted.clear();
    },
  };
}
