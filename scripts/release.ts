/**
 * Builds a release that installed copies of Billu pick up automatically.
 *
 *   npm run release -- 0.1.3 "Boops for your partner"            build only, print the publish command
 *   npm run release -- 0.1.3 "Boops for your partner" --publish  also create the GitHub release
 *   Optional: --notes "Longer description shown on GitHub"
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, statSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { buildInstaller } from './installer/buildInstaller';
import { compareVersions, isUpdateManifest, isVersion, UPDATE_MANIFEST_NAME, UPDATE_REPOSITORY, type UpdateManifest } from '../src/shared/updateTypes';

const root = process.cwd();
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : undefined; };
const positional = args.filter((value, index) => !value.startsWith('--') && !(index > 0 && args[index - 1] === '--notes'));
const [version, headline = ''] = positional;
const notes = option('--notes') ?? headline;
const current = (JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string }).version;

if (!isVersion(version) || compareVersions(version, current) <= 0) {
  console.error(`Usage: npm run release -- <version newer than ${current}> "<what's new>" [--notes "..."] [--publish]`);
  process.exit(1);
}
if (headline.length > 80) { console.error('Keep the headline under 80 characters; it appears in Billu\'s speech bubble.'); process.exit(1); }

const sh = (command: string, commandArgs: string[]) => execFileSync(command, commandArgs, { cwd: root, stdio: 'inherit' });
const out = (file: string) => path.join(root, 'release', file);

console.log(`\n✨ Building Billu ${version}${headline ? ` — ${headline}` : ''}\n`);
sh('npm', ['version', version, '--no-git-tag-version']);
sh('npm', ['run', 'dist']);

const manifest: UpdateManifest = { version, headline, notes, assets: {} };
const files: string[] = [];
for (const [arch, directory] of [['arm64', 'mac-arm64'], ['x64', 'mac']] as const) {
  const file = `Billu-${version}-${arch}-mac.zip`;
  rmSync(out(file), { force: true });
  // ditto keeps the bundle's symlinks and signature intact, unlike a generic zip tool.
  sh('/usr/bin/ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', out(`${directory}/Billu.app`), out(file)]);
  const bytes = readFileSync(out(file));
  manifest.assets[arch] = { file, sha256: createHash('sha256').update(bytes).digest('hex'), size: statSync(out(file)).size };
  files.push(out(file), out(`Billu-${version}-${arch}.dmg`));
}
if (!isUpdateManifest(manifest)) throw new Error('Generated update manifest is invalid');
writeFileSync(out(UPDATE_MANIFEST_NAME), `${JSON.stringify(manifest, null, 2)}\n`);
files.push(out(UPDATE_MANIFEST_NAME));
// A double-click installer that always fetches the newest release and replaces an older Billu.
files.push(buildInstaller(root, out('')));

const publish = ['release', 'create', `v${version}`, ...files, '--repo', UPDATE_REPOSITORY,
  '--title', `Billu ${version}${headline ? ` — ${headline}` : ''}`, '--notes', notes || `Billu ${version}`];
if (flag('--publish')) {
  sh('gh', publish);
  console.log(`\n🎉 Published. Installed copies of Billu will pick up ${version} within a few hours, or right away from “Check for Updates…”.`);
} else {
  console.log(`\nBuilt ${files.length} files in release/. Commit and push, then publish with:\n`);
  console.log(`gh ${publish.map((part) => (/[\s"'—]/.test(part) ? JSON.stringify(part) : part)).join(' ')}\n`);
}
