import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function launchReviewAssets(): Plugin {
  return {
    name: 'private-launch-review-assets',
    apply: 'serve',
    configureServer(server) {
      if (process.env.VITE_DEOEN_LAUNCH_REVIEW !== 'true') return;
      const dir = resolve(process.env.DEOEN_LAUNCH_REVIEW_ASSETS ?? '../launch-production/staging-models');
      server.middlewares.use((request, response, next) => {
        const match = request.url?.match(/^\/assets\/degen\/review-v5\/([a-z0-9-]+\.(?:glb|webp))(?:\?.*)?$/);
        if (!match) return next();
        if (!['GET', 'HEAD'].includes(request.method ?? '')) {
          response.writeHead(405).end();
          return;
        }
        const filename = join(dir, match[1]);
        void stat(filename).then(metadata => {
          if (!metadata.isFile()) return response.writeHead(404).end();
          response.setHeader('Cache-Control', 'private, max-age=60');
          response.setHeader('Content-Length', metadata.size);
          response.setHeader('Content-Type', filename.endsWith('.glb') ? 'model/gltf-binary' : 'image/webp');
          if (request.method === 'HEAD') return response.end();
          createReadStream(filename).on('error', () => response.destroy()).pipe(response);
        }).catch(() => response.writeHead(404).end());
      });
    },
  };
}

export default defineConfig({ plugins: [react(), launchReviewAssets()] });
