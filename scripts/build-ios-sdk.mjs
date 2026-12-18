// Copy the native iOS SDK's Swift sources into ios/MapstrixSDK, compiled as part of this package's pod.
// The SDK's modules (MapstrixCommon, MapstrixDirections, …) become one module here, so their
// cross-module imports are removed.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
// The iOS SDK: $MAPSTRIX_IOS_SDK_DIR, else sdk/ios in the Mapstrix monorepo, else a sibling clone of mapstrix-ios.
const sdkDir = process.env.MAPSTRIX_IOS_SDK_DIR ?? [join(root, '..', 'ios'), join(root, '..', 'mapstrix-ios')].find((d) => existsSync(join(d, 'Package.swift')));
if (!sdkDir) throw new Error('iOS SDK not found: clone https://github.com/mapstrix/mapstrix-ios next to this repo or set MAPSTRIX_IOS_SDK_DIR');
const sources = join(sdkDir, 'Sources');
const out = join(root, 'ios', 'MapstrixSDK');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

let count = 0;
for (const target of readdirSync(sources)) {
  const dir = join(sources, target);
  if (!statSync(dir).isDirectory()) continue;
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.swift'))) {
    if (file === 'Exports.swift') continue; // only re-exports between SDK modules
    const src = readFileSync(join(dir, file), 'utf8')
      .split('\n')
      .filter((line) => !/^\s*(@_exported\s+)?import\s+Mapstrix/.test(line))
      .join('\n');
    const header = `// Generated from sdk/ios/Sources/${target}/${file} by scripts/build-ios-sdk.mjs. Do not edit.\nimport CoreLocation\nimport Foundation\n`;
    writeFileSync(join(out, `${target}+${basename(file)}`), header + src);
    count++;
  }
}
console.log(`Copied ${count} iOS SDK files to ${out}`);
