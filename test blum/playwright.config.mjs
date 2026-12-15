import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

export const STANDALONE_PORT = 5173;
export const WEB_PORT = 3001;
export const API_PORT = 3000;

export const STANDALONE_URL = `http://127.0.0.1:${STANDALONE_PORT}`;
export const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;
export const API_URL = `http://127.0.0.1:${API_PORT}`;

export function isPortFree(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', () => resolve(false));
    srv.listen({ port, host }, () => {
      srv.close(() => resolve(true));
    });
  });
}

export async function pickAvailablePort(preferredPort, host = '127.0.0.1') {
  if (await isPortFree(preferredPort, host)) return preferredPort;
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen({ port: 0, host }, () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : preferredPort;
      srv.close(() => resolve(port));
    });
  });
}

export const BROWSER_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

export function resolveBrowserExecutable() {
  for (const candidate of BROWSER_CANDIDATES) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function loadPlaywright() {
  const candidates = [
    'playwright',
    'playwright-core',
    path.join(
      process.env.LOCALAPPDATA || 'C:\\Users\\K\\AppData\\Local',
      'npm-cache',
      '_npx',
      'e41f203b7505f1fb',
      'node_modules',
      'playwright',
    ),
  ];

  for (const target of candidates) {
    try {
      return require(target);
    } catch {
      // try next candidate
    }
  }

  throw new Error(
    'Playwright package not found in node_modules or npx cache. Install playwright-core or run npx playwright once.',
  );
}

export default {
  testDir: path.join(__dirname, 'e2e'),
  timeout: 60_000,
  use: {
    baseURL: STANDALONE_URL,
    headless: true,
    executablePath: resolveBrowserExecutable() || undefined,
    viewport: { width: 1280, height: 800 },
    launchOptions: {
      args: [
        '--no-sandbox',
        '--disable-gpu-sandbox',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
      ],
    },
  },
  projects: [
    {
      name: 'chromium-system-chrome',
      use: {
        executablePath: resolveBrowserExecutable() || undefined,
      },
    },
  ],
};
