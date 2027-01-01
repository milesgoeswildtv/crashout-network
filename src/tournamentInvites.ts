const productionFolded = 'https://foldedpoker.com';
const legacyFolded = 'https://blackglass-poker-remaster.afterdarklabs.workers.dev';
const stagingFolded = 'https://folded-poker-staging.afterdarklabs.workers.dev';

function foldedOrigins(networkOrigin: string) {
  return networkOrigin === 'https://crashout-network-staging.pages.dev'
    ? [stagingFolded] : [productionFolded, legacyFolded];
}

export function tournamentDraftCode(search = '') {
  const code = new URLSearchParams(search).get('tournament');
  return code && /^[A-Z0-9]{6}$/i.test(code) ? code.toUpperCase() : undefined;
}

export function tournamentDraftBody(code: string, networkOrigin: string) {
  const url = new URL(`/#/tournament/${code}`, foldedOrigins(networkOrigin)[0]);
  return `Join my FØLDED tournament!\n\n${url.href}`;
}

export function tournamentInvites(body: string, networkOrigin: string) {
  const invites = new Map<string, string>();
  const origins = foldedOrigins(networkOrigin);
  for (const word of body.split(/\s+/)) {
    const token = word.replace(/^[<(]+|[)>.,!?]+$/g, '');
    const invite = token.match(/^(https:\/\/[a-z0-9.-]+)\/#\/tournament\/([a-z0-9]{6})$/i);
    if (!invite || !origins.includes(invite[1].toLowerCase())) continue;
    const code = invite[2].toUpperCase();
    invites.set(code, `${origins[0]}/#/tournament/${code}`);
  }
  return [...invites].map(([code, url]) => ({ code, url }));
}
