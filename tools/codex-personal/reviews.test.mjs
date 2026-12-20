import {claimDue, scheduleTechnical} from './reviews.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {checkpoint, continueReview, decide, importReview, journal} from './reviews.mjs';

const analyst = 'business-analyst',
  architect = 'solution-architect',
  reviewer = 'ticket-reviewer';
const parent = {name: 'review-demo', input: 'DEMO-100'};
const revise = {
  decision: 'revise',
  owner: analyst,
  summary: 'Unclear',
  findings: ['First', 'Second', 'Third'],
};
const approved = {decision: 'approve', owner: 'none', summary: 'Covered', findings: []};
function start(review = revise) {
  return checkpoint(parent, [
    {id: 'first', role: analyst, text: 'requirements'},
    {id: 'second', role: architect, text: 'solution'},
    {id: 'third', role: reviewer, text: JSON.stringify(review)},
  ]);
}
const feedback = {
  action: 'resume',
  version: 0,
  answers: ['A', 'B', 'C'],
  note: 'Note',
  confirmed: true,
};
const signal = new AbortController().signal;
const missing = async () => null;
const next = (s) => ({...s, version: s.version + 1});

test('does not authorize missing, incomplete or stale human decisions', () => {
  for (const input of [
    {action: 'approve'},
    {answers: ['1']},
    {answers: ['1', ' ', '3']},
    {version: 1},
    {confirmed: false},
    {action: 'reject', note: ''},
  ])
    assert.throws(() => decide(start(), {...feedback, ...input}));
  assert.equal(decide(start(), {...feedback, action: 'reject'}).status, 'rejected');
});

test('disk checkpoints survive restart and reject duplicate writes', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'aeos-approval-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const store = journal(dir);
  const state = store.save(start());
  const saved = store.save(decide(state, {...feedback, version: 1, action: 'draft'}));
  assert.deepEqual(journal(dir).read(parent.name), saved);
  assert.deepEqual(saved.draft.answers, feedback.answers);
  assert.throws(() => store.save(decide(state, {...feedback, version: 1})));
  assert.throws(() => store.read('../other'));
});

test('resumes from the last analysis and requires separate final approval', async () => {
  const calls = [];
  const run = decide(start(), feedback);
  const result = await continueReview(
    run,
    next,
    async (role, context, n) => {
      calls.push(context);
      return {
        id: 'q-' + n,
        text: role === reviewer ? JSON.stringify(approved) : 'updated-' + role,
      };
    },
    signal,
    missing,
  );
  assert.equal(calls.length, 4);
  assert.equal(calls[0].previousAnalysis, 'requirements');
  assert.equal(calls[1].previousDesign, 'solution');
  assert.equal(calls[2].analysis, 'updated-' + analyst);
  assert.equal(calls[2].design, 'updated-' + architect);
  assert.equal(calls[3].testPlan, 'updated-qa-engineer');
  for (const c of calls)
    assert.deepEqual(
      c.humanFeedback.responses.map((x) => x.answer),
      feedback.answers,
    );
  assert.equal(result.status, 'signoff');
  const closed = decide(result, {version: result.version, action: 'approve', confirmed: true});
  assert.equal(closed.status, 'approved');
  assert.throws(() => decide(closed, {...feedback, version: closed.version}));
});

test('restores a completed AEOS step after local interruption and stops for new findings', async () => {
  const run = decide(start({...revise, owner: architect}), feedback);
  const calls = [];
  const state = await continueReview(
    run,
    next,
    async (role) => {
      calls.push(role);
      return {id: 'last', text: JSON.stringify(revise)};
    },
    signal,
    async (id) =>
      id.endsWith('-1')
        ? {
            target: {name: architect},
            input: JSON.stringify({
              ticket: parent.input,
              sourceReview: parent.name,
              humanFeedback: run.rounds[0].guidance,
              analysis: 'requirements',
              previousDesign: 'solution',
              feedback: run.review,
            }),
            status: {phase: 'done', response: {content: 'recovered'}},
          }
        : null,
  );
  assert.deepEqual(calls, ['qa-engineer', reviewer]);
  assert.equal(state.design, 'recovered');
  assert.equal(state.status, 'feedback');
});

test('retry continues at unfinished step and never silently accepts invalid review output', async () => {
  let state = decide(start(), feedback);
  const save = (s) => (state = next(structuredClone(s)));
  await assert.rejects(
    continueReview(
      state,
      save,
      async (role) => {
        if (role !== analyst) throw Error('offline');
        return {id: 'one', text: 'partial'};
      },
      signal,
      missing,
    ),
  );
  const calls = [];
  const result = await continueReview(
    state,
    save,
    async (role) => {
      calls.push(role);
      return {id: role, text: 'invalid'};
    },
    signal,
    missing,
  );
  assert.deepEqual(calls, [architect, 'qa-engineer', reviewer]);
  assert.equal(result.status, 'feedback');
  assert.equal(result.review.owner, reviewer);
});

test('import rejects mismatched archived inputs', async () => {
  const ids = [1, 2, 3].map((n) => 'review-1234abcd-' + n);
  const load = async (id) =>
    id === parent.name
      ? {
          ...parent,
          target: {name: 'ticket-review'},
          status: {
            phase: 'done',
            response: {content: ids.map((x, i) => (i ? 'AEOS' : 'Ark') + ' query `' + x + '`').join('\n')},
          },
        }
      : {
          name: id,
          target: {name: analyst},
          input: '{"ticket":"Other"}',
          sessionId: 'review-1234abcd',
          status: {phase: 'done'},
        };
  await assert.rejects(importReview(parent.name, load), /Inconsistent/);
});
test('automatic technical rounds stop for a business question, QA-only fixes skip design', async () => {
  const qa = 'qa-engineer';
  const run = scheduleTechnical(start({...revise, owner: architect}));
  const calls = [];
  const reviews = [{...revise, owner: qa}, revise];
  const result = await continueReview(
    run,
    next,
    async (role, c) => {
      calls.push(role);
      if (role === reviewer) assert.equal(c.testPlan, 'plan');
      return {
        id: String(calls.length),
        text: role === reviewer ? JSON.stringify(reviews.shift()) : 'plan',
      };
    },
    signal,
    missing,
  );
  assert.deepEqual(calls, [architect, qa, reviewer, qa, reviewer]);
  assert.equal(result.status, 'feedback');
  assert.equal(result.review.owner, analyst);
  assert.equal(result.rounds.length, 2);
});
test('three automatic cycles are a hard limit and never grant final approval', async () => {
  const gap = {...revise, owner: architect};
  const state = await continueReview(
    scheduleTechnical(start(gap)),
    next,
    async (role) => ({id: role, text: role === reviewer ? JSON.stringify(gap) : 'artifact'}),
    signal,
    missing,
  );
  assert.equal(state.rounds.length, 3);
  assert.equal(state.status, 'feedback');
  assert.equal(state.escalated, true);
  assert.equal(scheduleTechnical(state).status, 'feedback');
  assert.throws(() =>
    decide(state, {version: state.version, action: 'approve', confirmed: true}),
  );
});
test('automatic QA success pauses for human signoff', async () => {
  const state = await continueReview(
    scheduleTechnical(start({...revise, owner: 'qa-engineer'})),
    next,
    async (role) => ({id: role, text: role === reviewer ? JSON.stringify(approved) : 'tests'}),
    signal,
    missing,
  );
  assert.equal(state.status, 'signoff');
  assert.equal(state.testPlan, 'tests');
  assert.equal(state.final, undefined);
});
test('allowance reset resumes only the unfinished reviewer once', async () => {
  let s = scheduleTechnical(start({...revise, owner: architect}));
  s.rounds[0].completed = [
    {role: architect, id: 'one'},
    {role: 'qa-engineer', id: 'two'},
  ];
  s.testPlan = 'saved plan';
  s.retryAt = 100;
  assert.equal(claimDue({read: () => s}, s.id, 102), undefined);
  s.profile = {slot: 3, identity: 'original'};

  const db = {read: () => s, save: (x) => (s = next(x))};
  assert.equal(claimDue(db, s.id, 99), undefined);
  const claimed = claimDue(db, s.id, 101);
  assert.equal(claimDue(db, s.id, 102), undefined);
  const result = await continueReview(
    claimed,
    db.save,
    async (role, fields) => {
      assert.equal(role, reviewer);
      assert.equal(fields.testPlan, 'saved plan');
      return {id: 'three', text: JSON.stringify(approved)};
    },
    signal,
    missing,
  );
  assert.equal(result.status, 'signoff');
});
