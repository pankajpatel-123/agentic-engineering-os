import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, appendFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {gzipSync} from 'node:zlib';
import {publish} from './publish.mjs';
import {releaseAction} from './release.mjs';
import {deployment} from './deploy.mjs';
import {verifiedSource, preview} from './github.mjs';
const baseSha = 'a'.repeat(40),
  head = 'b'.repeat(40),
  tree = 'c'.repeat(40);
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'aeos-release-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const files = [{path: 'index.html', content: '<main>Example</main>'}];
  const tests = [{path: 'browser.qa.json', content: '[]'}];
  const product = {
    id: 'example',
    prd: {approval: {document: 1}},
    final: {document: 1},
    version: 1,
    status: 'completed',
  };
  let state = {
    ...product,
    delivery: {
      runtime: 'node',
      files,
      tests,
      checks: ['codeReview', 'testing', 'browser'].map((stage) => ({stage, passed: true})),
      ...publish(root, [...files, ...tests], product),
    },
  };
  const repo = 'example/demo';
  const calls = [];
  const remote = {visibility: 'private', sha: baseSha, paths: []};
  const api = async (path, body) => {
    if (body) calls.push(path);
    if (path === '/user') return {login: 'builder'};
    const url = path.slice(('/repos/' + repo).length);
    if (url === '')
      return {
        id: 1,
        full_name: repo,
        permissions: {push: true},
        default_branch: 'main',
        visibility: remote.visibility,
      };
    if (url === '/commits/main') return {sha: remote.sha, commit: {tree: {sha: tree}}};
    if (url.startsWith('/git/trees/')) return {tree: remote.paths};
    if (url === '/git/trees') {
      assert.equal(body.tree.length, 2);
      assert.equal(body.base_tree, tree);
      return {sha: tree};
    }
    if (url === '/git/commits') {
      assert.deepEqual(body.parents, [baseSha]);
      return {sha: head};
    }
    if (url.startsWith('/git/ref/')) return remote.ref;
    if (url === '/git/refs') {
      assert.match(body.ref, /^refs\/heads\/codex\/aeos-/);
      return (remote.ref = {object: {sha: head}});
    }
    if (url.startsWith('/pulls?')) return remote.pr ? [remote.pr] : [];
    if (url === '/pulls/7') return remote.pr;
    if (url === '/pulls') {
      assert.equal(body.draft, true);
      remote.pr = {
        state: 'open',
        number: 7,
        base: {ref: 'main', repo: {visibility: 'private'}},
        head: {sha: head, repo: {id: 1}},
      };
      if (remote.interrupted) throw Error('interrupted');
      return remote.pr;
    }
    assert.fail(path);
  };
  const launch = async (s, c, verify) => {
    await verify();
    calls.push('deploy');
    return {name: 'test'};
  };
  const run = (action, data = {}) =>
    releaseAction(
      state,
      {
        action,
        commit: state.delivery.commit,
        version: state.version,
        repo,
        branch: state.release?.branch,
        confirmed: true,
        baseSha,
        head,
        number: 7,
        ...data,
      },
      {save: (s) => (state = {...s, version: s.version + 1})},
      null,
      () => api,
      launch,
    );
  return {
    run,
    calls,
    remote,
    get state() {
      return state;
    },
  };
}
test('preview is read only, publication and deployment require separate exact approvals', async (t) => {
  const f = fixture(t);
  await f.run('prepareRelease');
  for (const options of [
    {confirmed: false},
    {repo: 'other/demo'},
    {commit: head},
    {version: 1},
    {branch: 'main'},
  ])
    await assert.rejects(f.run('publishRelease', options));
  await assert.rejects(f.run('deployRelease'));
  assert.deepEqual(f.calls, []);
  await f.run('publishRelease');
  assert.equal(f.state.release.number, 7);
  assert.equal(f.calls.length, 4);
  await assert.rejects(f.run('deployRelease', {confirmed: false}));
  f.remote.pr.head.sha = tree;
  await assert.rejects(f.run('deployRelease'));
  f.remote.pr.head.sha = head;
  await f.run('deployRelease');
  assert.equal(f.calls.at(-1), 'deploy');
  await assert.rejects(f.run('deployRelease'));
});
test('reject changed targets, path collisions, untested source and dirty builds', async (t) => {
  const f = fixture(t);
  await assert.rejects(preview(f.state, 'https://not-github.invalid', assert.fail));
  f.remote.paths = [{type: 'blob', path: 'index.html'}];
  await assert.rejects(f.run('prepareRelease'));
  f.remote.paths = [];
  await f.run('prepareRelease');
  f.remote.visibility = 'public';
  await assert.rejects(f.run('publishRelease'));
  f.remote.visibility = 'private';
  f.remote.sha = head;
  await assert.rejects(f.run('publishRelease'));
  assert.deepEqual(f.calls, []);
  const d = f.state.delivery;
  assert.throws(() => verifiedSource({...f.state, delivery: {...d, checks: []}}));
  appendFileSync(join(d.output, 'index.html'), 'changed');
  assert.throws(() => verifiedSource(f.state));
});
test('interrupted PR response resumes without duplicating writes', async (t) => {
  const f = fixture(t);
  await f.run('prepareRelease');
  f.remote.interrupted = true;
  await assert.rejects(f.run('publishRelease'));
  await f.run('publishRelease');
  assert.equal(f.calls.length, 4);
  assert.equal(f.state.release.number, 7);
});
test('private deployment packages assets as data with no token and no service', () => {
  const bundle = gzipSync(
    JSON.stringify([
      {name: 'index.html', contentType: 'text/html', body: '<main>Sample</main>'},
    ]),
  ).toString('base64');
  const result = deployment(head, bundle);
  assert.equal(result.kind, 'Deployment');
  const pod = result.spec.template.spec;
  assert.equal(pod.automountServiceAccountToken, false);
  assert.equal(pod.securityContext.runAsNonRoot, true);
  assert.equal(pod.containers[0].securityContext.readOnlyRootFilesystem, true);
  assert.throws(() => deployment('bad', bundle));
  assert.throws(() => deployment(head, ''));
});
