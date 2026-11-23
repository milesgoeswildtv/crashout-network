import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Heart, Link2, MessageCircle, Radio, UserRound } from 'lucide-react';
import { supabase } from './lib';
import { readAnnouncements, type Announcement, type Profile } from './NetworkHub';

type Audience = 'network' | 'friends';
type FeedEntry = {
  id: string;
  body: string;
  audience: Audience | null;
  created_at: string;
  edited_at: string | null;
  mine: boolean;
  author: { username: string; name: string; avatar: string | null };
  reaction_count: number;
  reply_count: number;
  reacted: boolean;
};
type FeedPage = { items: FeedEntry[]; post: FeedEntry | null; has_more: boolean };
type ReportReason = 'spam' | 'harassment' | 'other';

const audiences = { network: 'Network', friends: 'Friends only' };

export async function feedRequest<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('The Network feed is unavailable.');
  const { data, error } = await supabase.rpc(name, args);
  if (error) {
    if (error.code === '23514') throw new Error('Check the text length and try again.');
    throw new Error(error.message);
  }
  return data as T;
}

function errorMessage(cause: unknown) {
  return cause instanceof Error ? cause.message : 'The request failed. Try again.';
}

function Avatar({ name, src }: { name?: string; src?: string | null }) {
  return (
    <span className="feed-avatar" aria-hidden="true">
      {src ? <img src={src} alt="" /> : name ? name.trim().slice(0, 1).toUpperCase() : <UserRound size={19} />}
    </span>
  );
}

function Composer({ reply, profile, onPublish }: {
  reply: boolean; profile: Profile | null; onPublish: (body: string, audience: Audience) => Promise<void>;
}) {
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<Audience>('network');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const maxLength = reply ? 1000 : 2000;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await onPublish(body.trim(), audience);
      setBody('');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="feed-card feed-composer" onSubmit={submit}>
      <div className="feed-composer-head">
        <Avatar name={profile?.display_name} src={profile?.avatar_url} />
        <div>
          <label htmlFor="feed-composer-text">{reply ? 'Write a reply' : 'Write a post'}</label>
          {profile && <small>Posting as @{profile.username}</small>}
        </div>
      </div>
      <textarea id="feed-composer-text" value={body} onChange={event => setBody(event.target.value)}
        required disabled={busy} maxLength={maxLength} rows={reply ? 3 : 4} placeholder={reply ? 'Add to the conversation…' : 'What are you playing or working on?'} />
      <div className="feed-composer-actions">
        {reply ? <small>Replies follow the post’s visibility.</small> : (
          <label className="feed-select">Audience
            <select value={audience} onChange={event => setAudience(event.target.value as Audience)}>
              {Object.entries(audiences).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select>
          </label>
        )}
        <button className="primary" disabled={busy || !body.trim()}>{busy ? 'Publishing…' : reply ? 'Reply' : 'Publish'}</button>
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
    </form>
  );
}

function EntryCard({ entry, thread, onUpdate }: {
  entry: FeedEntry; thread?: boolean; onUpdate: (entry: FeedEntry | null, id: string) => void;
}) {
  const [editor, setEditor] = useState<'edit' | 'report' | null>(null);
  const [draft, setDraft] = useState('');
  const [reason, setReason] = useState<ReportReason>('spam');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function act(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await action();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    if (!window.confirm(entry.audience ? 'Delete this post and hide its replies?' : 'Delete this reply?')) return;
    void act(async () => {
      await feedRequest('manage_feed_entry_v1', { p_entry_id: entry.id });
      onUpdate(null, entry.id);
    });
  }

  function reportOrEdit(event: FormEvent) {
    event.preventDefault();
    void act(async () => {
      if (editor === 'edit') {
        await feedRequest('manage_feed_entry_v1', { p_entry_id: entry.id, p_body: draft.trim() });
        onUpdate({ ...entry, body: draft.trim(), edited_at: new Date().toISOString() }, entry.id);
      } else {
        await feedRequest('report_feed_entry_v1', { p_entry_id: entry.id, p_reason: reason, p_details: draft.trim() });
        setNotice('Report sent to moderators.');
      }
      setEditor(null);
    });
  }

  const postLink = '#feed/post/' + entry.id;
  return (
    <article className={`feed-card ${entry.audience ? 'feed-post' : 'feed-reply'}`}>
      <header className="feed-byline">
        <Avatar name={entry.author.name} src={entry.author.avatar} />
        <div className="feed-author">
          <strong>{entry.author.name}</strong>
          <small>@{entry.author.username} · <time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time>{entry.edited_at && ' · Edited'}</small>
        </div>
        {entry.audience && <span className="feed-audience">{audiences[entry.audience]}</span>}
      </header>
      <p className="feed-body">{entry.body}</p>
      <div className="feed-post-actions">
        {entry.audience && <>
          <button type="button" className="feed-action" disabled={busy} aria-pressed={entry.reacted}
            aria-label={entry.reacted ? 'Remove reaction' : 'React'}
            onClick={() => void act(async () => {
              await feedRequest('set_feed_reaction_v1', { p_post_id: entry.id, p_active: !entry.reacted });
              onUpdate({ ...entry, reacted: !entry.reacted, reaction_count: entry.reaction_count + (entry.reacted ? -1 : 1) }, entry.id);
            })}><Heart size={18} /> {entry.reaction_count}</button>
          {thread ? <span className="feed-action"><MessageCircle size={18} /> {entry.reply_count} replies</span>
            : <a className="feed-action" href={postLink}><MessageCircle size={18} /> {entry.reply_count} replies</a>}
          <button type="button" className="feed-action" onClick={() => void act(async () => {
            await navigator.clipboard.writeText(new URL(postLink, location.href).href);
            setNotice('Link copied.');
          })}><Link2 size={16} /> Copy link</button>
        </>}
        {entry.mine ? <>
          <button type="button" className="feed-action" disabled={busy}
            onClick={() => { setDraft(entry.body); setEditor('edit'); }}>Edit</button>
          <button type="button" className="feed-action" disabled={busy} onClick={remove}>Delete</button>
        </> : <button type="button" className="feed-action" disabled={busy}
          onClick={() => { setDraft(''); setEditor('report'); }}>Report</button>}
      </div>
      {editor && (
        <form className="feed-edit" onSubmit={reportOrEdit}>
          {editor === 'report' && <label className="feed-select">Reason
            <select value={reason} onChange={event => setReason(event.target.value as ReportReason)}>
              <option value="spam">Spam</option>
              <option value="harassment">Harassment</option>
              <option value="other">Other</option>
            </select>
          </label>}
          <label>{editor === 'edit' ? 'Edit text' : 'Details (optional)'}
            <textarea value={draft} onChange={event => setDraft(event.target.value)} rows={3}
              required={editor === 'edit'} maxLength={editor === 'report' ? 500 : entry.audience ? 2000 : 1000} />
          </label>
          <div className="feed-post-actions">
            <button className="primary" disabled={busy || editor === 'edit' && !draft.trim()}>{editor === 'edit' ? 'Save edit' : 'Send report'}</button>
            <button type="button" className="feed-action" disabled={busy} onClick={() => setEditor(null)}>Cancel</button>
          </div>
        </form>
      )}
      {notice && <p className="feed-feedback" role="status">{notice}</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
    </article>
  );
}

function FeedStream({ view, postId, profile, onPublish }: {
  view: Audience; postId: string | null; profile: Profile | null; onPublish: (audience: Audience) => void;
}) {
  const [page, setPage] = useState<FeedPage | null>(null);
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);

  function read(cursor?: FeedEntry) {
    return feedRequest<FeedPage>('read_network_feed_v1', {
      p_view: view, p_post_id: postId, p_before_at: cursor?.created_at ?? null, p_before_id: cursor?.id ?? null,
    });
  }

  useEffect(() => {
    let current = true;
    setError('');
    void read().then(result => { if (current) setPage(result); })
      .catch(cause => { if (current) { setPage(null); setError(errorMessage(cause)); } });
    if (!postId && view === 'network') {
      void readAnnouncements(1)?.then(({ data }) => { if (current) setAnnouncement(data?.[0] ?? null); });
    }
    return () => { current = false; };
  }, [attempt, postId, view]);

  useEffect(() => {
    const refresh = () => setAttempt(value => value + 1);
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);

  async function publish(body: string, audience: Audience) {
    await feedRequest('publish_feed_entry_v1', { p_body: body, p_audience: audience, p_parent_id: postId });
    if (!postId) onPublish(audience);
    setAttempt(value => value + 1);
  }

  async function loadMore() {
    const cursor = page?.items.at(-1);
    if (!page || !cursor || loadingMore) return;
    setError('');
    setLoadingMore(true);
    try {
      const next = await read(cursor);
      setPage(current => current === page ? { ...next, items: [...page.items, ...next.items] } : current);
    } catch (cause) {
      if (postId) setPage(null);
      setError(errorMessage(cause));
    } finally {
      setLoadingMore(false);
    }
  }

  function update(entry: FeedEntry | null, id: string) {
    if (postId === id && !entry) {
      location.hash = 'feed';
      return;
    }
    setPage(current => current && {
      ...current,
      post: current.post?.id === id ? entry : current.post && !entry
        ? { ...current.post, reply_count: Math.max(0, current.post.reply_count - 1) } : current.post,
      items: entry ? current.items.map(item => item.id === id ? entry : item) : current.items.filter(item => item.id !== id),
    });
  }

  return (
    <div className="feed-stream">
      {postId ? <>
        <a className="feed-back" href="#feed"><ArrowLeft size={18} /> Back to feed</a>
        {page?.post && <>
          <EntryCard entry={page.post} thread onUpdate={update} />
          <Composer reply profile={profile} onPublish={publish} />
          <h2>Replies</h2>
        </>}
      </> : <Composer reply={false} profile={profile} onPublish={publish} />}
      {announcement && <article className="feed-card feed-announcement">
        <span className="feed-announcement-label"><Radio size={16} /> Network announcement</span>
        <h2>{announcement.title}</h2>
        <p className="feed-body">{announcement.body}</p>
      </article>}
      {!page && !error && <p role="status">Loading {postId ? 'thread' : 'feed'}…</p>}
      {page?.items.map(item => <EntryCard key={item.id} entry={item} onUpdate={update} />)}
      {page && !page.items.length && <p className="feed-empty">{postId ? 'No replies yet.' : view === 'friends'
        ? 'No posts from your circle yet. Add friends to see their posts here.' : 'No Network posts yet.'}</p>}
      {page?.has_more && <button className="social-muted" disabled={loadingMore} onClick={() => void loadMore()}>
        {loadingMore ? 'Loading…' : 'Load more'}
      </button>}
      {error && <div className="feed-error">
        <p role="alert">{error}</p>
        <button className="social-muted" onClick={() => setAttempt(value => value + 1)}>Try again</button>
      </div>}
    </div>
  );
}

export default function FeedPanel({ signedIn, profile, postId, onSignIn }: {
  signedIn: boolean; profile: Profile | null; postId: string | null; onSignIn: () => void;
}) {
  const [view, setView] = useState<Audience>('network');
  return (
    <section className="feed-page">
      <header className="feed-header">
        <div className="eyebrow">CRASHØUT NETWORK</div>
        <h1>{postId ? 'Conversation' : 'Feed'}<span>.</span></h1>
      </header>
      {signedIn ? <>
        {!postId && <nav className="feed-tabs" aria-label="Feed views">
          <button type="button" aria-pressed={view === 'network'} onClick={() => setView('network')}>Network</button>
          <button type="button" aria-pressed={view === 'friends'} onClick={() => setView('friends')}>Friends</button>
          {view === 'friends' && <a className="feed-find" href="#players">Find players</a>}
        </nav>}
        <FeedStream key={postId ?? view} view={view} profile={profile} postId={postId} onPublish={setView} />
      </> : <div className="feed-card feed-guest">
        <p>Sign in to read posts and share updates with the Network.</p>
        <button className="primary" onClick={onSignIn}>Sign in</button>
      </div>}
    </section>
  );
}
