import {existsSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';

export function dataRoot(base = process.env.LOCALAPPDATA || homedir()) {
  const legacy = join(base, 'ArkPersonal');
  return existsSync(legacy) ? legacy : join(base, 'AEOS');
}
