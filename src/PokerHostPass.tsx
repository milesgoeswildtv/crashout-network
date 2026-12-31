import { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { hostOffer } from '../supabase/functions/_shared/poker-host-offer';
import { supabase } from './lib';

export default function PokerHostPass({ session, gameName }: { session: Session | null; gameName: string }) {
  const [access, setAccess] = useState<boolean | null>(null);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(() => new URLSearchParams(window.location.search).get('poker_host') === 'checkout');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!session || !supabase) return;
    const client = supabase;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function load(attempt = 0) {
      const result = await client.rpc('my_poker_host_access');
      if (!active) return;
      if (result.error) {
        setMessage('Host access could not be checked. Refresh to try again.');
        return;
      }
      setAccess(result.data === true);
      if (result.data === true) {
        setPending(false);
        setMessage('');
        const url = new URL(window.location.href);
        if (url.searchParams.has('poker_host')) {
          url.searchParams.delete('poker_host');
          window.history.replaceState(null, '', url);
        }
      } else if (pending && attempt < 7) {
        timer = setTimeout(() => void load(attempt + 1), 2500);
      }
    }
    void load();
    return () => { active = false; clearTimeout(timer); };
  }, [session, pending]);

  useEffect(() => {
    if (!session || !supabase) return;
    let active = true;
    void supabase.functions.invoke('poker-host-checkout', { method: 'GET' }).then(({ data, error }) => {
      if (active) setAvailable(!error && data?.available === true && data.offer?.amount === hostOffer.amount && data.offer?.currency === hostOffer.currency);
    }).catch(() => { if (active) setAvailable(false); });
    return () => { active = false; };
  }, [session]);

  async function checkout() {
    if (!session || !supabase || busy || !available) return;
    setBusy(true);
    setMessage('');
    try {
      const { data, error } = await supabase.functions.invoke('poker-host-checkout', { body: {} });
      if (error) throw error;
      if (data?.host_access === true) { setAccess(true); setPending(false); return; }
      if (data?.pending === true) { setPending(true); return; }
      if (typeof data?.url !== 'string' || new URL(data.url).origin !== 'https://checkout.stripe.com') {
        throw new Error('Missing checkout URL');
      }
      window.location.assign(data.url);
    } catch {
      setMessage('Checkout is temporarily unavailable. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return <article className="shop-product">
    <div className="shop-product-type">{gameName} / HOST ACCESS</div>
    <h2>Permanent host access</h2>
    <p>Host customizable tournaments with your CrashØut NetwØrk account. Joining a tournament requires no host license.</p>
    <div className="shop-product-price">${hostOffer.amount / 100} <small>USD · ONE-TIME</small></div>
    {message && <p role="status">{message}</p>}
    {access === true ? <p role="status">Host access active on your Network account.</p>
      : !session ? <p>Sign in to purchase.</p>
      : available === false ? <p role="status">Host checkout is temporarily unavailable.</p>
      : <button type="button" className="social-action" onClick={() => void checkout()}
          disabled={busy || !available || (access === null && !message)}><ArrowUpRight size={14}/>
          {busy ? 'Opening checkout…' : pending ? 'Check payment status' : 'Buy host access'}
        </button>}
    {pending && access !== true && <p role="status">Waiting for payment confirmation.</p>}
  </article>;
}
