import type { CSSProperties } from 'react';
import { itemById, items, type Loadout } from './domain';
import standard from './standard.json';

const columns = 6;
// resident-parts.webp is a fixed atlas. Versioned pieces have their own fit thumbnail.
const rows = 6;
const order = ['feet', 'legs', 'torso', 'arms', 'head'];

export default function FigureFallback({ parts, poster }: { parts: Loadout; poster?: string }) {
  if (poster) return <div className="figure-fallback-art"><img src={poster} alt="" /></div>;
  const leg = standard.profiles[itemById.get(parts.legs)?.profile ?? 'standard'];
  const neutral = standard.profiles.standard;
  // Sheet camera spans 2 * 4.74 * tan(31° / 2) world units vertically.
  const hipOffset = (neutral.thigh + neutral.shin - leg.thigh - leg.shin) / 2.63 * 100;
  return <div className="figure-fallback-art"><div className="figure-paperdoll" aria-hidden="true">
    {Object.values(parts).map(id => {
      const item = itemById.get(id);
      if (!item) return null;
      const index = items.indexOf(item);
      const upperBody = ['torso', 'arms', 'head'].includes(item.slot);
      const behind = item.kind === 'accessory' && item.slot === 'torso' && item.socket?.includes('back');
      return <i key={id} data-item={id} style={{
        zIndex: behind ? 0 : 1 + order.indexOf(item.slot) * 2 + Number(item.kind === 'accessory'),
        transform: upperBody ? 'translateY(' + hipOffset + '%)' : undefined,
        ...(item.assetVersion >= 4 ? {
          backgroundImage: 'url(' + item.preview.replace(/\.webp$/, '-fit.webp') + ')',
          backgroundSize: '100% 100%', backgroundPosition: 'center',
        } : { backgroundSize: columns * 100 + '% ' + rows * 100 + '%',
        backgroundPosition: (index % columns) / (columns - 1) * 100 + '% ' + Math.floor(index / columns) / (rows - 1) * 100 + '%' }),
      } as CSSProperties} />;
    })}
  </div></div>;
}
