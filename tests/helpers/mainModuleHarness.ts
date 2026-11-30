import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

/** Imported by modules that a test may bundle without calling (menus); left undefined unless a test provides them. */
const OPTIONAL_EXPORTS = { electron: ['nativeImage'], store: ['getCompanionState'] };

/** Execute real main-process modules with deterministic Electron, storage and clock boundaries. */
export async function loadMainModule<T>(entry: string, dependencies: {
  electron: Record<string, unknown>;
  store: Record<string, unknown>;
  globals?: Record<string, unknown>;
}): Promise<T> {
  const bundled = await build({
    entryPoints: [fileURLToPath(new URL(`../../${entry}`, import.meta.url))],
    bundle: true, write: false, platform: 'node', format: 'cjs', target: 'node24',
    plugins: [{
      name: 'test-boundaries',
      setup(builder) {
        builder.onResolve({ filter: /^electron$|\/store\.js$/ }, ({ path }) => ({ path: path === 'electron' ? 'electron' : 'store', namespace: 'test-boundary' }));
        builder.onLoad({ filter: /.*/, namespace: 'test-boundary' }, ({ path }) => ({
          contents: [...new Set([...Object.keys(dependencies[path as 'electron' | 'store']), ...OPTIONAL_EXPORTS[path as 'electron' | 'store']])]
            .map((key) => `export const ${key} = globalThis.testDependencies.${path}.${key};`).join('\n')
        }));
      }
    }]
  });
  const module = { exports: {} };
  runInNewContext(bundled.outputFiles[0].text, { module, exports: module.exports, require: createRequire(import.meta.url),
    testDependencies: dependencies, console, setTimeout, clearTimeout, ...dependencies.globals });
  return module.exports as T;
}
