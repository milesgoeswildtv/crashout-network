import assert from 'node:assert/strict';
import { createWriteStream } from 'node:fs';
import { readFile, rename, rm } from 'node:fs/promises';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { hash, inside } from './plan.mjs';

const api = 'https://api.meshy.ai/openapi/v2';
const maxDownload = 300 * 1024 ** 2;
const taskId = /^[a-zA-Z0-9_-]{1,96}$/;
const rejected = new Set([400, 401, 402, 403, 404, 409, 413, 415, 422, 429]);

export class RequestError extends Error {
  constructor(operation, status, retrySeconds = 0) {
    super(status ? operation + ' returned HTTP ' + status : operation + ' could not reach Meshy');
    this.status = status;
    this.retrySeconds = retrySeconds;
    this.knownRejected = rejected.has(status);
  }
}

function retryAfter(response) {
  const value = response.headers.get('retry-after');
  if (!value) return 0;
  const seconds = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - Date.now()) / 1000);
  return Number.isFinite(seconds) ? Math.min(3600, Math.max(0, seconds)) : 0;
}

export async function generationRequest(job, refs) {
  const image_urls = await Promise.all(job.views.map(async view => {
    const ref = job.references[view];
    const bytes = await readFile(inside(refs, ref.path));
    assert.equal(hash(bytes), ref.sha256, 'Reference bytes differ from the approved plan');
    return `data:image/${ref.format};base64,${bytes.toString('base64')}`;
  }));
  return {
    ai_model: job.config.model, geometry_resolution: job.config.geometry, texture_resolution: job.config.textures,
    should_texture: true, texture_model: 'meshy-7', enable_pbr: true, should_remesh: false,
    image_enhancement: false, target_formats: ['glb'], image_urls,
    texture_prompt: job.brief + ' Studio collectible finish. Preserve material boundaries and asymmetry.',
  };
}

export function client({ key, request = fetch }) {
  assert(typeof key === 'string' && key.trim(), 'MESHY_API_KEY must be supplied through an environment secret');
  async function json(path, operation, body) {
    let response;
    try {
      response = await request(api + path, {
        method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(60000),
        headers: { authorization: 'Bearer ' + key, ...(body && { 'content-type': 'application/json' }) },
        body: body && JSON.stringify(body),
      });
    } catch {
      throw new RequestError(operation);
    }
    const wait = retryAfter(response);
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new RequestError(operation, response.status, wait);
    }
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error(operation + ' returned an invalid response');
    }
    return { data, wait };
  }
  return {
    async balance() {
      const { data } = await json('/balance', 'Credit balance check');
      assert(Number.isSafeInteger(data.balance) && data.balance >= 0, 'Invalid Meshy credit balance');
      return data.balance;
    },
    async submit(body) {
      const { data, wait } = await json('/multi-image-to-3d', 'Generation submission', body);
      assert(taskId.test(data.id ?? ''), 'Meshy did not provide a valid task ID');
      return { id: data.id, wait };
    },
    async task(id) {
      assert(taskId.test(id ?? ''), 'Invalid task ID');
      const { data, wait } = await json('/tasks/' + id, 'Task polling');
      assert.equal(data.id, id, 'Meshy returned a different task');
      assert.equal(data.type, 'multi-image-to-3d', 'Incorrect Meshy task type');
      return { ...data, wait };
    },
    async download(url, file) {
      let source;
      try { source = new URL(url); } catch { throw new Error('Meshy result is missing a valid asset URL'); }
      assert(source.protocol === 'https:' && source.hostname === 'assets.meshy.ai' && !source.port &&
        !source.username && !source.password, 'Unexpected Meshy asset origin');
      const tmp = file + '.partial';
      try {
        const response = await request(source, { redirect: 'error', signal: AbortSignal.timeout(240000) });
        if (!response.ok || !response.body) throw new Error('Meshy asset download returned HTTP ' + response.status);
        if (Number(response.headers.get('content-length')) > maxDownload) throw new Error('Meshy source asset exceeds the download limit');
        let size = 0;
        const limit = new Transform({
          transform(chunk, _encoding, done) {
            size += chunk.length;
            done(size > maxDownload ? new Error('Meshy source asset exceeds the download limit') : null, chunk);
          },
        });
        await pipeline(Readable.fromWeb(response.body), limit, createWriteStream(tmp, { mode: 0o600 }));
        await rename(tmp, file);
      } catch {
        await rm(tmp, { force: true });
        throw new Error('Meshy asset download failed');
      }
    },
  };
}

export function mockClient(fixtures, localItem, requestObserver) {
  const status = new Map();
  return client({ key: 'local-test-fixture', async request(url, options) {
    const parsed = new URL(url);
    requestObserver?.(parsed, options);
    if (parsed.host === 'assets.meshy.ai') {
      const id = parsed.pathname.split('/').at(-1);
      return new Response(await readFile(fixtures(id)));
    }
    if (parsed.pathname.endsWith('/balance')) return Response.json({ balance: 1_000_000 });
    if (options.method === 'POST') {
      const payload = JSON.parse(options.body);
      assert(payload.enable_pbr && payload.texture_model === 'meshy-7' && payload.image_urls.length >= 2);
      const id = localItem();
      status.set(id, payload.geometry_resolution === 'standard' ? 30 : 35);
      return Response.json({ id, status: 'PENDING', output: null }, { status: 202 });
    }
    const id = parsed.pathname.split('/').at(-1);
    return Response.json({
      id, type: 'multi-image-to-3d', status: 'SUCCEEDED', progress: 100, consumed_credits: status.get(id) ?? null,
      output: { model_urls: { glb: 'https://assets.meshy.ai/mock/' + id } },
    });
  } });
}
