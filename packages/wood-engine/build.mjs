import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// Called both by npm workspaces and by the standalone designer.
const root = new URL('./', import.meta.url);
const require = createRequire(import.meta.url);
execFileSync(process.execPath, [
  require.resolve('typescript/bin/tsc'), '-b', 'tsconfig.json', 'tsconfig.cjs.json',
], { cwd: fileURLToPath(root), stdio: 'inherit' });

const marker = new URL('dist/esm/package.json', root);
const type = '{"type":"module"}\n';
if (!existsSync(marker) || readFileSync(marker, 'utf8') !== type) writeFileSync(marker, type);
