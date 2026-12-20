import {basename} from 'node:path';
const noise = new Set(
  'please tell show explain describe would could should through throught about this that what does where which find application codebase project repository architecture overview understand flow work works walkthrough working file files implementation implemented using help want review generate create write tests test cases plan error issue analyze trace code function class method when with from into have here'.split(
    ' ',
  ),
);
const sensitive =
  /(?:password|passwd|secret|api.?key|private.?key|client.?key|access.?token|refresh.?token|authorization|bearer|credential|connection.?string|jdbc:|https?:\/\/\S+:\S+@|-----BEGIN|[A-Za-z0-9_+/=-]{45,}|[\w.+-]+@[\w.-]+\.\w+)/i;
const overview =
  /^readme\.md$|Application\.java$|(?:^|\/)(main|index|app|layout|page|router|api|routes)\.[a-z]+$|(?:Auth|User|Health)Controller\.java$/i;
function tokens(ticket) {
  const terms = [...new Set(ticket.toLowerCase().match(/[a-z0-9_]{3,}/g) || [])]
    .filter((t) => !noise.has(t))
    .slice(0, 18);
  if (terms.some((t) => ['login', 'signin', 'authentication', 'auth'].includes(t)))
    terms.push('auth', 'login', 'signin');
  return [...new Set(terms)];
}
function scoreText(text, terms) {
  const lower = text.toLowerCase();
  return terms.reduce((n, t) => n + Number(lower.includes(t)), 0);
}
function bestLines(text, terms, kind) {
  const lines = text.split(/\r?\n/);
  let best = -1,
    at = 0;
  for (const [i, line] of lines.entries()) {
    const hits = scoreText(line, terms);
    const declaration =
      /\b(class|function|interface|func|def|export|public|async|const)\b|@\w+Mapping|@SpringBootApplication|\brouter\./.test(
        line,
      );
    const score =
      hits * 8 +
      (declaration ? 3 : 0) +
      (/^\s*(import|package)\b/.test(line) ? -3 : 0) +
      (kind === 'locate' && /Mapping|router\.|\.get\(|\.post\(/.test(line) ? 4 : 0);
    if (score > best) {
      best = score;
      at = i;
    }
  }
  const start = Math.max(0, at - 4);
  const excerpt = [];
  let length = 0;
  for (const line of lines.slice(start, start + 28)) {
    const safe = sensitive.test(line) ? '[redacted]' : line.slice(0, 220);
    if (length + safe.length > 1600 && excerpt.length >= 6) break;
    excerpt.push(safe);
    length += safe.length + 1;
  }
  return {start: start + 1, end: start + excerpt.length, text: excerpt.join('\n')};
}
export async function retrieve(root, commit, ticket, kind, git, eligible) {
  const terms = tokens(ticket);
  const tree = await git(root, ['ls-tree', '-rlz', commit]);
  const candidates = [];
  for (const entry of tree.toString().split('\0')) {
    const m = /^100(?:644|755) blob ([a-f0-9]+)\s+(\d+)\t(.+)$/.exec(entry);
    if (!m) continue;
    const [, hash, size, path] = m;
    if (
      !eligible(path) ||
      Number(size) > 131072 ||
      !Number(size) ||
      path.split('/').some((part) => sensitive.test(part)) ||
      /config\.|\.lock$|\.sql$|\.env|\.min\.|fixtures?\/|\/seeds?\/|\.snap$/i.test(path)
    )
      continue;
    const filename = basename(path);
    const title = scoreText(filename, terms) * 9 + scoreText(path, terms) * 2;
    const overviewScore = overview.test(path) ? 12 : 0;
    const score = title + (kind === 'overview' ? overviewScore : 0);
    candidates.push({path, hash, size: Number(size), score});
  }
  candidates.sort((a, b) => b.score - a.score || a.path.length - b.path.length);
  let bytes = 0;
  const files = candidates.slice(0, 1600).filter((f) => {
    if (bytes + f.size > 16 * 1024 * 1024) return false;
    bytes += f.size;
    return true;
  });
  if (!files.length) return [];
  const data = await git(
    root,
    ['cat-file', '--batch'],
    files.map((f) => f.hash + '\n').join(''),
  );
  let pos = 0;
  const results = [];
  for (const f of files) {
    const end = data.indexOf(10, pos);
    if (data.toString('ascii', pos, end) !== f.hash + ' blob ' + f.size)
      throw Error('Git object unavailable');
    const text = data.toString('utf8', end + 1, end + 1 + f.size);
    pos = end + 2 + f.size;
    if (text.includes('\0') || /-----BEGIN [A-Z ]*PRIVATE KEY/.test(text)) continue;
    const content = scoreText(text, terms);
    if (!f.score && !content && kind !== 'overview') continue;
    const test = /test|spec/i.test(f.path);
    const module = /controller|service|repository|route|handler/i.test(basename(f.path));
    const score =
      f.score +
      content * 4 +
      (module ? 3 : 0) +
      (test ? (kind === 'qa' ? 5 : -8) : 0) +
      (kind === 'locate' && /controller|router/i.test(f.path) ? 5 : 0);
    results.push({...f, score, text});
  }
  results.sort((a, b) => b.score - a.score || a.path.length - b.path.length);
  const chosen = [],
    seen = new Set();
  if (kind === 'flow' || kind === 'locate' || kind === 'bug') {
    for (const pattern of [/controller|router/i, /service/i, /\.(tsx?|jsx?|vue)$/i]) {
      const file = results.find(
        (f) => pattern.test(f.path) && !seen.has(f.hash) && f.score >= 10,
      );
      if (file) {
        seen.add(file.hash);
        chosen.push(file);
      }
    }
  }
  if (kind === 'overview') {
    for (const pattern of [
      /^readme\.md$/i,
      /Application\.java$|\/main\./i,
      /controller/i,
      /service/i,
      /\.(tsx?|jsx?|vue)$/i,
      /repository/i,
    ]) {
      const file = results.find((f) => pattern.test(f.path) && !seen.has(f.hash));
      if (file) {
        seen.add(file.hash);
        chosen.push(file);
      }
    }
  }
  for (const f of results) {
    if (chosen.length >= 6) break;
    if (seen.has(f.hash)) continue;
    seen.add(f.hash);
    chosen.push(f);
  }
  return chosen.map((f) => ({path: f.path, ...bestLines(f.text, terms, kind)}));
}
