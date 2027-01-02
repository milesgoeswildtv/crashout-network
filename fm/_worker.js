// Pages static assets serve the full MP3. Safari also needs single byte ranges.
const sizes = /* FM_MEDIA_SIZES */ {};

function byteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return Number.isSafeInteger(start) && start <= end ? { start, end } : null;
}

function segment(body, start, end) {
  let offset = 0;
  return body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      const from = Math.max(0, start - offset);
      const to = Math.min(chunk.length, end + 1 - offset);
      if (to > from) controller.enqueue(chunk.subarray(from, to));
      offset += chunk.length;
      if (offset > end) controller.terminate();
    }
  }));
}

export default {
  async fetch(request, env, ctx) {
    const range = request.headers.get('Range');
    const response = await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
    headers.set('X-Content-Type-Options', 'nosniff');
    if (response.status === 200 || response.status === 206) {
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      headers.set('Accept-Ranges', 'bytes');
    }
    const size = Number(headers.get('Content-Length')) || sizes[new URL(request.url).pathname];
    const ifRange = request.headers.get('If-Range');
    if (request.method !== 'GET' || response.status !== 200 || !range || !response.body || !Number.isSafeInteger(size) || size <= 0
        || (ifRange && ifRange !== headers.get('ETag') && ifRange !== headers.get('Last-Modified'))) {
      return new Response(response.body, { status: response.status, headers });
    }

    const bounds = byteRange(range, size);
    if (!bounds) {
      await response.body.cancel();
      headers.set('Content-Range', `bytes */${size}`);
      headers.delete('Content-Length');
      headers.set('Cache-Control', 'no-store');
      return new Response(null, { status: 416, headers });
    }
    const { start, end } = bounds;
    const length = end - start + 1;
    const stream = new FixedLengthStream(length);
    ctx.waitUntil(segment(response.body, start, end).pipeTo(stream.writable));
    headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
    headers.set('Content-Length', String(length));
    return new Response(stream.readable, { status: 206, headers });
  }
};
