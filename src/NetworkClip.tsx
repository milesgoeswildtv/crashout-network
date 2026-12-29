import { useEffect, useState, type SyntheticEvent } from 'react';
import { supabase } from './lib';

export const clipLimit = 25 * 1024 * 1024;
const clipFormats: Record<string, string> = { 'video/mp4': 'mp4', 'video/webm': 'webm' };

export async function publishClip(file: File, body: string, audience: 'network' | 'friends') {
  if (!supabase) throw new Error('Clip uploads are unavailable.');
  const ext = clipFormats[file.type];
  if (!ext || !file.size || file.size > clipLimit) throw new Error('Choose an MP4 or WebM clip up to 25 MB.');
  const { data: { user }, error: sessionError } = await supabase.auth.getUser();
  if (sessionError || !user) throw new Error('Sign in again to upload a clip.');
  const path = user.id + '/' + crypto.randomUUID() + '.' + ext;
  const clips = supabase.storage.from('network-clips');
  const { error: uploadError } = await clips.upload(path, file, { contentType: file.type });
  if (uploadError) throw uploadError;
  const { error } = await supabase.rpc('publish_network_clip_v1', { p_body: body, p_audience: audience, p_path: path });
  if (error) {
    const { error: cleanupError } = await clips.remove([path]);
    if (cleanupError) console.error('Unpublished clip cleanup failed.', cleanupError);
    throw error;
  }
}

export default function NetworkClip({ path, label, onPlay, onPause, tapToLoad = false, autoPlay = false }: {
  path: string; label: string; tapToLoad?: boolean; autoPlay?: boolean;
  onPlay?: (event: SyntheticEvent<HTMLVideoElement>) => void;
  onPause?: () => void;
}) {
  const [enabled, setEnabled] = useState(!tapToLoad);
  const [source, setSource] = useState('');
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    const client = supabase;
    if (!client) {
      setError(true);
      return;
    }
    void client.storage.from('network-clips').createSignedUrl(path, 300).then(({ data, error }) => {
      if (!current) return;
      if (error || !data) setError(true);
      else setSource(data.signedUrl);
    }).catch(() => { if (current) setError(true); });
    return () => { current = false; };
  }, [attempt, enabled, path]);

  if (!enabled) return <button type="button" className="hangout-action" onClick={() => setEnabled(true)}>Load clip</button>;
  if (error) return <button type="button" className="hangout-action" onClick={() => {
    setError(false); setSource(''); setAttempt(value => value + 1);
  }}>Reload clip</button>;
  if (!source) return <p role="status">Loading clip…</p>;
  return <video className="network-clip" controls playsInline autoPlay={autoPlay} preload="metadata" src={source}
    aria-label={label} onPlay={onPlay} onPause={onPause} onEnded={onPause} onError={() => { setError(true); onPause?.(); }} />;
}
