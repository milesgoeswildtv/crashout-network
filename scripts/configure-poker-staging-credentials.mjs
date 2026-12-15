import { createCipheriv, createHash, publicEncrypt, randomBytes, randomUUID, constants } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const repo = 'milesgoeswildtv/crashout-network';
const project = 'ehoiimqjovoecqjgpksl';
const network = `https://${project}.supabase.co`;
const issuer = `${network}/auth/v1`;
const mgmt = `https://api.supabase.com/v1/projects/${project}`;
const cloudflareAccount = '79ccbd1a6b7972cb51ca01329547a726';
const worker = 'poker-free-launch-staging';
const origin = `https://${worker}.afterdarklabs.workers.dev`;
const callback = `${origin}/api/auth/crashout/callback`;
const name = 'PØker Staging';
let step = 'Staging guard';
class SetupError extends Error {}
function requireCondition(expected, message) { if (!expected) throw new SetupError(message); }

async function request(url, { token, method = 'GET', headers, data } = {}) {
  return fetch(url, { method, redirect: 'manual', signal: AbortSignal.timeout(20_000),
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(data === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
    body: data === undefined ? undefined : JSON.stringify(data) });
}

async function json(response, label) {
  requireCondition(response.ok, `${label} returned HTTP ${response.status}.`);
  return response.json();
}

async function seal(credentials) {
  const publicKey = await readFile(new URL('./poker-staging-runner-public.pem', import.meta.url));
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(credentials), 'utf8'), cipher.final()]);
  const wrappedKey = publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, key);
  const envelope = { algorithm: 'RSA-OAEP-SHA256+A256GCM', wrappedKey, iv, tag: cipher.getAuthTag(), data };
  for (const [field, value] of Object.entries(envelope)) if (Buffer.isBuffer(value)) envelope[field] = value.toString('base64');
  await writeFile(join(process.env.RUNNER_TEMP, 'poker-staging.sealed.json'), JSON.stringify(envelope), { flag: 'wx', mode: 0o600 });
}

try {
  requireCondition(process.env.GITHUB_ACTIONS === 'true' && process.env.GITHUB_REPOSITORY === repo &&
    process.env.GITHUB_REF === 'refs/heads/staging/poker-secrets-setup' && process.env.RUNNER_TEMP,
  'This job is restricted to the intended PØker staging branch and runner.');
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  requireCondition(token, 'SUPABASE_ACCESS_TOKEN is unavailable in the staging environment.');
  step = 'Staging project preflight';
  const info = await json(await request(mgmt, { token }), 'Staging project lookup');
  requireCondition((info.id ?? info.ref) === project && info.name === 'crashout-network-staging', 'The project does not match CrashØut NetwØrk staging.');
  const jwks = await json(await request(`${issuer}/.well-known/jwks.json`), 'Staging JWKS');
  requireCondition(jwks.keys?.some(({ alg }) => ['ES256', 'RS256'].includes(alg)), 'The staging issuer has no supported asymmetric signing key.');
  const keys = await json(await request(`${mgmt}/api-keys?reveal=true`, { token }), 'Staging API key access');
  const service = keys.find(row => row.name === 'service_role')?.api_key;
  requireCondition(service, 'No staging service_role key was available for Auth Admin.');
  const admin = { token: service, headers: { apikey: service } };
  const result = await request(`${issuer}/admin/oauth/clients?page=1&per_page=100`, admin);
  const body = await json(result, 'Staging OAuth client list');
  const clients = Array.isArray(body) ? body : body.clients ?? [];
  requireCondition(clients.length < 100 && !(Number(result.headers.get('x-total-count')) > 100), 'The OAuth clients list requires pagination.');
  requireCondition(!clients.some(c => c.client_name === name || c.redirect_uris?.includes(callback)), 'A matching OAuth client already exists. No new credential was issued.');

  step = 'PØker confidential OAuth registration';
  const oauth = await json(await request(`${issuer}/admin/oauth/clients`, {
    ...admin, method: 'POST', data: { client_name: name, client_uri: origin, redirect_uris: [callback],
      client_type: 'confidential', token_endpoint_auth_method: 'client_secret_basic' },
  }), 'PØker staging OAuth registration');
  requireCondition(typeof oauth.client_id === 'string' && typeof oauth.client_secret === 'string' &&
    oauth.client_secret.length >= 16, 'The registration response did not contain confidential credentials.');
  const rawKey = randomBytes(32).toString('base64url');
  await seal({ AUTH_SECRET: randomBytes(32).toString('base64url'), CRASHOUT_POKER_ADAPTER_KEY: rawKey,
    CRASHOUT_OIDC_CLIENT_ID: oauth.client_id, CRASHOUT_OIDC_CLIENT_SECRET: oauth.client_secret });
  console.info('The exact staging callback was registered and the new values were sealed for transfer.');

  step = 'Staging adapter configuration';
  const stored = await request(`${mgmt}/secrets`, { token, method: 'POST', data: [{ name: 'CRASHOUT_POKER_ADAPTER_KEY_SHA256',
    value: createHash('sha256').update(rawKey).digest('hex') }] });
  requireCondition(stored.ok, `Edge Function staging secret write returned HTTP ${stored.status}.`);
  await stored.body?.cancel();
  const adapter = `${network}/functions/v1/poker-host-access`;
  const data = { user_id: randomUUID() };
  const denied = await request(adapter, { method: 'POST', data });
  requireCondition(denied.status === 401, 'The adapter did not return a fail-closed HTTP 401 without authorization.');
  let accepted;
  for (let attempt = 0; attempt < 9; attempt++) {
    accepted = await request(adapter, { method: 'POST', data, headers: { 'x-crashout-adapter-key': rawKey } });
    if (![401, 503].includes(accepted.status) || attempt === 8) break;
    await accepted.body?.cancel();
    await delay(2_500);
  }
  const outcome = await json(accepted, 'Staging adapter positive probe');
  requireCondition(outcome.host_access === false && outcome.profile === null, 'The adapter response did not match the unlicensed non-account fixture.');
  console.info('The adapter digest is effective. Unauthorized access returned 401 and the authorized isolated lookup returned 200.');

  if (process.env.CLOUDFLARE_API_TOKEN) {
    step = 'Cloudflare read-only preflight';
    const root = `https://api.cloudflare.com/client/v4/accounts/${cloudflareAccount}`;
    for (const [label, path] of [['Worker inventory','workers/scripts'],['Billing subscriptions','subscriptions']]) {
      const response = await request(`${root}/${path}`, { token: process.env.CLOUDFLARE_API_TOKEN });
      console.info(`${label} read returned HTTP ${response.status}.`);
      if (response.ok) {
        const { result: rows } = await response.json();
        if (label === 'Worker inventory') console.info(rows?.some(row => row.id === worker) ? 'Poker staging Worker exists.' : 'Poker staging Worker not found.');
        else console.info('Cloudflare subscription plan IDs:', (rows ?? []).map(row => row.rate_plan?.id).filter(id => /^[a-z0-9_-]+$/i.test(id)).join(', ') || 'none reported');
      }
    }
  }
} catch (error) {
  console.error(`${step}: ${error instanceof SetupError ? error.message : 'provider operation failed.'}`);
  process.exitCode = 1;
}
