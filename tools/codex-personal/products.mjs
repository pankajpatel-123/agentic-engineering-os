import {startDelivery, deliveryAction, handoff, advance, executeQA} from './delivery.mjs';
import {BrowserPlanError} from './build-plan.mjs';
import {randomUUID} from 'node:crypto';
import {ReviewError, loadAeosQuery} from './reviews.mjs';

function check(condition, message) {
  if (!condition) throw new ReviewError(message);
}
function valid(value, max) {
  return typeof value === 'string' && Boolean(value.trim()) && value.length <= max;
}
function schedule(s, stage) {
  return {
    ...s,
    status: 'running',
    stage,
    runId: 'product-' + randomUUID(),
    retryAt: null,
    error: null,
  };
}
export function createProduct({name, idea}, profile) {
  check(
    valid(name, 80) && !/[\r\n]/.test(name) && valid(idea, 4000),
    'Enter a name and a product idea.',
  );
  check(profile?.identity, 'Select a connected account.');
  return schedule(
    {
      id: 'greenfield-' + randomUUID(),
      version: 0,
      ticket: name.trim(),
      idea: idea.trim(),
      profile,
      questions: [],
      answers: [],
      decisions: [],
      documents: [],
      steps: [],
      automatic: false,
    },
    'discovery',
  );
}
function startArchitecture(s, approval) {
  const doc = s.documents.at(-1);
  check(
    !s.prd && doc?.review?.decision === 'approve' && approval?.document === doc.number,
    'An approved PRD is required.',
  );
  return schedule(
    {
      ...s,
      prd: {documents: s.documents, decisions: s.decisions, approval},
      final: null,
      documents: [],
      decisions: [],
      automatic: false,
      questions: [],
      answers: [],
    },
    'architecture',
  );
}
function writing(s) {
  return s.prd ? 'architecture' : 'draft';
}
function reviewing(s) {
  return s.prd ? 'architectureReview' : 'review';
}
export function productAction(s, body) {
  check(s && s.version === body.version, 'Reload the latest product before continuing.');
  if (
    body.action === 'startArchitecture' &&
    s.status === 'approved' &&
    body.confirmed === true &&
    body.document === s.final?.document
  )
    return startArchitecture(s, s.final);
  if (
    body.action === 'startDelivery' &&
    body.confirmed === true &&
    body.document === s.final?.document
  )
    return startDelivery(s);
  if (s.delivery && body.action !== 'retry') return deliveryAction(s, body);
  check(!['approved', 'rejected'].includes(s.status), 'This project is closed.');
  const {action} = body;
  if (action === 'retry') {
    check(s.status === 'running' && body.confirmed === true, 'No pending step to retry.');
    return {...s, error: null, retryAt: null};
  }
  check(s.status !== 'running', 'Wait for the current step.');
  const doc = s.documents.at(-1);
  const at = new Date().toISOString();
  if (action === 'reject' || action === 'approve') {
    check(body.confirmed === true, 'Confirm the decision.');
    if (action === 'approve')
      check(
        s.status === 'signoff' &&
          doc?.review?.decision === 'approve' &&
          body.document === doc.number &&
          (s.prd ? body.phase === 'architecture' : body.phase === 'prd'),
        'Only the latest cleared version can be approved.',
      );
    else check(valid(body.note, 1000), 'Explain why you are closing this product.');
    const final = {
      at,
      document: doc?.number,
      note: typeof body.note === 'string' ? body.note.slice(0, 1000) : '',
    };
    if (action === 'approve' && !s.prd) return startArchitecture(s, final);
    if (action === 'approve') {
      check(body.implement === true, 'Refresh and confirm implementation before starting.');
      return startDelivery({...s, status: 'approved', final});
    }
    return {...s, status: 'rejected', final};
  }
  let entry;
  if (s.status === 'questions') {
    const values = body.answers;
    check(
      Array.isArray(values) &&
        values.length === s.questions.length &&
        values.every((a) => typeof a === 'string' && a.length <= 800),
      'Provide one response per question.',
    );
    if (action === 'save') return {...s, answers: values};
    check(
      action === 'answer' && values.every((a) => a.trim()),
      'Answer every business question before generating a PRD.',
    );
    entry = {
      at,
      responses: s.questions.map((question, i) => ({question, answer: values[i].trim()})),
    };
  } else {
    check(
      action === 'revise' &&
        ['signoff', 'changes'].includes(s.status) &&
        valid(body.note, 1000),
      'Describe the requested changes.',
    );
    entry = {at, changes: body.note.trim()};
  }
  check(
    s.prd
      ? JSON.stringify(entry).length <= 4000
      : JSON.stringify([s.idea, entry]).length <= 10500,
    'Please shorten the answers so the reviewer can receive them with the document.',
  );
  const next = schedule(
    {...s, decisions: [...s.decisions, entry], questions: [], answers: [], automatic: false},
    writing(s),
  );
  context(next);
  return next;
}
function parse(raw) {
  try {
    return JSON.parse(
      raw
        .trim()
        .replace(/^\x60{3}(?:json)?\s*/i, '')
        .replace(/\s*\x60{3}$/, ''),
    );
  } catch {
    throw new ReviewError('Unreadable agent response. Retry this step.');
  }
}
function strings(list, max) {
  return Array.isArray(list) && list.length <= max && list.every((x) => valid(x, 600));
}
export function consume(s, result) {
  const {text, id} = result;
  const stage = s.stage;
  const next = {
    ...s,
    error: null,
    retryAt: null,
    steps: [...s.steps, {id, stage, at: new Date().toISOString()}],
  };
  if (s.delivery) {
    next.steps.at(-1).role = handoff(s).role;
    return advance(next, parse(text));
  }
  if (stage === 'discovery') {
    const questions = parse(text)?.questions;
    check(
      strings(questions, 6) && questions.length,
      'Invalid discovery questions. Retry discovery.',
    );
    return {...next, status: 'questions', questions, answers: questions.map(() => '')};
  }
  if (stage === writing(s)) {
    check(
      valid(text, 11000) &&
        JSON.stringify(text).length <= 11000 &&
        /^#\s+\S/m.test(text) &&
        /\bFR-\d+/i.test(text),
      'Draft is missing required sections or is too long. Retry drafting.',
    );
    const doc = {
      number: s.documents.length + 1,
      text,
      at: new Date().toISOString(),
      query: id,
    };
    const pending = schedule({...next, documents: [...s.documents, doc]}, reviewing(s));
    if (s.prd) context(pending);
    return pending;
  }
  const v = parse(text);
  check(
    stage === reviewing(s) &&
      valid(v?.summary, 2000) &&
      strings(v.findings, 5) &&
      strings(v.questions, 5) &&
      ((v.decision === 'approve' && !v.findings.length && !v.questions.length) ||
        (v.decision === 'questions' && v.questions.length) ||
        (v.decision === 'revise' && v.findings.length && !v.questions.length)),
    'Invalid review verdict. Retry the independent review.',
  );
  const documents = s.documents.slice();
  documents[documents.length - 1] = {
    ...documents.at(-1),
    review: {
      decision: v.decision,
      summary: v.summary,
      findings: v.findings,
      questions: v.questions,
      query: id,
    },
  };
  next.documents = documents;
  if (v.decision === 'questions')
    return {
      ...next,
      status: 'questions',
      questions: v.questions,
      answers: v.questions.map(() => ''),
    };
  if (v.decision === 'approve') return {...next, status: 'signoff'};
  if (s.automatic) return {...next, status: 'changes'};
  const rewrite = schedule({...next, automatic: true}, writing(s));
  try {
    context(rewrite);
  } catch {
    return {...next, status: 'changes'};
  }
  return rewrite;
}
function context(s) {
  const doc = s.documents.at(-1);
  if (s.prd) {
    const approved = s.prd.documents.at(-1);
    check(
      approved?.number === s.prd.approval.document && approved.review?.decision === 'approve',
      'Missing approved PRD.',
    );
    const review = s.stage === reviewing(s);
    const fields = {
      productId: s.id,
      stage: s.stage,
      name: s.ticket,
      approvedPRD: approved.text,
      prdVersion: approved.number,
      version: s.documents.length + (review ? 0 : 1),
      decisions: s.decisions.map(({changes,responses})=>({changes,responses})),
    };
    if (doc) {
      if (review) fields.architecture = doc.text;
      else {
        fields.previousArchitecture = doc.text;
        fields.findings = doc.review?.findings;
      }
    }
    while (JSON.stringify(fields).length > 24000 && fields.decisions.length > 1)
      fields.decisions.shift();
    check(
      JSON.stringify(fields).length <= 24000,
      review
        ? 'Architecture is too long for review. Retry drafting.'
        : 'Shorten your feedback to fit the approved PRD and architecture.',
    );
    return fields;
  }
  const fields = {productId: s.id, stage: s.stage, name: s.ticket, idea: s.idea};
  if (s.stage !== 'discovery') {
    fields.decisions = s.decisions.map(({changes,responses})=>({changes,responses}));
    fields.version = s.documents.length + (s.stage === 'draft' ? 1 : 0);
    if (doc) {
      if (s.stage === 'review') fields.prd = doc.text;
      else {
        fields.previousPRD = doc.text;
        fields.findings = doc.review?.findings;
      }
    }
    while (JSON.stringify(fields).length > 24000 && fields.decisions.length > 1) {
      fields.decisions.shift();
      fields.earlierDecisions =
        'Consult the document for older decisions. Flag any ambiguity.';
    }
    check(
      JSON.stringify(fields).length <= 24000,
      'Please shorten the answers to fit the prior PRD and findings.',
    );
  }
  return fields;
}
export async function runProduct(state, save, invoke, signal, load = loadAeosQuery, runQA) {
  let s = state;
  while (s.status === 'running') {
    signal.throwIfAborted();
    if (s.stage === 'testing') {
      s = save(await executeQA(s, runQA, signal));
      continue;
    }
    const delivery = s.delivery ? handoff(s) : null;
    const role = delivery
      ? delivery.role
      : s.prd
        ? s.stage === reviewing(s)
          ? 'architecture-reviewer'
          : 'solution-architect'
        : s.stage === 'review'
          ? 'prd-reviewer'
          : 'product-manager';
    const fields = delivery?.fields ?? context(s);
    const expected = s.runId + '-1';
    const saved = await load(expected, signal);
    let result;
    if (saved) {
      check(
        saved.target?.name === role && saved.input === JSON.stringify(fields),
        'The saved AEOS query does not match this product.',
      );
      if (saved.status?.phase === 'done')
        result = {id: expected, text: saved.status.response?.content};
      else if (['error', 'failed', 'canceled', 'cancelled'].includes(saved.status?.phase))
        s = save(schedule(s, s.stage));
      else throw new ReviewError('The AEOS step is still active. Retry once it finishes.');
    }
    if (!result) result = await invoke(role, fields, 1, s.runId, delivery?.payload);
    let next;
    try {
      next = consume(s, result);
    } catch (e) {
      const retryQA = s.stage === 'qa' && e instanceof BrowserPlanError && (s.delivery.planRetries ?? 0) < 2;
      s = save(
        schedule(
          {
            ...s,
            ...(retryQA && {
              delivery: {
                ...s.delivery,
                planRetries: (s.delivery.planRetries ?? 0) + 1,
                planError: e.message,
              },
            }),
            steps: [
              ...s.steps,
              {id: result.id, stage: s.stage, invalid: true, at: new Date().toISOString()},
            ],
          },
          s.stage,
        ),
      );
      if (retryQA) continue;
      throw e;
    }
    s = save(next);
  }
  return s;
}
