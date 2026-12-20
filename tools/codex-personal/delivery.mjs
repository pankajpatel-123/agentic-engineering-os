import {dataRoot} from './storage.mjs';
import {createHash, randomUUID} from 'node:crypto';
import {publish} from './publish.mjs';
import {dependencies, browserSteps, batches, sourceContext} from './build-plan.mjs';
import {join} from 'node:path';
import {ReviewError} from './reviews.mjs';

const developers = ['logic-developer', 'ui-developer'];
function requireValid(ok, message = 'Invalid implementation response. Retry this step.') {
  if (!ok) throw new ReviewError(message);
}
const valid = (v, max = 1200) => typeof v === 'string' && v.trim() && v.length <= max;
function next(s, stage) {
  return {
    ...s,
    stage,
    status: 'running',
    runId: 'product-' + randomUUID(),
    error: null,
    retryAt: null,
  };
}
export function startDelivery(s) {
  const doc = s.documents.at(-1);
  const prd = s.prd?.documents.at(-1);
  requireValid(
    !s.delivery &&
      s.status === 'approved' &&
      doc?.review?.decision === 'approve' &&
      s.final.document === doc.number &&
      prd?.review?.decision === 'approve' &&
      s.prd.approval.document === prd.number,
    'Approve both reviewed documents before starting implementation.',
  );
  return next(
    {...s, delivery: {tasks: [], files: [], checks: [], cursor: 0, repairs: 0}},
    'planning',
  );
}
export function deliveryAction(s, body) {
  requireValid(
    s.status === 'blocked' && body.confirmed === true,
    'This implementation is not awaiting a decision.',
  );
  if (body.action === 'stopDelivery') return {...s, status: 'stopped'};
  requireValid(body.action === 'repair' && valid(body.note, 1000), 'Enter repair guidance.');
  return next({...s, delivery: {...s.delivery, repairs: 0, guidance: body.note}}, 'repair');
}
export function handoff(s) {
  const d = s.delivery;
  const role = {
    planning: 'delivery-planner',
    coding: d.tasks[d.cursor]?.agent,
    codeReview: 'implementation-reviewer',
    qa: 'implementation-qa',
    repair: d.owner,
  }[s.stage];
  requireValid(role);
  const payload = {
    stage: s.stage,
    approvedPRD: s.prd.documents.at(-1).text,
    architecture: s.documents.at(-1).text,
    runtime: d.runtime,
    tasks: d.tasks.map((t, i) =>
      d.tasks.length <= 6 || i === d.cursor
        ? t
        : {title: t.title, agent: t.agent, requirements: t.requirements, paths: t.paths},
    ),
    currentTask: s.stage === 'coding' ? d.cursor + 1 : undefined,
    ...sourceContext(s),
    browser: d.web || d.files.some((f) => f.path === 'index.html'),
    findings: d.findings,
    guidance: s.stage === 'qa' && d.planError ? d.planError : d.guidance,
  };
  const digest = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  const fields = {
    productId: s.id,
    stage: s.stage,
    prdVersion: s.prd.approval.document,
    architectureVersion: s.final.document,
    task: payload.currentTask,
    digest,
  };
  return {role, fields, payload};
}
export function validateFiles(files) {
  requireValid(
    Array.isArray(files) &&
      files.length > 0 &&
      files.length <= 400 &&
      Buffer.byteLength(JSON.stringify(files)) <= 384000,
    'Source bundle must contain 1–400 files and fit in 384 KB.',
  );
  const paths = new Set();
  for (const f of files) {
    requireValid(
      valid(f?.path, 160) && valid(f.content, 40000) && !f.content.includes('\0'),
      'Invalid file contents.',
    );
    const path = f.path.toLowerCase();
    requireValid(
      path
        .split('/')
        .every(
          (part) =>
            /^[a-z0-9_][a-z0-9_.-]*$/.test(part) &&
            !part.endsWith('.') &&
            ![
              'node_modules',
              '__pycache__',
              'package-lock.json',
              'npm-shrinkwrap.json',
            ].includes(part) &&
            !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/.test(part),
        ) &&
        /\.(js|mjs|cjs|jsx|ts|tsx|mts|py|json|css|html|md|txt|sql|toml|webmanifest)$/.test(
          path,
        ),
      'Unsafe or unsupported output path.',
    );
    requireValid(
      ![...paths].some(
        (p) => p === path || p.startsWith(path + '/') || path.startsWith(p + '/'),
      ),
      'File path conflict.',
    );
    paths.add(path);
  }
}
function repair(s, findings, owner) {
  const d = {...s.delivery, findings, owner};
  if (d.repairs >= 2) return {...s, status: 'blocked', delivery: d};
  return next({...s, delivery: {...d, repairs: d.repairs + 1}}, 'repair');
}
export function advance(s, v) {
  const d = {...s.delivery};
  const state = {...s, delivery: d};
  if (s.stage === 'planning') {
    requireValid(
      ['node', 'python'].includes(v?.runtime) &&
        Array.isArray(v.tasks) &&
        v.tasks.length > 0 &&
        v.tasks.length <= 24,
    );
    const ids = new Set(
      s.prd.documents
        .at(-1)
        .text.match(/\bFR-\d+/gi)
        ?.map((x) => x.toUpperCase()),
    );
    d.tasks = v.tasks.map(({title, agent, requirements, instructions}) => {
      requireValid(
        valid(title, 160) &&
          developers.includes(agent) &&
          valid(instructions, 2000) &&
          Array.isArray(requirements) &&
          requirements.length &&
          requirements.every((id) => ids.has(id)),
      );
      return {title, agent, requirements, instructions};
    });
    const covered = new Set(d.tasks.flatMap((t) => t.requirements));
    requireValid(
      [...ids].every((id) => covered.has(id)),
      'Task plan missed approved requirements. Retry planning.',
    );
    d.runtime = v.runtime;
    requireValid(!v.browser || v.runtime === 'node', 'Plan web apps with the Node runtime.');
    d.web = v.browser === true;
    return next(state, 'coding');
  }
  requireValid(valid(v?.summary, 2000));
  if (s.stage === 'codeReview') {
    requireValid(
      Array.isArray(v.findings) &&
        v.findings.length <= 5 &&
        v.findings.every((x) => valid(x)) &&
        ((v.decision === 'approve' && !v.findings.length) ||
          (v.decision === 'revise' && v.findings.length && developers.includes(v.agent))),
    );
    d.checks = [
      ...d.checks,
      {
        stage: s.stage,
        part: (d.batch || 0) + 1,
        summary: v.summary,
        findings: v.findings,
        passed: v.decision === 'approve',
      },
    ];
    if (v.decision === 'revise') return repair(state, v.findings, v.agent);
    if ((d.batch || 0) + 1 < batches(d.files).length) {
      d.batch = (d.batch || 0) + 1;
      return next(state, 'codeReview');
    }
    d.batch = 0;
    try {
      dependencies(d.runtime, d.files);
      if (d.runtime === 'python' && d.files.some((f) => f.path === 'index.html'))
        throw new ReviewError('This Python runtime supports non-browser apps only.');
      if (d.web && !d.files.some((f) => f.path === 'index.html'))
        throw new ReviewError('Add a root index.html for browser QA.');
    } catch (e) {
      return repair(state, [e.message], d.web ? 'ui-developer' : d.tasks[0].agent);
    }
    if (
      d.files.some((f) => f.path === 'index.html') &&
      d.tests &&
      !browserSteps(d.tests).length
    )
      d.tests = undefined;
    return next(state, d.tests ? 'testing' : 'qa');
  }
  validateFiles(v.files);
  const files = v.files.map(({path, content}) => ({path, content}));
  const test = d.runtime === 'node' ? 'qa.test.mjs' : 'test_qa.py';
  if (s.stage === 'qa') {
    const web = d.files.some((f) => f.path === 'index.html');
    requireValid(
      files.some((f) => f.path === test) &&
        files.length === (web ? 2 : 1) &&
        (!web || browserSteps(files).length > 0),
      'Expected a unit suite and, for web projects, browser.qa.json.',
    );
    d.web = web;
    validateFiles([...d.files, ...files]);
    delete d.planError;
    delete d.planRetries;
    d.tests = files;
    d.coverage = v.summary;
    return next(state, 'testing');
  }
  requireValid(
    ['coding', 'repair'].includes(s.stage) &&
      !files.some((f) => [test, 'browser.qa.json'].includes(f.path.toLowerCase())),
  );
  d.files = [...d.files.filter((f) => !files.some((a) => a.path === f.path)), ...files];
  validateFiles([...d.files, ...(d.tests || [])]);
  if (s.stage === 'coding') {
    d.tasks = d.tasks.map((task, i) =>
      i === d.cursor ? {...task, summary: v.summary, paths: files.map((f) => f.path)} : task,
    );
    d.cursor++;
  } else {
    d.batch = 0;
    d.checks = [...d.checks, {stage: 'repair', summary: v.summary}];
  }
  return next(state, d.cursor < d.tasks.length ? 'coding' : 'codeReview');
}
export async function executeQA(
  s,
  run,
  signal,
  root = join(dataRoot(), 'builds'),
) {
  const d = {...s.delivery};
  const files = [...d.files, ...d.tests];
  validateFiles(files);
  const web = files.some((f) => f.path === 'index.html');
  if (web && !browserSteps(files).length)
    return next({...s, delivery: {...d, web: true, tests: undefined}}, 'qa');
  const result = await run(d.runtime, files, signal);
  requireValid(typeof result?.passed === 'boolean' && valid(result.summary, 12000));
  d.checks = [...d.checks, ...(result.checks || [{stage: 'testing', ...result}])];
  if (!result.passed)
    return repair(
      {...s, delivery: d},
      [
        'Regression suite failed. Fix source against the frozen tests.',
        result.summary,
        ...d.tests.map((t) => t.content),
      ],
      d.tasks.find(
        (t) => t.agent === (result.stage === 'browser' ? 'ui-developer' : 'logic-developer'),
      )?.agent || d.tasks[0].agent,
    );
  if (web || Object.keys(dependencies(d.runtime, files)).length) {
    const required = web
      ? ['dependencies', 'testing', 'browser']
      : ['dependencies', 'testing'];
    requireValid(
      required.every((stage) =>
        result.checks?.some((c) => c.stage === stage && c.passed === true),
      ),
      'Missing QA evidence. Resume to rerun checks.',
    );
  }
  signal?.throwIfAborted();
  Object.assign(d, publish(root, files, s));
  return {...s, status: 'completed', delivery: d, error: null, retryAt: null};
}
