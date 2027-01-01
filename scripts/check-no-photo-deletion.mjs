import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// M0-E blocks deletion: no app or native source may reference a photo-library change or delete API.
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// Everything except generated, vendored and tooling folders, so a new folder (app/, components/) is covered by default.
// ios/ and android/ are skipped only at the root (CNG output); modules keep their own ios/ sources.
// mac/ is the separate Mac town app: no photo-library access, and its renderer's Map/Set .delete() would false-match.
const SKIP_ROOT = new Set(['ios', 'android', 'build', 'web-build', 'mac']);
const SELF = fileURLToPath(import.meta.url);
const SOURCE = /\.(tsx?|jsx?|mjs|cjs|swift|mm?|h|c|cc|cpp|hpp|hh)$/;
const FORBIDDEN =
  /PHAssetChangeRequest|performChanges|deleteAssets|deleteAssetsAsync|expo-media-library|\.delete\(/;

function files(path) {
  if (statSync(path).isDirectory()) {
    return readdirSync(path)
      .filter((name) => !name.startsWith('.') && name !== 'node_modules' && name !== 'dist' && !(path === root && SKIP_ROOT.has(name)))
      .flatMap((name) => files(join(path, name)));
  }
  return SOURCE.test(path) && path !== SELF ? [path] : [];
}

const scanned = files(root);
if (scanned.length < 5) {
  console.error(`expected the app sources, found ${scanned.length} files`);
  process.exit(1);
}
const offenders = scanned.filter((f) =>
  FORBIDDEN.test(readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, '')),
);
if (offenders.length) {
  console.error(`photo deletion call sites:\n${offenders.join('\n')}`);
  process.exit(1);
}
console.log(`no photo deletion call sites in ${scanned.length} files`);
