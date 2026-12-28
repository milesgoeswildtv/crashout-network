import { atmosphere, defaults, effectRules, localAtmosphere, profiles, type CommunityCue, type Control, type Effect, type MotionSettings, type MotionTier } from './config';
import { sequence } from './cinematics';
import { assetSlots, playAsset, type PlaybackReason } from './playback';

type Job = { due: number; run: () => void };
type Running = { owner: HTMLElement; group: string; ambient: boolean; dispose?: () => void };
type Override = { enabled?: boolean; duration?: number; cooldown?: number };

const quiet = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';
const important = '[data-vfx-action], .a08-primary, [data-arena-link], .game-launch, .challenge-accept';
const wordRoles = ['word-c', 'word-a', 'word-t', 'word-e', 'word-o'] as const;

function elementVisible(node: HTMLElement) {
  const rect = node.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight
    && rect.right > 0 && rect.left < window.innerWidth;
}

export class MotionEngine {
  private root?: HTMLElement;
  private settings = defaults;
  private reduced = false;
  private suspended = false;
  private constrained = false;
  private route = '';
  private zone = 'network';
  private tier: MotionTier = 'identity';
  private atmosphereKey: keyof typeof atmosphere = 'daylight';
  private jobs = new Map<string, Job>();
  private animations = new Map<Animation, Running>();
  private targets = new Map<string, Set<HTMLElement>>();
  private visible = new Map<HTMLElement, boolean>();
  private cooldowns = new Map<Effect, number>();
  private seen = new Set<string>();
  private playing = new Map<string, { target: HTMLElement; cancel: () => void }>();
  private observer?: IntersectionObserver;
  private dialogs?: MutationObserver;
  private timer?: number;
  private frame?: number;
  private poorSamples = 0;
  private occupancy = 0;
  private lastTyping = -Infinity;
  private draining = false;

  constructor(
    private overrides: Partial<Record<Effect, Override>> = {},
    private random = Math.random,
  ) {}

  connect(root: HTMLElement) {
    this.root = root;
    root.dataset.vfxActive = '0';
    this.suspended = document.hidden;
    this.observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const target = entry.target as HTMLElement;
        if (!this.visible.has(target)) continue;
        this.visible.set(target, entry.isIntersecting);
        target.dataset.vfxInView = String(entry.isIntersecting);
        if (!entry.isIntersecting) this.stopOn(target);
      }
    });
    for (const target of this.visible.keys()) this.observer.observe(target);
    this.dialogs = new MutationObserver(records => {
      for (const { target } of records) {
        if (target instanceof HTMLDialogElement && target.open) this.play('dialog', target);
      }
    });
    this.dialogs.observe(root, { subtree: true, attributes: true, attributeFilter: ['open'] });
    document.addEventListener('visibilitychange', this.visibilityChange);
    root.addEventListener('click', this.handleClick, true);
    root.addEventListener('pointerover', this.handlePointer);
    root.addEventListener('focusin', this.handleFocus);
    root.addEventListener('input', this.handleInput);
    this.refreshEnvironment();
    this.startCycle();
    return () => {
      document.removeEventListener('visibilitychange', this.visibilityChange);
      root.removeEventListener('click', this.handleClick, true);
      root.removeEventListener('pointerover', this.handlePointer);
      root.removeEventListener('focusin', this.handleFocus);
      root.removeEventListener('input', this.handleInput);
      this.observer?.disconnect();
      this.dialogs?.disconnect();
      this.observer = undefined;
      this.dialogs = undefined;
      this.stopCycle();
      this.root = undefined;
    };
  }

  target(role: string, node: HTMLElement) {
    const group = this.targets.get(role) ?? new Set<HTMLElement>();
    group.add(node);
    this.targets.set(role, group);
    this.visible.set(node, elementVisible(node));
    this.observer?.observe(node);
    return () => {
      this.observer?.unobserve(node);
      this.visible.delete(node);
      group.delete(node);
      if (!group.size) this.targets.delete(role);
      this.stopOn(node);
    };
  }

  configure(settings: MotionSettings, reduced: boolean) {
    if (settings === this.settings && reduced === this.reduced) return;
    this.settings = settings;
    this.reduced = reduced;
    this.stopCycle();
    this.refreshEnvironment();
    this.startCycle();
  }

  private get running() {
    return !!this.root && this.settings.profile !== 'dead' && !this.reduced && !this.suspended;
  }

  private enabled(control: Control) { return this.settings.switches[control] !== false; }

  schedule = (key: string, delay: number, run: () => void) => {
    if (!this.running) return;
    this.jobs.set(key, { due: performance.now() + Math.max(delay, 0), run });
    this.arm();
  };

  unschedule = (key: string) => {
    this.jobs.delete(key);
    this.arm();
  };

  private arm() {
    if (this.draining) return;
    if (this.timer !== undefined) window.clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.running || !this.jobs.size) return;
    const next = Math.min(...Array.from(this.jobs.values(), job => job.due));
    this.timer = window.setTimeout(() => {
      this.timer = undefined;
      if (!this.running) return;
      this.draining = true;
      try {
        const now = performance.now();
        for (const [key, job] of [...this.jobs]) {
          if (job.due > now || this.jobs.get(key) !== job) continue;
          this.jobs.delete(key);
          job.run();
        }
      } finally {
        this.draining = false;
        this.arm();
      }
    }, Math.max(0, next - performance.now()));
  }

  private visibilityChange = () => {
    this.suspended = document.hidden;
    if (this.suspended) this.stopCycle();
    this.refreshEnvironment();
    if (!this.suspended) this.startCycle();
  };

  private startCycle() {
    if (!this.running) return;
    wordRoles.forEach(role => {
      if (this.enabled('flicker') && this.settings.switches[role] !== false) this.repeat(role, 7800, 26800);
    });
    if (this.enabled('flicker')) {
      this.repeat('tube', 9300, 31500);
      this.repeat('led', 11800, 33000);
    }
    if (this.enabled('atmosphere')) this.repeat('drift', 2600, 6200);
    if (this.enabled('particles')) this.repeat('dust', 4300, 9200);
    if (this.enabled('drips')) this.repeat('drip', 18500, 34000);
    if (this.enabled('rare')) this.scheduleRare();
    this.schedule('clock', 50_000, this.updateClock);
    this.schedule('pacing', 6500, this.samplePacing);
  }

  private stopCycle() {
    if (this.timer !== undefined) window.clearTimeout(this.timer);
    if (this.frame !== undefined) window.cancelAnimationFrame(this.frame);
    this.timer = this.frame = undefined;
    this.jobs.clear();
    for (const animation of this.animations.keys()) this.removeAnimation(animation);
    for (const playback of this.playing.values()) playback.cancel();
    this.playing.clear();
    if (this.root) {
      delete this.root.dataset.vfxSequence;
      delete this.root.dataset.vfxEffect;
      this.root.dataset.vfxActive = '0';
      this.root.style.setProperty('--vfx-activity', '0');
    }
  }

  private updateClock = () => {
    this.refreshEnvironment();
    this.schedule('clock', 50_000, this.updateClock);
  };

  private refreshEnvironment() {
    this.atmosphereKey = this.enabled('automatic') ? localAtmosphere(new Date().getHours()) : 'fixed';
    const root = this.root;
    if (!root) return;
    const tone = atmosphere[this.atmosphereKey];
    root.dataset.vfxProfile = this.settings.profile;
    root.dataset.vfxState = this.running ? 'running' : 'static';
    root.dataset.vfxZone = this.zone;
    root.dataset.lifeTier = this.tier;
    root.dataset.vfxAtmosphere = this.atmosphereKey;
    root.dataset.vfxQuality = this.constrained ? 'constrained' : 'normal';
    root.dataset.vfxInterface = String(this.enabled('interface'));
    root.dataset.vfxAtmospheric = String(this.enabled('atmosphere'));
    root.dataset.vfxCinematics = String(this.enabled('cinematics'));
    const calm = this.settings.profile === 'dead' || this.reduced;
    const inArena = this.zone === 'arena';
    root.style.setProperty('--vfx-violet', String(calm ? .13 : inArena ? tone.violet * .38 : tone.violet));
    root.style.setProperty('--vfx-green', String(calm ? .08 : inArena ? tone.green + .16 : tone.green));
  }

  private interval(min: number, max: number) {
    const stride = profiles[this.settings.profile].interval * atmosphere[this.atmosphereKey].cadence;
    return (min + this.random() * (max - min)) * stride * (this.constrained ? 1.6 : 1)
      * (1 - (this.enabled('community') ? this.occupancy * .14 : 0));
  }

  private occupiedInput() {
    return performance.now() - this.lastTyping < 1800 || document.activeElement?.matches(quiet) || !!this.root?.querySelector('dialog[open]');
  }

  private repeat(effect: Effect, min: number, max: number) {
    this.schedule(effect, this.interval(min, max), () => {
      if (effect !== 'drip' || !this.occupiedInput()) this.play(effect);
      this.repeat(effect, effect === 'drift' ? 17200 : min, effect === 'drift' ? 25600 : max);
    });
  }

  private scheduleRare() {
    this.schedule('rare', this.interval(30_000, 77_000), () => {
      const candidates: Effect[] = ['sparks', 'seam', 'power-loss', 'failed-ignition', 'line-interference'];
      if (!this.occupiedInput() && !this.root?.dataset.vfxSequence) {
        this.play(candidates[Math.floor(this.random() * candidates.length)]);
      }
      this.scheduleRare();
    });
  }

  private first(role: string, where?: HTMLElement) {
    return [...(this.targets.get(role) ?? [])]
      .find(node => this.visible.get(node) && node.isConnected && (!where || where.contains(node)));
  }

  private scene() {
    const dialog = this.root?.querySelector<HTMLElement>('dialog[open]');
    return dialog ? this.first('scene', dialog) : this.first('scene');
  }

  private stopOn(target: HTMLElement) {
    for (const [animation, run] of this.animations) {
      if (run.owner === target || target.contains(run.owner)) this.removeAnimation(animation);
    }
    for (const playing of this.playing.values()) if (target.contains(playing.target)) playing.cancel();
  }

  private removeAnimation(animation: Animation) {
    const run = this.animations.get(animation);
    this.animations.delete(animation);
    animation.oncancel = animation.onfinish = null;
    animation.cancel();
    run?.dispose?.();
    if (this.root) this.root.dataset.vfxActive = String(this.animations.size);
  }

  private cancelGroup(group: string) {
    for (const [animation, run] of this.animations) {
      if (run.group === group) this.removeAnimation(animation);
    }
  }

  private animate(
    node: HTMLElement, owner: HTMLElement, frames: Keyframe[], duration: number, run: Omit<Running, 'owner'>, delay = 0,
    fill: FillMode = 'none',
  ) {
    if (!this.running || !node.isConnected || !node.animate || this.animations.size >= 16) {
      run.dispose?.();
      return;
    }
    const animation = node.animate(frames, { easing: 'ease-in-out', duration, delay, fill });
    this.animations.set(animation, { ...run, owner });
    animation.onfinish = animation.oncancel = () => this.removeAnimation(animation);
    if (this.root) this.root.dataset.vfxActive = String(this.animations.size);
  }

  private layer(owner: HTMLElement, role: string, tone = 'violet') {
    const node = document.createElement('span');
    node.className = 'vfx-feedback';
    node.dataset.vfxPart = role;
    node.dataset.tone = tone;
    node.setAttribute('aria-hidden', 'true');
    owner.append(node);
    return node;
  }

  beginWebsiteArrival() {
    this.schedule('website-arrival', 55, () => this.play('ignition'));
    return () => {
      this.unschedule('website-arrival');
      if (this.root?.dataset.vfxSequence !== 'ignition') return;
      this.cancelGroup('sequence');
      this.unschedule('sequence');
      delete this.root.dataset.vfxSequence;
    };
  }

  setRoute(key: string, zone: 'network' | 'arena', tier: MotionTier) {
    if (this.route === key) return;
    const first = !this.route;
    this.route = key;
    this.zone = zone;
    this.tier = tier;
    if (!first) {
      for (const [animation, item] of this.animations) {
        if (!item.ambient || !item.owner.isConnected) this.removeAnimation(animation);
      }
      for (const playback of this.playing.values()) playback.cancel();
      this.unschedule('sequence');
      if (this.root) delete this.root.dataset.vfxSequence;
      const selected = this.root?.querySelector<HTMLElement>('.app-nav-link[aria-current="page"]');
      if (selected) this.play('navigation', selected);
    }
    this.refreshEnvironment();
  }

  private record(key: string) {
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    if (this.seen.size > 128) this.seen.delete(this.seen.values().next().value!);
    return true;
  }

  notify(id: string, title: string) {
    const competitive = title === 'New game challenge' || title === 'Challenge accepted';
    if (competitive) {
      if (this.record('notification:' + id)) this.play('competitive-notice');
    } else this.emit('notification', { id });
  }

  emit(cue: CommunityCue, details: { id?: string; target?: HTMLElement; occupancy?: number } = {}) {
    if (details.target && !elementVisible(details.target)) return;
    if (details.id && !this.record(cue + ':' + details.id)) return;
    if (cue === 'occupancy' && typeof details.occupancy === 'number' && Number.isFinite(details.occupancy)) {
      this.occupancy = Math.max(0, Math.min(details.occupancy, 20)) / 20;
    }
    if (!this.running || !this.enabled('community')) return;
    this.root?.style.setProperty('--vfx-activity', String(.11 + this.occupancy * .09));
    this.schedule('heat', 17_000, () => {
      this.root?.style.setProperty('--vfx-activity', String(this.occupancy * .09));
    });
    const effect: Effect = cue === 'challenge-incoming' ? 'callout-incoming'
      : cue === 'challenge-accepted' ? 'callout-accepted'
        : cue === 'match-start' ? 'match-ignition'
          : cue === 'match-end' || cue === 'community-milestone' ? 'community-milestone'
            : cue === 'community-activity' || cue === 'occupancy' ? 'community-activity' : 'social-notice';
    this.play(effect, details.target);
    this.playAssets(cue);
  }

  play(effect: Effect, preferred?: HTMLElement) {
    const [control, defaultDuration, defaultCooldown] = effectRules[effect];
    const override = this.overrides[effect];
    if (!this.running || !this.enabled(control) || override?.enabled === false) return;
    if (effect.startsWith('word-') && this.settings.switches[effect as typeof wordRoles[number]] === false) return;
    const now = performance.now();
    if (now < (this.cooldowns.get(effect) ?? 0)) return;
    if ((effect === 'power-loss' || effect === 'failed-ignition') && !this.enabled('flicker')) return;
    const ambient = ['flicker', 'atmosphere', 'particles', 'rare', 'drips'].includes(control);
    const profile = profiles[this.settings.profile];
    const live = [...this.animations.values()];
    const ambientGroups = new Set(live.filter(item => item.ambient).map(item => item.group));
    const budget = this.constrained ? 1 : profile.ambientBudget;
    if (ambient && ((this.tier === 'utility' && !this.scene()) || ambientGroups.size >= budget || live.some(item => item.group === 'sequence'))) return;
    if (!ambient && control !== 'cinematics' && new Set(live.filter(item => !item.ambient).map(item => item.group)).size >= 3) return;
    const duration = Math.max(240, override?.duration ?? defaultDuration);
    const strength = profile.strength * (this.zone === 'arena' ? 1 : .83) * (this.constrained ? .8 : 1);
    const group = control === 'cinematics' ? 'sequence' : effect;
    if (control === 'cinematics') {
      this.cancelGroup('sequence');
      for (const [animation, item] of this.animations) if (item.ambient) this.removeAnimation(animation);
    } else {
      this.cancelGroup(group);
    }
    const run = { group, ambient };
    const before = this.animations.size;
    this.renderEffect(effect, preferred && elementVisible(preferred) ? preferred : undefined, duration, strength, run);
    if (this.animations.size !== before) {
      this.cooldowns.set(effect, now + (override?.cooldown ?? defaultCooldown));
      if (this.root) this.root.dataset.vfxEffect = effect;
      if (control === 'cinematics' && this.root) {
        this.root.dataset.vfxSequence = effect;
        this.schedule('sequence', duration, () => { if (this.root) delete this.root.dataset.vfxSequence; });
      }
    }
    this.playAssets(effect);
  }

  private renderEffect(effect: Effect, preferred: HTMLElement | undefined, duration: number, strength: number, run: Omit<Running, 'owner'>) {
    const wordmark = this.first('wordmark');
    const fixture = this.first('fixture');
    const field = this.first('field');
    const arena = this.first('arena');
    const scene = this.scene();
    const use = (owner: HTMLElement | undefined, role: string, frames: Keyframe[], span = duration, delay = 0) => {
      const node = owner?.querySelector<HTMLElement>(`[data-vfx-part="${role}"]`);
      if (owner && node) this.animate(node, owner, frames, span, run, delay);
    };
    const dim = (owner: HTMLElement | undefined, role: string, amount: number, span = duration, delay = 0) => {
      const node = owner?.querySelector<HTMLElement>(`[data-vfx-part="${role}"]`);
      if (!owner || !node) return;
      const base = Number.parseFloat(getComputedStyle(node).opacity);
      const low = Math.max(.15, 1 - amount * strength);
      this.animate(node, owner, [
        { opacity: base }, { opacity: base * low, offset: .3 },
        { opacity: base * (.83 + .11 * strength), offset: .62 }, { opacity: base },
      ], span, run, delay);
    };

    if (effect.startsWith('word-')) {
      dim(wordmark, effect, effect === 'word-o' ? .28 : .49);
      if (effect === 'word-o') {
        dim(wordmark, 'reflection-ooze', .31);
        dim(wordmark, 'reflection-spill', .27);
      }
    } else if (effect === 'tube' || effect === 'power-loss' || effect === 'failed-ignition') {
      const amount = effect === 'power-loss' ? .78 : effect === 'failed-ignition' ? .56 : .43;
      if (fixture) {
        dim(fixture, 'tube', amount);
        dim(fixture, 'tube-halo', amount);
      } else if (this.enabled('flicker') && this.settings.switches['word-e'] !== false) dim(wordmark, 'word-e', amount);
    } else if (effect === 'led') {
      if (scene?.dataset.lifeFeature === 'true') dim(scene, 'scene-led', .39);
      else dim(wordmark, 'led', .50);
    } else if (effect === 'ignition' && wordmark) {
      const light = (owner: HTMLElement | undefined, role: string, delay: number) => {
        const node = owner?.querySelector<HTMLElement>(`[data-vfx-part="${role}"]`);
        if (!owner || !node) return;
        const level = Number.parseFloat(getComputedStyle(node).opacity);
        this.animate(node, owner, [
          { opacity: level * (1 - .68 * strength) },
          { opacity: level * (1 - .4 * strength), offset: .38 },
          { opacity: level },
        ], duration - delay, run, delay, 'backwards');
      };
      for (const [index, role] of (['word-c', 'word-t', 'word-a', 'word-e', 'word-o'] as const).entries()) {
        if (this.enabled('flicker') && this.settings.switches[role] !== false) {
          light(wordmark, role, index * 135);
        }
      }
      if (this.enabled('flicker') && this.settings.switches['word-o'] !== false) {
        light(wordmark, 'reflection-ooze', 540);
        light(wordmark, 'reflection-spill', 540);
      }
      if (this.enabled('drips')) {
        use(wordmark, 'arrival-neck', [
          { opacity: .05, transform: 'scaleY(.16)' },
          { opacity: .87, transform: 'scaleY(1.05)', offset: .67 },
          { opacity: .55, transform: 'scaleY(.45)', offset: .78 },
          { opacity: .18, transform: 'scaleY(.28)' },
        ], duration * .78, duration * .28);
        use(wordmark, 'arrival-drop', [
          { opacity: 0, transform: 'translateY(0) scale(.62,.82)' },
          { opacity: .9, transform: 'translateY(1px) scale(.68,1.18)', offset: .34 },
          { opacity: .7, transform: 'translateY(9px) scale(.74,1.31)', offset: .63 },
          { opacity: 0, transform: 'translateY(48px) scale(.77,1.12)' },
        ], duration * .48, duration * .58);
      }
    } else if (effect === 'drift' && scene) {
      use(scene, 'scene-light', [
        { transform: 'translate3d(0,0,0)', opacity: .55 },
        { transform: 'translate3d(-13px,6px,0)', opacity: .55 + .25 * strength },
        { transform: 'translate3d(0,0,0)', opacity: .55 },
      ]);
      if (!this.constrained && !matchMedia('(pointer: coarse)').matches) {
        use(scene, 'scene-grain', [
          { transform: 'translate3d(0,0,0)', opacity: .075 },
          { transform: 'translate3d(2px,-2px,0)', opacity: .11 },
          { transform: 'translate3d(0,0,0)', opacity: .075 },
        ]);
      }
    } else if (effect === 'drift' && field) {
      const travel = Math.round(9 + strength * 9);
      const direction = this.random() > .5 ? 1 : -1;
      use(field, 'violet', [{ transform: 'translate3d(0,0,0)' }, { transform: `translate3d(${direction * travel}px, -9px,0)` }, { transform: 'translate3d(0,0,0)' }]);
      use(field, 'green', [{ transform: 'translate3d(0,0,0)' }, { transform: `translate3d(${-direction * travel}px, 7px,0)` }, { transform: 'translate3d(0,0,0)' }]);
    } else if (effect === 'dust' && (scene?.dataset.lifeFeature === 'true' || field)) {
      const owner = scene?.dataset.lifeFeature === 'true' ? scene : field;
      if (!owner) return;
      const count = this.constrained ? 1 : Math.min(profiles[this.settings.profile].particles, matchMedia('(pointer: coarse)').matches ? 2 : 5);
      [...owner.querySelectorAll<HTMLElement>('[data-vfx-part="dust"]')].slice(0, count).forEach((node, index) => {
        this.animate(node, owner, [
          { opacity: 0, transform: 'translate3d(0,8px,0)' },
          { opacity: .28 * strength, offset: .38 }, { opacity: .16 * strength, offset: .7 },
          { opacity: 0, transform: `translate3d(${-21 + index * 12}px,-24px,0)` },
        ], duration - index * 237, run, index * 220);
      });
    } else if (effect === 'sparks') {
      const owner = fixture ?? arena ?? wordmark;
      owner?.querySelectorAll<HTMLElement>('[data-vfx-part="spark"]').forEach((node, index) => {
        this.animate(node, owner, [
          { opacity: 0, transform: 'translate3d(0,0,0) scale(.6)' },
          { opacity: .56 * strength, offset: .32 },
          { opacity: 0, transform: `translate3d(${8 + index * 8}px,${-11 + index * 12}px,0) scale(.55)` },
        ], duration - index * 78, run, index * 60);
      });
    } else if (effect === 'drip' && (wordmark || scene)) {
      const owner = scene?.querySelector('[data-vfx-part="drop"]') ? scene : wordmark;
      const drops = owner?.querySelectorAll<HTMLElement>('[data-vfx-part="drop"]');
      const node = drops?.length ? drops[Math.floor(this.random() * drops.length)] : undefined;
      if (node && owner) this.animate(node, owner, [
        { opacity: 0, transform: 'translate3d(0,0,0) scale(.58,.82)' },
        { opacity: .72 * strength, transform: 'translate3d(0,0,0) scale(.69,1.23)', offset: .35 },
        { opacity: .73 * strength, transform: 'translate3d(0,2px,0) scale(.77,1.3)', offset: .55 },
        { opacity: .23 * strength, transform: 'translate3d(0,16px,0) scale(.82,1.17)', offset: .86 },
        { opacity: 0, transform: 'translate3d(0,28px,0) scale(.7,.87)' },
      ], duration, run);
    } else if (effect === 'dialog' && preferred) {
      this.animate(preferred, preferred, [{ opacity: .94, transform: 'translateY(3px)' }, { opacity: 1, transform: 'translateY(0)' }], duration, run);
    }

    for (const cue of sequence(effect, strength)) {
      const owner = cue.role === 'seam' ? (arena ?? fixture ?? wordmark)
        : cue.role === 'arena-energy' ? (arena ?? preferred)
          : cue.role === 'boot-violet' || cue.role === 'green-reflection' ? field
            : cue.role === 'room' ? (preferred ?? this.first('room'))
              : cue.role === 'inbox' ? this.first('inbox') : preferred;
      if (!owner || !owner.isConnected) continue;
      if (!elementVisible(owner)) continue;
      const existing = owner.querySelector<HTMLElement>(`[data-vfx-part="${cue.role}"]`);
      const competitive = ['launch-ignition', 'match-ignition', 'arena-focus', 'competitive-notice',
        'callout-incoming', 'callout-accepted'].includes(effect)
        || (effect === 'navigation' && preferred?.matches('[data-arena-link]'));
      const tone = competitive ? 'green' : 'violet';
      const node = existing ?? this.layer(owner, cue.role, tone);
      node.dataset.tone = tone;
      this.animate(node, owner, cue.frames, duration * (cue.fraction ?? 1), {
        ...run, dispose: existing ? undefined : () => node.remove(),
      }, duration * (cue.offset ?? 0));
    }
  }

  private handleInput = (event: Event) => {
    if (event.target instanceof Element && event.target.matches(quiet)) this.lastTyping = performance.now();
  };

  private handleClick = (event: MouseEvent) => {
    const node = event.target instanceof Element ? event.target.closest<HTMLElement>(important) : null;
    if (node) this.play(node.matches('[data-vfx-action="launch"], .game-launch') ? 'launch-ignition' : 'control', node);
  };

  private handlePointer = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return;
    const node = event.target instanceof Element ? event.target.closest<HTMLElement>('a[href="/games"]') : null;
    if (node && !(event.relatedTarget instanceof Node && node.contains(event.relatedTarget))) this.play('arena-focus', node);
  };
  private handleFocus = (event: FocusEvent) => {
    const node = event.target instanceof Element ? event.target.closest<HTMLElement>('a[href="/games"]') : null;
    if (node?.matches(':focus-visible')) this.play('arena-focus', node);
  };

  private playAssets(trigger: Effect | CommunityCue) {
    for (const [name, slot] of Object.entries(assetSlots)) {
      if (slot.trigger === trigger && slot.asset) this.playCustom(name);
    }
  }

  playCustom(name: string, complete: (result: PlaybackReason) => void = () => {}) {
    const slot = assetSlots[name];
    const target = slot && this.first(slot.target);
    if (!slot?.asset || !target || !this.running || !this.enabled('custom')
      || (slot.asset.source.format === 'audio' && this.settings.switches.audio !== true)
      || this.playing.size >= (this.constrained ? 1 : 2)) {
      complete('unavailable');
      return;
    }
    this.playing.get(name)?.cancel();
    const cancel = playAsset(this, 'asset:' + name, target, slot.asset, status => {
      this.playing.delete(name);
      complete(status);
    });
    this.playing.set(name, { target, cancel });
  }

  private samplePacing = () => {
    if (!this.running || this.constrained) return;
    const samples: number[] = [];
    let last = 0;
    const measure = (now: number) => {
      this.frame = undefined;
      if (!this.running) return;
      if (last) samples.push(now - last);
      last = now;
      if (samples.length < 38) {
        this.frame = requestAnimationFrame(measure);
        return;
      }
      const sorted = samples.slice().sort((a, b) => a - b);
      const p90 = sorted[Math.ceil(sorted.length * .9) - 1];
      const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
      if (this.root) this.root.dataset.vfxFrameP90 = p90.toFixed(1);
      this.poorSamples = p90 > 31 && mean > 22 ? this.poorSamples + 1 : 0;
      if (this.poorSamples >= 2) {
        this.constrained = true;
        for (const [animation, item] of this.animations) if (item.ambient) this.removeAnimation(animation);
        this.refreshEnvironment();
      } else {
        this.schedule('pacing', 28_000, this.samplePacing);
      }
    };
    this.frame = requestAnimationFrame(measure);
  };
}
