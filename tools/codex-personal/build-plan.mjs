import {ReviewError} from './reviews.mjs';
function ensure(test, message) {
  if (!test) throw new ReviewError(message);
}
function parse(value) {
  try {
    return JSON.parse(value);
  } catch {
    throw new ReviewError('Invalid JSON manifest or browser test plan.');
  }
}
export function dependencies(runtime, files) {
  const file = (path) => files.find((f) => f.path === path)?.content;
  const deps = {};
  if (file('package.json')) {
    const pkg = parse(file('package.json'));
    ensure(
      runtime === 'node' &&
        pkg &&
        typeof pkg === 'object' &&
        !Array.isArray(pkg) &&
        !pkg.workspaces &&
        !pkg.overrides &&
        !pkg.optionalDependencies &&
        !pkg.peerDependencies &&
        !pkg.scripts,
      'Use a root package.json with dependencies and devDependencies only, without scripts.',
    );
    for (const map of [pkg.dependencies, pkg.devDependencies]) {
      if (map === undefined) continue;
      ensure(map && typeof map === 'object' && !Array.isArray(map), 'Invalid dependency map.');
      for (const [key, value] of Object.entries(map)) {
        ensure(
          /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(key) &&
            key.length < 160 &&
            !Object.hasOwn(deps, key) &&
            typeof value === 'string' &&
            /^\d+\.\d+\.\d+$/.test(value),
          'Use exact npm versions for ' + key.slice(0, 120),
        );
        deps[key] = value;
      }
    }
  }
  if (file('requirements.txt')) {
    ensure(runtime === 'python', 'Use one dependency runtime.');
    for (const line of file('requirements.txt')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)) {
      const parts = /^([a-zA-Z0-9][a-zA-Z0-9._-]{0,100})==(\d+(?:\.\d+){1,4})$/.exec(line);
      ensure(
        parts && !Object.hasOwn(deps, parts[1]),
        'Use one pinned package==version per line in requirements.txt.',
      );
      deps[parts[1]] = parts[2];
    }
  }
  ensure(
    Object.keys(deps).length <= 60 && JSON.stringify(deps).length <= 8000,
    'Too many direct dependencies.',
  );
  return deps;
}
export class BrowserPlanError extends ReviewError {}

export function browserSteps(files) {
  const plan = files.find((f) => f.path === 'browser.qa.json');
  if (!plan) return [];
  let steps;
  try {
    steps = JSON.parse(plan.content);
  } catch {
    throw new BrowserPlanError('Return valid JSON in browser.qa.json.');
  }
  if (Array.isArray(steps) && steps.some((s) => s?.selector?.length > 200))
    throw new BrowserPlanError('Use simple CSS selectors of at most 200 characters each.');
  if (!(
    Array.isArray(steps) &&
      steps.length > 0 &&
      steps.length <= 24 &&
      steps.some((s) => s?.action === 'text' || s?.action === 'visible') &&
      steps.every(
        (s) =>
          ['fill', 'click', 'text', 'visible', 'select'].includes(s?.action) &&
          typeof s.selector === 'string' &&
          s.selector.trim() &&
          s.selector.length <= 200 &&
          (['click', 'visible'].includes(s.action) ||
            (typeof s.value === 'string' &&
              s.value.length <= 2000 &&
              (s.action !== 'text' || s.value.trim()))),
      )
  ))
    throw new BrowserPlanError('Provide 1–24 valid browser actions with a visible or text assertion.');
  return steps;
}
export function batches(files) {
  const parts = [[]];
  let size = 0;
  for (const f of files) {
    const bytes = Buffer.byteLength(JSON.stringify(f));
    if (size && size + bytes > 96000) {
      parts.push([]);
      size = 0;
    }
    parts.at(-1).push(f);
    size += bytes;
  }
  return parts;
}
export function sourceContext(s) {
  const d = s.delivery;
  const chunks = batches(d.files);
  if (chunks.length === 1) return {files: d.files};
  const manifest = d.files.map((f) => f.path);
  if (s.stage === 'codeReview')
    return {
      manifest,
      files: chunks[d.batch || 0],
      part: (d.batch || 0) + 1,
      parts: chunks.length,
    };
  const targets = JSON.stringify([d.tasks[d.cursor], d.findings, d.guidance]).toLowerCase();
  const score = ({path}) =>
    targets.includes(path.toLowerCase())
      ? 10
      : /^(index\.html|package\.json|requirements\.txt)$/.test(path)
        ? 8
        : /\b(index|main|app|server)\./i.test(path)
          ? 5
          : 1;
  let remaining = 116000;
  const files = d.files
    .slice()
    .reverse()
    .sort((a, b) => score(b) - score(a))
    .filter((f) => {
      const n = Buffer.byteLength(JSON.stringify(f));
      if (n > remaining) return false;
      remaining -= n;
      return true;
    });
  return {manifest, files};
}
