import type { ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { brand, useBrandCopy } from './brandLanguage';
import { experienceArt } from './experienceArt';
import { LifeAtmosphere } from './motion/Life';
import { equippedAvatar, type EconomyState } from './NetworkEconomy';
import type { Profile } from './NetworkHub';
import { routes } from './navigation';
import toxicArc from './asset08/art/a1-arc-toxic.webp';

export function HomeIdentity({ economy, profile, initiated, children }: {
  economy: EconomyState; profile: Profile | null; initiated: boolean; children: ReactNode;
}) {
  const welcome = useBrandCopy('welcome');
  const community = useBrandCopy('community');
  const data = economy.data?.enabled ? economy.data : undefined;
  const rep = data?.rep;
  const equipped = (category: string) => data?.stash?.find(item => item.category === category
    && item.equipped.includes('network') && !item.placeholder);
  const theme = equipped('profile-theme')?.asset ?? equipped('banner')?.asset;
  const title = equipped('title')?.name;
  const avatar = equippedAvatar(economy) ?? profile?.avatar_url;
  return <header className="life-home life-surface">
    <img className="life-home-theme" src={theme ?? experienceArt.community} alt="" referrerPolicy="no-referrer"
      onError={event => { if (theme && event.currentTarget.getAttribute('src') === theme) event.currentTarget.src = experienceArt.community; }} />
    <LifeAtmosphere feature ooze />
    <div className="life-copy">
      <p className="life-motto">{initiated ? brand.initiation : brand.tagline}</p>
      <h1>The Hangout</h1>
      <p className="life-secondary">{initiated ? welcome : community}</p>
      {profile && <span className="life-home-name">
        {avatar && <img src={avatar} alt="" referrerPolicy="no-referrer" />}
        {profile.display_name}{title && ' · ' + title}
      </span>}
      {rep && <a className="life-home-rep" href={routes.rankings}>
        <strong>REP {rep.level} · {rep.rank.name}</strong>
        {rep.next !== null && <span className="rep-progress" role="progressbar" aria-label="Progress to the next REP level"
          aria-valuenow={rep.xp - rep.floor} aria-valuemin={0} aria-valuemax={rep.next - rep.floor}>
          <i style={{ width: ((rep.xp - rep.floor) / (rep.next - rep.floor) * 100) + '%' }} />
        </span>}
      </a>}
      {children}
    </div>
  </header>;
}

export function Entrance() {
  return <section className="life-entry life-surface">
    <LifeAtmosphere feature ooze><span className="life-entry-mark">Ø</span>
      <img className="life-entry-arc" src={toxicArc} alt="" />
    </LifeAtmosphere>
    <div className="life-copy">
      <p className="life-motto">{brand.tagline}</p>
      <h1>THE Ø</h1>
      <p>Explore the games of CrashØut NetwØrk.</p>
      <div className="life-entry-actions">
        <a className="a08-primary" href={routes.destinations}>{brand.enter}<ArrowUpRight size={17} aria-hidden="true" /></a>
        <a href={routes.home}>Back to The Hangout</a>
      </div>
      <p className="life-entry-editorial">{brand.editorial}</p>
    </div>
  </section>;
}
