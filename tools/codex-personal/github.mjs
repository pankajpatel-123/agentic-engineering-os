import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {ReviewError} from './reviews.mjs';
import {validateFiles} from './delivery.mjs';

function ensure(ok, message) {
  if (!ok) throw new ReviewError(message);
}
const sha = (value) => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);
const cleanEnv = () =>
  Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
export function verifiedSource(s) {
  const d = s?.delivery;
  ensure(
    s?.status === 'completed' && sha(d?.commit) && d.output,
    'Complete review and QA before releasing.',
  );
  const files = [...d.files, ...d.tests];
  validateFiles(files);
  const required = ['codeReview', 'testing'];
  if (files.some((f) => f.path === 'index.html')) required.push('browser');
  ensure(
    required.every(
      (stage) => d.checks.filter((c) => c.stage === stage).at(-1)?.passed === true,
    ),
    'Release requires passing review and QA.',
  );
  try {
    const git = (...args) =>
      execFileSync('git', ['--no-replace-objects', '-c', 'core.fsmonitor=false', ...args], {
        cwd: d.output,
        env: cleanEnv(),
        timeout: 15000,
        encoding: 'utf8',
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    if (
      git('rev-parse', 'HEAD').trim() !== d.commit ||
      git('status', '--porcelain', '--untracked-files=all')
    )
      throw Error();
    const entries = new Set(git('ls-tree', '-rz', d.commit).split('\0').filter(Boolean));
    for (const {path, content} of files) {
      const blob = createHash('sha1')
        .update('blob ' + Buffer.byteLength(content) + '\0')
        .update(content)
        .digest('hex');
      if (!entries.delete('100644 blob ' + blob + '\t' + path)) throw Error();
    }
    if (entries.size) throw Error();
  } catch {
    throw new ReviewError(
      'The local checkout must be clean and match the exact tested commit.',
    );
  }
  return files;
}
export function github() {
  let token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) {
    try {
      const data = execFileSync('git', ['credential-manager', 'get'], {
        input: 'protocol=https\nhost=github.com\n\n',
        env: {...cleanEnv(), GCM_INTERACTIVE: 'never', GIT_TERMINAL_PROMPT: '0'},
        encoding: 'utf8',
        timeout: 15000,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'ignore'],
      });
      token = data.match(/^password=([^\r\n]+)/m)?.[1];
    } catch {
      token = undefined;
    }
  }
  ensure(
    token,
    'Sign in with git credential-manager github login on the main laptop and retry.',
  );
  return async (path, body, optional = false) => {
    let res;
    try {
      res = await fetch('https://api.github.com' + path, {
        method: body ? 'POST' : 'GET',
        body: body ? JSON.stringify(body) : undefined,
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'AEOS-Personal',
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(30000),
        redirect: 'error',
      });
    } catch {
      throw new ReviewError('GitHub connection failed. Check connectivity and retry.');
    }
    if (optional && res.status === 404) return null;
    ensure(
      res.ok,
      'GitHub returned ' +
        res.status +
        '. Check the repository, login, branch rules and Contents and Pull requests permissions.',
    );
    return res.json();
  };
}
function repoPath(repo) {
  ensure(
    typeof repo === 'string' &&
      /^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9_.-]{1,100}$/.test(repo) &&
      !repo.endsWith('/.') &&
      !repo.endsWith('/..') &&
      !repo.endsWith('.git'),
    'Enter owner/repository on GitHub.com.',
  );
  return '/repos/' + repo;
}
async function destination(repo, api) {
  const path = repoPath(repo);
  const [user, r] = await Promise.all([api('/user'), api(path)]);
  ensure(
    r.full_name.toLowerCase() === repo.toLowerCase() &&
      r.permissions?.push &&
      !r.archived &&
      !r.disabled,
    'Choose a writable GitHub repository.',
  );
  const base = r.default_branch;
  ensure(base, 'Initialize the repository with a README first.');
  const head = await api(path + '/commits/' + encodeURIComponent(base));
  ensure(sha(head.sha) && sha(head.commit?.tree?.sha), 'Missing default branch commit.');
  return {
    repo: r.full_name,
    repoId: r.id,
    account: user.login,
    visibility: r.visibility,
    base,
    baseSha: head.sha,
    tree: head.commit.tree.sha,
  };
}
export async function preview(s, repo, api) {
  const files = verifiedSource(s);
  const target = await destination(repo, api);
  const existing = await api(repoPath(repo) + '/git/trees/' + target.tree + '?recursive=1');
  ensure(!existing.truncated, 'Choose a smaller dedicated repository.');
  const paths = files.map((f) => f.path.toLowerCase());
  const conflicts = existing.tree.filter(
    (e) =>
      e.type !== 'tree' &&
      paths.some(
        (p) =>
          p === e.path.toLowerCase() ||
          p.startsWith(e.path.toLowerCase() + '/') ||
          e.path.toLowerCase().startsWith(p + '/'),
      ),
  );
  ensure(
    !conflicts.length,
    'Use a dedicated repository. File conflict with ' + conflicts[0]?.path,
  );
  const branch = 'codex/aeos-' + s.delivery.commit.slice(0, 16);
  ensure(
    !(await api(repoPath(repo) + '/git/ref/heads/' + branch, undefined, true)),
    'This release branch already exists. Choose another repository.',
  );
  return {...target, branch, commit: s.delivery.commit};
}
export async function publishPR(s, save, api) {
  const files = verifiedSource(s);
  let r = s.release;
  ensure(
    r?.approvedAt && r.commit === s.delivery.commit,
    'Approve this exact GitHub release first.',
  );
  const path = repoPath(r.repo);
  const target = await destination(r.repo, api);
  ensure(
    Object.entries(target).every(([key, value]) => r[key] === value),
    'GitHub target or base changed. Prepare a new release.',
  );
  const update = (patch) => {
    r = {...r, ...patch};
    s = save({...s, release: r});
  };
  if (!r.head) {
    const tree = await api(path + '/git/trees', {
      base_tree: r.tree,
      tree: files.map(({path, content}) => ({path, mode: '100644', type: 'blob', content})),
    });
    ensure(sha(tree.sha), 'GitHub tree creation failed.');
    const head = await api(path + '/git/commits', {
      tree: tree.sha,
      parents: [r.baseSha],
      message: 'feat: implement approved product\n\nAEOS source ' + r.commit,
    });
    ensure(sha(head.sha), 'GitHub commit creation failed.');
    update({head: head.sha});
  }
  const ref = await api(path + '/git/ref/heads/' + r.branch, undefined, true);
  if (!ref) await api(path + '/git/refs', {ref: 'refs/heads/' + r.branch, sha: r.head});
  else ensure(ref.object.sha === r.head, 'Release branch changed. AEOS will not overwrite it.');
  const matches = await api(
    path +
      '/pulls?state=all&head=' +
      encodeURIComponent(r.repo.split('/')[0] + ':' + r.branch) +
      '&base=' +
      encodeURIComponent(r.base),
  );
  const pr =
    matches[0] ||
    (await api(path + '/pulls', {
      title: 'feat: implement approved product',
      head: r.branch,
      base: r.base,
      draft: true,
      body:
        '## Summary\n- Implement the approved Greenfield project.\n- Include reviewed source and automated tests from local commit ' +
        r.commit +
        '.',
    }));
  ensure(
    pr.head.sha === r.head &&
      pr.base.ref === r.base &&
      pr.state === 'open' &&
      Number.isSafeInteger(pr.number),
    'Check the existing pull request and branch on GitHub.',
  );
  update({number: pr.number, prAt: new Date().toISOString()});
  return s;
}
export async function verifyPR(s, api) {
  const r = s.release;
  ensure(r?.number && r.commit === s.delivery.commit, 'Publish this commit first.');
  const pr = await api(repoPath(r.repo) + '/pulls/' + r.number);
  ensure(
    pr.head.sha === r.head &&
      pr.head.repo?.id === r.repoId &&
      pr.base.ref === r.base &&
      pr.base.repo?.visibility === r.visibility &&
      (pr.state === 'open' || pr.merged),
    'The pull request has changed or closed. Deployment stopped.',
  );
}
