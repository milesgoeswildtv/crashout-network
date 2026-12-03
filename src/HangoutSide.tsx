import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Heart, MessageCircle, PanelRightClose, PanelRightOpen, Swords, X } from 'lucide-react';
import { EventPreview } from './NetworkEvents';
import CrashoutFM from './CrashoutFM';
import { feedRequest, feedThread, requestError, useHangout, type FeedEntry, type FeedPage } from './hangout';

function QuickPost({ item }: { item: FeedEntry }) {
  const { refreshFeed } = useHangout();
  const [open, setOpen] = useState(false);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  async function act(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
      refreshFeed();
    } catch (cause) { setError(requestError(cause)); } finally { setBusy(false); }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!reply.trim()) return;
    void act(async () => {
      await feedRequest('publish_feed_entry_v1', { p_body: reply.trim(), p_parent_id: item.id });
      setReply('');
      setOpen(false);
      setStatus('Reply sent.');
    });
  }

  return <article className="side-feed-post">
    <strong>{item.author.name}</strong>
    <p>{item.body}</p>
    <div className="side-feed-actions">
      <button className="hangout-icon" aria-pressed={item.reacted} disabled={busy} title="Like post"
        aria-label={item.reacted ? 'Remove reaction' : 'Like post'}
        onClick={() => void act(async () => {
          await feedRequest('set_feed_reaction_v1', { p_post_id: item.id, p_active: !item.reacted });
        })}><Heart size={16} /> {item.reaction_count}</button>
      <button className="hangout-icon" disabled={busy} title="Quick reply" aria-label="Quick reply"
        aria-expanded={open} onClick={() => setOpen(value => !value)}><MessageCircle size={16} /></button>
      <a href={feedThread(item.id)}>View comments ({item.reply_count})</a>
    </div>
    {open && <form className="side-reply" onSubmit={submit}>
      <textarea aria-label="Quick reply text" placeholder="Write a reply…" rows={2}
        maxLength={1000} value={reply} onChange={event => setReply(event.target.value)} />
      <button className="hangout-action" disabled={busy || !reply.trim()}>Reply</button>
    </form>}
    {error && <p role="alert">{error}</p>}
    {status && <p role="status">{status}</p>}
  </article>;
}

function QuickFeed({ visible }: { visible: boolean }) {
  const { signedIn, onSignIn, feedRevision, revision } = useHangout();
  const [items, setItems] = useState<FeedEntry[]>();
  const [view, setView] = useState<'network' | 'friends'>('network');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!signedIn || !visible) return;
    let current = true;
    void feedRequest<FeedPage>('read_network_feed_v1', { p_view: view }).then(data => {
      if (current) { setItems(data.items.slice(0, 4)); setError(''); }
    }).catch(cause => {
      if (current) { setItems(undefined); setError(requestError(cause)); }
    });
    return () => { current = false; };
  }, [attempt, feedRevision, revision, signedIn, view, visible]);

  return <section className="hangout-panel-section side-feed" aria-labelledby="side-feed-title">
    <div className="hangout-section-heading">
      <h2 id="side-feed-title">Feed</h2><a href="#feed">Full feed</a>
    </div>
    {!signedIn ? <button className="hangout-action" onClick={onSignIn}>Sign in to join the feed</button> : <>
      <div className="side-feed-tabs" aria-label="Condensed feed audience">
        {(['network', 'friends'] as const).map(option => <button key={option} aria-pressed={option === view} onClick={() => {
          if (view !== option) { setItems(undefined); setView(option); }
        }}>{option === 'network' ? 'Network' : 'Friends'}</button>)}
      </div>
      {error ? <div className="hangout-empty"><p role="alert">{error}</p>
        <button className="hangout-action" onClick={() => setAttempt(value => value + 1)}>Try again</button></div>
        : items?.length ? items.map(item => <QuickPost key={item.id} item={item} />)
        : <p className="hangout-empty">{items ? 'No posts in this feed yet.' : 'Loading feed…'}</p>}
    </>}
  </section>;
}

export default function HangoutSide({ collapsed, mobileOpen, onToggle, onCloseMobile, pending, embedded }: {
  collapsed: boolean; mobileOpen: boolean; onToggle: () => void; onCloseMobile: () => void; pending: number; embedded?: boolean;
}) {
  const { signedIn, userId } = useHangout();
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (mobileOpen) close.current?.focus();
  }, [mobileOpen]);
  function containFocus(event: KeyboardEvent<HTMLElement>) {
    if (!mobileOpen || event.key !== 'Tab') return;
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), textarea:not(:disabled), audio[controls]')]
      .filter(node => node.getClientRects().length > 0);
    const first = controls[0];
    const last = controls.at(-1);
    if (event.shiftKey && event.target === first && last) { event.preventDefault(); last.focus(); }
    if (!event.shiftKey && event.target === last && first) { event.preventDefault(); first.focus(); }
  }
  return <aside id="hangout-side" className={embedded ? 'hangout-side hangout-side-embedded' : 'hangout-side'} aria-label="What’s happening at CrashØut" data-mobile-open={mobileOpen}
    role={mobileOpen ? 'dialog' : undefined} aria-modal={mobileOpen || undefined} onKeyDown={containFocus}
    onClick={event => {
      if (mobileOpen && event.target instanceof Element && event.target.closest('a[href^="#"]')) onCloseMobile();
    }}>
    <header className="hangout-side-header">
      {(!collapsed || mobileOpen) && <span>{embedded ? 'On the NetwØrk' : 'The hangout'}</span>}
      <button className="hangout-icon hangout-side-toggle" onClick={onToggle} aria-expanded={!collapsed}
        aria-controls="hangout-side-content" aria-label={collapsed ? 'Expand right panel' : 'Minimize right panel'}>
        {collapsed ? <PanelRightOpen size={20} /> : <PanelRightClose size={20} />}
      </button>
      <button ref={close} className="hangout-icon hangout-side-close" onClick={onCloseMobile} aria-label="Close hangout panel"><X size={21} /></button>
    </header>
    <div className="hangout-side-body" id="hangout-side-content" data-collapsed={collapsed} hidden={embedded && collapsed}>
      <EventPreview />
      {embedded ? <details className="a08-recent-posts">
        <summary>Recent posts</summary>
        <QuickFeed key={userId ?? 'guest'} visible={!collapsed} />
      </details> : <QuickFeed key={userId ?? 'guest'} visible={!collapsed || mobileOpen} />}
      {signedIn && <a className="hangout-action side-challenges" href="#challenges">
        <Swords size={17} /> Challenges {pending > 0 && <span>{pending}</span>}
      </a>}
      <CrashoutFM />
    </div>
  </aside>;
}
