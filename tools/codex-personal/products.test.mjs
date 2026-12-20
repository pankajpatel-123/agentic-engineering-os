import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProduct, consume, productAction, runProduct} from './products.mjs';
const start = () =>
  createProduct({name: 'Shelf', idea: 'Offline books'}, {slot: 1, identity: 'example'});
const signal = new AbortController().signal;
const save = (s) => ({...s, version: s.version + 1});
const response = (value) => ({
  id: 'query',
  text: typeof value === 'string' ? value : JSON.stringify(value),
});
const discovery = {questions: ['For whom?', 'How many?', 'Offline?']};
const questions = () => consume(start(), response(discovery));
const act = (s, action, data = {}) => productAction(s, {action, version: s.version, ...data});
const answers = ['One person', '200', 'Yes'];
const draft = () => act(questions(), 'answer', {answers});
const prd = '# Shelf\nFR-001 Save books';
const review = () => consume(draft(), response(prd));
const clear = {decision: 'approve', summary: 'Covered', questions: [], findings: []};
const revise = {...clear, decision: 'revise', findings: ['Clarify limits']};
const signoff = () => consume(review(), response(clear));
const missing = async () => null;
test('discovery saves partial answers and pauses without a draft', async () => {
  const calls = [];
  const s = await runProduct(
    start(),
    save,
    async (role, fields) => {
      calls.push([role, fields.stage]);
      return response(discovery);
    },
    signal,
    missing,
  );
  assert.deepEqual(calls, [['product-manager', 'discovery']]);
  const partial = ['One person', '', ''];
  const saved = save(act(s, 'save', {answers: partial}));
  assert.deepEqual(saved.answers, partial);
  assert.throws(() => act(saved, 'answer', {answers: partial}));
  assert.throws(() => act(saved, 'answer', {answers, version: s.version}));
  assert.throws(() => act(saved, 'approve', {confirmed: true}));
  assert.throws(() => act(saved, 'reject', {confirmed: true}));
  assert.equal(
    act(saved, 'reject', {confirmed: true, note: 'Out of scope'}).status,
    'rejected',
  );
});
const approvePRD = () =>
  act(signoff(), 'approve', {phase: 'prd', confirmed: true, document: 1, note: 'OK'});
const design = '# Architecture\nFR-001 Save books in browser storage';
test('architecture approval requires explicit implementation confirmation', () => {
  const s = signoff();
  assert.equal(s.status, 'signoff');
  assert.throws(() => act(review(), 'approve', {confirmed: true, document: 1}));
  assert.throws(() => act(s, 'approve', {document: 1}));
  assert.throws(() => act(s, 'approve', {confirmed: true, document: 2}));
  assert.throws(() =>
    act(s, 'approve', {phase: 'architecture', confirmed: true, document: 1}),
  );
  const started = approvePRD();
  assert.equal(started.stage, 'architecture');
  assert.equal(started.prd.approval.note, 'OK');
  assert.equal(started.prd.documents[0].text, prd);
  const pending = consume(started, response(design));
  const decision = {confirmed: true, phase: 'architecture', document: 1, note: 'OK'};
  assert.throws(() => act(pending, 'approve', decision));
  const ready = consume(pending, response(clear));
  assert.throws(() => act(ready, 'approve', {...decision, phase: 'prd'}));
  assert.throws(() => act(ready, 'approve', {...decision, document: 2}));
  assert.throws(() => act(ready, 'approve', {...decision, confirmed: false}));
  assert.throws(() => act(ready, 'approve', decision));
  const final = act(ready, 'approve', {...decision, implement: true});
  assert.throws(() => act(final, 'startArchitecture', decision));
  assert.equal(final.status, 'running');
  assert.equal(final.stage, 'planning');
  assert.equal(final.final.note, 'OK');
  assert.throws(() => act(final, 'revise', {note: 'New changes'}));
});
test('automatic rework is bounded and passes findings to the writer', async () => {
  const calls = [];
  const s = await runProduct(
    draft(),
    save,
    async (role, fields) => {
      calls.push([role, fields]);
      return response(fields.stage === 'draft' ? prd : revise);
    },
    signal,
    missing,
  );
  assert.equal(s.status, 'changes');
  assert.deepEqual(
    calls.map((c) => c[0]),
    ['product-manager', 'prd-reviewer', 'product-manager', 'prd-reviewer'],
  );
  assert.equal(calls[1][1].prd, prd);
  assert.deepEqual(calls[2][1].findings, revise.findings);
  assert.equal(calls[2][1].previousPRD, prd);
  assert.equal(calls[2][1].decisions[0].responses[1].answer, '200');
  assert.throws(() => act(s, 'approve', {confirmed: true, document: 2}));
  const next = act(s, 'revise', {note: 'Limit to 200'});
  assert.equal(next.automatic, false);
  assert.equal(next.documents.length, 2);
  assert.equal(next.decisions.at(-1).changes, 'Limit to 200');
});
test('business questions preserve the old document and require another review', () => {
  const s = consume(
    review(),
    response({...clear, decision: 'questions', questions: ['Export?']}),
  );
  assert.equal(s.status, 'questions');
  const second = consume(act(s, 'answer', {answers: ['No']}), response(prd + '\nNo export'));
  assert.equal(second.documents[0].text, prd);
  assert.equal(second.decisions.length, 2);
  assert.equal(second.stage, 'review');
  assert.throws(() =>
    act(consume(second, response(clear)), 'approve', {confirmed: true, document: 1}),
  );
});
test('malformed verdicts cannot clear a document', async () => {
  for (const bad of [
    'invalid',
    {...clear, findings: ['Still blocked']},
    {...clear, decision: 'unknown'},
  ])
    assert.throws(() => consume(review(), response(bad)));
  const s = review();
  let saved;
  await assert.rejects(
    runProduct(
      s,
      (v) => (saved = save(v)),
      async () => response('invalid'),
      signal,
      missing,
    ),
  );
  assert.notEqual(s.runId, saved.runId);
  assert.equal(saved.stage, 'review');
  assert.equal(saved.steps.at(-1).invalid, true);
});
test('resume reuses completed AEOS queries only for the matching role and input', async () => {
  const s = review();
  let query;
  await assert.rejects(
    runProduct(
      s,
      save,
      async (role, fields) => {
        query = {
          target: {name: role},
          input: JSON.stringify(fields),
          status: {phase: 'done', response: {content: JSON.stringify(clear)}},
        };
        throw Error('Disconnected');
      },
      signal,
      missing,
    ),
  );
  const resumed = await runProduct(
    act(s, 'retry', {confirmed: true}),
    save,
    assert.fail,
    signal,
    async () => query,
  );
  assert.equal(resumed.status, 'signoff');
  assert.equal(resumed.documents[0].review.query, s.runId + '-1');
  await assert.rejects(
    runProduct(s, save, assert.fail, signal, async () => ({...query, input: 'other'})),
    /does not match/,
  );
});
test('architecture review and bounded rework always receive the approved PRD', async () => {
  const calls = [];
  const s = await runProduct(
    approvePRD(),
    save,
    async (role, fields) => {
      calls.push({role, fields});
      return response(role === 'solution-architect' ? design : revise);
    },
    signal,
    missing,
  );
  assert.equal(s.status, 'changes');
  assert.deepEqual(
    calls.map((c) => c.role),
    [
      'solution-architect',
      'architecture-reviewer',
      'solution-architect',
      'architecture-reviewer',
    ],
  );
  for (const {fields} of calls) {
    assert.equal(fields.approvedPRD, prd);
    assert.equal(fields.prdVersion, 1);
  }
  assert.equal(calls[1].fields.architecture, design);
  assert.equal(calls[2].fields.previousArchitecture, design);
  assert.deepEqual(calls[2].fields.findings, revise.findings);
  assert.equal(s.documents.length, 2);
  const updated = act(s, 'revise', {note: 'Keep data local'});
  assert.equal(updated.stage, 'architecture');
  assert.equal(updated.decisions[0].changes, 'Keep data local');
  assert.equal(updated.prd.decisions.length, 1);
  assert.equal(updated.automatic, false);
});
test('architecture questions resume design and preserve the pinned account and PRD', async () => {
  const initial = approvePRD();
  const question = consume(
    consume(initial, response(design)),
    response({...clear, decision: 'questions', questions: ['Which region?']}),
  );
  assert.equal(question.status, 'questions');
  const next = act(question, 'answer', {answers: ['EU']});
  const reviewed = await runProduct(
    next,
    save,
    async (role, fields) => {
      assert.equal(fields.decisions[0].responses[0].answer, 'EU');
      assert.equal(fields.version, 2);
      return response(role === 'solution-architect' ? design : clear);
    },
    signal,
    missing,
  );
  assert.equal(reviewed.status, 'signoff');
  assert.deepEqual(reviewed.profile, initial.profile);
  assert.deepEqual(reviewed.prd, initial.prd);
  assert.equal(reviewed.final, null);
  const rejected = act(reviewed, 'reject', {confirmed: true, note: 'Stop'});
  assert.equal(rejected.status, 'rejected');
  assert.deepEqual(rejected.prd, initial.prd);
});
test('legacy approvals require explicit opt-in and a matching cleared PRD', () => {
  const old = {...signoff(), status: 'approved', final: {document: 1, note: 'Approved'}};
  const action = {document: 1, confirmed: true};
  assert.throws(() => act(old, 'startArchitecture', {...action, confirmed: false}));
  assert.throws(() =>
    act({...old, final: {document: 2}}, 'startArchitecture', {...action, document: 2}),
  );
  assert.equal(act(old, 'startArchitecture', action).stage, 'architecture');
});
test('a long architecture can proceed when it fits the handoff', () => {
  const s = approvePRD();
  const text = design + 'x'.repeat(8000);
  const next = consume(s, response(text));
  assert.equal(next.stage, 'architectureReview');
  assert.equal(next.documents[0].text, text);
  assert.throws(() => consume(s, response('No architecture')));
});
