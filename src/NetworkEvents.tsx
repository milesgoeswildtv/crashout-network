import { gameCopy, useDestinationCatalog } from './useListedGames';
import { useEffect, useState, type FormEvent } from 'react';
import { CalendarDays, Check, Gift, X } from 'lucide-react';
import { eventKinds, eventTime, feedThread, networkEventFields, requestError, useHangout, type NetworkEvent } from './hangout';
import { supabase } from './lib';

export function EventRows({ events, empty = 'Nothing on the calendar yet.' }: {
  events: NetworkEvent[] | undefined; empty?: string;
}) {
  const { games } = useDestinationCatalog();
  const { eventError, now, refresh } = useHangout();
  if (!events) return eventError ? <div className="hangout-empty">
    <p role="alert">{eventError}</p><button className="hangout-action" onClick={refresh}>Try again</button>
  </div> : <p role="status" className="hangout-empty">Loading events…</p>;
  if (!events.length) return <p className="hangout-empty">{empty}</p>;
  return <ul className="hangout-event-list">
    {events.map(event => <li key={event.id}>
      <a className="hangout-event-row" href={'/events/' + event.id}>
        {event.kind === 'giveaway' ? <Gift size={17} /> : <CalendarDays size={17} />}
        <span><strong>{gameCopy(event.title, games)}</strong><small>
          {Date.parse(event.starts_at) <= now && Date.parse(event.ends_at) > now ? 'Live now · ' : ''}
          {eventTime(event)}
        </small></span>
      </a>
    </li>)}
  </ul>;
}

export function EventPreview() {
  const { upcoming, itinerary, rsvpError, signedIn, onSignIn } = useHangout();
  const [showItinerary, setShowItinerary] = useState(false);
  return <section className="hangout-panel-section" aria-labelledby="side-events-title">
    <div className="hangout-section-heading">
      <h2 id="side-events-title">Upcoming events</h2><a href="/events">Calendar</a>
    </div>
    <div className="side-event-window" id="hangout-event-window">
      <div className="side-event-layer" hidden={showItinerary}><EventRows events={upcoming?.slice(0, 6)} /></div>
      <div className="side-event-layer itinerary-layer" hidden={!showItinerary}>
        <header className="hangout-section-heading">
          <h3>My Lock-In’s</h3>
          <button className="hangout-icon" aria-label="Minimize My Lock-In’s" onClick={() => setShowItinerary(false)}><X size={16} /></button>
        </header>
        {signedIn ? rsvpError ? <p className="hangout-empty" role="alert">{rsvpError}</p>
          : <EventRows events={itinerary} empty="Events you lock in will show up here." />
          : <button className="hangout-action" onClick={onSignIn}>Sign in to see your itinerary</button>}
      </div>
    </div>
    <button className="hangout-action itinerary-button" aria-expanded={showItinerary} aria-controls="hangout-event-window"
      onClick={() => setShowItinerary(value => !value)}>
      <Check size={17} /> My Lock-In’s
    </button>
  </section>;
}

export function EventSections() {
  const { upcoming, past } = useHangout();
  return <div className="hangout-event-sections">
    <section className="hangout-panel-section"><h2>Upcoming events</h2><EventRows events={upcoming} /></section>
    <section className="hangout-panel-section"><h2>Past events</h2><EventRows events={past} empty="No past events yet." /></section>
  </div>;
}

export default function NetworkEvents({ id }: { id: string | null }) {
  const { games } = useDestinationCatalog();
  const { accepted, now, setRsvp, signedIn, onSignIn, itinerary } = useHangout();
  const [event, setEvent] = useState<NetworkEvent | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [confirmed, setConfirmed] = useState<boolean>();
  const [status, setStatus] = useState('');
  useEffect(() => {
    if (!id) return;
    const client = supabase;
    if (!client) {
      setError('Events are unavailable.');
      return;
    }
    let current = true;
    void Promise.resolve(client.from('network_events').select(networkEventFields).eq('id', id).maybeSingle()).then(result => {
      if (!current) return;
      setEvent(result.data);
      if (result.error) setError(requestError(result.error));
    }).catch(cause => { if (current) setError(requestError(cause)); });
    return () => { current = false; };
  }, [attempt, id]);

  const locked = !!id && (confirmed ?? accepted.has(id));
  async function respond() {
    if (!id || busy) return;
    if (!signedIn) { onSignIn(); return; }
    setBusy(true);
    setError('');
    try {
      await setRsvp(id, !locked);
      setConfirmed(!locked);
      setStatus(locked ? 'Removed from My Lock-In’s.' : 'Added to My Lock-In’s.');
    } catch (cause) {
      setError(requestError(cause));
    } finally {
      setBusy(false);
    }
  }

  const live = event && Date.parse(event.starts_at) <= now && Date.parse(event.ends_at) > now;
  const open = event && !event.cancelled_at && Date.parse(event.ends_at) > now;
  return <section className="feed-page hangout-detail">
    <header className="feed-header"><h1>{event ? gameCopy(event.title, games) : 'Events'}<span>.</span></h1></header>
    {!id ? <><EventSections /><section aria-label="Your saved events"><h2>My Lock-In’s</h2><EventRows events={itinerary} empty="Events you lock in will show up here." /></section></> : <>
      <a className="hub-link" href="/events">Back to calendar</a>
      {event === undefined && !error && <p role="status">Loading event…</p>}
      {event === null && !error && <p>Event unavailable.</p>}
      {event && <article className="hangout-panel-section">
        <p className="hangout-label">{event.cancelled_at ? 'Cancelled' : live ? 'Live now' : eventKinds[event.kind]}</p>
        <time dateTime={event.starts_at}>{eventTime(event)}</time>
        <p className="hangout-body">{gameCopy(event.description, games)}</p>
        {open && <div className="hangout-actions">
          <button className="hangout-action" disabled={busy} aria-pressed={locked} onClick={() => void respond()}>
            {busy ? 'Saving…' : locked ? 'Remove Lock-In' : 'Lock in'}
          </button>
          {live && event.join_url && <a className="hangout-action" href={event.join_url}>Enter event</a>}
        </div>}
        {event.recap_post_id && <a className="hub-link" href={feedThread(event.recap_post_id)}>Read recap</a>}
      </article>}
      {status && <p role="status">{status}</p>}
      {error && <div className="hangout-empty"><p role="alert">{error}</p>
        {!event && <button className="hangout-action" onClick={() => { setError(''); setAttempt(value => value + 1); }}>Try again</button>}
      </div>}
    </>}
  </section>;
}

const localDateTime = (value: string) => {
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};

export function EventAdmin() {
  const { upcoming, past, refresh } = useHangout();
  const [editing, setEditing] = useState<NetworkEvent>();
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!supabase || busy) return;
    const formElement = e.currentTarget;
    const form = new FormData(formElement);
    const start = new Date(String(form.get('starts')));
    const end = new Date(String(form.get('ends')));
    if (!(end > start)) { setError('Enter an end time after the start.'); return; }
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      const values = {
        title: String(form.get('title')).trim(), description: String(form.get('description')).trim(),
        kind: String(form.get('kind')), starts_at: start.toISOString(), ends_at: end.toISOString(),
        join_url: String(form.get('url')).trim() || null, recap_post_id: String(form.get('recap')).trim() || null,
      };
      const result = editing
        ? await supabase.from('network_events').update(values).eq('id', editing.id).select('id').single()
        : await supabase.from('network_events').insert(values).select('id').single();
      if (result.error) throw result.error;
      formElement.reset();
      setEditing(undefined);
      setFeedback(editing ? 'Event updated.' : 'Event published.');
      refresh();
    } catch (cause) { setError(requestError(cause)); } finally { setBusy(false); }
  }

  async function cancel(event: NetworkEvent) {
    if (!supabase || busy || !window.confirm('Cancel ' + event.title + '?')) return;
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      const { error } = await supabase.from('network_events').update({ cancelled_at: new Date().toISOString() })
        .eq('id', event.id).is('cancelled_at', null).select('id').single();
      if (error) throw error;
      setFeedback('Event cancelled.');
      if (editing?.id === event.id) setEditing(undefined);
      refresh();
    } catch (cause) { setError(requestError(cause)); } finally { setBusy(false); }
  }

  return <section className="admin-section hangout-event-admin">
    <div className="settings-title"><CalendarDays /><div><b>Network events</b><span>Times shown in your local time zone.</span></div></div>
    <form className="shop-admin-form" key={editing?.id ?? 'new'} onSubmit={event => void save(event)}>
      <label>Event title<input name="title" required maxLength={100} defaultValue={editing?.title} /></label>
      <label>Event type<select name="kind" defaultValue={editing?.kind ?? 'event'}>{Object.entries(eventKinds).map(([key, label]) =>
        <option key={key} value={key}>{label}</option>)}</select></label>
      <label>Starts<input name="starts" type="datetime-local" required defaultValue={editing && localDateTime(editing.starts_at)} /></label>
      <label>Ends<input name="ends" type="datetime-local" required defaultValue={editing && localDateTime(editing.ends_at)} /></label>
      <label>Event link<input name="url" type="url" pattern="https://.+" maxLength={1000} defaultValue={editing?.join_url ?? ''} /></label>
      <label>Recap post ID<input name="recap" defaultValue={editing?.recap_post_id ?? ''} /></label>
      <label>Event description<textarea name="description" required maxLength={1500} defaultValue={editing?.description} /></label>
      <div className="hangout-actions">
        <button className="hangout-action" disabled={busy}>{editing ? 'Save event' : 'Publish event'}</button>
        {editing && <button type="button" className="hangout-action" onClick={() => setEditing(undefined)}>Close editor</button>}
      </div>
    </form>
    {feedback && <p role="status">{feedback}</p>}
    {error && <p role="alert">{error}</p>}
    <div className="shop-admin-list">{[...upcoming ?? [], ...past ?? []].map(event => <article key={event.id}>
      <div><b>{event.title}</b><span>{eventTime(event)}</span></div>
      <div className="hangout-actions">
        <button className="hangout-action" disabled={busy} onClick={() => setEditing(event)}>Edit</button>
        <button className="hangout-action" disabled={busy} onClick={() => void cancel(event)}>Cancel event</button>
      </div>
    </article>)}</div>
  </section>;
}
