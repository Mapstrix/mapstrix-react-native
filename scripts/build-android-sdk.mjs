// Build the native Android SDK and copy it into android/maven, the Maven repo this package ships.
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
// The Android SDK: $MAPSTRIX_ANDROID_SDK_DIR, else sdk/android in the Mapstrix monorepo, else a sibling clone of mapstrix-android.
const sdk = process.env.MAPSTRIX_ANDROID_SDK_DIR ?? [join(root, '..', 'android'), join(root, '..', 'mapstrix-android')].find((d) => existsSync(join(d, 'gradlew')));
if (!sdk) throw new Error('Android SDK not found: clone https://github.com/mapstrix/mapstrix-android next to this repo or set MAPSTRIX_ANDROID_SDK_DIR');
const repo = join(root, 'android', 'maven');
rmSync(repo, { recursive: true, force: true });
execFileSync(join(sdk, 'gradlew'), ['publishAllPublicationsToMapstrixRepository', `-PmapstrixRepo=${repo}`, '--console=plain', '-q'], {
  cwd: sdk,
  stdio: 'inherit',
});
console.log(`Android SDK published to ${repo}`);
