import { useEffect, useRef, useState, type FormEvent } from 'react';
import { supabase } from '../lib';
import { economyRpc, label } from './api';
import './economy.css';

type Model = Record<string, unknown>;
type Field = { key: string; title?: string; type?: 'check' | 'json' | 'list' | 'integer' | 'time' | 'long'; choices?: string[]; required?: boolean };
type Operation = { title: string; collection?: string; fields: Field[] };

const key = { key: 'key', title: 'Stable identifier', required: true } satisfies Field;
const name = { key: 'name', required: true } satisfies Field;
const image = { key: 'image_url', title: 'Preview artwork URL' } satisfies Field;
const description = { key: 'description', type: 'long' } satisfies Field;
const version = { key: 'version', type: 'integer' } satisfies Field;
const started = { key: 'starts_at', title: 'Starts at (local time)', type: 'time' } satisfies Field;
const ended = { key: 'ends_at', title: 'Ends at (local time)', type: 'time' } satisfies Field;
const items = { key: 'items', title: 'Item identifiers (comma separated)', type: 'list' } satisfies Field;
const minimum = { key: 'minimum_account_days', title: 'Minimum account age in days', type: 'integer' } satisfies Field;
const reason = { key: 'reason', title: 'Audit reason', type: 'long', required: true } satisfies Field;
const player = { key: 'player', title: 'Player account UUID', required: true } satisfies Field;
const recordId = { key: 'id', title: 'Record UUID', required: true } satisfies Field;
const state = (choices: string[]): Field => ({ key: 'state', choices, required: true });

const operations: Record<string, Operation> = {
  settings: { title: 'Currency settings', fields: [
    { key: 'name', title: 'Currency name' }, { key: 'symbol' }, { key: 'initial', title: 'Initial distribution', type: 'integer' },
    { key: 'daily_cap', title: 'Maximum automatic currency earned per UTC day', type: 'integer' },
    { key: 'enabled', title: 'Enable economy', type: 'check' },
  ] },
  experience: { title: 'Experiences', collection: 'experiences', fields: [key, name, { key: 'branding_url' },
    { key: 'destination_slug', title: 'Existing Network destination slug' }, { key: 'status', choices: ['setup', 'ready', 'maintenance', 'retired'] },
    { key: 'missions', title: 'Accept mission activity', type: 'check' }] },
  category: { title: 'Categories', collection: 'categories', fields: [key, { key: 'label', required: true },
    { key: 'experience', title: 'Assign to experience' }] },
  slot: { title: 'Equipment slots', collection: 'slots', fields: [
    { key: 'experience', required: true }, key, { key: 'label', required: true }, { key: 'category', required: true },
  ] },
  item: { title: 'Item catalog', collection: 'items', fields: [key, name, description, image, { key: 'category', required: true },
    { key: 'rarity' }, state(['draft', 'released', 'retired']), { key: 'acquisition', choices:
      ['store', 'mission', 'achievement', 'promotion', 'event', 'admin', 'multiple', 'legacy'], required: true },
    { key: 'released_at', title: 'Release date (local time)', type: 'time' }, version,
  ] },
  compatibility: { title: 'Compatibility and assets', collection: 'compatibility', fields: [
    { key: 'item', required: true }, { key: 'experience', required: true }, { key: 'slot' }, { key: 'asset_key' },
    { key: 'asset_version', type: 'integer' }, { key: 'access_rule', choices: ['cosmetic', 'private_content'] },
    { key: 'active', type: 'check' },
  ] },
  listing: { title: 'Listings and bundles', collection: 'listings', fields: [
    { key: 'id' }, version, name, description, image, items, { key: 'price', type: 'integer', required: true },
    { key: 'stock', title: 'Remaining stock (blank for unlimited)', type: 'integer' }, minimum,
    state(['draft', 'published', 'retired']), started, ended, { key: 'featured', type: 'check' },
  ] },
  event_type: { title: 'Gameplay event types', collection: 'event_types', fields: [
    { key: 'experience', required: true }, { key: 'code', required: true }, { key: 'label', required: true },
    { key: 'context_keys', title: 'Context keys (comma separated)', type: 'list' },
    { key: 'earning', title: 'Currency per verified event', type: 'integer' }, { key: 'enabled', type: 'check' },
  ] },
  mission: { title: 'Mission definitions', collection: 'missions', fields: [
    { key: 'id' }, key, { key: 'title', required: true }, description,
    { key: 'track', choices: ['daily', 'weekly', 'game', 'network', 'cross-game', 'lifetime', 'seasonal', 'event', 'hidden', 'chain'], required: true },
    { key: 'recurrence', choices: ['once', 'daily', 'weekly'] }, { key: 'experience' }, started, ended, minimum,
    { key: 'objectives', title: 'Objective definitions (JSON array)', type: 'json', required: true },
    { key: 'prerequisites', title: 'Prerequisite identifiers (comma separated)', type: 'list' }, items,
    { key: 'currency', title: 'Currency reward', type: 'integer' }, { key: 'hidden', type: 'check' },
    { key: 'sequential', type: 'check' }, { key: 'auto_claim', type: 'check' }, state(['draft', 'published', 'retired']),
  ] },
  grant: { title: 'Administrative grant', fields: [player, { key: 'amount', type: 'integer', required: true }, reason] },
  promotion: { title: 'Promotional grant', fields: [player, { key: 'amount', type: 'integer', required: true }, reason] },
  entitlement: { title: 'Grant an item', fields: [player, { key: 'item', required: true }, reason] },
  refund: { title: 'Purchase refund', fields: [recordId, reason] },
  reversal: { title: 'Grant reversal', fields: [recordId, reason] },
  migration: { title: 'Legacy wallet reconciliation', fields: [recordId, { key: 'expected', type: 'integer', required: true },
    { key: 'numerator', type: 'integer', required: true }, { key: 'denominator', type: 'integer', required: true }, reason] },
};

const transactional = new Set(['grant','promotion','entitlement','refund','reversal','migration','settings']);

function initialValue(data: Model, field: Field) {
  const value = data[field.key];
  if (field.type === 'check') return value === true;
  if (field.type === 'json') return value ? JSON.stringify(value, null, 2) : '';
  if (field.type === 'list') return Array.isArray(value) ? value.join(', ') : '';
  if (field.type === 'time' && typeof value === 'string') {
    const date = new Date(value);
    return new Date(date.valueOf() - date.getTimezoneOffset()*60_000).toISOString().slice(0, 16);
  }
  return value == null ? '' : String(value);
}

function encode(fields: Field[], values: Record<string, string | boolean>) {
  return Object.fromEntries(fields.flatMap(field => {
    const raw = values[field.key];
    if (field.type === 'check') return [[field.key, raw === true]];
    const value = String(raw ?? '').trim();
    if (!value) return [];
    if (field.type === 'list') return [[field.key, value.split(',').map(x => x.trim()).filter(Boolean)]];
    if (field.type === 'json') return [[field.key, JSON.parse(value)]];
    if (field.type === 'time') return [[field.key, new Date(value).toISOString()]];
    return [[field.key, value]];
  }));
}

function rows(data: Model, key: string): Model[] {
  return Array.isArray(data[key]) ? data[key] as Model[] : [];
}
const valueText = (value: unknown) => value == null ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value);

function InspectData({ data }: { data: Model }) {
  return <>{Object.entries(data).map(([name, value]) => Array.isArray(value) ?
    <details className="economy-history" key={name}><summary>{label(name)} ({value.length})</summary>
      {value.map((record: unknown, index) => record && typeof record === 'object' ?
        <dl className="economy-record" key={index}>{Object.entries(record).map(([key, value]) =>
          <div key={key}><dt>{label(key)}</dt><dd>{valueText(value)}</dd></div>)}</dl> :
        <p key={index}>{valueText(record)}</p>)}</details> : <p key={name}><strong>{label(name)}</strong> {valueText(value)}</p>)}</>;
}

export default function EconomyAdmin({ userId }: { userId: string }) {
  const [area, setArea] = useState('settings');
  const [data, setData] = useState<Model | null>(null);
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [search, setSearch] = useState('');
  const [account, setAccount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [preview, setPreview] = useState<Model | null>(null);
  const request = useRef<string>();
  const revision = useRef(0);
  const definition = operations[area];

  async function load(playerId = account, query = search) {
    const current = ++revision.current;
    try {
      const result = await economyRpc<Model>('economy_admin_read_v1', { p_player: playerId || null, p_query: query.trim() || null });
      if (revision.current === current) setData(result);
    } catch (cause) {
      if (revision.current === current) setError(cause instanceof Error ? cause.message : 'Could not load economy administration.');
    }
  }

  useEffect(() => { void load('', ''); return () => { revision.current += 1; }; }, []);

  function select(operation: string, record?: Model) {
    const target = operations[operation];
    const settings = data?.settings as Model | undefined;
    const source = record ?? (operation === 'settings' && settings ? {
      ...settings, name: settings.currency_name, symbol: settings.currency_symbol,
      initial: settings.initial_distribution, daily_cap: settings.daily_reward_cap,
    } : { player: account });
    setArea(operation); setPreview(null); setConfirmed(false); setError(''); setNotice('');
    setValues(Object.fromEntries((target?.fields ?? []).map(field => [field.key, initialValue(source, field)])));
    request.current = undefined;
  }

  useEffect(() => {
    if (data && area === 'settings' && !Object.keys(values).length) select('settings');
  }, [data, area]);

  function edit(field: string, value: string | boolean) {
    setValues(before => ({ ...before, [field]: value }));
    setPreview(null);
    request.current = undefined;
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!definition || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const payload = encode(definition.fields, values);
      if (transactional.has(area) && !confirmed) throw new Error('Confirm the audited change.');
      if (['grant','promotion','entitlement'].includes(area)) payload.request = request.current ??= crypto.randomUUID();
      const result = await economyRpc<{ id: string; result: Model | null }>('economy_admin_write_v1', { p_operation: area, p_data: payload });
      if (!values.id && ['listing','mission'].includes(area)) setValues(v => ({ ...v, id: result.id }));
      if (values.version && ['listing','item'].includes(area)) setValues(v => ({ ...v, version: String(Number(v.version)+1) }));
      if (!values.version && ['listing','item'].includes(area)) setValues(v => ({ ...v, version: '1' }));
      setNotice('Saved. The action was recorded in the audit log.'); setConfirmed(false);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the change.');
    } finally { setBusy(false); }
  }

  async function upload(file: File) {
    if (!supabase || busy) return;
    setBusy(true); setError('');
    try {
      const extensions: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
      if (!extensions[file.type] || file.size>5*1024*1024) throw new Error('Choose a PNG, JPEG, or WebP file under 5 MB.');
      const path = userId + '/' + crypto.randomUUID() + '.' + extensions[file.type];
      const bucket = supabase.storage.from('economy-previews');
      const { error } = await bucket.upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw new Error(error.message);
      edit('image_url', bucket.getPublicUrl(path).data.publicUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not upload the artwork.');
    } finally { setBusy(false); }
  }

  const list = data && definition?.collection ? rows(data, definition.collection) : [];
  const playerData = data?.player as Model | undefined;
  const playerRows = data ? rows(data, 'players') : [];
  const analytics = data?.analytics as Model | undefined;
  const visibleFields = definition?.fields ?? [];
  return <section className="economy" aria-labelledby="economy-admin-title">
    <header className="economy-hero"><div><p className="economy-caption">BACKROOM</p><h1 id="economy-admin-title">Economy<span>.</span></h1></div>
      <a href="#admin" className="social-action">All administration</a></header>
    {error && <div role="alert" className="auth-error">{error} <button type="button" className="social-action" onClick={() => void load()}>Refresh</button></div>}
    {notice && <p role="status" className="auth-message">{notice}</p>}
    <div className="economy-filters"><label>Control area<select value={area} onChange={e => select(e.target.value)}>
      {Object.entries(operations).map(([id, item]) => <option key={id} value={id}>{item.title}</option>)}
      <option value="accounts">Account lookup</option><option value="analytics">Economic analytics</option>
    </select></label></div>
    {data && definition && <>
      {!!list.length && <details className="economy-history"><summary>Existing records ({list.length})</summary>
        <ul className="economy-admin-list">{list.map((record, index) => <li key={index}>
          <span>{String(record.name ?? record.title ?? record.label ?? record.item ?? record.key ?? record.code)}
            {record.experience ? ' · ' + record.experience : ''}{record.state ? ' · ' + record.state : ''}</span>
          <button type="button" className="social-action" onClick={() => select(area, record)}>Edit</button>
        </li>)}</ul></details>}
      <form className="economy-editor" onSubmit={save}>
        {visibleFields.map(field => <label key={field.key} className={field.type === 'check' ? 'economy-check' : ''}>
          {field.type !== 'check' && (field.title ?? label(field.key))}
          {field.type === 'check' ? <><input type="checkbox" checked={values[field.key] === true} onChange={e => edit(field.key, e.target.checked)} />{field.title ?? label(field.key)}</>
            : field.choices ? <select aria-label={field.title ?? label(field.key)} required={field.required} value={String(values[field.key] ?? '')} onChange={e => edit(field.key,e.target.value)}>
              <option value="">Select</option>{field.choices.map(choice => <option key={choice} value={choice}>{label(choice)}</option>)}
            </select> : field.type === 'long' || field.type === 'json' ? <textarea rows={field.type === 'json' ? 8 : 3}
              required={field.required} value={String(values[field.key] ?? '')} onChange={e => edit(field.key,e.target.value)} />
              : <input required={field.required} type={field.type === 'time' ? 'datetime-local' : 'text'}
                inputMode={field.type === 'integer' ? 'numeric' : undefined} pattern={field.type === 'integer' ? '[0-9]+' : undefined}
                value={String(values[field.key] ?? '')} onChange={e => edit(field.key,e.target.value)} />}
        </label>)}
        {visibleFields.some(field => field.key === 'image_url') && <label>Upload preview artwork<input type="file" accept="image/png,image/jpeg,image/webp"
          disabled={busy} onChange={e => { const file=e.target.files?.[0]; if (file) void upload(file); }} /></label>}
        {area === 'mission' && <><details><summary>Objective format</summary>
          <p>Each objective accepts step, label, code, experience, target, outcome, and distinct_by. The distinct_by options are event, experience, match, and event_id. Use context_filter with the approved game mode or a specific event ID.</p>
          <code>{'[{"step":1,"label":"RSVP to an event","code":"event_rsvp","experience":"network","target":1,"distinct_by":"event_id"}]'}</code>
        </details><button type="button" className="social-action" onClick={() => {
          try { setPreview(encode(definition.fields, values)); setError(''); }
          catch { setError('Enter valid JSON for the objective array.'); }
        }}>Preview definition</button></>}
        {transactional.has(area) && <label className="economy-check"><input type="checkbox" checked={confirmed}
          onChange={e => setConfirmed(e.target.checked)} />Confirm this audited change</label>}
        <div className="economy-actions"><button className="primary" type="submit" disabled={busy}>Save {definition.title.toLowerCase()}</button>
          <button type="button" className="social-action" onClick={() => select(area)}>Reset form</button></div>
      </form>
      {preview && <div className="economy-admin-data"><h2>Draft preview</h2><InspectData data={preview} /></div>}
    </>}
    {area === 'accounts' && <div className="economy-admin-data">
      <form className="economy-search" onSubmit={e => { e.preventDefault(); void load('',search); }}>
        <label>Find a player<input minLength={2} value={search} onChange={e => setSearch(e.target.value)} /></label>
        <button className="primary">Search players</button>
      </form>
      {playerRows.map(row => <button type="button" key={String(row.id)} className="social-action" onClick={() => {
        setAccount(String(row.id)); void load(String(row.id),search);
      }}>{String(row.display_name)} · {String(row.player_id)}</button>)}
      {playerData && <InspectData data={playerData} />}
    </div>}
    {area === 'analytics' && analytics && <div className="economy-admin-data"><InspectData data={analytics} /></div>}
  </section>;
}
