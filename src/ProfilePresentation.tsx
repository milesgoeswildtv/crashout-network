import { LifeAtmosphere } from './motion/Life';
import { useState } from 'react';

type Identity = { display_name: string; username: string; avatar_url: string | null };
export type ProfileSlots = Partial<Record<string, { name: string; asset: string | null }>>;

export function CosmeticLayer({ source, className }: { source: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? null : <img className={className} src={source} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}

export default function ProfilePresentation({ profile, slots, rep }: {
  profile?: Identity | null; slots: ProfileSlots; rep?: { level: number; rank: { name: string } } | null;
}) {
  const name = profile?.display_name ?? 'Your profile';
  const banner = slots.banner?.asset ?? slots['profile-theme']?.asset;
  const theme = slots['profile-theme']?.asset;
  const border = slots['profile-border']?.asset;
  const frame = slots['avatar-frame']?.asset;
  const avatar = slots.avatar?.asset ?? profile?.avatar_url;
  return <div className="profile-stage">
    <div className="profile-stage-banner life-surface">{banner && <CosmeticLayer key={banner} source={banner} />}{theme && <LifeAtmosphere />}</div>
    <div className="profile-stage-body">
      {theme && <CosmeticLayer key={'theme-' + theme} className="profile-stage-theme" source={theme} />}
      {border && <CosmeticLayer key={'border-' + border} className="profile-stage-border" source={border} />}
      <div className="profile-stage-avatar">
        <span aria-hidden="true">{name[0]}</span>
        {avatar && <CosmeticLayer key={'avatar-' + avatar} source={avatar} className="profile-stage-avatar-image" />}
        {frame && <CosmeticLayer key={'frame-' + frame} className="profile-stage-frame" source={frame} />}
      </div>
      <div className="profile-stage-identity"><strong>{name}</strong>{profile?.username && <small>@{profile.username}</small>}
        {slots.title && <span>{slots.title.name}</span>}
        {rep && <small>REP {rep.level} · {rep.rank.name}</small>}
      </div>
    </div>
  </div>;
}
