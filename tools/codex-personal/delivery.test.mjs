import {execFileSync} from 'node:child_process';
import {dependencies, browserSteps} from './build-plan.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startDelivery, advance, executeQA, handoff, validateFiles} from './delivery.mjs';
import {productAction, runProduct} from './products.mjs';
import {job} from './qa-runner.mjs';
const document = {number: 1, review: {decision: 'approve'}, text: '# Design FR-001'};
const approved = {
  id: 'sample',
  version: 1,
  steps: [],
  status: 'approved',
  final: {document: 1},
  documents: [document],
  prd: {documents: [document], approval: {document: 1}},
};
const plan = {
  runtime: 'node',
  tasks: [
    {
      title: 'Implement',
      requirements: ['FR-001'],
      agent: 'logic-developer',
      instructions: 'Create module',
    },
  ],
};
const files = [{path: 'src/main.mjs', content: 'export const value=42'}];
const output = {files, summary: 'Created module'};
const pass = {decision: 'approve', summary: 'OK', findings: []};
const fail = {
  decision: 'revise',
  findings: ['Issue'],
  agent: 'logic-developer',
  summary: 'Fix',
};
const qa = {files: [{path: 'qa.test.mjs', content: 'test()'}], summary: 'QA'};
const start = () => startDelivery(approved);
const coded = () => advance(advance(start(), plan), output);
const testing = () => advance(advance(coded(), pass), qa);
test('legacy design requires both approvals and an explicit versioned start', () => {
  const body = {action: 'startDelivery', confirmed: true, version: 1, document: 1};
  assert.equal(productAction(approved, body).stage, 'planning');
  for (const change of [{confirmed: false}, {version: 0}, {document: 2}])
    assert.throws(() => productAction(approved, {...body, ...change}));
  for (const change of [
    {status: 'rejected'},
    {prd: null},
    {final: {document: 2}},
    {documents: []},
  ])
    assert.throws(() => startDelivery({...approved, ...change}));
});
test('planner enforces requirement coverage, supported runners and assigned agents', () => {
  for (const change of [
    {tasks: []},
    {runtime: 'shell'},
    {tasks: [{...plan.tasks[0], agent: 'admin'}]},
    {tasks: [{...plan.tasks[0], requirements: ['FR-002']}]},
  ])
    assert.throws(() => advance(start(), {...plan, ...change}));
  const c = coded();
  assert.equal(handoff(c).role, 'implementation-reviewer');
  assert.deepEqual(handoff(c).payload.files, files);
  assert.throws(() => advance(c, {...pass, findings: ['issue']}));
});
test('unsafe and conflicting files never enter the runner', () => {
  for (const path of [
    '../app.js',
    'C:/app.js',
    'foo\\a.js',
    '/abs.js',
    '.git/hooks.js',
    'con.js',
    'src/../app.js',
    'run.cmd',
    'a.. /a.py',
    'file:ads.js',
  ])
    assert.throws(() => validateFiles([{path, content: 'bad'}]));
  assert.throws(() => validateFiles([...files, {path: 'src/MAIN.mjs', content: 'bad'}]));
  assert.throws(() => advance(advance(start(), plan), qa));
  const pod = job('node', files).spec.template.spec;
  assert.equal(pod.automountServiceAccountToken, false);
  assert.equal(pod.securityContext.runAsNonRoot, true);
  assert.equal(pod.containers[0].securityContext.readOnlyRootFilesystem, true);
});
test('review fixes are bounded and require fresh review', () => {
  let s = coded();
  for (let i = 0; i < 2; i++) {
    s = advance(s, fail);
    assert.equal(s.stage, 'repair');
    assert.equal(handoff(s).role, 'logic-developer');
    s = advance(s, output);
    assert.equal(s.stage, 'codeReview');
  }
  s = advance(s, fail);
  assert.equal(s.status, 'blocked');
  assert.equal(
    productAction(s, {
      version: s.version,
      action: 'repair',
      confirmed: true,
      note: 'Use local storage',
    }).stage,
    'repair',
  );
  assert.equal(
    productAction(s, {version: s.version, action: 'stopDelivery', confirmed: true}).status,
    'stopped',
  );
});
test('failed QA keeps regression tests frozen and cannot publish', async () => {
  const failed = await executeQA(testing(), async () => ({
    passed: false,
    summary: 'failed assertion',
  }));
  assert.equal(failed.delivery.output, undefined);
  assert.equal(failed.stage, 'repair');
  assert.throws(() => advance(failed, qa));
  const rerun = advance(advance(failed, output), pass);
  assert.equal(rerun.stage, 'testing');
  assert.deepEqual(rerun.delivery.tests, qa.files);
});
test('QA exports the reviewed files and tests only on success', async () => {
  const root = mkdtempSync(join(tmpdir(), 'aeos-delivery-test-'));
  try {
    const s = await executeQA(
      testing(),
      async () => ({passed: true, summary: 'one passed'}),
      undefined,
      root,
    );
    assert.equal(s.status, 'completed');
    const git = (...args) =>
      execFileSync('git', args, {cwd: s.delivery.output, encoding: 'utf8'}).trim();
    assert.equal(git('rev-parse', 'HEAD'), s.delivery.commit);
    assert.equal(git('branch', '--show-current'), 'main');
    assert.equal(git('status', '--porcelain'), '');
    assert.equal(git('remote'), '');
    assert.equal(git('show', 'HEAD:src/main.mjs'), files[0].content);
    assert.equal(
      readFileSync(join(s.delivery.output, files[0].path), 'utf8'),
      files[0].content,
    );
    assert.equal(
      readFileSync(join(s.delivery.output, qa.files[0].path), 'utf8'),
      qa.files[0].content,
    );
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});
test('completed task recovery checks the source digest and resumes at review', async () => {
  const s = advance(start(), plan);
  const {role, fields} = handoff(s);
  const saved = {
    target: {name: role},
    input: JSON.stringify(fields),
    status: {phase: 'done', response: {content: JSON.stringify(output)}},
  };
  let checkpoint;
  await assert.rejects(
    runProduct(
      s,
      (v) => (checkpoint = v),
      () => {
        throw Error('stop');
      },
      new AbortController().signal,
      async (id) => (id === s.runId + '-1' ? saved : null),
    ),
    /stop/,
  );
  assert.equal(checkpoint.stage, 'codeReview');
  assert.equal(checkpoint.delivery.cursor, 1);
  await assert.rejects(
    runProduct(
      {...s, documents: [{...document, text: 'changed'}]},
      assert.fail,
      assert.fail,
      new AbortController().signal,
      async () => saved,
    ),
    /does not match/,
  );
});
test('large products have ordered review batches with complete coverage', () => {
  const tasks = Array.from({length: 12}, () => plan.tasks[0]);
  let s = advance(start(), {...plan, tasks});
  for (let i = 0; i < tasks.length; i++)
    s = advance(s, {
      ...output,
      files: [{path: 'module' + i + '.js', content: 'x'.repeat(20000)}],
    });
  const paths = [];
  while (s.stage === 'codeReview') {
    const {payload} = handoff(s);
    assert.equal(payload.manifest.length, 12);
    paths.push(...payload.files.map((f) => f.path));
    s = advance(s, pass);
  }
  assert.equal(s.stage, 'qa');
  assert.equal(s.delivery.checks.length, 3);
  assert.deepEqual(
    paths,
    s.delivery.files.map((f) => f.path),
  );
  assert.throws(() => advance(start(), {...plan, tasks: Array(25).fill(tasks[0])}));
});
test('only pinned registry dependencies enter the installer', () => {
  const node = (content) =>
    dependencies('node', [{path: 'package.json', content: JSON.stringify(content)}]);
  assert.deepEqual(node({dependencies: {'@scope/pkg': '2.3.4'}}), {'@scope/pkg': '2.3.4'});
  for (const version of ['*', 'git+https://example.com', 'file:../tmp', '^1.2.0'])
    assert.throws(() => node({dependencies: {example: version}}));
  assert.throws(() => node({scripts: {postinstall: 'unexpected'}}));
  const python = (content) => dependencies('python', [{path: 'requirements.txt', content}]);
  assert.deepEqual(python('six==1.17.0'), {six: '1.17.0'});
  assert.throws(() => python('--index-url https://example.com'));
  const installer = job('node', files, 'dependencies', 'test');
  const pod = installer.spec.template.spec;
  assert.equal(pod.automountServiceAccountToken, false);
  assert.ok(!JSON.stringify(pod).includes(files[0].content));
  assert.ok(
    job('node', files, 'testing', 'test').spec.template.spec.containers[0].volumeMounts[1]
      .readOnly,
  );
});
test('web projects require a declarative assertion and block publication on browser failure', async () => {
  const web = advance(advance(start(), {...plan, browser: true}), {
    ...output,
    files: [{path: 'index.html', content: '<button>Save</button>'}],
  });
  const pending = advance(web, pass);
  assert.throws(() => advance(pending, qa));
  assert.throws(() =>
    browserSteps([
      {path: 'browser.qa.json', content: '[{"action":"eval","selector":"button"}]'},
    ]),
  );
  const ready = advance(pending, {
    ...qa,
    files: [
      ...qa.files,
      {path: 'browser.qa.json', content: '[{"action":"visible","selector":"button"}]'},
    ],
  });
  const failed = await executeQA(ready, async () => ({
    stage: 'browser',
    passed: false,
    summary: 'missing button',
  }));
  assert.equal(failed.stage, 'repair');
  assert.equal(failed.delivery.output, undefined);
  assert.equal(failed.delivery.commit, undefined);
});

for (const recover of [true, false]) {
  test('browser plan retries preserve the approved implementation, recovery=' + recover, async () => {
    const state = advance(coded(), pass);
    state.delivery.files = [{path: 'index.html', content: '<main>Hello</main>'}];
    let saved;
    const ids = new Set();
    await assert.rejects(
      runProduct(
        state,
        (value) => (saved = value),
        async (role, fields, n, id, payload) => {
          assert.equal(role, 'implementation-qa');
          if (ids.size) assert.match(payload.guidance, /200 characters/);
          assert.ok(!ids.has(id) && ids.size < 3);
          ids.add(id);
          const selector = recover && ids.size === 2 ? 'main' : 'x'.repeat(201);
          const content = JSON.stringify([{action: 'visible', selector}]);
          const files = [...qa.files, {path: 'browser.qa.json', content}];
          return {id: id + '-1', text: JSON.stringify({...qa, files})};
        },
        new AbortController().signal,
        async () => null,
        async () => { throw Error('runner reached'); },
      ),
      recover ? /runner reached/ : /200 characters/,
    );
    assert.equal(ids.size, recover ? 2 : 3);
    assert.deepEqual(saved.delivery.files, state.delivery.files);
    assert.equal(saved.steps.filter((step) => step.invalid).length, recover ? 1 : 3);
    assert.equal(saved.stage, recover ? 'testing' : 'qa');
  });
}
