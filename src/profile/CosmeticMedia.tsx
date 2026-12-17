import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useMotion } from '../motion/Motion';
import type { Media } from './definitions';

export function CosmeticLayer({ source, className, onFailure }: { source: string; className?: string; onFailure?: () => void }) {
  const [failed, setFailed] = useState<string>();
  return source === failed ? null : <img key={source} className={className} src={source} alt=""
    referrerPolicy="no-referrer" onError={() => { setFailed(source); onFailure?.(); }} />;
}

export function CosmeticMedia({ media, reduced = false, replay = 0 }: { media: Media; reduced?: boolean; replay?: number }) {
  const motion = useMotion();
  const host = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState<string>();
  const animated = media.kind !== 'image';
  useEffect(() => {
    if (!animated || !host.current) return;
    let inView = false;
    const update = () => setVisible(inView && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      update();
    }, { threshold: .05 });
    observer.observe(host.current);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, [animated]);

  const style = {
    '--asset-focus': (media.focus?.[0] ?? 50) + '% ' + (media.focus?.[1] ?? 50) + '%',
    '--asset-fit': media.fit ?? (['ring', 'overlay', 'foreground', 'badge', 'nameplate'].includes(media.role) ? 'contain' : 'cover'),
    '--asset-scale': media.scale ?? 1,
    '--sprite-frames': media.frames ?? 1,
    '--sprite-duration': (media.frames ?? 1) / (media.fps ?? 12) + 's',
  } as CSSProperties;
  const active = visible && !reduced && !motion?.reduced && motion?.settings.profile !== 'dead' && motion?.settings.switches.atmosphere !== false;
  const broken = failed !== undefined && failed === media.src;
  let content;
  if (media.kind === 'image' || !active || broken) {
    const source = media.kind === 'image' && !broken ? media.src : media.fallback;
    if (source && (!broken || source !== media.src)) content = <CosmeticLayer key={source} source={source}
      onFailure={source === media.src ? () => setFailed(source) : undefined} />;
  } else if (media.kind === 'effect') {
    content = <i key={replay} className="profile-procedure" data-effect={media.effect} />;
  } else if (media.kind === 'video') {
    content = <video key={media.src + ":" + replay} muted loop autoPlay playsInline preload="metadata" poster={media.fallback}
      onError={() => setFailed(media.src)}>
      <source src={media.src} />{media.alternate && <source src={media.alternate} />}
    </video>;
  } else if (media.kind === 'sprite') {
    content = media.src && <i key={replay} className="profile-sprite"><img src={media.src} alt="" onError={() => setFailed(media.src)} /></i>;
  } else {
    content = media.src && <img key={media.src + ':' + replay} src={media.src} alt=""
      onError={() => setFailed(media.src)} referrerPolicy="no-referrer" />;
  }
  return <span className="profile-media" style={style} ref={host} aria-hidden="true" data-active={active}>{content}</span>;
}
