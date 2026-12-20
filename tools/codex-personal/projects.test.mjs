import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {projectStore} from './projects.mjs';
import {orchestrate} from './workflow.mjs';
import {checkpoint, scheduleTechnical, continueReview} from './reviews.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'aeos-local-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const path = join(root, 'Local demo app'),
    dir = join(root, 'registry');
  mkdirSync(path);
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Demo',
        '-c',
        'user.email=demo@example.com',
        '-c',
        'commit.gpgSign=false',
        '-c',
        'core.autocrlf=false',
        '-c',
        'core.hooksPath=' + join(root, 'no-hooks'),
        ...args,
      ],
      {cwd: path, encoding: 'utf8', windowsHide: true},
    ).trim();
  git('init', '-q', '-b', 'main');
  writeFileSync(
    join(path, 'package.json'),
    JSON.stringify({dependencies: {react: '1'}, scripts: {test: 'never-run-this'}}),
  );
  writeFileSync(
    join(path, 'payment.service.ts'),
    'import express from "express"; const marker="PRIVATE SOURCE"; app.post("/payment",handle)',
  );
  writeFileSync(join(path, 'payment.test.ts'), 'import {test} from "vitest"');
  writeFileSync(join(path, 'secrets.ts'), 'import "django"');
  writeFileSync(join(path, '.env'), 'API_KEY=never');
  git('add', '-f', '.');
  git('commit', '-qm', 'initial');
  return {git, dir, path, db: projectStore(dir)};
}
test('connects a local root and only analyzes committed regular files', async (t) => {
  const {db, path, git, dir} = fixture(t);
  writeFileSync(join(path, 'payment.service.ts'), 'import "FastAPI"');
  writeFileSync(join(path, 'local.py'), 'import django');
  const before = git('status', '--porcelain');
  const p = await db.change({action: 'add', path});
  assert.equal(p.branch, 'main');
  assert.equal(p.commit, git('rev-parse', 'HEAD'));
  assert.equal(p.languages.TypeScript, 2);
  assert.equal(p.testFiles, 1);
  assert.equal(p.layers.service, 1);
  assert.equal(p.signals['HTTP endpoints'], 1);
  assert.deepEqual(p.technologies.sort(), ['Express', 'React', 'Vitest']);
  assert.deepEqual(p.suggestions, ['npm run test']);
  const selected = await projectStore(dir).select(p.id + ':' + p.commit, 'payment failure');
  assert.match(selected.paths[0], /payment/);
  assert.ok(!JSON.stringify(selected).includes(path));
  assert.doesNotMatch(
    readFileSync(join(dir, 'projects.json'), 'utf8'),
    /never-run-this|PRIVATE SOURCE|secrets.ts|API_KEY/,
  );
  assert.equal(git('status', '--porcelain'), before);
  await assert.rejects(db.change({action: 'add', path}), /already/);
  await assert.rejects(db.change({action: 'add', path: 'relative'}), /absolute/);
  await assert.rejects(db.change({action: 'add', path: join(path, '.git')}), /root/);
});
test('stale commits fail until refresh and removal leaves the checkout intact', async (t) => {
  const {db, path, git} = fixture(t);
  const p = await db.change({action: 'add', path});
  const ref = p.id + ':' + p.commit;
  git('commit', '--allow-empty', '-qm', 'update');
  await assert.rejects(db.select(ref, 'ticket'), /commit changed/);
  const next = await db.change({action: 'analyze', id: p.id});
  assert.equal(next.id, p.id);
  assert.notEqual(next.commit, p.commit);
  await assert.rejects(db.select(ref, 'ticket'), /commit changed/);
  await db.change({action: 'remove', id: p.id});
  assert.equal(db.list().length, 0);
  await assert.rejects(db.select(ref, 'ticket'), /no longer/);
  assert.equal(git('rev-parse', 'HEAD'), next.commit);
});
test('all agents and retries receive the same local snapshot even after disconnect', async (t) => {
  const {db, path} = fixture(t);
  const p = await db.change({action: 'add', path});
  const ticket = 'Payment ticket';
  const project = await db.select(p.id + ':' + p.commit, ticket);
  const signal = new AbortController().signal;
  const calls = [];
  const invoke = async (role, fields, n) => {
    assert.deepEqual(fields.project, project);
    calls.push(role);
    const verdict =
      calls.length === 4
        ? {
            decision: 'revise',
            owner: 'solution-architect',
            summary: 'Gap',
            findings: ['Add locking'],
          }
        : {decision: 'approve', owner: 'none', summary: 'Covered', findings: []};
    return {
      id: 'demo-' + n,
      text: role === 'ticket-reviewer' ? JSON.stringify(verdict) : 'result',
    };
  };
  const result = await orchestrate(ticket, invoke, signal, project);
  const state = scheduleTechnical(
    checkpoint({name: 'test-review', input: ticket, project}, result.steps),
  );
  await db.change({action: 'remove', id: p.id});
  const done = await continueReview(
    state,
    (x) => structuredClone(x),
    invoke,
    signal,
    async () => null,
  );
  assert.equal(calls.length, 7);
  assert.equal(done.status, 'signoff');
  assert.equal(done.project.commit, p.commit);
});
test('retrieves committed evidence, filters sensitive files and masks likely secrets', async (t) => {
  const {db, path, git} = fixture(t);
  writeFileSync(
    join(path, 'AuthController.java'),
    'class AuthController {\n String apiKey = "fake-value";\n public void login() {}\n}',
  );
  git('add', 'AuthController.java');
  git('commit', '-qm', 'auth');
  const p = await db.change({action: 'add', path});
  writeFileSync(join(path, 'AuthController.java'), 'UNCOMMITTED');
  const ref = p.id + ':' + p.commit;
  const plan = await db.plan(ref, 'Explain the login flow', 'auto', true);
  assert.equal(plan.key, 'flow');
  assert.equal(plan.excerpts[0].path, 'AuthController.java');
  assert.match(plan.excerpts[0].text, /\[redacted\]/);
  assert.match(plan.excerpts[0].text, /void login/);
  assert.doesNotMatch(JSON.stringify(plan), /fake-value|UNCOMMITTED|secrets\.ts|\.env/);
  assert.ok(!JSON.stringify(plan.project).includes('void login'));
  assert.equal(
    (await db.plan(ref, 'Explain the login flow', 'auto', false)).excerpts.length,
    0,
  );
  assert.equal(
    (await db.plan(ref, 'Where is missingUniqueExample?', 'auto', true)).excerpts.length,
    0,
  );
});
