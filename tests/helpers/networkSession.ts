import { createHmac, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import type { Page } from '@playwright/test';

export function localSql(query: string) {
  return execFileSync('docker', ['exec', 'supabase_db_crashout-network', 'psql', '-X', '-v', 'ON_ERROR_STOP=1',
    '-U', 'postgres', '-d', 'postgres', '-c', query]);
}

export async function seedNetworkSession(page: Page, name: string) {
  const url = process.env.VITE_SUPABASE_URL;
  if (!url || new URL(url).hostname !== '127.0.0.1') {
    throw new Error('Browser identity tests require a local Supabase stack.');
  }
  const userId = randomUUID();
  const username = `network_${userId.slice(0, 8)}`;
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) throw new Error('The local Supabase JWT secret is required for the browser fixture.');
  const metadata = JSON.stringify({ username, display_name: name }).replaceAll("'", "''");
  const seedUser = `insert into auth.users(id, raw_app_meta_data, raw_user_meta_data)
    values ('${userId}', '{"provider":"discord","providers":["discord"]}',
    '${metadata}');`;
  localSql(seedUser);

  const expires = Math.floor(Date.now() / 1000) + 1800;
  const appMetadata = { provider: 'discord', providers: ['discord'] };
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const payload = encode({ sub: userId, role: 'authenticated', aud: 'authenticated', exp: expires, app_metadata: appMetadata });
  const unsigned = `${encode({ alg: 'HS256', typ: 'JWT' })}.${payload}`;
  const signed = `${unsigned}.${createHmac('sha256', jwtSecret).update(unsigned).digest('base64url')}`;
  await page.addInitScript(({ session, storageKey }) => {
    if (location.hostname === '127.0.0.1') localStorage.setItem(storageKey, JSON.stringify(session));
  }, {
    storageKey: `sb-${new URL(url).hostname.split('.')[0]}-auth-token`,
    session: {
      access_token: signed, refresh_token: 'fixture-refresh-token', token_type: 'bearer',
      expires_at: expires, expires_in: 1800,
      user: { id: userId, aud: 'authenticated', app_metadata: appMetadata, user_metadata: {}, created_at: new Date().toISOString() },
    },
  });

  return userId;
}
