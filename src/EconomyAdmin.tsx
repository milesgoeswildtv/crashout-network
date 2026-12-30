import { useEffect, useRef, useState, type FormEvent } from 'react';
import { supabase } from './lib';
import { requestError } from './hangout';
import { economyRequest, economySchemaMissing } from './NetworkEconomy';

type Row = Record<string, unknown>;
type Transaction = { id: string; player_id: string; created_at: string; delta: number; source: string; reason: string };
type AdminData = Record<string, unknown> & {
  settings: { difficulty: Record<string, [number, number]> };
  coin_versions?: Row[];
  analytics: Record<string, unknown> & { assigned: number; completed: number; claimed: number };
  transactions: Transaction[];
  account: { balance: number; rep: { xp: number; level: number } } | null;
};

const controls = {
  mission: { list: 'missions', label: 'Objective definitions', template: {
    code: '', name: '', description: '', category: 'daily', destination: 'killer-among-us',
    event_code: 'killer-among-us.match_completed', alternate_event: null, conditions: {}, target: 1,
    difficulty: 'standard', coin: null, xp: null, rewards: [], min_level: 1, weight: 1, state: 'draft',
    starts_at: null, ends_at: null, exclusive_group: null,
  } },
  item: { list: 'items', label: 'Cosmetics and bundles', template: {
    sku: '', name: '', description: '', category: 'avatar', rarity: 'common', acquisition: 'market', acquisition_class: null,
    asset: null, preview: null, collection_id: null, price_override: null, games: [], members: [],
    prerequisite: null, placeholder: false, featured: false, published: false, available_from: null, available_until: null,
  } },
  collection: { list: 'collections', label: 'Collections', template: { id: '', name: '' } },
  price: { list: 'prices', label: 'Pricing defaults', template: { category: 'avatar', rarity: 'common', price: 500 } },
  rarity: { list: 'rarities', label: 'Rarities', template: null },
  rank: { list: 'ranks', label: 'REP ranks', template: { min_level: 1, name: '', icon: 'shield', color: '#A9B697' } },
  curve: { list: 'curves', label: 'REP curves', template: { version: 2, base: 500, step: 25, cap: 50 } },
  milestone: { list: 'milestones', label: 'Level rewards', template: { level: 1, product_id: '', remove: false } },
  transaction_review: { list: 'transaction_reviews', label: 'Suspicious transaction review', template: { entry: '', status: 'flagged' } },
  adventure_loot: { list: 'adventure_loot', label: 'Adventure discovery pool', template: { premise_id: '', product_id: '', remove: false } },
  coin_version: { list: 'coin_versions', label: 'Unified CØIN configuration', template: null },
  settings: { list: 'settings', label: 'Settings and reward defaults', template: null },
  source: { list: 'sources', label: 'Game adapters', template: { destination: '', identity: 'linked', enabled: false, per_minute: 600 } },
  event: { list: 'events', label: 'Registered events', template: { destination: '', code: '', verified: false, multiplicity: 'match', role_dependent: false } },
} satisfies Record<string, { list: string; label: string; template: Row | null }>;

type Control = keyof typeof controls;
type Adjustment = 'coin' | 'xp' | 'cosmetic' | 'reversal';
const number = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 2 });
const serialize = (row: Row) => JSON.stringify(row, null, 2);

function label(row: Row) {
  if (row.premise_id) return String(row.premise_id) + ' / ' + String(row.product_id);
  return String(row.name ?? row.code ?? row.destination ?? row.id ?? row.version ?? row.entry
    ?? (row.category && row.rarity ? row.category + ' / ' + row.rarity : row.product_id));
}

export default function EconomyAdmin() {
  const [data, setData] = useState<AdminData>();
  const [kind, setKind] = useState<Control>('mission');
  const [editor, setEditor] = useState(serialize(controls.mission.template));
  const [reason, setReason] = useState('');
  const [player, setPlayer] = useState('');
  const [search, setSearch] = useState('');
  const [adjustment, setAdjustment] = useState<Adjustment>('coin');
  const [effect, setEffect] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [error, setError] = useState('');
  const [asset, setAsset] = useState('');
  const [daily, setDaily] = useState(3);
  const [adventures, setAdventures] = useState(2);
  const lastAdjustment = useRef<{ key: string; id: string }>();
  const rules = controls[kind];
  const entries = kind !== 'settings' && Array.isArray(data?.[rules.list]) ? data?.[rules.list] as Row[] : [];

  async function fetchData(p = search) {
    const result = await economyRequest<AdminData>('network_admin_read_v1', { p_player: p });
    setData(result);
    return result;
  }

  useEffect(() => {
    let live = true;
    void economyRequest<AdminData>('network_admin_read_v1', { p_player: '' }).then(result => {
      if (!live) return;
      setData(result);
    }).catch(failure => { if (live && !economySchemaMissing(failure)) setError(requestError(failure)); });
    return () => { live = false; };
  }, []);

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(''); setSaveMessage('');
    try { await work(); } catch (failure) { setError(requestError(failure)); } finally { setBusy(false); }
  }

  function choose(next: Control) {
    setKind(next);
    setEditor(serialize(controls[next].template ?? (next === 'settings' ? data?.settings : next === 'coin_version' ? data?.coin_versions?.[0] : null) ?? {}));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run(async () => {
      const row = JSON.parse(editor);
      const id = await economyRequest<string>('network_admin_save_v1', { p_kind: kind, p: row, p_reason: reason });
      setSaveMessage('Saved ' + id + '.');
      setReason('');
      const updated = await fetchData();
      const options = updated[rules.list];
      if (kind === 'coin_version' && updated.coin_versions?.[0]) setEditor(serialize(updated.coin_versions[0]));
      if (kind === 'mission' || kind === 'item') {
        const saved = (options as Row[]).find(item => (item.id ?? item.product_id) === id);
        if (saved) setEditor(serialize(saved));
      }
    });
  }

  async function adjust(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!search || !data?.account) return;
    const numeric = adjustment === 'coin' || adjustment === 'xp';
    const key = JSON.stringify([search, adjustment, effect, adjustReason]);
    if (lastAdjustment.current?.key !== key) lastAdjustment.current = { key, id: crypto.randomUUID() };
    const request = lastAdjustment.current.id;
    await run(async () => {
      await economyRequest('network_admin_adjust_v1', {
        p_request: request, p_player: search, p_kind: adjustment, p_amount: numeric ? Number(effect) : null,
        p_ref: numeric ? null : effect, p_reason: adjustReason,
      });
      lastAdjustment.current = undefined;
      setSaveMessage('Account adjustment recorded.');
      setEffect(''); setAdjustReason('');
      await fetchData();
    });
  }

  async function upload(file?: File) {
    if (!file || !supabase) return;
    const extensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' };
    const extension = extensions[file.type];
    if (!extension || file.size > 5 * 1024 * 1024) { setError('Choose a PNG, JPG, GIF, or WebP file up to 5 MB.'); return; }
    const storage = supabase.storage.from('network-cosmetics');
    await run(async () => {
      const path = crypto.randomUUID() + '.' + extension;
      const { error: failure } = await storage.upload(path, file, { contentType: file.type });
      if (failure) throw failure;
      const url = storage.getPublicUrl(path).data.publicUrl;
      setAsset(url);
      if (kind === 'item') {
        try { setEditor(serialize({ ...JSON.parse(editor), asset: url })); } catch { /* keep invalid draft available to correct */ }
      }
      setSaveMessage('Asset uploaded.');
    });
  }

  if (!data && !error) return null;

  const stats = data?.analytics;
  const config = data?.coin_versions?.[0];
  const perDay = config ? daily * Number(config.mission_coin)
    + adventures * (Number(config.adventure_min) + Number(config.adventure_max)) / 2 : 0;
  return <section className="admin-section economy-admin">
    <h2>NetwØrk economy and progression</h2>
    {error && <p role="alert" className="auth-error">{error}</p>}
    {saveMessage && <p role="status" className="auth-message">{saveMessage}</p>}
    <details open>
      <summary>Configuration</summary>
      <div className="economy-controls">
        <label>Manage<select value={kind} onChange={event => choose(event.target.value as Control)} disabled={busy}>
          {Object.entries(controls).map(([id, option]) => <option key={id} value={id}>{option.label}</option>)}
        </select></label>
        {!!entries.length && <label>Load record<select value="" onChange={event => {
          if (event.target.value !== '') setEditor(serialize(entries[Number(event.target.value)]));
        }} disabled={busy}>
          <option value="">Choose a record</option>{entries.map((row, index) => <option value={index} key={index}>{label(row)}</option>)}
        </select></label>}
        {kind === 'mission' && <button className="hangout-action" type="button" onClick={() => {
          void run(async () => {
            const mission = JSON.parse(editor);
            delete mission.id;
            setEditor(serialize({ ...mission, code: mission.code + '-copy', state: 'draft' }));
          });
        }}>Duplicate draft</button>}
        {rules.template && <button className="hangout-action" type="button" onClick={() => choose(kind)}>New record</button>}
      </div>
      {kind === 'mission' && <p>Set state to draft, active, or archived. Leave CØIN and XP null to use the difficulty defaults.</p>}
      {kind === 'event' && <p>Superadmin only. Record staging evidence in the reason before changing verified to true.</p>}
      <form onSubmit={event => void save(event)}>
        <label>{rules.label} JSON<textarea required spellCheck={false} value={editor} onChange={event => setEditor(event.target.value)} /></label>
        <div className="economy-controls"><label>Configuration change reason<input required minLength={3} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></label>
          <button className="hangout-action" disabled={busy}>Save configuration</button></div>
      </form>
      {kind === 'item' && <label>Upload a cosmetic asset<input type="file" accept="image/jpeg,image/png,image/webp,image/gif"
        disabled={busy} onChange={event => { void upload(event.target.files?.[0]); event.target.value = ''; }} /></label>}
      {asset && kind === 'item' && <label>Uploaded asset URL<input readOnly value={asset} onFocus={event => event.currentTarget.select()} /></label>}
    </details>
    <details>
      <summary>Account review and adjustments</summary>
      <form className="economy-controls" onSubmit={event => {
        event.preventDefault();
        void run(async () => { await fetchData(player.toUpperCase()); setSearch(player.toUpperCase()); });
      }}>
        <label>Account player ID<input value={player} onChange={event => setPlayer(event.target.value)} maxLength={6} pattern="[a-zA-Z0-9]{6}" /></label>
        <button className="hangout-action" disabled={busy}>Review account</button>
      </form>
      {search && (data?.account ? <>
        <p>{search} · {number(data.account.balance)} CØIN · Level {data.account.rep.level} · {number(data.account.rep.xp)} XP</p>
        <form className="economy-controls" onSubmit={event => void adjust(event)}>
          <label>Adjustment<select value={adjustment} onChange={event => { setAdjustment(event.target.value as Adjustment); setEffect(''); }}>
            <option value="coin">CØIN debit or credit</option><option value="xp">XP correction</option>
            <option value="cosmetic">Grant cosmetic</option><option value="reversal">Reverse ledger entry</option>
          </select></label>
          <label>{adjustment === 'cosmetic' ? 'Cosmetic ID' : adjustment === 'reversal' ? 'Ledger entry ID' : 'Amount'}
            <input required value={effect} maxLength={36} onChange={event => setEffect(event.target.value)}
              type={adjustment === 'coin' || adjustment === 'xp' ? 'number' : 'text'} /></label>
          <label>Account adjustment reason<input required minLength={3} maxLength={500} value={adjustReason} onChange={event => setAdjustReason(event.target.value)} /></label>
          <button className="hangout-action" disabled={busy}>Record adjustment</button>
        </form>
      </> : <p>Account unavailable.</p>)}
      <ul className="economy-admin-ledger">{data?.transactions.map(row => <li key={row.id}>
        <strong>{row.delta > 0 ? '+' : ''}{number(row.delta)} · {row.player_id}</strong> {row.reason} · {row.source} · {new Date(row.created_at).toLocaleString()}
        <small>{row.id}</small>
        <button className="hangout-action" type="button" onClick={() => {
          setKind('transaction_review'); setEditor(serialize({ entry: row.id, status: 'flagged' }));
        }}>Review transaction</button>
      </li>)}</ul>
    </details>
    <details>
      <summary>Economy analytics</summary>
      {stats && <>
        <dl className="economy-admin-stats">{Object.entries(stats).filter(([, value]) => typeof value === 'number').map(([field, value]) =>
          <div key={field}><dt>{field.replaceAll('_', ' ')}</dt><dd>{number(value as number)}</dd></div>)}
          <div><dt>Completion rate</dt><dd>{stats.assigned ? number(100 * stats.completed / stats.assigned) + '%' : '—'}</dd></div>
          <div><dt>Claim rate</dt><dd>{stats.completed ? number(100 * stats.claimed / stats.completed) + '%' : '—'}</dd></div>
        </dl>
        {Object.entries(stats).filter(([, value]) => typeof value === 'object').map(([field, value]) =>
          <details key={field}><summary>{field.replaceAll('_', ' ')}</summary><pre>{JSON.stringify(value, null, 2)}</pre></details>)}
      </>}
      {config && <>
        <h3>Acquisition simulator</h3>
        <div className="economy-controls">
          <label>Standard objectives per day<input type="number" min="0" max="6" value={daily}
            onChange={event => setDaily(Math.max(0, +event.target.value))} /></label>
          <label>Bad Decisiøns per day<input type="number" min="0" value={adventures}
            onChange={event => setAdventures(Math.max(0, +event.target.value))} /></label>
        </div>
        <dl className="economy-admin-stats">
          <div><dt>Expected daily CØIN</dt><dd>{number(perDay)}</dd></div>
          {Object.entries({ d: 'Ð', a: 'A', o: 'Ø' }).map(([key, tier]) => <div key={key}>
            <dt>{tier} Tier</dt><dd>{perDay ? Math.ceil(Number(config[key + '_price']) / perDay) + ' days' : '—'}</dd>
          </div>)}
        </dl>
      </>}
    </details>
  </section>;
}
