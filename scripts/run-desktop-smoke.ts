import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = process.cwd();
const temporary = process.env.BILLU_QA_PROFILE ?? await mkdtemp(path.join(tmpdir(), 'billu-desktop-qa-'));
const entry = path.join(temporary, 'smoke.cjs');
await build({ entryPoints: [process.argv[2] ?? 'scripts/desktop-smoke.ts'], outfile: entry, bundle: true, platform: 'node', format: 'cjs', external: ['electron'] });
const server = createServer(async (request, response) => {
  const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
  const filename = pathname === '/' ? 'index.html' : pathname.slice(1);
  if (filename.includes('..')) { response.writeHead(400).end(); return; }
  try {
    const data = await readFile(path.join(root, 'dist/renderer', filename));
    const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
    response.setHeader('Content-Type', types[path.extname(filename)] ?? 'application/octet-stream');
    response.end(data);
  } catch { response.writeHead(404).end(); }
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Could not start test server');
const require = createRequire(import.meta.url);
const electronPath: string = require('electron');
const packagedResources = process.env.BILLU_QA_PACKAGED_RESOURCES;
const child = spawn(electronPath, [entry], {
  cwd: root, stdio: 'inherit', env: { ...process.env, BILLU_QA_ROOT: root, BILLU_QA_TEMP: temporary,
    VITE_DEV_SERVER_URL: packagedResources ? undefined : `http://127.0.0.1:${address.port}` }
});
const exitCode = await new Promise<number>((resolve) => child.once('exit', (code) => resolve(code ?? 1)));
server.close();
console.log(`Isolated test data: ${temporary}`);
process.exitCode = exitCode;
