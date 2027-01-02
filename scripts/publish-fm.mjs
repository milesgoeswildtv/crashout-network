import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const project = 'crashout-fm';
const build = await mkdtemp(join(tmpdir(), 'crashout-fm-'));
const wrangler = ['--yes', '--package', 'wrangler@4.158.0', '--', 'wrangler'];
for (const key of ['DROPBOX_ACCESS_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN']) {
  if (!process.env[key]) throw Error(`Set ${key} before publishing.`);
}
function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', code => code === 0 ? resolve() : reject(Error(`${command} failed (${code}). Import output is in ${build}`)));
  });
}
const deploy = (folder, branch) => run('npx', [...wrangler, 'pages', 'deploy', join(build, folder),
  '--project-name', project, '--branch', branch, '--commit-dirty=true']);
async function verify(origin, mode) {
  for (let attempt = 0; ; attempt++) {
    try {
      await run(process.execPath, [join(here, 'verify-fm.mjs'), build, origin, mode]);
      return;
    } catch (error) {
      if (attempt === 3) throw error;
      console.log('Waiting for the Pages deployment to reach the public hostname…');
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }
}

await run(process.execPath, [join(here, 'import-fm.mjs'), build]);
await deploy('media-check', 'media-check');
await verify('https://media-check.crashout-fm.pages.dev', 'media');
await deploy('release', 'main');
await verify('https://crashout-fm.pages.dev', 'release');
