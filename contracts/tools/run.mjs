import { spawnSync } from 'node:child_process';
import { strict as assert } from 'node:assert';

const mode = process.argv[2];
assert.ok(['generate', 'check'].includes(mode));
const windows = process.platform === 'win32';
const args = ['contractTest', '--console=plain', '-PcontractMode=' + mode];
const result = spawnSync(windows ? 'cmd.exe' : './gradlew',
  windows ? ['/d', '/c', 'gradlew.bat', ...args] : args,
  { cwd: new URL('../../backend/', import.meta.url), stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
