import {dataRoot} from './storage.mjs';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {inspect, profileEnv, dedicatedProfile} from './codex.mjs';

export class AccountError extends Error {}
export function registry(
  root = join(dataRoot(), 'accounts'),
) {
  mkdirSync(root, {recursive: true, mode: 0o700});
  const path = join(root, 'profiles.json');
  function save(state) {
    const temp = join(root, randomUUID() + '.tmp');
    writeFileSync(temp, JSON.stringify(state, null, 2), {flag: 'wx', mode: 0o600});
    renameSync(temp, path);
    return state;
  }
  function read() {
    if (existsSync(path)) return JSON.parse(readFileSync(path, 'utf8'));
    const profiles = [{slot: 1, name: 'Account 1'}];
    let next = 2;
    for (const dir of readdirSync(root).sort((a, b) =>
      a.localeCompare(b, 'en', {numeric: true}),
    )) {
      if (!/^plus-[1-9]\d*$/.test(dir)) continue;
      const slot = Number(dir.slice(5));
      if (slot <= 1 || !Number.isSafeInteger(slot)) continue;
      next = Math.max(next, slot + 1);
      if (existsSync(join(root, dir, 'auth.json')))
        profiles.push({slot, name: 'Account ' + slot});
    }
    return save({profiles, next, preferred: null});
  }
  function change({action, slot, name, identity}) {
    const state = read();
    let profile = state.profiles.find((p) => p.slot === slot);
    if (action === 'add' || action === 'restore') {
      if (action === 'restore' && state.profiles.some((p) => p.slot === 1))
        throw new AccountError('Account 1 already listed');
      if (action === 'add') while (existsSync(join(root, 'plus-' + state.next))) state.next++;
      slot = action === 'restore' ? 1 : state.next++;
      profile = {slot, name: 'Account ' + slot};
      state.profiles.push(profile);
    } else if (!profile) throw new AccountError('Unknown account');
    else if (action === 'rename') {
      if (
        typeof name !== 'string' ||
        !name.trim() ||
        name.length > 48 ||
        Array.from(name).some(c=>c.charCodeAt(0)<32)
      )
        throw new AccountError('Use a name of 1 to 48 characters');
      profile.name = name.trim();
    } else if (action === 'default') {
      if (!/^[a-f0-9]{64}$/.test(identity)) throw new AccountError('Check the account first');
      state.preferred = {slot, identity};
    } else if (action === 'clear') state.preferred = null;
    else if (action === 'remove') {
      state.profiles = state.profiles.filter((p) => p.slot !== slot);
      if (state.preferred?.slot === slot) state.preferred = null;
      if (state.lastUsed?.slot === slot) state.lastUsed = null;
    } else throw new AccountError('Unsupported action');
    save(state);
    return profile;
  }
  function record({slot, identity}) {
    const state = read();
    if (!state.profiles.some((p) => p.slot === slot) || !/^[a-f0-9]{64}$/.test(identity))
      throw new AccountError('Invalid workflow account');
    state.lastUsed = {slot, identity};
    save(state);
  }
  return {read, change, record, dedicated: (slot) => dedicatedProfile(slot, root)};
}

function launch(slot, action) {
  return spawn(
    (process.env.AEOS_CODEX || process.env.ARK_CODEX) || 'codex',
    action === 'login' ? ['login', '-c', 'forced_login_method="chatgpt"'] : ['logout'],
    {
      env: profileEnv(slot),
      cwd: tmpdir(),
      windowsHide: true,
      stdio: 'ignore',
      timeout: action === 'login' ? 180000 : 15000,
    },
  );
}
export function manager(db, read = inspect, run = launch) {
  let pending,
    refreshing,
    changing = false;
  const notices = new Map(),
    emails = new Map();
  function matches(term) {
    const query = String(term).trim().toLowerCase();
    return Array.from(emails)
      .filter(([, email]) => email.includes(query))
      .map(([slot]) => slot);
  }
  function ensure(slot) {
    const profile = db.read().profiles.find((p) => p.slot === slot);
    if (!profile) throw new AccountError('Unknown account');
    return profile;
  }
  async function list() {
    if (refreshing) return refreshing;
    const {profiles, preferred, lastUsed} = db.read();
    const results = [];
    let index = 0;
    async function worker() {
      while (index < profiles.length) {
        const i = index++,
          profile = profiles[i],
          slot = profile.slot;
        let value;
        try {
          value = pending?.slot === slot ? {status: 'Signing in'} : await read(slot);
        } catch {
          value = {status: 'Unavailable'};
        }
        if (value.searchEmail) emails.set(slot, value.searchEmail);
        else emails.delete(slot);
        results[i] = {
          ...profile,
          dedicated: db.dedicated(slot),
          ...value,
          lastUsed: lastUsed?.slot === slot && lastUsed.identity === value.identity,
          preferred: preferred?.slot === slot && preferred.identity === value.identity,
          notice: notices.get(slot),
        };
      }
    }
    refreshing = Promise.all([worker(), worker()])
      .then(() => choices(results, lastUsed || preferred))
      .finally(() => {
        refreshing = null;
      });
    return refreshing;
  }
  function login(slot) {
    ensure(slot);
    if (pending) throw new AccountError('Finish or cancel the current sign-in first');
    const child = run(slot, 'login');
    pending = {slot, child};
    notices.delete(slot);
    child.once('error', () => {});
    child.once('close', (code) => {
      if (pending?.child !== child) return;
      pending = null;
      if (code !== 0) notices.set(slot, 'Sign-in did not complete. Try again.');
    });
  }
  async function change(body, inUse = () => false) {
    const {action, slot} = body;
    if (action === 'cancel') {
      if (!pending || pending.slot !== slot) throw new AccountError('No matching sign-in');
      if (!pending.child.kill()) throw new AccountError('Sign-in is already finishing');
      pending = null;
      notices.set(slot, 'Sign-in cancelled.');
      return;
    }
    if (changing) throw new AccountError('Wait for the current update');
    changing = true;
    try {
      if (action === 'login') return login(slot);
      if (action === 'add') {
        if (pending) throw new AccountError('Finish or cancel the current sign-in first');
        const p = db.change(body);
        login(p.slot);
        return p;
      }
      if (action === 'remove') {
        ensure(slot);
        if (body.confirmed !== true || pending?.slot === slot || inUse(slot))
          throw new AccountError(
            'Confirm removal and close any linked open reviews or pending login first',
          );
        if (db.dedicated(slot)) {
          const child = run(slot, 'logout');
          const ok = await new Promise((resolve) => {
            child.once('error', () => resolve(false));
            child.once('close', (code) => resolve(code === 0));
          });
          if (!ok) throw new AccountError('Could not sign out. Account retained.');
        }
        notices.delete(slot);
        emails.delete(slot);
      }
      if (action === 'default') {
        ensure(slot);
        const p = await read(slot);
        if (!['Ready', 'Waiting'].includes(p.status) || p.identity !== body.identity)
          throw new AccountError('Refresh usage before selecting a default');
      }
      return db.change(body);
    } finally {
      changing = false;
    }
  }
  async function select(slot, identity, allowWaiting = false) {
    const profile = ensure(slot);
    if (changing || pending?.slot === slot) throw new AccountError('Busy account');
    const selected = await selectProfile(slot, identity, read, allowWaiting);
    return {...selected, name: profile.name};
  }
  function defaultProfile() {
    const {lastUsed, preferred} = db.read();
    return lastUsed || preferred || {slot: 1};
  }
  return {
    list,
    change,
    select,
    matches,
    defaultProfile,
    record: db.record,
    busy: () => changing,
    pending: () => pending?.slot ?? null,
  };
}
export async function selectProfile(slot, identity, read = inspect, allowWaiting = false) {
  if (!Number.isSafeInteger(slot) || slot < 1) throw new AccountError('Invalid slot');
  const value = await read(slot);
  if (
    (value.status !== 'Ready' && !(allowWaiting && value.status === 'Waiting')) ||
    !value.identity ||
    (identity !== undefined && value.identity !== identity)
  )
    throw new AccountError('Account unavailable or changed');
  return {slot, identity: value.identity, label: value.label};
}
export function choices(profiles, preferred) {
  const owners = new Map();
  for (const p of profiles) {
    if (!p.identity || !['Ready', 'Waiting'].includes(p.status)) continue;
    const current = owners.get(p.identity);
    if (
      !current ||
      (current.status !== 'Ready' && p.status === 'Ready') ||
      (current.status === p.status &&
        preferred?.slot === p.slot &&
        preferred.identity === p.identity)
    )
      owners.set(p.identity, p);
  }
  profiles = profiles.map((p) => {
    const owner = owners.get(p.identity);
    if (!owner || owner === p) return p;
    return {
      ...p,
      status: 'Duplicate',
      duplicateOf: owner.slot,
      notice:
        'Same login as ' +
        owner.name +
        '. Reconnect with a different ChatGPT account. Usage is shared.',
    };
  });
  const ready = profiles.filter((p) => p.status === 'Ready');
  const selected = preferred
    ? ready.find((p) => p.slot === preferred.slot && p.identity === preferred.identity)
    : ready.find((p) => p.slot === 1);
  const peak = (p) =>
    Math.max(...(p.windows?.length ? p.windows.map((w) => w.usedPercent) : [100]));
  const first = ready.sort((a, b) => peak(a) - peak(b) || a.slot - b.slot)[0];
  return profiles.map((p) => ({
    ...p,
    selected: p === selected,
    suggested: !selected && p === first,
  }));
}
