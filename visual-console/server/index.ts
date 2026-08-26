/**
 * VISUAL LAB — local server.
 *
 * `npm run lab` starts this. It is a LOCAL TESTING PLATFORM: it binds to
 * 127.0.0.1 only, has no auth, no cloud, no database and no deployment story,
 * by design. Everything it serves comes from this repository's own adapters,
 * the frozen PENOCH core, and files on this machine.
 */
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { createStore } from './store.js';
import { createRegistry } from './bridge/index.js';
import { handleApi } from './api.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLIENT_DIR = join(HERE, '..', 'client');
const DATA_DIR = join(HERE, '..', 'data');
const DEFAULT_PORT = 4173;

async function bundleClient(): Promise<string> {
  const result = await build({
    entryPoints: [join(CLIENT_DIR, 'main.ts')],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    platform: 'browser',
    write: false,
    sourcemap: 'inline',
    logLevel: 'silent'
  });
  return result.outputFiles[0]!.text;
}

export async function startLab(port = DEFAULT_PORT): Promise<{ url: string; close: () => Promise<void> }> {
  const store = createStore(DATA_DIR);
  const registry = createRegistry(store);
  const ctx = { registry, store, now: (): string => new Date().toISOString() };

  let bundle: string | null = null;
  let bundleError: string | null = null;

  const server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? '/', `http://localhost:${port}`);
      try {
        if (await handleApi(req, res, url, ctx)) return;

        if (url.pathname === '/app.js') {
          if (bundle === null) {
            try {
              bundle = await bundleClient();
              bundleError = null;
            } catch (err) {
              bundleError = (err as Error).message;
            }
          }
          if (bundle === null) {
            res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
            res.end(`Client bundle failed:\n${bundleError ?? 'unknown error'}`);
            return;
          }
          res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
          res.end(bundle);
          return;
        }

        if (url.pathname === '/app.css') {
          res.writeHead(200, { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'no-store' });
          res.end(readFileSync(join(CLIENT_DIR, 'styles.css'), 'utf8'));
          return;
        }

        if (url.pathname === '/' || url.pathname === '/index.html') {
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
          res.end(readFileSync(join(CLIENT_DIR, 'index.html'), 'utf8'));
          return;
        }

        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Not found');
      } catch (err) {
        res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
        res.end(`Server error: ${(err as Error).message}`);
      }
    })();
  });

  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${port}/`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve()))
  };
}

const invokedDirectly =
  process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];

if (invokedDirectly) {
  const port = Number(process.env.LAB_PORT ?? DEFAULT_PORT);
  startLab(port)
    .then(({ url }) => {
      const bar = '─'.repeat(58);
      console.log(`\n${bar}`);
      console.log('  ORSYN / PENOCH — VISUAL LAB v1  (local testing platform)');
      console.log(bar);
      console.log(`  Open:      ${url}`);
      console.log(`  Data root: ${DATA_DIR}`);
      console.log('  Stop:      Ctrl+C');
      console.log(`${bar}\n`);
    })
    .catch((err: Error) => {
      console.error(`Visual Lab failed to start: ${err.message}`);
      process.exitCode = 1;
    });
}
