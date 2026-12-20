import {test} from 'node:test';
import assert from 'node:assert/strict';
import {queryRequest, roles} from './workflow.mjs';

test('startup retries keep the query name and stop at a definitive response', async (t) => {
  const statuses = [502, 500, 503, 504, 201, 403, 409, 422];
  const request = t.mock.method(globalThis, 'fetch', async () => new Response(null, {status: statuses.shift()}));
  const options = {method: 'POST', body: JSON.stringify({name: 'fixed'}), signal: new AbortController().signal};
  for (const status of [201, 403, 409, 422]) {
    assert.equal((await queryRequest('http://localhost/', options, async () => {})).status, status);
  }
  assert.equal(request.mock.callCount(), 8);
  for (const call of request.mock.calls) assert.equal(call.arguments[1].body, options.body);
});

test('cancelling during backoff stops further attempts', async (t) => {
  const controller = new AbortController();
  const request = t.mock.method(globalThis, 'fetch', async () => new Response(null, {status: 502}));
  await assert.rejects(
    queryRequest('http://localhost/', {signal: controller.signal}, () => controller.abort()),
    {name: 'AbortError'},
  );
  assert.equal(request.mock.callCount(), 1);
});

test('QA instructions include browser validator limits', () => {
  assert.match(roles['implementation-qa'], /200 characters per selector and 2000 per value/);
});
