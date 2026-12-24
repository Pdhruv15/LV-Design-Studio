// Writes docs/samples/*.lvds (src/model/villaSamples.ts) and docs/samples/mv-networks/*.lvds (src/model/mvSamples.ts) again.
// Run: npm run samples   (it runs the sample tests with WRITE_SAMPLES=1; same on macOS, Linux and Windows)
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vitest = join(root, 'node_modules', 'vitest', 'vitest.mjs');
const r = spawnSync(process.execPath, [vitest, 'run', 'src/model/villaSamples.test.ts', 'src/model/mvSamples.test.ts', '--reporter=dot'], { cwd: root, stdio: 'inherit', env: { ...process.env, WRITE_SAMPLES: '1' } });
process.exit(r.status ?? 1);
