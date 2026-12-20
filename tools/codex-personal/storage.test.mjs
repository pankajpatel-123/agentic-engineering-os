import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {dataRoot} from './storage.mjs';

test('new installs use AEOS and existing profiles keep their original directory', (t) => {
  const base = mkdtempSync(join(tmpdir(), 'aeos-root-'));
  t.after(() => rmSync(base, {recursive: true, force: true}));
  assert.equal(dataRoot(base), join(base, 'AEOS'));
  const existing = join(base, 'ArkPersonal');
  mkdirSync(join(existing, 'accounts'), {recursive: true});
  assert.equal(dataRoot(base), existing);
});
