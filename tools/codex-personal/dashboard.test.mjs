import {selectProfile} from './accounts.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {usage, accountKey, verifyProfile, profileEnv, checkAllowance} from './codex.mjs';
import {allowed, checkDispatch, isPersonal} from './dashboard.mjs';

const account = {type: 'chatgpt', planType: 'plus'};
const window = {usedPercent: 30, resetsAt: Math.floor(Date.now() / 1000) + 600};
const credits = {hasCredits: false, unlimited: false, balance: '0'};
const limits = {planType: 'plus', credits, primary: window, secondary: window};
const query = {
  name: 'chat-query-123',
  input: 'Ticket',
  target: {type: 'agent', name: 'ticket-analyst-codex'},
};

test('only confirmed Plus subscription capacity passes', () => {
  checkAllowance(account, limits);
  for (const other of [
    null,
    {type: 'apiKey', planType: 'plus'},
    {type: 'chatgpt', planType: 'enterprise'},
  ])
    assert.throws(() => checkAllowance(other, limits));
  for (const change of [
    {credits: null},
    {credits: {...credits, balance: '1'}},
    {credits: {...credits, hasCredits: true}},
    {primary: undefined},
    {secondary: {...window, usedPercent: 95}},
    {primary: {...window, resetsAt: 0}},
  ])
    assert.throws(() => checkAllowance(account, {...limits, ...change}));
});

test('only same-origin dashboard submissions pass', () => {
  const port = process.env.AEOS_PERSONAL_PORT === '3286' ? 3286 : 3285;
  const headers = {host: '127.0.0.1:' + port, origin: 'http://127.0.0.1:' + port};
  assert.ok(allowed(headers, 'POST'));
  for (const change of [
    {host: 'example.org'},
    {origin: undefined},
    {origin: 'https://example.org'},
    {'sec-fetch-site': 'cross-site'},
  ])
    assert.equal(allowed({...headers, ...change}, 'POST'), false);
});

test('limit the relay to plain text and the designated agent', () => {
  assert.ok(isPersonal(query, 'default'));
  assert.ok(
    isPersonal({...query, target: {type: 'agent', name: 'ticket-analyst'}}, 'default'),
  );
  assert.ok(!isPersonal(query, 'other'));
  for (const change of [
    {target: {type: 'agent', name: 'other'}},
    {input: []},
    {name: '../other'},
    {name: 'a & cmd'},
    {input: 'a'.repeat(12001)},
    {overrides: [{}]},
  ])
    assert.ok(!isPersonal({...query, ...change}, 'default'));
});

test('reject requests that do not match the local submission', () => {
  checkDispatch(query, {name: query.name, input: query.input});
  assert.throws(() => checkDispatch(query, {...query, name: 'other'}));
  assert.throws(() => checkDispatch(query, {...query, input: 'other'}));
});
test('usage shows two windows without exposing login or unrelated provider data', () => {
  const acc = {...account, email: 'example@domain.com'};
  const info = usage(3, acc, {...limits, private: 'secret'});
  assert.equal(info.status, 'Ready');
  assert.equal(info.windows.length, 2);
  assert.ok(!JSON.stringify(info).includes(acc.email));
  assert.ok(!JSON.stringify(info).includes('secret'));
  assert.equal(usage(4, null).status, 'Disconnected');
  assert.throws(() => profileEnv('../other'));
  assert.throws(() => profileEnv(-1));
});
test('account selection never falls back or follows a changed login', async () => {
  const acc = {...account, email: 'original@domain.com'};
  const key = accountKey(acc);
  const read = async (slot) => usage(slot, acc, limits);
  const selected = await selectProfile(4, key, read);
  assert.equal(selected.slot, 4);
  verifyProfile(selected, acc);
  assert.throws(() => verifyProfile(selected, {...acc, email: 'other@domain.com'}));
  await assert.rejects(selectProfile(4, 'wrong', read));
  await assert.rejects(selectProfile(0, key, read));
  await assert.rejects(selectProfile(4, key, async () => ({status: 'Disconnected'})));
});
test('limited account can only be linked to existing work and cannot start new work', async () => {
  const acc = {...account, email: 'old@domain.com'};
  const read = async (slot) =>
    usage(slot, acc, {...limits, primary: {...window, usedPercent: 95}});
  await assert.rejects(selectProfile(2, accountKey(acc), read));
  assert.equal((await selectProfile(2, accountKey(acc), read, true)).slot, 2);
});
