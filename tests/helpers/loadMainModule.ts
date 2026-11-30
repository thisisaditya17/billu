import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';

/** Modules that only decorate (menu icons) may import these; a stub without them leaves them undefined. */
const OPTIONAL_EXPORTS = ['nativeImage'];

/** Exercise real main-process modules with a narrow Electron stub, without launching an app. */
export async function loadMainModule<T>(filename: string, electron: Record<string, unknown>): Promise<T> {
  const key = `billu-qa-${randomUUID()}`;
  const globals = globalThis as unknown as Record<string, unknown>;
  globals[key] = electron;
  try {
    const result = await build({
      entryPoints: [filename], bundle: true, platform: 'node', format: 'cjs', write: false,
      plugins: [{
        name: 'isolated-electron', setup(builder) {
          builder.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'test' }));
          builder.onLoad({ filter: /.*/, namespace: 'test' }, () => ({
            contents: `const electron = globalThis[${JSON.stringify(key)}]; export default electron; ${
              [...new Set([...Object.keys(electron), ...OPTIONAL_EXPORTS])].map((name) => `export const ${name} = electron.${name};`).join('\n')
            }`, loader: 'js'
          }));
        }
      }]
    });
    const module = { exports: {} };
    const evaluate = new Function('require', 'module', 'exports', result.outputFiles[0].text);
    evaluate(createRequire(import.meta.url), module, module.exports);
    return module.exports as T;
  } finally {
    delete globals[key];
  }
}
