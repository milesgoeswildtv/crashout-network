import { useEffect, useState, type ReactNode } from 'react';
import { supabase } from './lib';
import { HangoutContext, networkEventFields, requestError, type NetworkEvent } from './hangout';

function dateOrder(a: NetworkEvent, b: NetworkEvent) {
  return Date.parse(a.starts_at) - Date.parse(b.starts_at);
}

export default function HangoutProvider({ userId, onSignIn, children }: {
  userId?: string; onSignIn: () => void; children: ReactNode;
}) {
  const [upcoming, setUpcoming] = useState<NetworkEvent[]>();
  const [past, setPast] = useState<NetworkEvent[]>();
  const [itinerary, setItinerary] = useState<{ owner?: string; items: NetworkEvent[] }>({ items: [] });
  const [eventError, setEventError] = useState('');
  const [rsvpError, setRsvpError] = useState('');
  const [feedRevision, setFeedRevision] = useState(0);
  const [revision, setRevision] = useState(0);
  const [now, setNow] = useState(Date.now);
  const items = itinerary.owner === userId ? itinerary.items : [];
  const refresh = () => {
    setNow(Date.now());
    setRevision(value => value + 1);
  };

  useEffect(() => {
    const tick = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(tick); window.removeEventListener('focus', refresh); };
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client) {
      setEventError('Events are unavailable.');
      return;
    }
    let current = true;
    const boundary = new Date(now).toISOString();
    void Promise.all([
      client.from('network_events').select(networkEventFields).is('cancelled_at', null)
        .gt('ends_at', boundary).order('starts_at').order('id').limit(20),
      client.from('network_events').select(networkEventFields).is('cancelled_at', null)
        .lte('ends_at', boundary).order('ends_at', { ascending: false }).order('id').limit(20),
    ]).then(([next, archive]) => {
      if (!current) return;
      setUpcoming(next.data ?? undefined);
      setPast(archive.data ?? undefined);
      setEventError(next.error || archive.error ? 'The schedule could not be loaded.' : '');
    }).catch(cause => { if (current) setEventError(requestError(cause)); });
    if (userId) {
      void client.from('network_event_rsvps')
        .select('event:network_events!inner(' + networkEventFields + ')')
        .eq('user_id', userId).is('event.cancelled_at', null).gt('event.ends_at', boundary)
        .then(({ data, error }) => {
          if (!current) return;
          setRsvpError(error ? 'My Lock-In’s could not be loaded.' : '');
          if (data) {
            const rows = data as unknown as { event: NetworkEvent }[];
            setItinerary({ owner: userId, items: rows.map(row => row.event).sort(dateOrder) });
          }
        });
    }
    return () => { current = false; };
  }, [now, revision, userId]);

  async function setRsvp(id: string, accept: boolean) {
    if (!supabase || !userId) throw new Error('Sign in to lock in.');
    const { error } = accept
      ? await supabase.from('network_event_rsvps').insert({ event_id: id })
      : await supabase.from('network_event_rsvps').delete().eq('event_id', id).eq('user_id', userId);
    if (error && !(accept && error.code === '23505')) throw error;
    setItinerary(previous => {
      const own = previous.owner === userId ? previous.items : [];
      if (!accept) return { owner: userId, items: own.filter(item => item.id !== id) };
      const event = upcoming?.find(item => item.id === id);
      if (!event || own.some(item => item.id === id)) return previous;
      return { owner: userId, items: [...own, event].sort(dateOrder) };
    });
    refresh();
  }

  return <HangoutContext.Provider value={{
    upcoming, past, accepted: new Set(items.map(item => item.id)), itinerary: items, eventError,
    feedRevision, refreshFeed: () => setFeedRevision(value => value + 1),
    rsvpError: userId ? rsvpError : '', refresh, now, revision, setRsvp, userId, signedIn: !!userId, onSignIn,
  }}>{children}</HangoutContext.Provider>;
}
