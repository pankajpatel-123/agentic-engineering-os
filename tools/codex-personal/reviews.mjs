import {dataRoot} from './storage.mjs';
import {randomUUID} from 'node:crypto';
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  linkSync,
  unlinkSync,
  readdirSync,
} from 'node:fs';
import {join} from 'node:path';
import {queryRequest, verdict, workflowAgent} from './workflow.mjs';

const ba = 'business-analyst',
  sa = 'solution-architect',
  qa = 'qa-engineer',
  reviewer = 'ticket-reviewer';
const validId = /^[a-z0-9][a-z0-9.-]{0,251}[a-z0-9]$/;
const api = 'http://127.0.0.1:3284/api/v1/queries/';
export class ReviewError extends Error {}
function requireValid(test, message) {
  if (!test) throw new ReviewError(message);
}
function decision(text) {
  try {
    return verdict(text);
  } catch {
    return {
      decision: 'revise',
      owner: reviewer,
      summary: 'The reviewer returned an unreadable verdict.',
      findings: ['Provide guidance for a new independent review.'],
    };
  }
}
export function checkpoint(parent, steps) {
  const latest = (role) => steps.findLast((s) => s.role === role);
  const analysis = latest(ba)?.text,
    design = latest(sa)?.text,
    last = steps.at(-1);
  requireValid(
    analysis && design && last?.role === reviewer && last.text,
    'Incomplete workflow',
  );
  const review = decision(last.text);
  return {
    id: parent.name,
    ticket: parent.input,
    ...(parent.project ? {project: parent.project} : {}),
    analysis,
    design,
    ...(latest(qa) ? {testPlan: latest(qa).text} : {}),
    review,
    status: review.decision === 'approve' ? 'signoff' : 'feedback',
    version: 0,
    steps: steps.map(({role, id}) => ({role, id})),
    rounds: [],
    draft: null,
  };
}
export async function loadAeosQuery(id, signal) {
  requireValid(validId.test(id), 'Invalid query name');
  const url = api + id + '?namespace=default';
  const response = signal
    ? await queryRequest(url, {signal})
    : await fetch(url, {signal: AbortSignal.timeout(12000)});
  if (response.status === 404) return null;
  requireValid(response.ok, 'AEOS query lookup failed');
  return response.json();
}
export async function importReview(id, load = loadAeosQuery) {
  const parent = await load(id);
  requireValid(
    parent?.name === id &&
      parent?.target?.name === workflowAgent &&
      parent.status?.phase === 'done',
    'Select a completed ticket-review query',
  );
  const ids = [
    ...parent.status.response.content.matchAll(/^(?:AEOS|Ark) query `(review-[a-f0-9-]+-[1-6])`$/gm),
  ].map((m) => m[1]);
  requireValid(ids.length >= 3 && ids.length <= 6, 'Missing original step references');
  const group = ids[0].slice(0, -2);
  const steps = [];
  let project;
  for (const [i, name] of ids.entries()) {
    const q = await load(name);
    requireValid(
      name === group + '-' + (i + 1) &&
        q?.sessionId === group &&
        q.status?.phase === 'done' &&
        q.name === name,
      'Incomplete AEOS query chain',
    );
    const role = q.target?.name;
    const ctx = JSON.parse(q.input);
    if (i === 0) project = ctx.project;
    const previous = (roleName) => steps.findLast((s) => s.role === roleName)?.text;
    requireValid(
      ctx.ticket === parent.input &&
        JSON.stringify(ctx.project) === JSON.stringify(project) &&
        [ba, sa, qa, reviewer].includes(role) &&
        (role === ba || ctx.analysis === previous(ba)) &&
        (![qa, reviewer].includes(role) || ctx.design === previous(sa)) &&
        (role !== reviewer || ctx.testPlan === previous(qa)),
      'Inconsistent AEOS context',
    );
    steps.push({id: name, role, text: q.status.response.content});
  }
  return checkpoint({...parent, project}, steps);
}

export function journal(
  root = join(dataRoot(), 'reviews'),
) {
  mkdirSync(root, {recursive: true, mode: 0o700});
  function directory(id) {
    requireValid(typeof id === 'string' && validId.test(id), 'Invalid review ID');
    return join(root, 'query-' + id);
  }
  function read(id) {
    const dir = directory(id);
    let files;
    try {
      files = readdirSync(dir);
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw e;
    }
    const versions = files.filter((n) => /^\d+\.json$/.test(n)).map((f) => parseInt(f));
    if (!versions.length) return null;
    return JSON.parse(readFileSync(join(dir, Math.max(...versions) + '.json'), 'utf8'));
  }
  function save(state) {
    const dir = directory(state.id);
    mkdirSync(dir, {recursive: true, mode: 0o700});
    const next = {...state, version: state.version + 1, updated: new Date().toISOString()};
    const tmp = join(dir, randomUUID() + '.tmp');
    writeFileSync(tmp, JSON.stringify(next), {mode: 0o600, flag: 'wx'});
    try {
      linkSync(tmp, join(dir, next.version + '.json'));
    } catch (e) {
      if (e.code === 'EEXIST')
        throw new ReviewError('This review changed. Reload before submitting.');
      throw e;
    } finally {
      unlinkSync(tmp);
    }
    return next;
  }
  function list() {
    return readdirSync(root)
      .filter((n) => n.startsWith('query-'))
      .map((n) => read(n.slice(6)))
      .filter(Boolean)
      .map(({id, ticket, status, updated, project, prd, delivery, release}) => ({
        ...(prd
          ? {
              phase: release?.deployment
                ? 'Deployed'
                : release?.number
                  ? 'Draft PR'
                  : delivery
                    ? 'Implementation'
                    : 'Architecture',
            }
          : {}),
        project: project?.name,
        id,
        title: ticket.split('\n')[0].slice(0, 90),
        status,
        updated,
      }))
      .sort((a, b) => b.updated.localeCompare(a.updated));
  }
  return {read, save, list};
}

export function claimDue(db, id, now = Date.now()) {
  const state = db.read(id);
  if (
    !state?.profile?.identity ||
    state.status !== 'running' ||
    !Number.isFinite(state.retryAt) ||
    state.retryAt > now
  )
    return;
  return db.save({...state, retryAt: null, error: null});
}

export function scheduleTechnical(state) {
  if (state.status !== 'feedback' || state.draft || ![sa, qa].includes(state.review.owner))
    return state;
  const cycle = (state.rounds.at(-1)?.cycle || 0) + 1;
  if (cycle > 3) return {...state, escalated: true};
  const round = {
    id: 'review-' + randomUUID(),
    at: new Date().toISOString(),
    cycle,
    roles: state.review.owner === qa ? [qa, reviewer] : [sa, qa, reviewer],
    previous: state.review,
    guidance: {responses: [], note: ''},
    completed: [],
  };
  return {...state, status: 'running', rounds: [...state.rounds, round]};
}

export function decide(state, body) {
  requireValid(state && state.version === body.version, 'Refresh to get the latest review');
  requireValid(
    ['feedback', 'signoff'].includes(state.status),
    'Review is already closed or in progress',
  );
  const note = body.note?.trim() || '';
  requireValid(note.length <= 600, 'Note exceeds 600 characters');
  if (body.action === 'approve' || body.action === 'reject') {
    requireValid(body.confirmed === true, 'Confirm your decision first');
    requireValid(
      body.action !== 'approve' || state.status === 'signoff',
      'Resolve blocking findings before final approval',
    );
    requireValid(body.action !== 'reject' || note, 'Explain why this work is being closed');
    return {
      ...state,
      status: body.action === 'approve' ? 'approved' : 'rejected',
      draft: null,
      final: {note, at: new Date().toISOString()},
    };
  }
  requireValid(['draft', 'resume'].includes(body.action), 'Unknown action');
  const answers = body.answers;
  requireValid(
    Array.isArray(answers) &&
      answers.length === state.review.findings.length &&
      answers.every((a) => typeof a === 'string' && a.length <= 600),
    'Enter one answer per finding, up to 600 characters each',
  );
  if (body.action === 'draft') return {...state, draft: {answers, note}};
  requireValid(
    body.confirmed === true && answers.every((a) => a.trim()) && (answers.length || note),
    'Confirm and address each finding or explain the requested changes',
  );
  const owner = state.status === 'signoff' ? ba : state.review.owner;
  const roles = [ba, sa, qa, reviewer].slice([ba, sa, qa, reviewer].indexOf(owner));
  requireValid(roles[0] === owner, 'Invalid rework owner');
  const round = {
    id: 'review-' + randomUUID(),
    at: new Date().toISOString(),
    roles,
    previous: state.review,
    guidance: {responses: answers.map((a, i) => ({finding: i + 1, answer: a.trim()})), note},
    completed: [],
  };
  return {
    ...state,
    escalated: false,
    draft: null,
    status: 'running',
    rounds: [...state.rounds, round],
  };
}

export async function continueReview(state, save, invoke, signal, load = loadAeosQuery) {
  requireValid(state.status === 'running', 'No approved rework');
  while (state.status === 'running') {
    let round = state.rounds.at(-1);
    for (const role of round.roles.slice(round.completed.length)) {
      signal.throwIfAborted();
      const index = round.completed.length + 1;
      const fields = {
        ticket: state.ticket,
        ...(state.project ? {project: state.project} : {}),
        sourceReview: state.id,
        ...(round.cycle ? {} : {humanFeedback: round.guidance}),
      };
      if (role === ba)
        Object.assign(fields, {previousAnalysis: state.analysis, feedback: round.previous});
      if (role === sa)
        Object.assign(fields, {
          analysis: state.analysis,
          previousDesign: state.design,
          feedback: round.previous,
        });
      if (role === qa)
        Object.assign(fields, {
          analysis: state.analysis,
          design: state.design,
          previousPlan: state.testPlan,
          feedback: round.previous,
        });
      if (role === reviewer)
        Object.assign(fields, {
          analysis: state.analysis,
          design: state.design,
          testPlan: state.testPlan,
          previousReview: round.previous,
        });
      const prior = state.rounds.filter((r) => !r.cycle && r.id !== round.id).slice(-2);
      if (prior.length && (round.cycle || round.roles.includes(qa)))
        fields.priorHumanDecisions = prior.map((r) => ({
          answers: r.guidance.responses.map((x) => x.answer),
          note: r.guidance.note,
        }));
      const expected = round.id + '-' + index;
      const saved = await load(expected, signal);
      let result;
      if (saved) {
        requireValid(
          saved.target?.name === role && saved.input === JSON.stringify(fields),
          'Saved step does not match feedback',
        );
        if (saved.status?.phase === 'done')
          result = {id: expected, text: saved.status.response.content};
        else if (['error', 'failed', 'canceled', 'cancelled'].includes(saved.status?.phase)) {
          round.id = 'review-' + randomUUID();
          state = save(state);
        } else throw new ReviewError('An AEOS step is still active. Retry once it finishes.');
      }
      if (!result) result = await invoke(role, fields, index, round.id);
      requireValid(result.text?.trim(), 'AEOS returned an empty answer');
      if (role === ba) state.analysis = result.text;
      if (role === qa) state.testPlan = result.text;
      if (role === sa) state.design = result.text;
      if (role === reviewer) {
        state.review = decision(result.text);
        state.status = state.review.decision === 'approve' ? 'signoff' : 'feedback';
      }
      round = state.rounds.at(-1);
      round.completed.push({id: result.id, role});
      if (role === reviewer) state = scheduleTechnical(state);
      state = save(state);
    }
  }
  return state;
}
