import { useDestinationCatalog } from './useListedGames';
import { useMotion, useVfxTarget } from './motion/Motion';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Ellipsis, Heart, Link2, MessageCircle, Send } from 'lucide-react';
import { type Profile } from './NetworkHub';

import { feedRequest, feedThread, requestError, useHangout, type FeedEntry, type FeedPage } from './hangout';
import NetworkClip, { clipLimit, publishClip } from './NetworkClip';
import { FigureBadge } from './degen/ActiveFigure';
import { starter } from './degen/domain';
import portraits from './degen/portraits.json';
import { foldedTableLink, networkHome } from './deoen/services';
import { navigate, routes } from './navigation';
import { tournamentDraftBody, tournamentInvites } from './tournamentInvites';

type Audience = 'network' | 'friends';
type ReportReason = 'spam' | 'harassment' | 'other';

const conversations = {
  network: { title: 'Afterhours', description: 'Posts and conversations from the NetwØrk.' },
  friends: { title: 'Friends only', description: 'Conversations shared with your friends.' },
};
const audiences = { network: 'Network', friends: 'Friends only' };

function Avatar({ src, self }: { src?: string | null; self?: boolean }) {
  const assets: {name: string; preview: string}[] = Object.values(portraits);
  const portrait = assets.find(item => item.preview === src) ?? portraits[starter.head as keyof typeof portraits];
  return <span className="feed-avatar" aria-hidden="true">{self ? <FigureBadge /> : <img src={portrait.preview} alt="" />}</span>;
}

function ClipTable({ id }: { id: string }) {
  const { games } = useDestinationCatalog();
  const [link, setLink] = useState<string>();
  const launcher = games.find(game => game.slug === 'poker')?.launch_url;
  useEffect(() => {
    let live = true;
    setLink(undefined);
    if (launcher) networkHome.readHighlight(id).then(clip => {
      if (live && clip) setLink(foldedTableLink(clip, launcher));
    }).catch(() => {});
    return () => { live = false; };
  }, [id, launcher]);
  return link ? <a className="feed-action" href={link} target="_blank" rel="noopener">Join this clip’s table ↗</a> : null;
}

function Composer({ reply, profile, onPublish, conversation, initialBody = '' }: {
  reply: boolean; profile: Profile | null; conversation?: Audience; initialBody?: string;
  onPublish: (body: string, audience: Audience, clip?: File) => Promise<void>;
}) {
  const [body, setBody] = useState(initialBody);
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
        placeholder={conversation ? 'Share an update…' : reply ? 'Add to the conversation…' : 'Talk your shit…'}
        onKeyDown={conversation ? event => {
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (!busy && body.trim()) event.currentTarget.form?.requestSubmit();
        } : undefined} />
  );

  return (
    <form className="feed-card feed-composer" onSubmit={submit}>
      {!conversation && <div className="feed-composer-head">
        <Avatar self />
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

function EntryCard({ entry, thread, onUpdate, conversation, refreshBlocked }: {
  refreshBlocked: () => void; entry: FeedEntry; thread?: boolean; conversation?: boolean; onUpdate: (entry: FeedEntry | null, id: string) => void;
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
  const invites = tournamentInvites(entry.body, location.origin);
  const options = <>
    {entry.audience && (
      <button type="button" className="feed-action" onClick={() => void act(async () => {
        await navigator.clipboard.writeText(new URL(postLink, location.href).href);
        setNotice('Link copied.');
      })}><Link2 size={16} /> Copy link</button>
    )}
    {!entry.mine && entry.author.player_id && <button type="button" className="feed-action" disabled={busy}
      onClick={() => {
        if (window.confirm('Block @' + entry.author.username + ' across the Network?')) void act(async () => {
          await networkHome.block(entry.author.player_id!);
          refreshBlocked();
        });
      }}>Block player</button>}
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
        <Avatar src={entry.author.portrait} />
        <div className="feed-author">
          <strong>{entry.author.name}</strong>
          <small>@{entry.author.username} · <time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time>{entry.edited_at && ' · Edited'}</small>
        </div>
        {entry.audience && <span className="feed-audience">{audiences[entry.audience]}</span>}
      </header>
      <p className="feed-body">{entry.body}</p>
      {invites.length > 0 && <div className="feed-post-actions" aria-label="Tournament invitations">
        {invites.map(({ code, url }) => <a className="feed-action" key={code} href={url} target="_blank" rel="noopener">
          Join FØLDED tournament{invites.length > 1 ? ` ${code}` : ''} ↗
        </a>)}
      </div>}
      {entry.clip_path && <NetworkClip key={entry.clip_path} path={entry.clip_path} label={`Clip by ${entry.author.name}`} />}
      {entry.clip_path && (thread ? <ClipTable id={entry.id} />
        : <a className="feed-action" href={postLink}>Open highlight</a>)}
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

function FeedStream({ view, postId, profile, onPublish, clipsOnly, conversation, draftCode }: {
  clipsOnly: boolean; conversation?: Audience; view: Audience; postId: string | null; profile: Profile | null;
  draftCode?: string; onPublish: (audience: Audience) => void;
}) {
  const { refreshFeed } = useHangout();
  const motion = useMotion()?.engine;
  const feed = useVfxTarget<HTMLDivElement>('room');
  const latest = useRef<{ key: string; newest?: FeedEntry }>();
  const [page, setPage] = useState<FeedPage | null>(null);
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

  const entries = <>
    {postId ? <>
      <a className="feed-back" href={routes.feed}><ArrowLeft size={18} /> Back to AFTERHØURS</a>
      {page?.post && <>
        <EntryCard entry={page.post} thread onUpdate={update} refreshBlocked={() => setAttempt(value => value + 1)} />
        <Composer reply profile={profile} onPublish={publish} />
        <h2>Replies</h2>
      </>}
    </> : !conversation && <Composer reply={false} profile={profile} onPublish={publish}
      initialBody={draftCode ? tournamentDraftBody(draftCode, location.origin) : ''} />}
    {!page && !error && <p role="status">Loading {postId ? 'thread' : 'feed'}…</p>}
    {page?.items.map(item => <EntryCard key={item.id} entry={item} onUpdate={update} refreshBlocked={() => setAttempt(value => value + 1)} conversation={!!conversation} />)}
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

export default function FeedPanel({ signedIn, profile, postId, onSignIn, onRegister, conversation, draftCode }: {
  signedIn: boolean; profile: Profile | null; postId: string | null; onSignIn: () => void; onRegister?: () => void; conversation?: Audience;
  draftCode?: string;
}) {
  const [view, setView] = useState<Audience>('network');
  const [clipsOnly, setClipsOnly] = useState(false);
  if (conversation) {
    const { title, description } = conversations[conversation];
    return <section className="a08-conversation" aria-labelledby="a08-conversation-title">
      <header className="a08-conversation-head">
        <div><h2 id="a08-conversation-title">{title}</h2><p>{description}</p></div>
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
        <div className="eyebrow">Shit talk</div>
        <h1>{postId ? 'Conversation' : 'AFTERHØURS'}</h1>
      </header>

      {signedIn ? <>
        {!postId && <nav className="feed-tabs" aria-label="Feed views">
          <button type="button" aria-pressed={view === 'network' && !clipsOnly} onClick={() => { setView('network'); setClipsOnly(false); }}>Network</button>
          <button type="button" aria-pressed={view === 'friends'} onClick={() => { setView('friends'); setClipsOnly(false); }}>Friends</button>
          <button type="button" aria-pressed={clipsOnly} onClick={() => { setView('network'); setClipsOnly(true); }}>Clips</button>
          {view === 'friends' && <a className="feed-find" href={routes.players}>Find players</a>}
        </nav>}
        <FeedStream key={postId ?? `${clipsOnly ? 'clips' : view}:${draftCode ?? ''}`} view={view} clipsOnly={clipsOnly}
          draftCode={draftCode} profile={profile} postId={postId} onPublish={audience => {
            setView(audience);
            if (audience === 'friends') setClipsOnly(false);
            if (draftCode) navigate(routes.feed, true);
          }} />
      </> : <div className="feed-card feed-guest">
        <p>Sign in to read posts and share updates with the Network.</p>
        <button className="primary" onClick={onSignIn}>Sign in</button>
      </div>}
    </section>
  );
}
