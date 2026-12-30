import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { requestError } from '../../hangout';
import { economyChanged } from '../../NetworkEconomy';
import { routes } from '../../navigation';
import { duration, lifeRequest, type Companion, type D2D, type Journal, type Message, type Offers, type Report } from './api';

export function LifePanel({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <section className="deoen-life-window" role="dialog" aria-label={title} data-deoen-interaction>
    <header><h2 tabIndex={-1} ref={heading}>{title}</h2>
      <button className="life-icon" type="button" aria-label="Close DeØen panel" onClick={close}><X size={19} /></button>
    </header>
    {children}
  </section>;
}

function Story({ report }: { report: Report }) {
  const [confirm, setConfirm] = useState(false);
  const [audience, setAudience] = useState('friends');
  const [entry, setEntry] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function publish(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      setEntry(await lifeRequest<string>('deoen_share_v1', { p_adventure: report.id, p_audience: audience }));
      setConfirm(false);
    } catch (cause) { setError(requestError(cause)); }
    finally { setBusy(false); }
  }
  return <article className="life-story">
    <h3>{report.title}</h3>
    <time dateTime={report.ready_at}>{new Date(report.ready_at).toLocaleString()}</time>
    {report.story.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
    <dl>
      <div><dt>Associates</dt><dd>{report.associates.join(', ')}</dd></div>
      <div><dt>Recovered</dt><dd>{report.coin ? report.coin + ' CØIN' : '0 CØIN'}{report.cosmetic && ' · ' + report.cosmetic}</dd></div>
      <div><dt>Experience</dt><dd>+{report.xp} XP</dd></div>
      {report.discovery_id && <div><dt>Discovery ID</dt><dd className="life-wrap">{report.discovery_id}</dd></div>}
    </dl>
    {entry ? <a href={routes.feed + '/post/' + entry}>View in AfterhØurs</a> : confirm ?
      <form className="life-form" onSubmit={publish}>
        <label>AfterhØurs audience<select value={audience} onChange={event => setAudience(event.target.value)}>
          <option value="friends">Friends</option><option value="network">NetwØrk</option>
        </select></label>
        <div className="life-actions"><button disabled={busy}>Confirm share</button>
          <button type="button" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button></div>
      </form> :
      <button type="button" onClick={() => setConfirm(true)}>Share to AfterhØurs</button>}
    {error && <p role="alert">{error}</p>}
  </article>;
}

export function AdventurePanel({ state, accept, depart, close, refresh }: {
  state?: Companion; accept: (state: Companion) => void; depart: (state: Companion) => void;
  close: () => void; refresh: () => Promise<void>;
}) {
  const [view, setView] = useState<'trip' | 'journal'>('trip');
  const [offers, setOffers] = useState<Offers>();
  const [journal, setJournal] = useState<Journal>();
  const [journalHasMore, setJournalHasMore] = useState(false);
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (view !== 'trip' || state?.trip || report) return;
    let live = true;
    void lifeRequest<Offers>('deoen_offers_v1').then(result => {
      if (live) { setOffers(result); accept(result.state); }
    }).catch(cause => { if (live) setError(requestError(cause)); });
    return () => { live = false; };
  }, [accept, report, state?.trip?.id, view]);

  async function start(choice: string) {
    if (!offers) return;
    setBusy(true);
    setError('');
    try {
      depart(await lifeRequest<Companion>('deoen_start_v1', { p_offer: offers.offer_id, p_choice: choice }));
    } catch (cause) {
      setError(requestError(cause));
      void refresh();
    } finally { setBusy(false); }
  }

  async function claim() {
    if (!state?.trip) return;
    setBusy(true);
    setError('');
    try {
      setReport(await lifeRequest<Report>('deoen_claim_v1', { p_adventure: state.trip.id }));
      window.dispatchEvent(new Event(economyChanged));
      await refresh();
    } catch (cause) { setError(requestError(cause)); }
    finally { setBusy(false); }
  }

  async function loadJournal(more = false) {
    const last = more ? journal?.entries.at(-1) : undefined;
    setView('journal');
    setBusy(true);
    setError('');
    try {
      const next = await lifeRequest<Journal>('deoen_journal_v1', last ? { p_before_at: last.ready_at, p_before_id: last.id } : {});
      setJournal(previous => last && previous ? { ...next, entries: [...previous.entries, ...next.entries] } : next);
      setJournalHasMore(next.entries.length === 20);
    } catch (cause) { setError(requestError(cause)); }
    finally { setBusy(false); }
  }

  const progress = state?.progress;
  return <LifePanel title="BAD DECISIØNS" close={close}>
    {progress && <div className="life-progress">
      <strong>Level {progress.level}</strong>
      <span>{progress.next_xp ? progress.current_xp + ' / ' + progress.next_xp + ' XP' : 'Level cap'}</span>
      {progress.next_xp !== null && <progress aria-label="DeØen level progress" value={progress.current_xp} max={progress.next_xp} />}
    </div>}
    <div className="life-actions life-tabs">
      <button type="button" aria-pressed={view === 'trip'} onClick={() => { setView('trip'); setError(''); }}>Adventures</button>
      <button type="button" aria-pressed={view === 'journal'} disabled={busy} onClick={() => void loadJournal()}>Journal</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {view === 'journal' ? journal && <>
      <p>{journal.totals.trips} trips · {journal.totals.coin} CØIN · {journal.totals.cosmetics} cosmetics · {progress?.lifetime_xp ?? 0} lifetime XP</p>
      {!!state?.unlocks.length && <details><summary>Unlocks and milestones</summary><ul>{state.unlocks.map(item =>
        <li key={item.id}>{item.name} · {item.kind}</li>)}</ul></details>}
      {!!journal.associates.length && <details><summary>Known associates</summary><ul>{journal.associates.map(npc =>
        <li key={npc.name}>{npc.name} · {npc.relationship} · {npc.visits} encounters</li>)}</ul></details>}
      {!journal.entries.length && <p>No trips in the books yet.</p>}
      {journal.entries.map(entry => <details key={entry.id} className="life-journal-entry">
        <summary>{entry.title} · {new Date(entry.ready_at).toLocaleDateString()}</summary>
        <Story report={entry} />
      </details>)}
      {journalHasMore && <button type="button" disabled={busy} onClick={() => void loadJournal(true)}>Older adventures</button>}
      {!!(journal.delivery_totals.sent + journal.delivery_totals.received) && <details>
        <summary>D2D history</summary><p>{journal.delivery_totals.sent} sent · {journal.delivery_totals.received} received</p>
      </details>}
      <CompanionPreferences state={state} accept={accept} />
    </> : report ? <Story key={report.id} report={report} /> :
      state?.trip ? <div className="life-trip">
        <h3>{state.trip.title}</h3>
        {state.trip.phase === 'returned' ?
          <button type="button" className="life-primary" disabled={busy} onClick={() => void claim()}>Welcome back & collect</button> :
          <p>Out until approximately <time dateTime={state.trip.ready_at}>{new Date(state.trip.ready_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>.</p>}
      </div> : offers ? <div className="life-choices">{offers.choices.map(choice =>
        <article key={choice.id} style={{ '--life-rarity': choice.color } as CSSProperties}>
          <span>{choice.rarity_name} · {duration(choice.duration_seconds)}</span>
          <h3>{choice.title}</h3><p>{choice.description}</p>
          <small>+{choice.xp} XP{choice.coin_possible && ' · Possible ' + choice.coin_min + '–' + choice.coin_max + ' CØIN'}
            {choice.cosmetic_possible && ' · Cosmetic drop possible'}</small>
          <button type="button" disabled={busy} onClick={() => void start(choice.id)}>Send DeØen</button>
        </article>)}</div> : !error && <p role="status">Finding trouble…</p>}
  </LifePanel>;
}

function CompanionPreferences({ state, accept }: { state?: Companion; accept: (state: Companion) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!state) return null;
  const voices = state.unlocks.filter(unlock => unlock.kind === 'personality');
  async function save(args: Record<string, unknown>) {
    setError('');
    setBusy(true);
    try { accept(await lifeRequest<Companion>('deoen_preferences_v1', args)); }
    catch (cause) { setError(requestError(cause)); }
    finally { setBusy(false); }
  }
  return <details className="life-journal-entry"><summary>Companion preferences</summary>
    {voices.length > 0 && <label>Story personality<select disabled={busy} value={state.personality}
      onChange={event => void save({ p_personality: event.target.value })}>
      <option value="deadpan">Deadpan</option>
      {voices.map(voice => <option key={voice.id} value={voice.id}>{voice.name}</option>)}
    </select></label>}
    <label className="life-check"><input type="checkbox" checked={state.discovery_announcements} disabled={busy}
      onChange={event => void save({ p_discovery_announcements: event.target.checked })} /> Announce my qualifying discoveries</label>
    {error && <p role="alert">{error}</p>}
  </details>;
}

export function D2DPanel({ state, refresh, accept, close }: {
  state?: Companion; refresh: () => Promise<void>; accept: (state: Companion) => void; close: () => void;
}) {
  const [data, setData] = useState<D2D>();
  const [view, setView] = useState<'compose' | 'inbox'>(state?.unread ? 'inbox' : 'compose');
  const [to, setTo] = useState('');
  const [body, setBody] = useState('');
  const [reply, setReply] = useState<Message>();
  const [open, setOpen] = useState<string>();
  const [moderate, setModerate] = useState<'report' | 'block'>();
  const [category, setCategory] = useState('harassment');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const draftRequest = useRef<string>();
  const input = useRef<HTMLTextAreaElement>(null);
  const load = useCallback(async () => {
    setError('');
    try {
      const next = await lifeRequest<D2D>('deoen_d2d_v1');
      setData(next);
      setMore(next.inbox.length === 30);
    } catch (cause) { setError(requestError(cause)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function perform(action: () => Promise<void>) {
    setError('');
    setNotice('');
    setBusy(true);
    try { await action(); } catch (cause) { setError(requestError(cause)); }
    finally { setBusy(false); }
  }

  function compose(message?: Message) {
    setView('compose');
    setReply(message);
    if (message) setTo(message.player_id);
    draftRequest.current = undefined;
    requestAnimationFrame(() => input.current?.focus());
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    draftRequest.current ??= crypto.randomUUID();
    await perform(async () => {
      await lifeRequest('deoen_send_v1', { p_player_id: to, p_message: body, p_request: draftRequest.current, p_reply_to: reply?.id ?? null });
      setBody('');
      setReply(undefined);
      draftRequest.current = undefined;
      setNotice('Message delivered.');
    });
  }

  function read(message: Message) {
    setOpen(current => current === message.id ? undefined : message.id);
    setModerate(undefined);
    if (message.read_at) return;
    void perform(async () => {
      const readAt = await lifeRequest<string>('deoen_read_message_v1', { p_id: message.id });
      setData(previous => previous && { ...previous, inbox: previous.inbox.map(item =>
        item.id === message.id ? { ...item, read_at: readAt } : item) });
      await refresh();
    });
  }

  async function older() {
    const last = data?.inbox.at(-1);
    if (!last) return;
    await perform(async () => {
      const next = await lifeRequest<D2D>('deoen_d2d_v1', { p_before_at: last.delivered_at, p_before_id: last.id });
      setData(previous => ({ ...next, inbox: [...(previous?.inbox ?? []), ...next.inbox] }));
      setMore(next.inbox.length === 30);
    });
  }

  return <LifePanel title="D2D" close={close}>
    <div className="life-actions life-tabs">
      <button type="button" disabled={busy} aria-pressed={view === 'compose'} onClick={() => compose()}>Compose</button>
      <button type="button" disabled={busy} aria-pressed={view === 'inbox'} onClick={() => { setView('inbox'); void load(); }}>Inbox</button>
    </div>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    {!data ? !error && <p role="status">Opening D2D…</p> : view === 'compose' ?
      <form className="life-form" onSubmit={send}>
        <label>Friend<select required value={to} disabled={busy} onChange={event => {
          setTo(event.target.value); setReply(undefined); draftRequest.current = undefined;
        }}>
          <option value="">Choose a friend</option>
          {data.friends.map(friend => <option key={friend.player_id} value={friend.player_id}>{friend.display_name} (@{friend.username})</option>)}
        </select></label>
        {!data.friends.length && <p>Add a friend in People to send a D2D message.</p>}
        {reply && <small>Replying to {reply.display_name}</small>}
        <label>Message<textarea ref={input} required value={body} maxLength={500} rows={4} disabled={busy}
          onChange={event => { setBody(event.target.value); draftRequest.current = undefined; }} /></label>
        <button className="life-primary" disabled={busy || !to || !body.trim()}>Send message</button>
      </form> : <>
        {!data.inbox.length && <p>No deliveries yet.</p>}
        <div className="life-inbox">{data.inbox.map(message => <article key={message.id}>
          <button type="button" className="life-message" aria-expanded={open === message.id} disabled={busy} onClick={() => read(message)}>
            <strong>{message.display_name} <small>@{message.username}</small></strong>
            <time dateTime={message.delivered_at}>{new Date(message.delivered_at).toLocaleString()}</time>
            {!message.read_at && <span>Unread</span>}
          </button>
          {open === message.id && <div className="life-message-body">
            <p>{message.body}</p>
            <div className="life-actions">
              <button type="button" disabled={busy} onClick={() => compose(message)}>Reply</button>
              <button type="button" disabled={busy} onClick={() => setModerate('report')}>Report</button>
              <button type="button" disabled={busy} onClick={() => setModerate('block')}>Block player</button>
            </div>
            {moderate === 'report' && <form className="life-form" onSubmit={event => {
              event.preventDefault();
              void perform(async () => {
                await lifeRequest('deoen_report_message_v1', { p_id: message.id, p_category: category });
                setModerate(undefined);
                setNotice('Message reported to moderators.');
              });
            }}>
              <label>Reason<select value={category} disabled={busy} onChange={event => setCategory(event.target.value)}>
                <option value="harassment">Harassment</option><option value="spam">Spam</option>
                <option value="impersonation">Impersonation</option><option value="other">Other</option>
              </select></label>
              <div className="life-actions"><button disabled={busy}>Send report</button>
                <button type="button" disabled={busy} onClick={() => setModerate(undefined)}>Cancel</button></div>
            </form>}
            {moderate === 'block' && <div className="life-actions"><button type="button" disabled={busy} onClick={() => void perform(async () => {
              await lifeRequest('block_player', { target_player_id: message.player_id });
              setOpen(undefined);
              setModerate(undefined);
              await Promise.all([load(), refresh()]);
              setNotice('Player blocked.');
            })}>Confirm block</button><button type="button" onClick={() => setModerate(undefined)}>Cancel</button></div>}
          </div>}
        </article>)}</div>
        {more && <button type="button" disabled={busy} onClick={() => void older()}>Older messages</button>}
      </>}
    {state && <label className="life-check"><input type="checkbox" checked={state.d2d_notifications} disabled={busy}
      onChange={event => {
        const checked = event.target.checked;
        void perform(async () => accept(await lifeRequest<Companion>('deoen_preferences_v1', { p_d2d_notifications: checked })));
      }} /> DeØen delivery alerts</label>}
  </LifePanel>;
}
