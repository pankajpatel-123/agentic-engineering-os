import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {registry, manager, choices} from './accounts.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'aeos-test-accounts-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  for (const slot of [2, 3, 4, 5]) {
    const dir = join(root, 'plus-' + slot);
    mkdirSync(dir);
    if (slot !== 5) writeFileSync(join(dir, 'auth.json'), 'fixture-' + slot);
  }
  const children = [];
  function launch(slot, action) {
    const child = new EventEmitter();
    child.kill = () => {
      child.killed = true;
      return true;
    };
    children.push({slot, action, child});
    if (action === 'logout') queueMicrotask(() => child.emit('close', 0));
    return child;
  }
  const read = async (slot) => ({
    slot,
    label: 'a…@example.com',
    identity: String(slot).padStart(64, '0'),
    status: 'Ready',
    searchEmail: 'user' + slot + '@example.com',
  });
  const db = registry(root);
  return {root, db, read, children, api: manager(db, read, launch)};
}
test('imports existing profiles without writing credentials, persists names and pinned default', async (t) => {
  const {db, api, read, root} = fixture(t);
  assert.deepEqual(
    db.read().profiles.map((p) => p.slot),
    [1, 2, 3, 4],
  );
  await api.change({action: 'rename', slot: 4, name: ' Work '});
  const identity = (await read(4)).identity;
  await api.change({action: 'default', slot: 4, identity});
  assert.deepEqual(manager(registry(root), read).defaultProfile(), {slot: 4, identity});
  assert.equal((await api.select(4, identity)).name, 'Work');
  await assert.rejects(api.select(4, 'mismatch'));
  assert.equal(readFileSync(join(root, 'plus-4', 'auth.json'), 'utf8'), 'fixture-4');
  assert.ok(!readFileSync(join(root, 'profiles.json'), 'utf8').includes('@'));
  await api.change({action: 'clear', slot: 4});
  assert.equal(api.defaultProfile().slot, 1);
});
test('add beyond five, cancel, reconnect, protect linked reviews and remove a disposable login', async (t) => {
  const {api, children} = fixture(t);
  const {slot} = await api.change({action: 'add'});
  assert.ok(slot > 5);
  assert.equal(api.pending(), slot);
  await assert.rejects(api.change({action: 'cancel', slot: 2}));
  await assert.rejects(api.change({action: 'add'}));
  await api.change({action: 'cancel', slot});
  assert.ok(children[0].child.killed);
  await api.change({action: 'login', slot});
  children[0].child.emit('close', 1);
  assert.equal(api.pending(), slot);
  children[1].child.emit('close', 0);
  const removal = {action: 'remove', slot, confirmed: true};
  await assert.rejects(api.change(removal, () => true));
  await assert.rejects(api.change({...removal, confirmed: false}));
  await api.change(removal);
  assert.equal(children.at(-1).action, 'logout');
  await assert.rejects(api.select(slot));
  assert.ok((await api.change({action: 'add'})).slot > slot);
});
test('main login removal only unlinks and restore keeps slot one', async (t) => {
  const {api, children} = fixture(t);
  await api.change({action: 'remove', slot: 1, confirmed: true});
  await assert.rejects(api.select(1));
  await api.change({action: 'restore'});
  assert.equal((await api.select(1)).slot, 1);
  assert.equal(children.length, 0);
});
test('coalesces refreshes and searches email without including it in the account list', async (t) => {
  const {db, read} = fixture(t);
  let active = 0,
    max = 0,
    count = 0;
  const api = manager(db, async (slot) => {
    count++;
    active++;
    max = Math.max(active, max);
    await new Promise((resolve) => setImmediate(resolve));
    active--;
    const value = await read(slot);
    Object.defineProperty(value, 'searchEmail', {enumerable: false});
    return value;
  });
  const [items] = await Promise.all([api.list(), api.list()]);
  assert.equal(count, 4);
  assert.equal(max, 2);
  assert.deepEqual(api.matches('UsEr3@'), [3]);
  assert.ok(!JSON.stringify(items).includes('user3@'));
});
test('remembers accepted workflows across restarts without changing on selection', async (t) => {
  const {db, api, read, root} = fixture(t);
  const selected = await api.select(3, (await read(3)).identity);
  assert.equal(db.read().lastUsed, undefined);
  api.record(selected);
  const restarted = manager(registry(root), read);
  assert.equal(restarted.defaultProfile().slot, 3);
  assert.deepEqual(
    (await restarted.list()).filter((p) => p.selected).map((p) => p.slot),
    [3],
  );
  await api.change({action: 'remove', slot: 3, confirmed: true});
  assert.equal(db.read().lastUsed, null);
});
test('suggests the ready account with lowest peak usage without switching identities', () => {
  const profile = (slot, a, b, status = 'Ready') => ({
    slot,
    identity: 'id' + slot,
    status,
    windows: [{usedPercent: a}, {usedPercent: b}],
  });
  const profiles = [
    profile(1, 95, 10, 'Waiting'),
    profile(2, 4, 90),
    profile(3, 30, 33),
    profile(4, 0, 0, 'Disconnected'),
  ];
  const options = choices(profiles, profiles[0]);
  assert.equal(options.find((p) => p.suggested).slot, 3);
  assert.equal(
    options.some((p) => p.selected),
    false,
  );
  assert.equal(choices(profiles, profiles[1]).find((p) => p.selected).slot, 2);
  assert.equal(
    choices(profiles, {slot: 2, identity: 'old'}).some((p) => p.selected),
    false,
  );
  assert.equal(
    choices([profiles[0]], profiles[0]).some((p) => p.suggested),
    false,
  );
});
test('dedicated slot one stays isolated and does not duplicate a preferred login', async (t) => {
  const {db, read, root, children, api} = fixture(t);
  const {dedicatedProfile} = await import('./codex.mjs');
  assert.equal(dedicatedProfile(1, root), false);
  mkdirSync(join(root, 'plus-1'));
  assert.equal(dedicatedProfile(1, root), true);
  const first = await read(1);
  const second = {...(await read(2)), identity: first.identity};
  const options = choices([first, second, await read(3)], second);
  assert.equal(options[0].status, 'Duplicate');
  assert.equal(options[0].duplicateOf, 2);
  assert.equal(options[1].selected, true);
  assert.equal(options.filter((p) => p.status === 'Ready').length, 2);
  assert.equal((await api.list())[0].dedicated, true);
  await api.change({action: 'remove', slot: 1, confirmed: true});
  assert.equal(children[0].action, 'logout');
  assert.equal(db.read().profiles[0].slot, 2);
});
