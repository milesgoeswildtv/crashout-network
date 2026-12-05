import { supabase } from '../lib';

export type Currency = { name: string | null; symbol: string | null; enabled: boolean };
export type Category = { key: string; label: string };
export type Experience = {
  key: string; name: string; branding_url: string | null; status: string; missions: boolean;
  destination_slug: string | null; categories: Category[];
};
export type Compatibility = { experience: string; slot: string | null; available: boolean; access_rule: string };
export type Item = {
  key: string; name: string; description: string; category: string; image_url: string | null;
  rarity: string | null; state: string; acquisition: string; compatibility: Compatibility[];
};
export type Listing = {
  id: string; name: string; description: string; image_url: string | null;
  price: string; stock: string | null; featured: boolean; version: number; starts_at: string; ends_at: string | null; items: Item[];
};
export type Catalog = { currency: Currency; experiences: Experience[]; listings: Listing[] };
export type Owned = { item: Item; acquired_at: string; sources: string[]; quantity: string };
export type Loadout = { experience: string; slot: string; item: string; asset_key: string; asset_version: number };
export type Account = {
  balance: string; inventory: Owned[]; loadout: Loadout[];
  receipts: { id: string; name: string; at: string; price: string; refunded_at: string | null }[];
  legacy_wallets: { game: string; currency: string; balance: string; migrated: boolean; credited: string | null }[];
  legacy_receipts: { id: string; name: string; currency: string; total: string; at: string }[];
};
export type Mission = {
  id: string; key: string; title: string; description: string; track: string; experience: string | null;
  recurrence: string; status: 'claimed' | 'claimable' | 'active' | 'locked' | 'expired';
  run_id: string | null; ends_at: string | null; reward_currency: string; items: Item[];
  objectives: { step: number; label: string; target: number; progress: number; experience: string | null }[];
};

const labels: Record<string, string> = {
  insufficient_balance: 'Your balance is too low for this purchase.',
  already_owned: 'You already own an item in this listing. The Network did not charge you.',
  listing_changed: 'This listing changed. Review the updated details before purchasing.',
  listing_unavailable: 'This listing is no longer available.',
  economy_unavailable: 'The Network economy is currently paused.',
  request_conflict: 'This request was already used for a different listing.',
  not_eligible: 'Your account does not meet the requirements for this listing.',
  item_incompatible_or_unowned: 'This item is unavailable for the selected slot.',
  mission_expired: 'The claim window for this mission has closed.',
  mission_incomplete: 'Complete the objectives before claiming this reward.',
  mission_not_found: 'This mission could not be found on your account.',
  reward_limit: 'Your current earning limit has been reached.',
  rate_limited: 'Too many requests. Try again in a minute.',
};

export async function economyRpc<T>(name: string, params?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('The economy service is unavailable.');
  const { data, error } = await supabase.rpc(name, params);
  if (error) throw new Error(error.code === 'PGRST202' ? 'The economy service is awaiting activation.' : error.message);
  if (data?.ok === false) throw new Error(labels[data.error] ?? 'The economy could not complete this request.');
  return data as T;
}

export const fetchCatalog = () => economyRpc<Catalog>('economy_catalog_v1');
export const fetchAccount = () => economyRpc<Account>('economy_account_v1');
export const fetchMissions = () => economyRpc<Mission[]>('economy_missions_v1');

export function units(value: string, currency?: Currency) {
  const amount = BigInt(value).toLocaleString();
  return currency?.symbol ? `${amount} ${currency.symbol}` : `${amount} units`;
}

export function label(key: string) {
  const words = key.replaceAll('-', ' ').replaceAll('_', ' ');
  return words ? words[0].toUpperCase() + words.slice(1) : '';
}

export function calendarDate(date: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(date));
}
