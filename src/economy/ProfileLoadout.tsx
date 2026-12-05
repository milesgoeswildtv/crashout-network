import { useEffect, useState } from 'react';
import { Backpack, UserRound } from 'lucide-react';
import { fetchAccount, label, type Account } from './api';

export default function ProfileLoadout({ name, avatar }: { name?: string; avatar?: string | null }) {
  const [account, setAccount] = useState<Account>();
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let active = true;
    void fetchAccount().then(result => { if (active) setAccount(result); })
      .catch(() => { if (active) setUnavailable(true); });
    return () => { active = false; };
  }, []);
  const equipped = (account?.loadout ?? []).filter(row => row.experience === 'network')
    .map(row => ({ slot: row.slot, item: account?.inventory.find(grant => grant.item.key === row.item)?.item }))
    .filter(row => row.item);
  const background = equipped.find(row => row.slot === 'background')?.item?.image_url;
  const border = equipped.find(row => row.slot === 'border')?.item?.image_url;
  const title = equipped.find(row => row.slot === 'title')?.item?.name;
  return <div className="settings-card">
    <div className="settings-title"><Backpack size={17} aria-hidden="true" /><div><b>PROFILE CUSTOMIZATION</b>
      <span>Equipped NetwØrk cosmetics.</span></div></div>
    <div className="economy-profile-card">
      {background && <img alt="" className="economy-profile-background" src={background} />}
      <div className="economy-profile-avatar">
        {avatar ? <img src={avatar} alt="" /> : <UserRound aria-hidden="true" />}
        {border && <img src={border} alt="" className="economy-profile-border" />}
      </div>
      <div><strong>{name || 'Your Network profile'}</strong>{title && <span>{title}</span>}</div>
    </div>
    {!!equipped.length && <ul>{equipped.map(({ slot, item }) => <li key={slot}>{['border', 'background'].includes(slot) ? 'Profile '+slot : label(slot)} · {item?.name}</li>)}</ul>}
    {unavailable && <p role="status">Equipped items are temporarily unavailable.</p>}
    <a className="social-action" href="#inventory">Manage inventory</a>
  </div>;
}
