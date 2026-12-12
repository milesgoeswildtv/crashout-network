import { useEffect, useState, type FormEvent } from 'react';
import { Gamepad2, Radio } from 'lucide-react';
import EconomyAdmin from './EconomyAdmin';
import { supabase } from './lib';
import { availabilityLabels, readAnnouncements, readDestinations, type Announcement, type DestinationCard } from './NetworkHub';

const controls = {
  automatic: 'Follow verified integration',
  maintenance: 'Maintenance',
  private: 'Private',
  disabled: 'Disabled',
};

export default function NetworkAdmin() {
  const [destinations, setDestinations] = useState<DestinationCard[] | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[] | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.allSettled([readDestinations(), readAnnouncements(100)]).then(([catalog, news]) => {
      if (!active) return;
      setDestinations(catalog.status === 'fulfilled' ? catalog.value?.data ?? null : null);
      setAnnouncements(news.status === 'fulfilled' ? news.value?.data ?? null : null);
      if (catalog.status !== 'fulfilled' || catalog.value?.error || news.status !== 'fulfilled' || news.value?.error) {
        setError('Some network controls could not be loaded.');
      }
    });
    return () => { active = false; };
  }, [refresh]);

  async function mutate(rpc: string, args: Record<string, string>, success: string) {
    if (!supabase || busy) return false;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const { error: problem } = await supabase.rpc(rpc, args);
      if (problem) throw new Error(problem.message);
      setMessage(success);
      setRefresh(value => value + 1);
      return true;
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not save the network change.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await mutate('admin_publish_announcement_v1', { p_title: title.trim(), p_body: body.trim() }, 'Announcement published.')) {
      setTitle('');
      setBody('');
    }
  }

  return <div className="network-admin">
    <EconomyAdmin />
    {error && <p role="alert" className="auth-error">{error}</p>}
    {message && <p role="status" className="auth-message">{message}</p>}
    <section className="admin-section">
      <div className="settings-title"><Gamepad2 /><div><b>Destination availability</b><span>Controls access from the hub directory.</span></div></div>
      {destinations && <ul className="hub-list">{destinations.map(destination => <li key={destination.slug}>
        <span>{destination.name}<small>{availabilityLabels[destination.availability]}</small></span>
        <label>Availability for {destination.name}
          <select value={destination.availability_override} disabled={busy} onChange={async event => {
            const override = event.target.value as DestinationCard['availability_override'];
            if (await mutate('admin_set_destination_availability_v1', { p_slug: destination.slug, p_override: override }, 'Availability updated.')) {
              setDestinations(current => current?.map(item => item.slug === destination.slug ? { ...item, availability_override: override } : item) ?? null);
            }
          }}>
            {Object.entries(controls).map(([key, value]) => <option value={key} key={key}>{value}</option>)}
          </select>
        </label>
      </li>)}</ul>}
    </section>
    <section className="admin-section">
      <div className="settings-title"><Radio /><div><b>Network announcements</b><span>Publish a notice on the dashboard.</span></div></div>
      <form onSubmit={publish}>
        <label>Title<input required maxLength={100} value={title} onChange={event => setTitle(event.target.value)} /></label>
        <label>Message<textarea required rows={4} maxLength={3000} value={body} onChange={event => setBody(event.target.value)} /></label>
        <button className="primary" disabled={busy || !title.trim() || !body.trim()}>Publish announcement</button>
      </form>
      {announcements?.length ? <ul className="hub-list">{announcements.map(item => <li key={item.id}>
        <span>{item.title}<small>{new Date(item.published_at).toLocaleDateString()}</small></span>
        <button className="social-muted" disabled={busy}
          onClick={() => void mutate('admin_withdraw_announcement_v1', { p_id: item.id }, 'Announcement withdrawn.')}
          aria-label={`Withdraw ${item.title}`}>Withdraw</button>
      </li>)}</ul> : null}
    </section>
  </div>;
}
