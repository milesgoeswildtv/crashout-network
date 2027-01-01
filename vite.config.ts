import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function reviewAssets(): Plugin {
  return {
    name: 'private-deoen-review-assets',
    apply: 'serve',
    configureServer(server) {
      const directories = new Map<string, string>();
      if (process.env.VITE_DEOEN_LAUNCH_REVIEW === 'true') directories.set('/assets/degen/review-v5/',
        resolve(process.env.DEOEN_LAUNCH_REVIEW_ASSETS ?? '../launch-production/staging-models'));
      if (process.env.VITE_DEOEN_ORIGINALS_REVIEW === 'true') directories.set('/__starter-originals__/',
        resolve(process.env.DEOEN_ORIGINALS_REVIEW_ASSETS ?? '../starter-originals-production/review'));
      if (!directories.size) return;
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split('?')[0] ?? '';
        const prefix = [...directories.keys()].find(value => path.startsWith(value));
        if (!prefix) return next();
        const asset = path.slice(prefix.length);
        if (!/^[a-z0-9-]+\.(glb|webp)$/.test(asset)) return next();
        if (!['GET', 'HEAD'].includes(request.method ?? '')) {
          response.writeHead(405).end();
          return;
        }
        const filename = join(directories.get(prefix)!, asset);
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

export default defineConfig({ plugins: [react(), reviewAssets()] });
