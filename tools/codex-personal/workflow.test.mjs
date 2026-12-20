import test from 'node:test';
import assert from 'node:assert/strict';
import {orchestrate, verdict, report} from './workflow.mjs';
import {isPersonal} from './dashboard.mjs';

const approve = {
  decision: 'approve',
  owner: 'none',
  summary: 'All criteria covered',
  findings: [],
};
const revise = (owner) => ({
  decision: 'revise',
  owner,
  summary: 'Gap',
  findings: ['Timeout must not trigger another charge'],
});
const ticket = 'BANK-101';
async function simulate(reviews) {
  const calls = [];
  const result = await orchestrate(
    ticket,
    async (role, input, n) => {
      calls.push({role, input});
      assert.equal(input.ticket, ticket);
      return {
        id: 'step-' + n,
        text: role === 'ticket-reviewer' ? JSON.stringify(reviews.shift()) : role + '-' + n,
      };
    },
    new AbortController().signal,
  );
  return {calls, result};
}

test('approval completes in four isolated turns', async () => {
  const {calls, result} = await simulate([approve]);
  assert.equal(result.status, 'Approved by reviewer');
  assert.equal(calls.length, 4);
  assert.equal(calls[2].role, 'qa-engineer');
  assert.deepEqual(calls[3].input, {
    ticket,
    analysis: 'business-analyst-1',
    design: 'solution-architect-2',
    testPlan: 'qa-engineer-3',
  });
  assert.match(report(result), /step-3/);
});

test('technical routing is deferred to the durable journal, business questions pause', async () => {
  for (const owner of ['solution-architect', 'qa-engineer', 'business-analyst']) {
    const {calls, result} = await simulate([revise(owner)]);
    assert.equal(calls.length, 4);
    assert.equal(
      result.status,
      owner === 'business-analyst' ? 'Business decision required' : 'Automatic rework pending',
    );
  }
});

test('ambiguous or untrusted decisions never approve or choose new roles', async () => {
  for (const value of [
    null,
    'approve',
    {...approve, findings: ['unsafe']},
    revise('other'),
    {...approve, decision: 'revise'},
  ]) {
    assert.throws(() => verdict(JSON.stringify(value)));
    const {result} = await simulate([value]);
    assert.equal(result.status, 'Human review required');
  }
});

test('cancellation blocks further work', async () => {
  let count = 0;
  const controller = new AbortController();
  await assert.rejects(
    orchestrate(
      ticket,
      async () => {
        count++;
        controller.abort();
        return {text: 'draft'};
      },
      controller.signal,
    ),
  );
  assert.equal(count, 1);
});

test('only the coordinator can start a review through the client', () => {
  for (const name of [
    'business-analyst',
    'solution-architect',
    'qa-engineer',
    'ticket-reviewer',
    'ticket-review',
  ]) {
    const query = {name: 'chat-query-1', input: ticket, target: {type: 'agent', name}};
    assert.equal(isPersonal(query, 'default'), name === 'ticket-review');
    assert.equal(isPersonal({...query, input: 'a'.repeat(4001)}, 'default'), false);
  }
});
