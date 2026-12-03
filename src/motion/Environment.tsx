import type { CSSProperties } from 'react';
import { useVfxTarget } from './Motion';

const dust = [[12, 36], [41, 28], [85, 45], [74, 20], [26, 73]];

export function Environment() {
  const field = useVfxTarget<HTMLDivElement>('field');
  return <div className="vfx-field" aria-hidden="true" ref={field}>
    <span data-vfx-part="violet" /><span data-vfx-part="green" />
    <span data-vfx-part="boot-violet" /><span data-vfx-part="green-reflection" />
    {dust.map(([x, y]) => <i key={x} data-vfx-part="dust" style={{ '--x': x + '%', '--y': y + '%' } as CSSProperties} />)}
  </div>;
}

export function ElectricalDetails() {
  return <span className="vfx-electrics" aria-hidden="true">
    <i data-vfx-part="seam" />
    <i data-vfx-part="spark" /><i data-vfx-part="spark" /><i data-vfx-part="spark" />
  </span>;
}
