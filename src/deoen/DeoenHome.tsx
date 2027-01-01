import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowUp, ArrowUpRight, Asterisk, Ellipsis, Play } from 'lucide-react';
import NetworkClip from '../NetworkClip';
import { feedThread, requestError, type FeedEntry, type FeedPage } from '../hangout';
import { routes } from '../navigation';
import { itemById, starter } from '../degen/domain';
import { finishes, foldedTableLink, starterLook, type Highlight, type HomeService, type Look, type ReportReason } from './services';
import './deoen.css';

const defaultPortrait = itemById.get(starter.head)!.preview;

export function Portrait({ portrait, finish, hero = false }: {
  portrait?: string | null; finish: Look['finish']; hero?: boolean;
}) {
  const source = portrait && (/^https:\/\//i.test(portrait) || /^\/(?!\/)[a-z0-9]/i.test(portrait))
    ? portrait : defaultPortrait;
  return <span className={hero ? 'portrait' : 'avatar'} aria-hidden="true">
    <img src={source} alt="" data-finish={finish} referrerPolicy="no-referrer" onError={event => {
      const img = event.currentTarget;
      if (!img.src.endsWith(defaultPortrait)) img.src = defaultPortrait;
    }} />
  </span>;
}

function Message({ entry, service, refresh }: { entry: FeedEntry; service: HomeService; refresh: () => void }) {
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState<ReportReason>('harassment');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const { author } = entry;

  async function act(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setReporting(false);
      setDetails('');
      setNotice(success);
      refresh();
    } catch (cause) { setError(requestError(cause)); }
    finally { setBusy(false); }
  }

  return <li className="comment">
    <Portrait portrait={author.portrait ?? author.avatar} finish={author.finish ?? 'flash'} />
    <div>
      <div className="who"><strong>@{author.username}</strong>
        <time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}</time>
      </div>
      <p>{entry.body}</p>
      {entry.clip_path && <a className="textlink" href={feedThread(entry.id)}>Open clip in feed</a>}
      {reporting && <form className="report" onSubmit={event => {
        event.preventDefault();
        void act(() => service.report(entry.id, reason, details.trim()), 'Report sent to moderators.');
      }}>
        <label>Reason <select autoFocus value={reason} onChange={event => setReason(event.target.value as ReportReason)}>
          <option value="harassment">Harassment</option><option value="spam">Spam</option><option value="other">Other</option>
        </select></label>
        <label>Details (optional) <textarea rows={2} maxLength={500} value={details} onChange={event => setDetails(event.target.value)} /></label>
        <div><button className="lightbutton" disabled={busy}>Send report</button>{' '}
          <button type="button" className="textlink" disabled={busy} onClick={() => setReporting(false)}>Cancel report</button></div>
      </form>}
      {notice && <p className="feedback" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
    {!entry.mine && <details className="message-options">
      <summary aria-label={'Options for @' + author.username}><Ellipsis size={18} aria-hidden="true" /></summary>
      <div>
        <button type="button" disabled={busy} onClick={event => {
          event.currentTarget.closest('details')?.removeAttribute('open');
          setReporting(true);
        }}>Report</button>
        {author.player_id && <button type="button" disabled={busy} onClick={() => {
          if (window.confirm('Block @' + author.username + ' across the Network?')) {
            void act(() => service.block(author.player_id!), 'Player blocked.');
          }
        }}>Block player</button>}
      </div>
    </details>}
  </li>;
}

type PreviewControls = {
  replay: ReactNode;
  room: (look: Look, back: () => void) => ReactNode;
  capacity: string;
};

export default function DeoenHome({ profile, service, revision = 0, mediaGame, onPublished, preview }: {
  profile: { username: string; avatar_url: string | null } | null;
  service: HomeService;
  revision?: number;
  mediaGame?: (slug: string) => { name: string; launch_url?: string | null } | undefined;
  onPublished?: () => void;
  preview?: PreviewControls;
}) {
  const requestedClip = useRef(new URLSearchParams(location.search).get('highlight'));
  const [look, setLook] = useState<Look>();
  const [lookError, setLookError] = useState('');
  const [trial, setTrial] = useState<Look | null>(null);
  const [saving, setSaving] = useState(false);
  const [clip, setClip] = useState<Highlight | null>();
  const [clipError, setClipError] = useState('');
  const [playing, setPlaying] = useState(false);
  const [inDemoRoom, setInDemoRoom] = useState(false);
  const [channel, setChannel] = useState<'clip' | 'lounge'>('clip');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [refresh, setRefresh] = useState(0);
  const [lookRetry, setLookRetry] = useState(0);
  const [conversation, setConversation] = useState<{ key: string; page?: FeedPage; error?: string }>();
  const [posting, setPosting] = useState(false);
  const [feedback, setFeedback] = useState<{ key: string; text: string; error?: boolean }>();
  const edit = useRef<HTMLButtonElement>(null);
  const returnToEdit = useRef(false);
  const finishChoice = useRef<HTMLButtonElement>(null);
  const play = useRef<HTMLButtonElement>(null);
  const closePlayback = useRef<HTMLButtonElement>(null);
  const loungeTab = useRef<HTMLButtonElement>(null);
  const clipTab = useRef<HTMLButtonElement>(null);
  const seatLink = useRef<HTMLButtonElement>(null);
  const roomHeading = useRef<HTMLHeadingElement>(null);
  const clipId = channel === 'clip' ? clip?.id : undefined;
  const threadKey = clipId ?? 'lounge';
  const view = conversation?.key === threadKey ? conversation : undefined;

  useEffect(() => {
    let ignore = false;
    void service.readLook().then(value => {
      if (!ignore) { setLook(value); setLookError(''); }
    }).catch(cause => { if (!ignore) setLookError(requestError(cause)); });
    return () => { ignore = true; };
  }, [lookRetry, service]);

  useEffect(() => {
    let ignore = false;
    const requested = requestedClip.current;
    const id = requested && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requested) ? requested : undefined;
    void service.readHighlight(id).then(value => {
      if (!ignore) {
        requestedClip.current = value?.id ?? requested;
        setClip(value);
        setClipError('');
      }
    }).catch(cause => { if (!ignore) setClipError(requestError(cause)); });
    return () => { ignore = true; };
  }, [refresh, revision, service]);

  useEffect(() => {
    if (clip === undefined && !clipError && channel === 'clip') return;
    let ignore = false;
    void service.readThread(clipId).then(page => {
      if (!ignore) setConversation({ key: threadKey, page });
    }).catch(cause => { if (!ignore) setConversation({ key: threadKey, error: requestError(cause) }); });
    return () => { ignore = true; };
  }, [channel, clip === undefined, clipError, clipId, refresh, revision, service, threadKey]);

  const editing = trial !== null;
  useLayoutEffect(() => {
    if (editing && !saving) finishChoice.current?.focus();
    if (!editing && !saving && returnToEdit.current) {
      returnToEdit.current = false;
      edit.current?.focus();
    }
  }, [editing, saving]);
  useEffect(() => { if (playing) closePlayback.current?.focus(); }, [playing]);
  useEffect(() => { if (inDemoRoom) roomHeading.current?.focus(); }, [inDemoRoom]);

  function openEditor() {
    if (!look) return;
    setLookError('');
    if (trial) finishChoice.current?.focus();
    else setTrial(look);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!trial || saving) return;
    setSaving(true);
    setLookError('');
    try {
      setLook(await service.saveLook(trial.finish, trial.status));
      returnToEdit.current = true;
      setTrial(null);
      setRefresh(value => value + 1);
    } catch (cause) { setLookError(requestError(cause)); }
    finally { setSaving(false); }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    const draft = drafts[threadKey] ?? '';
    if (posting || !draft.trim() || !view?.page) return;
    setPosting(true);
    setFeedback(undefined);
    try {
      await service.send(draft.trim(), clipId);
      setDrafts(current => current[threadKey] === draft ? { ...current, [threadKey]: '' } : current);
      setFeedback({ key: threadKey, text: clipId ? 'Reply added to this clip.' : 'Posted to the lounge.' });
      setRefresh(value => value + 1);
      onPublished?.();
    } catch (cause) { setFeedback({ key: threadKey, text: requestError(cause), error: true }); }
    finally { setPosting(false); }
  }

  function goToThread(next: 'clip' | 'lounge') {
    setChannel(next);
    (next === 'clip' ? clipTab : loungeTab).current?.focus();
  }

  const saved = look ?? { ...starterLook, portrait: profile?.avatar_url ?? null };
  const display = trial ?? saved;
  const game = clip?.game_slug ? mediaGame?.(clip.game_slug) : undefined;
  const tableLink = clip && foldedTableLink(clip, game?.launch_url);
  const count = view?.page?.post?.reply_count ?? clip?.reply_count ?? 0;
  const replyLabel = count + (count === 1 ? ' reply' : ' replies');
  const threadFeedback = feedback?.key === threadKey ? feedback : undefined;
  const activeChannel = clipId ? 'clip' : 'lounge';

  return <div className="deoen-home">
    <nav className="bar" aria-label="Home">
      {preview && <strong className="preview-brand">CRASHØUT NETWØRK</strong>}
      <div className="links">
        <button type="button" onClick={() => ((inDemoRoom ? roomHeading : playing ? closePlayback : play).current ?? roomHeading.current)?.focus()}>Hangout</button>
        <button type="button" onClick={() => goToThread('lounge')}>Shit talk</button>
        <button type="button" id="nav-deoen" disabled={!look} onClick={openEditor}>My DeØen</button>
      </div>
    </nav>
    <section className="deoen-hero" aria-labelledby="my-deoen">
      <Portrait hero portrait={display.portrait} finish={display.finish} />
      <div className="deoen-hero-copy">
        <span className="ticket mono">Your DeØen</span>
        <h1 id="my-deoen" data-long={(profile?.username.length ?? 0) > 10}>{profile ? profile.username : 'Your DeØen'}</h1>
        <p className="status">{display.status || 'Hanging out.'}</p>
        <button ref={edit} type="button" className="outline" disabled={!look || saving} aria-controls="look-editor" aria-expanded={!!trial}
          onClick={() => trial ? setTrial(null) : openEditor()}>Customize DeØen <ArrowUpRight size={15} aria-hidden="true" /></button>
        {lookError && !trial && <p role="alert" className="error">{lookError}{' '}
          <button type="button" className="textlink" onClick={() => setLookRetry(value => value + 1)}>Try again</button></p>}
      </div>
    </section>
    <form className="editor" id="look-editor" hidden={!trial} onSubmit={save}>
      <div className="editor-top"><h2>Your look</h2><button type="button" className="textlink" disabled={saving}
        onClick={() => { setTrial(null); setLookError(''); edit.current?.focus(); }}>Cancel</button></div>
      {trial && <div className="fields">
        <fieldset disabled={saving}><legend className="smallnote">Portrait finish</legend><div className="finishes">
          {finishes.map(finish => <button type="button" key={finish} ref={finish === saved.finish ? finishChoice : undefined}
            aria-pressed={trial.finish === finish} onClick={() => setTrial({ ...trial, finish })}>{finish[0].toUpperCase() + finish.slice(1)}</button>)}
        </div></fieldset>
        <label><span className="smallnote">Short status</span><input maxLength={80} disabled={saving} value={trial.status}
          onChange={event => setTrial({ ...trial, status: event.target.value })} /></label>
        <button className="lightbutton" disabled={saving}>{saving ? 'Saving…' : 'Save look'}</button>
      </div>}
      {lookError && trial && <p role="alert" className="error">{lookError}</p>}
    </form>

    <div className="workspace">
      <section aria-labelledby="spot-title">
        <div className="section-title"><Asterisk className="aster" size={27} aria-hidden="true" />
          <h2 id="spot-title" tabIndex={-1} ref={roomHeading}>{inDemoRoom ? 'Game room' : 'House highlight'}</h2></div>
        {inDemoRoom && preview ? preview.room(saved, () => {
          setInDemoRoom(false);
          requestAnimationFrame(() => seatLink.current?.focus());
        }) : null}
        {clip ? <div className="highlight" key={clip.id} hidden={inDemoRoom}>
          {playing ? <div className="replay">
            <div className="replay-bar"><span className="mono">{game?.name ?? 'Network clip'}</span>
              <button ref={closePlayback} className="textlink" onClick={() => {
                setPlaying(false);
                requestAnimationFrame(() => play.current?.focus());
              }}>Close player</button></div>
            {preview?.replay ?? (clip.clip_path && <NetworkClip key={clip.clip_path} path={clip.clip_path} label={'Clip by @' + clip.author.username} autoPlay />)}
          </div> : <div className="poster">
            <div className="poster-info"><span className="poster-game mono">{game?.name ?? 'Network clip'}</span>
              <div className="poster-head">{clip.game_slug === 'poker' ? 'ALL IN.' : 'ON TAPE.'}</div>
              <button ref={play} className="watch" onClick={() => setPlaying(true)}><Play size={13} fill="currentColor" aria-hidden="true" /> Watch clip</button></div>
            {clip.game_slug === 'poker' && <div className="deck" aria-hidden="true">
              <div className="playing-card">♣</div><div className="playing-card">♥</div>
            </div>}
          </div>}
          <div className="poster-foot"><div><h3>{clip.body}</h3><p className="byline">Clipped by @{clip.author.username} ·{' '}
            <time dateTime={clip.created_at}>{new Date(clip.created_at).toLocaleDateString()}</time></p></div>
            <button className="textlink clip-replies" onClick={() => goToThread('clip')}>{replyLabel}</button></div>
          {preview ? <div className="room-link"><div><strong className="room-name">Preview table · Free play</strong>
            <p className="room-meta">{preview.capacity}</p></div>
            <button ref={seatLink} className="solid" onClick={() => setInDemoRoom(true)}>Join table <ArrowUpRight size={15} aria-hidden="true" /></button></div>
          : tableLink ? <div className="room-link"><div><strong className="room-name">FØLDED PØKER · Free play</strong>
            <p className="room-meta">Check seats in FØLDED</p></div>
            <a href={tableLink} className="solid" target="_blank" rel="noopener"
              aria-label="Join table in a new tab" onClick={() => {
                const url = new URL(location.href);
                url.searchParams.set('highlight', clip.id);
                history.replaceState(history.state, '', url);
              }}>Join table <ArrowUpRight size={15} aria-hidden="true" /></a></div>
          : clip.game_slug === 'poker' && <div className="room-link"><p>Source table unavailable.</p>
            <a className="textlink" href={routes.destinations + '/folded'}>Open FØLDED</a></div>}
        </div> : <div className="highlight deoen-empty">
          <p>{clipError || (clip === undefined ? 'Loading highlight…' : 'No highlight on the wall yet.')}</p>
          {clipError && <button className="textlink" onClick={() => setRefresh(value => value + 1)}>Try again</button>}
          {clip === null && <a className="textlink" href={routes.feed}>Browse the feed</a>}
        </div>}
      </section>

      <section className="thread" aria-labelledby="shit-title">
        <div className="section-title"><h2 id="shit-title">Shit talk</h2></div>
        <div className="switcher" aria-label="Conversation">
          {clip && <button ref={clipTab} aria-pressed={activeChannel === 'clip'} onClick={() => setChannel('clip')}>This clip · {count}</button>}
          <button ref={loungeTab} aria-pressed={activeChannel === 'lounge'} onClick={() => setChannel('lounge')}>The lounge</button>
        </div>
        {view?.error ? <p className="error" role="alert">{view.error}{' '}
          <button className="textlink" onClick={() => setRefresh(value => value + 1)}>Try again</button></p>
          : !view?.page ? <p className="deoen-empty" role="status">Loading conversation…</p>
          : view.page.items.length ? <ul className="comments" aria-label={clipId ? 'Clip replies' : 'Lounge posts'}>
            {view.page.items.map(entry => <Message key={entry.id} entry={entry} service={service} refresh={() => {
              setRefresh(value => value + 1);
              onPublished?.();
            }} />)}</ul> : <p className="deoen-empty">{clipId ? 'No replies yet.' : 'The lounge is quiet. Start the conversation.'}</p>}
        <form className="compose" onSubmit={send}>
          <Portrait portrait={saved.portrait} finish={saved.finish} />
          <div className="compose-field">
            <input aria-label={clipId ? 'Your clip reply' : 'Your lounge post'} maxLength={220}
              placeholder={clipId ? 'Talk your shit…' : 'Say something to the lounge…'}
              value={drafts[threadKey] ?? ''} onChange={event => setDrafts({ ...drafts, [threadKey]: event.target.value })} />
            <button className="send" aria-label={clipId ? 'Post reply' : 'Post to lounge'} type="submit"
              disabled={!view?.page || posting || !drafts[threadKey]?.trim()}><ArrowUp size={18} aria-hidden="true" /></button>
          </div>
        </form>
        {threadFeedback && <p className={threadFeedback.error ? 'error' : 'feedback'}
          role={threadFeedback.error ? 'alert' : 'status'}>{threadFeedback.text}</p>}
        {view?.page?.has_more && <a className="textlink" href={clipId ? feedThread(clipId) : routes.feed}>See the full conversation</a>}
        {!preview && <a className="textlink blocked-link" href={routes.players}>Manage blocked players</a>}
      </section>
    </div>
  </div>;
}
