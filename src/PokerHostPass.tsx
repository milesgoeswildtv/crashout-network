import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ShoppingCart, X } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { hostOffer } from '../supabase/functions/_shared/poker-host-offer';
import { supabase } from './lib';
import './poker-host-pass.css';

const exchange = '/exchange/poker';
const folded = 'https://foldedpoker.com/#/tournaments';
const license = 'Tournament License';
const price = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(hostOffer.amount / 100);

function clearCheckoutReturn() {
  const url = new URL(window.location.href);
  if (url.searchParams.has('poker_host')) {
    url.searchParams.delete('poker_host');
    window.history.replaceState(window.history.state, '', url);
  }
}

export function usePokerHostPass(session: Session | null, inExchange: boolean) {
  const storageKey = 'crashout.exchange.tournament-license.' + session?.user.id;
  const [inCart, setInCart] = useState(() => {
    try { return session !== null && sessionStorage.getItem(storageKey) === '1'; }
    catch { return false; }
  });
  const [access, setAccess] = useState<boolean | null>(null);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(() => new URLSearchParams(window.location.search).get('poker_host') === 'checkout');
  const [statusCheck, setStatusCheck] = useState(0);
  const [message, setMessage] = useState('');
  const interested = inExchange || inCart || pending;

  useEffect(() => {
    if (!session) return;
    try {
      if (inCart) sessionStorage.setItem(storageKey, '1');
      else sessionStorage.removeItem(storageKey);
    } catch { /* The cart remains usable in this page. */ }
  }, [inCart, session, storageKey]);

  useEffect(() => {
    if (!session || !supabase || !interested) return;
    const client = supabase;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function load(attempt = 0) {
      try {
        const result = await client.rpc('my_poker_host_access');
        if (!active) return;
        if (result.error) throw result.error;
        setAccess(result.data === true);
        if (result.data === true) {
          setInCart(false);
          setPending(false);
          setMessage('');
          clearCheckoutReturn();
          return;
        }
      } catch {
        if (!active) return;
        setMessage('Host access could not be checked. Refresh to try again.');
      }
      if (pending && attempt < 7) timer = setTimeout(() => void load(attempt + 1), 2500);
    }
    void load();
    return () => { active = false; clearTimeout(timer); };
  }, [session, interested, pending, statusCheck]);

  useEffect(() => {
    if (!session || !supabase || !interested) return;
    let active = true;
    void supabase.functions.invoke('poker-host-checkout', { method: 'GET' }).then(({ data, error }) => {
      if (active) setAvailable(!error && data?.available === true && data.offer?.amount === hostOffer.amount && data.offer?.currency === hostOffer.currency);
    }).catch(() => { if (active) setAvailable(false); });
    return () => { active = false; };
  }, [session, interested]);

  async function checkout() {
    if (!session || !supabase || busy || pending || !available || !inCart || access !== false) return;
    setBusy(true);
    setMessage('');
    try {
      const { data, error } = await supabase.functions.invoke('poker-host-checkout', { body: {} });
      if (error) throw error;
      if (data?.host_access === true || data?.pending === true) {
        setPending(true);
        return;
      }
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

  function checkPayment() {
    setMessage('');
    setStatusCheck(value => value + 1);
  }

  function returnToCart() {
    clearCheckoutReturn();
    setMessage('');
    setPending(false);
    setInCart(true);
  }

  return { access, available, inCart, setInCart, busy, pending, message, checkout, checkPayment, returnToCart };
}

type HostPass = ReturnType<typeof usePokerHostPass>;

export function PokerHostPass({ pass, gameName }: { pass: HostPass; gameName: string }) {
  return <article className="shop-product">
    <div className="shop-product-type">{gameName} / HOST ACCESS</div>
    <h2>{license}</h2>
    <p>Host customizable tournaments with your CrashØut NetwØrk account. Joining a tournament requires no host license.</p>
    <div className="shop-product-price">{price} <small>USD · ONE-TIME</small></div>
    {pass.access === true ? <HostAccess />
      : pass.pending ? <PaymentPending pass={pass} />
      : pass.available === false ? <p role="status">Host checkout is temporarily unavailable.</p>
      : <button type="button" className="social-action" onClick={() => pass.setInCart(true)}
        disabled={pass.access !== false || !pass.available || pass.inCart}><ShoppingCart size={16} aria-hidden="true" />
        {pass.inCart ? 'Added to cart' : 'Add to cart'}
      </button>}
    {pass.message && !pass.pending && <p role="status">{pass.message}</p>}
  </article>;
}

function HostAccess() {
  return <>
    <p role="status">Host access active on your NetwØrk account.</p>
    <a className="social-action" href={folded}>Open FØLDED <ArrowUpRight size={16} aria-hidden="true" /></a>
  </>;
}

function PaymentPending({ pass }: { pass: HostPass }) {
  return <>
    <p role="status">{pass.message || 'Waiting for payment confirmation.'}</p>
    <button type="button" className="social-muted" onClick={pass.checkPayment}>Check payment status</button>
    <button type="button" className="social-muted" onClick={pass.returnToCart}>Return to cart</button>
  </>;
}

export function PokerHostCart({ pass }: { pass: HostPass }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const count = Number(pass.inCart && pass.access !== true);
  return <>
    <button className="app-icon app-cart" type="button" aria-label={count ? 'Cart, 1 item' : 'Cart'}
      aria-haspopup="dialog" title="Cart" onClick={() => dialog.current?.showModal()}>
      <ShoppingCart size={19} aria-hidden="true" />
      {!!count && <span aria-hidden="true">{count}</span>}
    </button>
    <dialog ref={dialog} className="exchange-cart" aria-labelledby="exchange-cart-heading">
      <header>
        <h2 id="exchange-cart-heading">Cart</h2>
        <button type="button" className="app-icon" aria-label="Close cart" onClick={() => dialog.current?.close()}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      {pass.access === true ? <HostAccess />
        : pass.pending ? <PaymentPending pass={pass} />
        : count ? <>
          <div className="exchange-cart-item">
            <div><strong>{license}</strong><small>FØLDED · One-time purchase</small></div>
            <strong>{price} USD</strong>
          </div>
          <button type="button" className="social-muted" disabled={pass.busy} onClick={() => pass.setInCart(false)}>Remove license</button>
          {pass.message && <p role="status">{pass.message}</p>}
          {pass.available === false && <p role="status">Host checkout is temporarily unavailable.</p>}
          <button type="button" className="social-action" onClick={() => void pass.checkout()}
            disabled={pass.busy || !pass.available || pass.access !== false}>
            {pass.busy ? 'Opening Stripe…' : 'Checkout with Stripe'} <ArrowUpRight size={16} aria-hidden="true" />
          </button>
        </> : <>
          <p>Your cart is empty.</p>
          <a className="social-action" href={exchange} onClick={() => dialog.current?.close()}>Browse FØLDED in Exchange</a>
        </>}
    </dialog>
  </>;
}
