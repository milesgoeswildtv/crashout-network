const origin = new URL(process.argv[2] ?? 'https://blackglass-poker-remaster.afterdarklabs.workers.dev');
if (origin.protocol !== 'https:' || origin.username || origin.password) {
  throw new Error('Provide an HTTPS Poker deployment origin.');
}

const routes = ['status', 'start', 'callback'];
const results = await Promise.allSettled(routes.map(async route => {
  const path = '/api/auth/crashout/' + route;
  const response = await fetch(new URL(path, origin), {
    redirect: 'manual',
    signal: AbortSignal.timeout(10_000),
  });
  const contentType = response.headers.get('content-type') ?? '';
  const body = contentType.startsWith('application/json') ? await response.json() : null;
  if (response.status !== 401 || typeof body?.error !== 'string') {
    throw new Error(`${path} returned ${response.status} ${contentType || '(no content type)'}, expected an unauthenticated 401 JSON response.`);
  }
  return path;
}));

for (const result of results) {
  if (result.status === 'fulfilled') console.log('PASS', result.value);
  else {
    console.error('FAIL', result.reason.message);
    process.exitCode = 1;
  }
}

if (!process.exitCode) {
  console.log('The existing-account routes are live. An authenticated pilot and a returning sign-in check are still required.');
}
