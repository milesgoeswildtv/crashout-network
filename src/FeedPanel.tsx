import { gameCopy, useDestinationCatalog } from './useListedGames';
import { useMotion, useVfxTarget } from './motion/Motion';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Ellipsis, Heart, Link2, MessageCircle, Radio, Send, UserRound } from 'lucide-react';
import { readAnnouncements, type Announcement, type Profile } from './NetworkHub';

import { feedRequest, feedThread, requestError, useHangout, type FeedEntry, type FeedPage } from './hangout';
import NetworkClip, { clipLimit, publishClip } from './NetworkClip';
import { EventSections } from './NetworkEvents';
import { navigate, routes } from './navigation';

type Audience = 'network' | 'friends';
type ReportReason = 'spam' | 'harassment' | 'other';

const conversations = {
  network: { title: 'Afterhours', description: 'Posts and conversations from the NetwØrk.' },
  friends: { title: 'The Lounge', description: 'Conversations shared with your friends.' },
};
const audiences = { network: 'Network', friends: 'Friends only' };

function Avatar({ name, src }: { name?: string; src?: string | null }) {
  return (
    <span className="feed-avatar" aria-hidden="true">
      {src ? <img src={src} alt="" /> : name ? name.trim().slice(0, 1).toUpperCase() : <UserRound size={19} />}
    </span>
  );
}

function Composer({ reply, profile, onPublish, conversation }: {
  reply: boolean; profile: Profile | null; conversation?: Audience; onPublish: (body: string, audience: Audience, clip?: File) => Promise<void>;
}) {
  const [body, setBody] = useState('');
  const [clip, setClip] = useState<File>();
  const [audience, setAudience] = useState<Audience>(conversation ?? 'network');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const maxLength = reply ? 1000 : 2000;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const form = event.currentTarget as HTMLFormElement;
      if (clip && (!clip.size || clip.size > clipLimit || !['video/mp4', 'video/webm'].includes(clip.type))) {
        throw new Error('Choose an MP4 or WebM clip up to 25 MB.');
      }
      await onPublish(body.trim(), audience, clip);
      form.reset();
      setClip(undefined);
      setBody('');
    } catch (cause) {
      setError(requestError(cause));
    } finally {
      setBusy(false);
    }
  }

  const input = (
    <textarea id="feed-composer-text" aria-label={conversation ? 'Write a post' : undefined} value={body} onChange={event => setBody(event.target.value)}
        required disabled={busy} maxLength={maxLength} rows={conversation ? 1 : reply ? 3 : 4}
        placeholder={conversation ? 'Share an update…' : reply ? 'Add to the conversation…' : 'What are you playing or working on?'}
        onKeyDown={conversation ? event => {
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (!busy && body.trim()) event.currentTarget.form?.requestSubmit();
        } : undefined} />
  );

  return (
    <form className="feed-card feed-composer" onSubmit={submit}>
      {!conversation && <div className="feed-composer-head">
        <Avatar name={profile?.display_name} src={profile?.avatar_url} />
        <div>
          <label htmlFor="feed-composer-text">{reply ? 'Write a reply' : 'Write a post'}</label>
          {profile && <small>Posting as @{profile.username}</small>}
        </div>
      </div>}
      {conversation ? <div className="a08-compose-row">
        {input}
        <button className="primary" disabled={busy || !body.trim()}><Send size={17} aria-hidden="true" /> {busy ? 'Sending…' : 'Send'}</button>
      </div> : input}
      {!reply && <label className="hangout-file">Attach a clip (optional)
        <input type="file" accept="video/mp4,video/webm" disabled={busy}
          onChange={event => setClip(event.target.files?.[0])} />
        <small>MP4 or WebM, up to 25 MB.</small>
      </label>}
      {conversation ? <p className="a08-compose-hint">Visible to {conversation === 'friends' ? 'friends only' : 'signed-in Network members'}. Enter to send.</p>
        : <div className="feed-composer-actions">
          {reply ? <small>Replies follow the post’s visibility.</small> : (
            <label className="feed-select">Audience
              <select value={audience} onChange={event => setAudience(event.target.value as Audience)}>
                {Object.entries(audiences).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
              </select>
            </label>
          )}
          <button className="primary" disabled={busy || !body.trim()}>{busy ? 'Publishing…' : reply ? 'Reply' : 'Publish'}</button>
        </div>}
      {error && <p className="auth-error" role="alert">{error}</p>}
    </form>
  );
}

function EntryCard({ entry, thread, onUpdate, conversation }: {
  entry: FeedEntry; thread?: boolean; conversation?: boolean; onUpdate: (entry: FeedEntry | null, id: string) => void;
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
      setError(requestError(cause));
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

  const postLink = feedThread(entry.id);
  const options = <>
    {entry.audience && (
      <button type="button" className="feed-action" onClick={() => void act(async () => {
        await navigator.clipboard.writeText(new URL(postLink, location.href).href);
        setNotice('Link copied.');
      })}><Link2 size={16} /> Copy link</button>
    )}
    {entry.mine ? <>
      <button type="button" className="feed-action" disabled={busy}
        onClick={() => { setDraft(entry.body); setEditor('edit'); }}>Edit</button>
      <button type="button" className="feed-action" disabled={busy} onClick={remove}>Delete</button>
    </> : <button type="button" className="feed-action" disabled={busy}
      onClick={() => { setDraft(''); setEditor('report'); }}>Report</button>}
  </>;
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
      {entry.clip_path && <NetworkClip key={entry.clip_path} path={entry.clip_path} label={`Clip by ${entry.author.name}`} />}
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
        </>}
        {conversation ? <details className="a08-post-options">
          <summary className="feed-action" aria-label="Post options"><Ellipsis size={18} aria-hidden="true" /></summary>
          <div>{options}</div>
        </details> : options}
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

function FeedStream({ view, postId, profile, onPublish, clipsOnly, conversation }: {
  clipsOnly: boolean; conversation?: Audience; view: Audience; postId: string | null; profile: Profile | null; onPublish: (audience: Audience) => void;
}) {
  const { refreshFeed } = useHangout();
  const motion = useMotion()?.engine;
  const feed = useVfxTarget<HTMLDivElement>('room');
  const latest = useRef<{ key: string; newest?: FeedEntry }>();
  const [page, setPage] = useState<FeedPage | null>(null);
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);

  function read(cursor?: FeedEntry) {
    return feedRequest<FeedPage>(clipsOnly && !postId ? 'read_network_clips_v1' : 'read_network_feed_v1', {
      p_view: view, p_post_id: postId, p_before_at: cursor?.created_at ?? null, p_before_id: cursor?.id ?? null,
    });
  }

  useEffect(() => {
    let current = true;
    setError('');
    void read().then(result => {
      if (!current) return;
      const key = [view, postId, clipsOnly].join(':');
      const previous = latest.current;
      const newest = result.items.reduce<FeedEntry | undefined>(
        (recent, entry) => !recent || entry.created_at > recent.created_at ? entry : recent, undefined,
      );
      if (previous?.key === key && newest && (!previous.newest || newest.created_at > previous.newest.created_at)) {
        motion?.emit('community-activity', { id: newest.id });
      }
      latest.current = { key, newest };
      setPage(result);
    })
      .catch(cause => { if (current) { setPage(null); setError(requestError(cause)); } });
    if (!postId && view === 'network') {
      void readAnnouncements(1)?.then(({ data }) => { if (current) setAnnouncement(data?.[0] ?? null); });
    }
    return () => { current = false; };
  }, [attempt, clipsOnly, motion, postId, view]);

  useEffect(() => {
    const refresh = () => setAttempt(value => value + 1);
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);

  async function publish(body: string, audience: Audience, clip?: File) {
    if (clip && !postId) await publishClip(clip, body, audience);
    else await feedRequest('publish_feed_entry_v1', { p_body: body, p_audience: audience, p_parent_id: postId });
    refreshFeed();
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
      setError(requestError(cause));
    } finally {
      setLoadingMore(false);
    }
  }

  function update(entry: FeedEntry | null, id: string) {
    refreshFeed();
    if (postId === id && !entry) {
      navigate(routes.feed);
      return;
    }
    setPage(current => current && {
      ...current,
      post: current.post?.id === id ? entry : current.post && !entry
        ? { ...current.post, reply_count: Math.max(0, current.post.reply_count - 1) } : current.post,
      items: entry ? current.items.map(item => item.id === id ? entry : item) : current.items.filter(item => item.id !== id),
    });
  }

  const { games } = useDestinationCatalog();
  const entries = <>
    {postId ? <>
      <a className="feed-back" href={routes.feed}><ArrowLeft size={18} /> Back to feed</a>
      {page?.post && <>
        <EntryCard entry={page.post} thread onUpdate={update} />
        <Composer reply profile={profile} onPublish={publish} />
        <h2>Replies</h2>
      </>}
    </> : !conversation && <Composer reply={false} profile={profile} onPublish={publish} />}
    {announcement && <article className="feed-card feed-announcement">
      <span className="feed-announcement-label"><Radio size={16} /> Network announcement</span>
      <h2>{gameCopy(announcement.title, games)}</h2>
      <p className="feed-body">{gameCopy(announcement.body, games)}</p>
    </article>}
    {!page && !error && <p role="status">Loading {postId ? 'thread' : 'feed'}…</p>}
    {page?.items.map(item => <EntryCard key={item.id} entry={item} onUpdate={update} conversation={!!conversation} />)}
    {page && !page.items.length && <p className="feed-empty">{postId ? 'No replies yet.' : view === 'friends'
      ? 'No posts from your circle yet. Add friends to see their posts here.' : clipsOnly ? 'No clips yet.' : 'No Network posts yet.'}</p>}
    {page?.has_more && <button className="social-muted" disabled={loadingMore} onClick={() => void loadMore()}>
      {loadingMore ? 'Loading…' : 'Load more'}
    </button>}
    {error && <div className="feed-error">
      <p role="alert">{error}</p>
      <button className="social-muted" onClick={() => setAttempt(value => value + 1)}>Try again</button>
    </div>}
  </>;
  return (
    <div ref={feed} className="feed-stream">
      {conversation ? <><div className="a08-chatlog">
        {entries}
      </div><Composer reply={false} profile={profile} onPublish={publish} conversation={conversation} /></> : entries}
    </div>
  );
}

export default function FeedPanel({ signedIn, profile, postId, onSignIn, onRegister, conversation }: {
  signedIn: boolean; profile: Profile | null; postId: string | null; onSignIn: () => void; onRegister?: () => void; conversation?: Audience;
}) {
  const [view, setView] = useState<Audience>('network');
  const [clipsOnly, setClipsOnly] = useState(false);
  if (conversation) {
    const { title, description } = conversations[conversation];
    return <section className="a08-conversation" aria-labelledby="a08-conversation-title">
      <header className="a08-conversation-head">
        <div><h2 id="a08-conversation-title">{title}</h2><p>{description}</p></div>
        <span className="a08-conversation-audience">{conversation === 'friends' ? 'Friends only' : 'Network members'}</span>
      </header>
      {signedIn ? <FeedStream view={conversation} conversation={conversation} clipsOnly={false} postId={null} profile={profile} onPublish={setView} />
        : <div className="a08-conversation-guest">
          <p>Sign in to read and post in {title}.</p>
          <div className="hangout-actions">
            <button className="primary" onClick={onSignIn}>Sign in</button>
            {onRegister && <button className="hangout-action" onClick={onRegister}>Sign up</button>}
          </div>
        </div>}
    </section>;
  }
  return (
    <section className="feed-page">
      <header className="feed-header">
        <div className="eyebrow">CRASHØUT NETWORK</div>
        <h1>{postId ? 'Conversation' : 'Feed'}<span>.</span></h1>
      </header>
      {!postId && <EventSections />}
      {signedIn ? <>
        {!postId && <nav className="feed-tabs" aria-label="Feed views">
          <button type="button" aria-pressed={view === 'network' && !clipsOnly} onClick={() => { setView('network'); setClipsOnly(false); }}>Network</button>
          <button type="button" aria-pressed={view === 'friends'} onClick={() => { setView('friends'); setClipsOnly(false); }}>Friends</button>
          <button type="button" aria-pressed={clipsOnly} onClick={() => { setView('network'); setClipsOnly(true); }}>Clips</button>
          {view === 'friends' && <a className="feed-find" href={routes.players}>Find players</a>}
        </nav>}
        <FeedStream key={postId ?? (clipsOnly ? 'clips' : view)} view={view} clipsOnly={clipsOnly}
          profile={profile} postId={postId} onPublish={audience => { setView(audience); if (audience === 'friends') setClipsOnly(false); }} />
      </> : <div className="feed-card feed-guest">
        <p>Sign in to read posts and share updates with the Network.</p>
        <button className="primary" onClick={onSignIn}>Sign in</button>
      </div>}
    </section>
  );
}
