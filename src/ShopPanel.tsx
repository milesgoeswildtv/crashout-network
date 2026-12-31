import { useCallback, useEffect, useState } from 'react';
import { Backpack, Coins, RefreshCw, ShoppingBag } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib';
import { gameCopy, matchesGame, useDestinationCatalog } from './useListedGames';
import { CollectionHeading } from './CosmeticCollection';
import { PokerHostPass, type usePokerHostPass } from './PokerHostPass';
import PokerSkinCatalog from './PokerSkinCatalog';

type Product={id:string;game_key:string;sku:string;name:string;description:string;currency_code:string;price:number;item_type:string;item_key:string;stock_remaining:number|null;per_user_limit:number|null};
type Owned={id:string;game_key:string;item_key:string;item_type:string;quantity:number;acquired_at:string};
type Wallet={game_key:string;currency_code:string;balance:number};
type Receipt={id:string;game_key:string;currency_code:string;quantity:number;unit_price:number;total_price:number;created_at:string};
export default function ShopPanel({session,initialGame,mode,pokerHostPass}:{session:Session|null;initialGame?:string;mode:'store'|'account';pokerHostPass?:ReturnType<typeof usePokerHostPass>}){
 const storefront = mode === 'store';
 const [products,setProducts]=useState<Product[]>([]);
 const [wallets,setWallets]=useState<Wallet[]>([]);
 const [inventory,setInventory]=useState<Owned[]>([]);
 const [receipts,setReceipts]=useState<Receipt[]>([]);
 const { games, error: catalogError } = useDestinationCatalog();
 const [selection, setSelection] = useState(initialGame ?? '');
 const choices = games.filter(game => game.game_key && (!storefront || (game.exchange_visible ?? game.availability === 'available')));
 const selected = choices.find(game => matchesGame(game, selection)) ?? (storefront ? undefined : choices[0]);
 const archivedKeys = new Set([...wallets, ...inventory, ...receipts].map(row => row.game_key)
   .filter(key => key && !games.some(game => matchesGame(game, key))));
 const archived = !storefront && archivedKeys.size > 0 && (selection === 'archive' || !selected);
 const game = archived ? 'archive' : selected?.game_key;
 const belongs = (key: string) => archived ? archivedKeys.has(key) : key === game;
 const gameName = archived ? 'Archived games' : selected?.name ?? '';
 const available = selected?.availability === 'available';

 const [quantity,setQuantity]=useState<Record<string,number>>({});
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [message,setMessage]=useState('');
 const load=useCallback(async()=>{
  if(!supabase){setError('Shop services are not connected. Configure Supabase and apply the database migrations.');return;}
  setBusy(true);setError('');
  try{
   const catalog=storefront?await supabase.from('shop_products').select('id,game_key,sku,name,description,currency_code,price,item_type,item_key,stock_remaining,per_user_limit').eq('active',true).order('name'):{data:[],error:null};
   if(catalog.error)throw catalog.error;
   setProducts((catalog.data||[]) as Product[]);
   if(session){
    const [w,i,p]=await Promise.all([
     storefront ? {data:[],error:null} : supabase.from('game_wallets').select('game_key,currency_code,balance').eq('user_id',session.user.id),
     supabase.from('player_inventory').select('id,game_key,item_key,item_type,quantity,acquired_at').eq('user_id',session.user.id).order('acquired_at',{ascending:false}),
     storefront ? {data:[],error:null} : supabase.from('shop_purchases').select('id,game_key,currency_code,quantity,unit_price,total_price,created_at').eq('user_id',session.user.id).order('created_at',{ascending:false}).limit(10)
    ]);
    if(w.error)throw w.error;if(i.error)throw i.error;if(p.error)throw p.error;
    setWallets((w.data||[]) as Wallet[]);setInventory((i.data||[]) as Owned[]);setReceipts((p.data||[]) as Receipt[]);
   }else{setWallets([]);setInventory([]);setReceipts([]);}
  }catch(e){setError(e instanceof Error?e.message:'Could not load the shop.');}
  finally{setBusy(false);}
 },[session,storefront]);
 useEffect(()=>{void load()},[load]);
 async function buy(product:Product){
  if(!supabase||!session){setError('Sign in before purchasing.');return;}
  const count=quantity[product.id]||1;
  if(!window.confirm('Purchase '+count+' × '+product.name+' for '+(product.price*count).toLocaleString()+' '+product.currency_code+'?'))return;
  setBusy(true);setError('');setMessage('');
  try{
   const {error}=await supabase.rpc('purchase_shop_product',{p_product_id:product.id,p_quantity:count});
   if(error)throw error;
   setMessage('PURCHASE COMPLETE. Your item has been added to '+gameName+' inventory.');
   await load();
  }catch(e){setError(e instanceof Error?e.message:'Purchase failed.');}
  finally{setBusy(false);}
 }
 const shown=available?products.filter(p=>p.game_key===game):[];
 const gameWallets=wallets.filter(w=>belongs(w.game_key));
 const owned=inventory.filter(i=>belongs(i.game_key));
 if(storefront && (!game || !available || (!shown.length && game!=='poker' ))) return null;
 return <section className={storefront ? 'experience-section game-offers' : 'experience game-purchases'}>
  {!storefront && <CollectionHeading title="Game purchases"><a href="/settings/account">Account</a></CollectionHeading>}
  {(error||catalogError)&&<div className="auth-error">{error||catalogError}</div>}{message&&<div className="auth-message">{message}</div>}
  {!storefront && <><div className="shop-toolbar"><label>Game<select value={game??''} onChange={e=>setSelection(e.target.value)} disabled={!choices.length && !archivedKeys.size}>{choices.map(g=><option key={g.slug} value={g.game_key ?? ''}>{g.name}</option>)}{archivedKeys.size > 0 && <option value="archive">Archived games</option>}</select></label><button className="social-muted" onClick={()=>void load()} disabled={busy}><RefreshCw size={14}/> REFRESH</button></div>
  {session?<div className="wallet-strip"><div><Coins size={17}/><span>YOUR {gameName} WALLETS</span></div>{gameWallets.length?gameWallets.map(w=><b key={w.game_key + w.currency_code}>{w.balance.toLocaleString()} <small>{w.currency_code}</small></b>):<span className="shop-muted">No wallet for this game yet.</span>}</div>:<div className="shop-callout">Sign in to view game purchase history.</div>}</>}
  {storefront && <>
  <div className="shop-grid">{game==='poker'&&pokerHostPass&&<PokerHostPass pass={pokerHostPass} gameName={gameName}/>}{shown.map(p=><article className="shop-product" key={p.id}><div className="shop-product-type">{p.item_type.toUpperCase()}</div><h2>{gameCopy(p.name, games)}</h2><p>{gameCopy(p.description || 'No description supplied.', games)}</p><div className="shop-product-price">{p.price.toLocaleString()} <small>{p.currency_code}</small></div>{p.stock_remaining!==null&&<small className="shop-muted">{p.stock_remaining} REMAINING</small>}{p.per_user_limit!==null&&<small className="shop-muted">LIMIT {p.per_user_limit} PER PLAYER</small>}<div className="shop-buy-row"><input aria-label={'Quantity for '+p.name} type="number" min="1" max="99" step="1" value={quantity[p.id]||1} onChange={e=>setQuantity(v=>({...v,[p.id]:Math.max(1,Math.min(99,Math.floor(Number(e.target.value)||1)))}))}/><button className="social-action" disabled={busy||!session||p.stock_remaining===0} onClick={()=>void buy(p)}><ShoppingBag size={14}/> BUY</button></div></article>)}</div>
  {game==='poker'&&<PokerSkinCatalog gameName={gameName}/>}</>}
  {!storefront && session && <div className="shop-lower-grid"><section><div className="shop-section-head"><div><span><Backpack size={13}/> PLAYER INVENTORY</span><b>{gameName}</b></div><small>{owned.length} STACKS</small></div>{owned.length?<div className="shop-owned">{owned.map(i=><div key={i.id}><b>{gameCopy(i.item_key, games)}</b><span>{i.item_type.toUpperCase()}</span><strong>×{i.quantity}</strong></div>)}</div>:<div className="empty-state">No items owned for this game.</div>}</section><section><div className="shop-section-head"><div><span>PURCHASE HISTORY</span><b>RECENT RECEIPTS</b></div><small>LAST 10</small></div>{receipts.filter(r=>belongs(r.game_key)).length?<div className="shop-owned">{receipts.filter(r=>belongs(r.game_key)).map(r=><div key={r.id}><b>{r.quantity} ITEM{r.quantity===1?'':'S'}</b><span>{new Date(r.created_at).toLocaleDateString()}</span><strong>−{r.total_price.toLocaleString()} {r.currency_code}</strong></div>)}</div>:<div className="empty-state">No purchases yet.</div>}</section></div>}
 </section>;
}
