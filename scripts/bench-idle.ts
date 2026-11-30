/** Prepare: node --import tsx scripts/bench-idle.ts prepare
 * Run after other Billu/Electron QA has stopped: node --import tsx scripts/bench-idle.ts run /absolute/manifest.json
 * Uses temporary source snapshots, profiles, production bundles, and one Electron app at a time.
 */
import { build } from 'esbuild';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { cp, mkdir, mkdtemp, readFile, readdir, symlink, writeFile } from 'node:fs/promises';
import { cpus, platform, release, tmpdir, totalmem } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = process.cwd();
const require = createRequire(import.meta.url);
type Manifest = { temporary: string; baselineSha: string; workingSourceHash: string; preparedAt: string;
  hardware: { model: string; cpu: string; logicalCpus: number; memoryBytes: number; os: string };
  snapshots: Array<{ label: string; directory: string }> };
const files = ['src', 'package.json', 'package-lock.json', 'tsconfig.json', 'tsconfig.main.json', 'tsconfig.renderer.json', 'vite.config.ts', 'index.html'];
const command = (name: string, args: string[], cwd = root) => execFileSync(name, args, { cwd, encoding: 'utf8' }).trim();

async function hashSources(directory: string): Promise<string> {
  const hash = createHash('sha256');
  async function walk(relative: string) {
    for (const entry of (await readdir(path.join(directory, relative), { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const item = path.join(relative, entry.name);
      if (entry.isDirectory()) await walk(item);
      else { hash.update(item); hash.update(await readFile(path.join(directory, item))); }
    }
  }
  await walk('src');
  return hash.digest('hex');
}

async function prepare() {
  const temporary = await mkdtemp(path.join(tmpdir(), 'billu-idle-benchmark-'));
  const baselineSha = command('git', ['rev-parse', 'HEAD']);
  const snapshots = [{ label: 'baseline', directory: path.join(temporary, 'baseline') }, { label: 'working', directory: path.join(temporary, 'working') }];
  for (const snapshot of snapshots) {
    await mkdir(snapshot.directory);
    if (snapshot.label === 'baseline') {
      const archive = execFileSync('git', ['archive', '--format=tar', baselineSha, ...files], { cwd: root });
      execFileSync('tar', ['-xf', '-', '-C', snapshot.directory], { input: archive });
    } else {
      for (const file of files) await cp(path.join(root, file), path.join(snapshot.directory, file), { recursive: true });
    }
    await symlink(path.join(root, 'node_modules'), path.join(snapshot.directory, 'node_modules'), 'dir');
    await symlink(path.join(root, 'assets'), path.join(snapshot.directory, 'assets'), 'dir');
    console.log(`Preparing ${snapshot.label} production bundle`);
    execFileSync(process.execPath, [path.join(root, 'node_modules/typescript/bin/tsc'), '-p', 'tsconfig.main.json'], { cwd: snapshot.directory, stdio: 'inherit' });
    execFileSync(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'build'], { cwd: snapshot.directory, stdio: 'inherit' });
  }
  await build({ entryPoints: [path.join(root, 'scripts/bench-electron.ts')], outfile: path.join(temporary, 'harness.cjs'), bundle: true,
    platform: 'node', format: 'cjs', external: ['electron'] });
  const manifest: Manifest = { temporary, baselineSha, workingSourceHash: await hashSources(snapshots[1].directory), preparedAt: new Date().toISOString(),
    hardware: { model: platform() === 'darwin' ? command('sysctl', ['-n', 'hw.model']) : platform(), cpu: cpus()[0]?.model ?? 'unknown',
      logicalCpus: cpus().length, memoryBytes: totalmem(), os: platform() === 'darwin' ? command('sw_vers', ['-productVersion']) : release() }, snapshots };
  const manifestPath = path.join(temporary, 'manifest.json');
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
  console.log(`READY ${manifestPath}\nNo Electron benchmark has been launched. Run only after other desktop QA exits.`);
}

async function run(manifestPath: string) {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as Manifest;
  const outputs = [];
  for (const snapshot of manifest.snapshots) {
    const serving = path.join(snapshot.directory, 'dist/renderer');
    const server = createServer(async (request, response) => {
      const pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
      const filename = pathname === '/' ? 'index.html' : pathname.slice(1);
      const target = path.resolve(serving, filename);
      if (!target.startsWith(`${serving}${path.sep}`)) { response.writeHead(400).end(); return; }
      try {
        const data = await readFile(target);
        const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
        response.setHeader('Content-Type', types[path.extname(target)] ?? 'application/octet-stream');
        response.end(data);
      } catch { response.writeHead(404).end(); }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Could not start benchmark server');
    const output = path.join(manifest.temporary, `${snapshot.label}-results.json`);
    const electronPath: string = require('electron');
    const child = spawn(electronPath, [path.join(manifest.temporary, 'harness.cjs')], { cwd: snapshot.directory, stdio: 'inherit',
      env: { ...process.env, BILLU_BENCH_SNAPSHOT: snapshot.directory, BILLU_BENCH_PROFILE: path.join(manifest.temporary, `${snapshot.label}-profile`),
        BILLU_BENCH_OUTPUT: output, BILLU_BENCH_LABEL: snapshot.label, VITE_DEV_SERVER_URL: `http://127.0.0.1:${address.port}` } });
    const code = await new Promise<number>((resolve, reject) => { child.once('error', reject); child.once('exit', (exitCode) => resolve(exitCode ?? 1)); });
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (code !== 0) throw new Error(`${snapshot.label} benchmark failed with code ${code}`);
    outputs.push(JSON.parse(await readFile(output, 'utf8')));
  }
  const result = path.join(manifest.temporary, 'comparison.json');
  await writeFile(result, JSON.stringify({ ...manifest, measuredAt: new Date().toISOString(),
    method: 'Same Mac; serial production-build Electron runs; isolated profiles; 5s warmup and 10 one-second samples per visible-idle/hidden phase. CPU is sum of Electron app.getAppMetrics process-tree percentages. MutationObserver counts sprite style writes. Short run, uninstrumented system background load, no confidence interval.', outputs }, null, 2));
  console.log(`RESULT ${result}`);
}

if (process.argv[2] === 'prepare') await prepare();
else if (process.argv[2] === 'run' && process.argv[3]) await run(path.resolve(process.argv[3]));
else throw new Error('Usage: bench-idle.ts prepare | run /absolute/manifest.json');
