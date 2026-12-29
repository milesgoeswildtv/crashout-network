import { avatarName } from './brand';
import portraits from './portraits.json';

const heads: Record<string, { name: string; preview: string }> = portraits;

export default function DegenPortrait({ head, className, decorative = false }: {
  head: string; className?: string; decorative?: boolean;
}) {
  if (!Object.hasOwn(heads, head)) return null;
  const item = heads[head];
  return <img className={className} src={item.preview} alt={decorative ? '' : `${item.name} ${avatarName} portrait`}
    loading="lazy" decoding="async" width={256} height={256} />;
}
