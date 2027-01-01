import assert from 'node:assert/strict';
const mode = process.argv[2];
assert.ok(['capacity', 'soak'].includes(mode));
const detail = { text: `FOLDED staging ${mode} stopped or failed at ${new Date().toISOString()}. Check its systemd journal and /var/lib/folded-clearance/latest-${mode}.` };
console.error(detail.text);
const endpoint = process.env.FOLDED_FAILURE_WEBHOOK;
if (endpoint) {
  const url = new URL(endpoint);
  assert.equal(url.protocol, 'https:');
  const response = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000),
    headers: { 'content-type': 'application/json' }, body: JSON.stringify(detail) });
  assert.ok(response.ok, `Operator notification failed HTTP ${response.status}`);
  await response.body?.cancel();
}
