import { useEffect, useState } from 'react';
import { Flag } from 'lucide-react';
import { feedRequest } from './FeedPanel';

type Report = { id: string; reason: string; details: string; created_at: string; author: string; body: string; kind: string };

export default function FeedModeration() {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let current = true;
    void feedRequest<Report[]>('list_feed_reports_v1').then(rows => {
      if (current) setReports(rows);
    }).catch(cause => {
      if (current) setError(cause instanceof Error ? cause.message : 'Could not load feed reports.');
    });
    return () => { current = false; };
  }, [revision]);

  async function review(id: string, decision: 'remove' | 'dismiss') {
    if (decision === 'remove' && !window.confirm('Remove this content from the feed?')) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await feedRequest('review_feed_report_v1', { p_report_id: id, p_decision: decision });
      setRevision(value => value + 1);
      setMessage(decision === 'remove' ? 'Content removed.' : 'Report dismissed.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not review this report.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="admin-section">
    <div className="settings-title">
      <Flag size={17} />
      <div><b>Feed reports</b><span>Review reported posts and replies.</span></div>
    </div>
    <button className="social-muted" disabled={busy} onClick={() => { setError(''); setRevision(value => value + 1); }}>Refresh feed reports</button>
    {message && <p role="status">{message}</p>}
    {error && <p className="auth-error" role="alert">{error}</p>}
    {!reports && !error && <p role="status">Loading feed reports…</p>}
    {reports?.length === 0 && <p className="feed-empty">No open feed reports.</p>}
    {reports?.map(report => <article className="feed-card feed-moderation" key={report.id}>
      <strong>{report.kind} by @{report.author}</strong>
      <p className="feed-body">{report.body}</p>
      <p><b>{report.reason}</b>{report.details && ` · ${report.details}`}</p>
      <small>{new Date(report.created_at).toLocaleString()}</small>
      <div className="feed-post-actions">
        <button className="social-action" disabled={busy} onClick={() => void review(report.id, 'remove')}>Remove content</button>
        <button className="social-muted" disabled={busy} onClick={() => void review(report.id, 'dismiss')}>Dismiss report</button>
      </div>
    </article>)}
  </section>;
}
