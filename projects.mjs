import {retrieve} from './sources.mjs';
import {planFor} from './routing.mjs';
import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {realpath, stat} from 'node:fs/promises';
import {homedir} from 'node:os';
import {basename, extname, isAbsolute, join, resolve} from 'node:path';

export class ProjectError extends Error {}
const hasControl = value => Array.from(value).some(c=>c.charCodeAt(0)<32);
const windows = process.platform === 'win32';
const installed = join(
  process.env.ProgramFiles || 'C:\\Program Files',
  'Git',
  'cmd',
  'git.exe',
);
const executable = windows && existsSync(installed) ? installed : 'git';
function git(cwd, args, input) {
  const env = {...process.env};
  for (const key of Object.keys(env)) if (/^GIT_/i.test(key)) delete env[key];
  Object.assign(env, {
    GIT_TERMINAL_PROMPT: '0',
    GIT_NO_LAZY_FETCH: '1',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_ALLOW_PROTOCOL: '',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: windows ? 'NUL' : '/dev/null',
  });
  return new Promise((ok, fail) => {
    const child = execFile(
      executable,
      [
        '--no-pager',
        '--no-replace-objects',
        '-c',
        'core.fsmonitor=false',
        '-c',
        'core.hooksPath=' + (windows ? 'NUL' : '/dev/null'),
        '-C',
        cwd,
        ...args,
      ],
      {
        env,
        windowsHide: true,
        encoding: 'buffer',
        timeout: 20000,
        maxBuffer: 24 * 1024 * 1024,
      },
      (err, out) => {
        if (err)
          return fail(
            new ProjectError(
              err.code === 'ENOENT'
                ? 'Install Git and check the repository path.'
                : 'Cannot read this repository. Choose a trusted, local Git root with a commit and available objects.',
            ),
          );
        ok(out);
      },
    );
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}
async function location(path) {
  if (
    typeof path !== 'string' ||
    !isAbsolute(path) ||
    /^[\\/]{2}/.test(path) || hasControl(path) ||
    (windows && !/^[a-z]:[\\/]/i.test(path))
  )
    throw new ProjectError('Enter an absolute local folder path.');
  try {
    const root = await realpath(path);
    if (
      /^[\\/]{2}/.test(root) ||
      !(await stat(root)).isDirectory() ||
      !existsSync(join(root, '.git'))
    )
      throw Error();
    const top = (await git(root, ['rev-parse', '--show-toplevel'])).toString().trim();
    if ((await realpath(resolve(top))) !== root) throw Error();
    return root;
  } catch (e) {
    if (e instanceof ProjectError) throw e;
    throw new ProjectError('Select the repository root containing .git on this laptop.');
  }
}
async function head(root) {
  const hash = (await git(root, ['rev-parse', '--verify', 'HEAD^{commit}'])).toString().trim();
  if (!/^[0-9a-f]{40,64}$/.test(hash))
    throw new ProjectError('Create a first commit before connecting.');
  return hash;
}
const languages = new Map(
  Object.entries({
    ts: 'TypeScript',
    tsx: 'TypeScript',
    js: 'JavaScript',
    mjs: 'JavaScript',
    cjs: 'JavaScript',
    jsx: 'JavaScript',
    py: 'Python',
    java: 'Java',
    kt: 'Kotlin',
    go: 'Go',
    rs: 'Rust',
    cs: 'C#',
    php: 'PHP',
    rb: 'Ruby',
    vue: 'Vue',
    swift: 'Swift',
    sql: 'SQL',
    cpp: 'C++',
    c: 'C',
    dart: 'Dart',
    scala: 'Scala',
    svelte: 'Svelte',
  }),
);
const manifest =
  /(^|\/)(package\.json|pom\.xml|build\.gradle(\.kts)?|pyproject\.toml|requirements\.txt|go\.mod|Cargo\.toml|Gemfile|[^/]+\.csproj|composer\.json|Makefile|Dockerfile)$/i;
const excluded =
  /(^|\/)(\.|node_modules\/|vendor\/|target\/|dist\/|build\/|coverage\/|out\/|generated\/)|secret|credential|password|private[-_]?key|access[-_]?token|\.min\.|\.generated\./i;
const tests = /(^|\/)(__tests__|tests?|specs?)\/|(^|\/)test_|(test|spec|tests)\.[^.]+$/i;
const frameworks = [
  ['React', /\breact\b/i],
  ['Angular', /@angular\/core/i],
  ['Next.js', /['"]next['/"]/],
  ['Vue', /['"]vue['/"]/],
  ['Express', /\bexpress\b/i],
  ['Spring Boot', /spring-boot|SpringBootApplication/i],
  ['Django', /\bdjango\b/i],
  ['FastAPI', /\bfastapi\b/i],
  ['Flask', /\bflask\b/i],
  ['ASP.NET Core', /AspNetCore|Microsoft\.NET\.Sdk\.Web/i],
  ['PostgreSQL', /\b(pg|postgresql|psycopg2?)\b/i],
  ['MySQL', /\bmysql/i],
  ['JUnit', /junit/i],
  ['pytest', /\bpytest\b/i],
  ['Jest', /\bjest\b/i],
  ['Vitest', /\bvitest\b/i],
  ['Playwright', /\bplaywright\b/i],
  ['Cypress', /\bcypress\b/i],
];
const layer =
  /(controller|service|repository|handler|router|component|model|migration|gateway|client|routes?)(?:s?\/|[._-])/i;
async function analyze(root) {
  const commit = await head(root);
  const branch =
    (await git(root, ['branch', '--show-current'])).toString().trim() || 'Detached HEAD';
  const tree = await git(root, ['ls-tree', '-rlz', commit]);
  const files = [],
    counts = new Map(),
    layers = new Map();
  let testFiles = 0;
  for (const entry of tree.toString().split('\0')) {
    const match = /^100(?:644|755) blob ([a-f0-9]+)\s+(\d+)\t(.+)$/.exec(entry);
    if (!match) continue;
    const [, hash, size, path] = match;
    if (excluded.test(path) || path.length > 240 || /[\\]/.test(path) || hasControl(path)) continue;
    const lang = languages.get(extname(path).slice(1).toLowerCase());
    const config = manifest.test(path);
    if (!lang && !config) continue;
    const test = tests.test(path),
      part = layer.exec(path)?.[1]?.toLowerCase();
    if (lang) counts.set(lang, (counts.get(lang) || 0) + 1);
    if (test) testFiles++;
    if (part) layers.set(part, (layers.get(part) || 0) + 1);
    files.push({
      path,
      hash,
      size: Number(size),
      priority: config ? 0 : part ? 1 : test ? 2 : 3,
    });
  }
  files.sort((a, b) => a.priority - b.priority || a.path.length - b.path.length);
  const candidates = files.filter((f) => f.size > 0 && f.size <= 65536);
  const sample = [
    ...new Set([
      ...[0, 1, 2, 3].flatMap((k) => candidates.filter((f) => f.priority === k).slice(0, 40)),
      ...candidates,
    ]),
  ].slice(0, 160);
  const signals = new Map();
  let inspected = 0;
  const found = new Set(),
    commands = new Set();
  if (sample.length) {
    const data = await git(
      root,
      ['cat-file', '--batch'],
      sample.map((f) => f.hash + '\n').join(''),
    );
    let offset = 0;
    for (const f of sample) {
      const end = data.indexOf(10, offset);
      if (data.toString('ascii', offset, end) !== f.hash + ' blob ' + f.size)
        throw new ProjectError('Incomplete Git objects. Check the local checkout.');
      const text = data.toString('utf8', end + 1, end + 1 + f.size);
      offset = end + 2 + f.size;
      if (text.includes('\0')) continue;
      inspected++;
      if (f.priority !== 0) {
        const rules = [
          [
            'HTTP endpoints',
            /@(?:RestController|RequestMapping|GetMapping|PostMapping)\b|\b(?:router|app)\.(?:get|post|put|delete|patch)\s*\(|\bhttp\.HandleFunc\s*\(/,
          ],
          [
            'Database access',
            /@(?:Entity|Repository|Transactional)\b|\.createQueryBuilder\(|\b(?:prisma|sequelize|sqlalchemy|JdbcTemplate)\b/i,
          ],
          ['Components', /\b(?:useState|useEffect|defineComponent)\s*\(|@Component\b/],
          [
            'Test definitions',
            /@Test\b|\b(?:it|test|describe)\s*\(|\b(?:def test_|func Test)/,
          ],
          [
            'Background work',
            /@(?:Scheduled|Async|KafkaListener)\b|\b(?:Celery|BullMQ|BackgroundService)\b/,
          ],
        ];
        for (const [key, regex] of rules)
          if (regex.test(text)) signals.set(key, (signals.get(key) || 0) + 1);
      }
      for (const [name, pattern] of frameworks) if (pattern.test(text)) found.add(name);
      if (basename(f.path) === 'package.json') {
        try {
          const scripts = JSON.parse(text).scripts;
          for (const task of ['build', 'test', 'lint'])
            if (typeof scripts?.[task] === 'string') commands.add('npm run ' + task);
        } catch {
          continue;
        }
      }
      if (f.path.endsWith('pom.xml')) commands.add('mvn test');
      if (f.path.endsWith('go.mod')) commands.add('go test ./...');
      if (/build\.gradle(\.kts)?$/.test(f.path)) commands.add('gradle test');
      if (f.path.endsWith('Cargo.toml')) commands.add('cargo test');
    }
  }
  if (found.has('pytest')) commands.add('pytest');
  const rank = (m) => Object.fromEntries([...m].sort((a, b) => b[1] - a[1]).slice(0, 10));
  return {
    commit,
    branch,
    analyzed: new Date().toISOString(),
    files: files.length,
    inspected,
    signals: rank(signals),
    testFiles,
    languages: rank(counts),
    layers: rank(layers),
    technologies: [...found],
    suggestions: [...commands],
    paths: files.slice(0, 5000).map((f) => f.path),
  };
}
function summary({paths, ...p}) {
  return {...p, examples: paths.slice(0, 10)};
}
export function snapshot(p, ticket) {
  const terms = [...new Set(ticket.toLowerCase().match(/[a-z0-9]{4,}/g) || [])]
    .filter(
      (t) =>
        ![
          'that',
          'when',
          'from',
          'with',
          'this',
          'should',
          'must',
          'user',
          'have',
          'will',
          'ticket',
          'title',
          'jira',
        ].includes(t),
    )
    .slice(0, 32);
  const ranked = p.paths
    .map((path) => ({
      path,
      score: terms.reduce((n, t) => n + Number(path.toLowerCase().includes(t)), 0),
    }))
    .sort((a, b) => b.score - a.score);
  const paths = ranked.slice(0, 10).map((f) => f.path);
  while (paths.join('').length > 1000) paths.pop();
  const {
    id,
    name,
    commit,
    languages,
    layers,
    signals,
    technologies,
    testFiles,
    files,
    inspected,
    suggestions,
  } = p;
  return {
    id,
    name,
    commit,
    languages,
    layers,
    signals,
    technologies,
    testFiles,
    files,
    inspected,
    suggestions,
    paths,
  };
}
export function projectStore(
  dir = join(process.env.LOCALAPPDATA || homedir(), 'ArkPersonal', 'projects'),
) {
  const file = join(dir, 'projects.json');
  const read = () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []);
  function save(items) {
    mkdirSync(dir, {recursive: true, mode: 0o700});
    const tmp = join(dir, randomUUID() + '.tmp');
    writeFileSync(tmp, JSON.stringify(items), {mode: 0o600, flag: 'wx'});
    renameSync(tmp, file);
  }
  function get(id) {
    const p = read().find((x) => x.id === id);
    if (!p) throw new ProjectError('Project no longer connected. Refresh the project list.');
    return p;
  }
  let busy = false;
  async function change({action, id, path, name}) {
    if (busy) throw new ProjectError('Another scan is running. Try again shortly.');
    busy = true;
    try {
      const items = read();
      if (action === 'remove') {
        get(id);
        save(items.filter((x) => x.id !== id));
        return {removed: true};
      }
      if (!['add', 'analyze'].includes(action)) throw new ProjectError('Unknown action');
      const old = action === 'analyze' ? get(id) : null;
      const root = await location(old?.path ?? path);
      const title = old?.name || name?.trim() || basename(root);
      if (title.length > 80 || /[\\/]/.test(title) || hasControl(title))
        throw new ProjectError('Choose a project name up to 80 characters.');
      if (
        items.some(
          (x) =>
            x.id !== old?.id &&
            ((windows ? x.path.toLowerCase() === root.toLowerCase() : x.path === root) ||
              x.name.toLowerCase() === title.toLowerCase()),
        )
      )
        throw new ProjectError('That folder or project name is already connected.');
      const p = {
        id: old?.id || randomUUID(),
        path: root,
        name: title,
        ...(await analyze(root)),
      };
      save(old ? items.map((x) => (x.id === old.id ? p : x)) : [p, ...items]);
      return summary(p);
    } finally {
      busy = false;
    }
  }
  async function select(ref, ticket) {
    const [id, commit, ...extra] = ref.split(':');
    const p = get(id);
    if (extra.length || p.commit !== commit || (await head(await location(p.path))) !== commit)
      throw new ProjectError(
        'The project commit changed. Analyze it again and reload the ticket form.',
      );
    return snapshot(p, ticket);
  }
  async function plan(ref, ticket, mode, source) {
    const project = ref ? await select(ref, ticket) : undefined;
    const {key} = planFor(ticket, mode, project);
    if (!source || !project || !ticket.trim()) return planFor(ticket, mode, project);
    const root = await location(get(project.id).path);
    const excerpts = await retrieve(
      root,
      project.commit,
      ticket,
      key,
      git,
      (path) =>
        !excluded.test(path) &&
        path.length <= 240 &&
        !/[\\]/.test(path) && !hasControl(path) &&
        (languages.has(extname(path).slice(1).toLowerCase()) || /^readme\.md$/i.test(path)),
    );
    project.sources = excerpts.map(({path, start, end}) => ({path, start, end}));
    return planFor(ticket, mode, project, excerpts);
  }
  return {list: () => read().map(summary), change, select, plan};
}
