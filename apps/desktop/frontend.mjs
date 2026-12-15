import { spawn } from 'node:child_process';
import { copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktop = path.dirname(fileURLToPath(import.meta.url));
const studio = path.resolve(desktop, '../../test blum');
const output = path.join(desktop, 'dist');
const dev = process.argv[2] === 'dev';
const args = dev
  ? ['--host', 'localhost', '--port', '5183', '--strictPort']
  : ['build', '--outDir', output, '--emptyOutDir'];
const vite = spawn(process.execPath, [path.join(studio, 'node_modules/vite/bin/vite.js'), ...args], {
  cwd: studio,
  stdio: 'inherit',
  env: { ...process.env, KARDO_DESKTOP: '1', VITE_BASE_PATH: '/' },
});
const code = await new Promise((resolve, reject) => {
  vite.once('error', reject);
  vite.once('exit', resolve);
});
if (code !== 0) process.exit(code ?? 1);
if (!dev) {
  for (const page of ['setup.html', 'workspace.html']) {
    await copyFile(path.join(desktop, 'shell', page), path.join(output, page));
  }
}
