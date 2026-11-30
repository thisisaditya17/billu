/**
 * Builds "Install Billu.app" and zips it as Install-Billu.zip, a small double-clickable installer that
 * downloads the newest release and replaces any older Billu. Every release attaches it, so
 * https://github.com/thisisaditya17/billu/releases/latest/download/Install-Billu.zip always works.
 * Run on its own with: node --import tsx scripts/installer/buildInstaller.ts
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const INSTALLER_ZIP = 'Install-Billu.zip';

export function buildInstaller(root: string, outDir: string): string {
  const app = path.join(outDir, 'Install Billu.app');
  const zip = path.join(outDir, INSTALLER_ZIP);
  const sh = (command: string, args: string[]) => execFileSync(command, args, { stdio: 'inherit' });
  rmSync(app, { recursive: true, force: true });
  rmSync(zip, { force: true });
  sh('/usr/bin/osacompile', ['-o', app, path.join(root, 'scripts/installer/Install Billu.applescript')]);
  const resources = path.join(app, 'Contents/Resources');
  copyFileSync(path.join(root, 'scripts/Install Billu.command'), path.join(resources, 'install.sh'));
  // The applet keeps its stock icon file name; give it Billu's app icon instead.
  copyFileSync(path.join(root, 'build/icon.icns'), path.join(resources, 'applet.icns'));
  rmSync(path.join(resources, 'Assets.car'), { force: true });
  const plist = path.join(app, 'Contents/Info.plist');
  sh('/usr/bin/plutil', ['-remove', 'CFBundleIconName', plist]);
  sh('/usr/bin/plutil', ['-insert', 'CFBundleIdentifier', '-string', 'com.billu.installer', plist]);
  sh('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', app]);
  sh('/usr/bin/ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', app, zip]);
  return zip;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const root = process.cwd();
  console.log(`Built ${buildInstaller(root, path.join(root, 'release'))}`);
}
