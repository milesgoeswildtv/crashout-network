import { useState, type CSSProperties } from 'react';
import { Medal } from 'lucide-react';
import { experienceArt } from './experienceArt';
import { CosmeticLayer, CosmeticMedia } from './profile/CosmeticMedia';
import { layoutById, selectMedia, type ProfileSlots, type Showcase } from './profile/definitions';
import './profile/profile.css';

export { CosmeticLayer };
export type { ProfileSlots };
type Identity = { display_name: string; username: string; avatar_url: string | null };

export default function ProfilePresentation({ profile, slots, rep, layoutId, showcases = [], mobile, reduced = false, diagnostic = false, replay = 0 }: {
  profile?: Identity | null; slots: ProfileSlots; rep?: { level: number; rank: { name: string } } | null;
  layoutId?: string; showcases?: Showcase[]; mobile?: boolean; reduced?: boolean; diagnostic?: boolean; replay?: number;
}) {
  const layout = layoutById(layoutId ?? slots['profile-layout']?.layout_key);
  const [playedEntrance, setPlayedEntrance] = useState<number>();
  const name = profile?.display_name ?? 'Your profile';
  const asset = (slot: Parameters<typeof selectMedia>[3], role: Parameters<typeof selectMedia>[1]) =>
    selectMedia(slots[slot], role, layout, slot);
  const media = (slot: Parameters<typeof selectMedia>[3], role: Parameters<typeof selectMedia>[1]) => {
    const match = asset(slot, role);
    return match && <CosmeticMedia key={slot} media={match} reduced={reduced} replay={replay} />;
  };
  const banner = asset('banner', layout.artwork);
  const avatar = asset('avatar', 'avatar');
  const ring = asset('avatar-frame', 'ring');
  const backdrop = asset('profile-background', 'background') ?? asset('profile-theme', 'background');
  const cards = showcases.filter(card => (layout.showcases as readonly string[]).includes(card.kind));
  const style = {
    '--profile-areas': layout.desktop.map(row => '"' + row + '"').join(' '),
    '--profile-mobile-areas': layout.mobile.map(row => '"' + row + '"').join(' '),
    '--profile-columns': layout.columns, '--profile-art-ratio': layout.ratio, '--profile-avatar-size': layout.size,
  } as CSSProperties;

  return <div className="modular-profile-container" data-preview-mobile={mobile || undefined}>
    <article className="modular-profile" data-layout={layout.id} data-shape={layout.shape}
      data-diagnostic={diagnostic || undefined} data-reduced={reduced || undefined} style={style}
      aria-label={name + ' profile'}>
      <div className="profile-environment">{backdrop && <CosmeticMedia media={backdrop} reduced={reduced} replay={replay} />}
        {media('profile-ambient', 'overlay')}{media('profile-border', 'overlay')}</div>
      <div className="profile-art" data-role={layout.artwork} aria-hidden="true">
        <CosmeticLayer source={experienceArt.community} />
        {banner && <CosmeticMedia media={banner} reduced={reduced} replay={replay} />}
        {diagnostic && banner?.safe && <span className="profile-asset-guides"
          style={{ inset: banner.safe.map(value => value + '%').join(' ') }} />}
      </div>
      <div className="profile-portrait" aria-hidden="true">
        <span className="profile-avatar-initial">{name.slice(0, 1)}</span>
        <div className="profile-avatar-content">{avatar ? <CosmeticMedia media={avatar} reduced={reduced} replay={replay} />
          : profile?.avatar_url && <CosmeticLayer source={profile.avatar_url} />}</div>
        {ring && <div className="profile-ring"><CosmeticMedia media={ring} reduced={reduced} replay={replay} /></div>}
      </div>
      <div className="profile-identity">
        <div className="profile-nameplate">{media('nameplate', 'nameplate')}<strong>{name}</strong></div>
        {profile?.username && <span>@{profile.username}</span>}
        {slots.title && <span className="profile-title">{slots.title.name}</span>}
        {slots['profile-badge'] && <span className="profile-badge">{media('profile-badge', 'badge')}{slots['profile-badge'].name}</span>}
        {rep && <span className="profile-rep"><Medal size={16} aria-hidden="true" /> REP {rep.level} · {rep.rank.name}</span>}
      </div>
      <div className="profile-showcases">
        {cards.length ? cards.map(card => <section key={card.kind}>
          {card.asset && <CosmeticLayer source={card.asset} />}
          <span>{card.kind === 'rep' ? 'REP' : card.kind === 'achievement' ? 'Achievement' : card.kind === 'game' ? 'Favorite game' : 'Collectible'}</span>
          <strong>{card.title}</strong>{card.description && <small>{card.description}</small>}
        </section>) : layout.id === 'obsession' && <p>No showcases selected.</p>}
      </div>
      <div className="profile-foreground">{media('profile-foreground', 'foreground')}</div>
      {slots['profile-entrance'] && playedEntrance !== replay && <div className="profile-entrance" key={replay}
        onAnimationEnd={event => { if (event.animationName === 'profile-entrance') setPlayedEntrance(replay); }}>
        {media('profile-entrance', 'overlay')}
      </div>}
    </article>
  </div>;
}

export function ProfileLayoutPreview({ id }: { id: string }) {
  return <ProfilePresentation profile={{ display_name: 'Your name', username: 'profile', avatar_url: null }} slots={{}} layoutId={id} reduced />;
}
