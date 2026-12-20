import test from 'node:test';
import assert from 'node:assert/strict';
import {intent, planFor, runFocused, withEvidence} from './routing.mjs';

test('routes informational queries and keeps change requests in review', () => {
  for (const [question, route] of [
    ['Can you go throught the project', 'overview'],
    ['Walk me through the repository', 'overview'],
    ['Where is the payment API implemented?', 'locate'],
    ['Explain the login flow', 'flow'],
    ['How does token refresh work?', 'flow'],
    ['Why is the login failing?', 'bug'],
    ['Generate test cases for login', 'qa'],
    ['Fix the payment bug and add unit tests', 'review'],
    ['Implement login with OTP', 'review'],
    ['BANK-101', 'review'],
  ])
    assert.equal(intent(question), route, question);
  assert.equal(planFor('Explain login', 'review').key, 'review');
  assert.throws(() => planFor('test', '__proto__'));
});
test('focused questions call only the advertised agents and carry bug analysis forward', async () => {
  for (const [key, roles] of Object.entries({
    overview: ['repository-analyst'],
    flow: ['code-explainer'],
    locate: ['code-search'],
    qa: ['qa-engineer'],
    bug: ['business-analyst', 'solution-architect'],
  })) {
    const calls = [];
    const result = await runFocused(
      'question',
      planFor('question', key),
      async (role, context) => {
        calls.push(role);
        if (role === 'solution-architect') assert.equal(context.analysis, 'step 1');
        return {id: role, text: 'step ' + calls.length};
      },
      new AbortController().signal,
    );
    assert.deepEqual(calls, roles);
    assert.match(result, /step 1/);
  }
});
test('source preview binds the question, role and excerpt and stays outside AEOS inputs', async () => {
  const project = {name: 'demo', commit: '1234'};
  const source = [{path: 'index.ts', start: 1, end: 1, text: 'exampleOnly()'}];
  const plan = planFor('explain code', 'flow', project, source);
  assert.notEqual(plan.digest, planFor('another', 'flow', project, source).digest);
  assert.notEqual(plan.digest, planFor('explain code', 'qa', project, source).digest);
  assert.notEqual(plan.digest, planFor('explain code', 'flow', project, []).digest);
  await runFocused(
    'explain code',
    plan,
    async (role, input) => {
      const encoded = JSON.stringify(input);
      assert.ok(!encoded.includes('exampleOnly'));
      assert.deepEqual(JSON.parse(withEvidence(encoded, source)).sourceExcerpts, source);
      assert.equal(withEvidence(encoded, []), encoded);
      return {id: 'one', text: 'answer'};
    },
    new AbortController().signal,
  );
});
