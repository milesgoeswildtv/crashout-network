import { createHmac, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import type { Page } from '@playwright/test';

export function localSql(query: string) {
  return execFileSync('docker', ['exec', 'supabase_db_crashout-network', 'psql', '-X', '-v', 'ON_ERROR_STOP=1',
    '-U', 'postgres', '-d', 'postgres', '-c', query]);
}

export async function seedNetworkSession(page: Page, name: string, existingUserId?: string, firstTime = false) {
  const url = process.env.VITE_SUPABASE_URL;
  if (!url || new URL(url).hostname !== '127.0.0.1') {
    throw new Error('Browser identity tests require a local Supabase stack.');
  }
  const userId = existingUserId ?? randomUUID();
  const sessionId = randomUUID();
  const username = `network_${userId.slice(0, 8)}`;
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) throw new Error('The local Supabase JWT secret is required for the browser fixture.');
  const metadata = JSON.stringify({ username, display_name: name }).replaceAll("'", "''");
  // Auth's user endpoint reads these fields, while the data API only needs a JWT subject.
  const seedUser = existingUserId ? '' : `insert into auth.users(
      id, instance_id, aud, role, created_at, updated_at, confirmation_token,
      recovery_token, email_change, email_change_token_new, email_change_token_current,
      phone_change, phone_change_token, reauthentication_token, raw_app_meta_data, raw_user_meta_data
    ) values (
      '${userId}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ${firstTime ? 'now()' : "now() - interval '1 day'"}, now(),
      '', '', '', '', '', '', '', '', '{"provider":"discord","providers":["discord"]}', '${metadata}'
    );`;
  const seedSession = `insert into auth.sessions(id, user_id, created_at, updated_at)
      values ('${sessionId}', '${userId}', now(), now());`;
  // Most fixtures represent returning accounts created before onboarding.
  const returning = !existingUserId && !firstTime
    ? `delete from network_onboarding.tours where user_id = '${userId}';` : '';
  localSql(seedUser + seedSession + returning);

  const issuedAt = Math.floor(Date.now() / 1000);
  const expires = issuedAt + 1800;
  const appMetadata = { provider: 'discord', providers: ['discord'] };
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const payload = encode({
    sub: userId, role: 'authenticated', aud: 'authenticated', iss: url + '/auth/v1',
    session_id: sessionId, iat: issuedAt, exp: expires, app_metadata: appMetadata,
  });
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
