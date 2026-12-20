import {dataRoot} from './storage.mjs';
import {releaseActions, releaseAction} from './release.mjs';
import {previewURL} from './deploy.mjs';
import {runner} from './qa-runner.mjs';
import {createProduct, productAction, runProduct} from './products.mjs';
import {withEvidence} from './routing.mjs';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {manager, registry, AccountError} from './accounts.mjs';
import {projectStore, ProjectError} from './projects.mjs';
import {ask, AllowancePause} from './codex.mjs';
import {workflowAgent, runWorkflow, aeosInvoker} from './workflow.mjs';
import {
  claimDue,
  scheduleTechnical,
  checkpoint,
  journal,
  importReview,
  decide,
  continueReview,
  ReviewError,
} from './reviews.mjs';

const port = process.env.AEOS_PERSONAL_PORT === '3286' ? 3286 : 3285;
const host = '127.0.0.1:' + port;
const agent = 'ticket-analyst-codex';
const personalAgents = [agent, 'ticket-analyst', workflowAgent];
const prompt = readFileSync(new URL('./prompt.txt', import.meta.url), 'utf8').trim();
const history = new Map();
const projects = projectStore();
const products = journal(
  join(dataRoot(), 'products'),
);
let active;
let accountsInstance;
const accounts = () => (accountsInstance ??= manager(registry()));
let records;
const reviews = () => (records ??= journal());

function remember(parent, result) {
  active.pending = reviews().save({
    ...scheduleTechnical(checkpoint(parent, result.steps)),
    profile: active.profile,
  });
  return 'http://' + host + '/reviews?id=' + parent.name;
}

export function isPersonal(query, namespace) {
  return (
    namespace === 'default' &&
    query?.target?.type === 'agent' &&
    personalAgents.includes(query.target.name) &&
    typeof query.name === 'string' &&
    /^[a-z0-9][a-z0-9.-]{0,251}[a-z0-9]$/.test(query.name) &&
    typeof query.input === 'string' &&
    query.input.trim().length > 0 &&
    query.input.length <= (query.target.name === workflowAgent ? 4000 : 12000) &&
    !query.overrides?.length &&
    !query.parameters?.length
  );
}

export function checkDispatch(expected, received) {
  if (received?.name !== expected.name || received.input !== expected.input)
    throw Error('AEOS dispatch did not match the dashboard request');
}

export function connection(command, options = [], namespace = 'default') {
  if (!['default', 'aeos-relay'].includes(namespace)) throw Error('Unknown namespace');
  const ssh = join(process.env.WINDIR, 'System32', 'OpenSSH', 'ssh.exe');
  const key = process.env.AEOS_SSH_KEY || join(homedir(), '.ssh', 'id_ed25519');
  const target = process.env.AEOS_SSH_TARGET || 'aeos-host';
  return spawn(
    ssh,
    [
      '-T',
      '-o',
      'BatchMode=yes',
      '-o',
      'IdentitiesOnly=yes',
      '-o',
      'StrictHostKeyChecking=yes',
      '-o',
      'ConnectTimeout=8',
      '-o',
      'ServerAliveInterval=30',
      '-o',
      'ExitOnForwardFailure=yes',
      '-i',
      key,
      ...options,
      ...(command ? [] : ['-N']),
      target,
      ...(command ? ['wsl.exe -d Ubuntu-24.04 -u root -- kubectl -n ' + namespace + ' ' + command] : []),
    ],
    {windowsHide: true, stdio: ['pipe', 'pipe', 'ignore']},
  );
}

async function dashboardReady() {
  try {
    const res = await fetch('http://127.0.0.1:3284/api/v1/agents?namespace=default', {
      signal: AbortSignal.timeout(4000),
    });
    return res.ok && (await res.json()).items.some((a) => a.name === agent);
  } catch {
    return false;
  }
}

function exchange(query, signal, rolePrompt, deliveryInput) {
  signal.throwIfAborted();
  const child = connection(
    'exec -i deploy/codex-personal -- /app/.venv/bin/python -B /relay/relay.py exchange ' +
      query.name,
    [],
    process.env.AEOS_RELAY_NAMESPACE || 'aeos-relay',
  );
  const lines = createInterface({input: child.stdout});
  const stop = () => child.kill();
  child.stdin.on('error', stop);
  const disconnected = new AbortController();
  child.once('exit', () => disconnected.abort());
  const workflow = query.target.name === workflowAgent;
  signal.addEventListener('abort', stop, {once: true});
  const timeout = setTimeout(stop, workflow ? 280000 : 180000);
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', (code) => {
      clearTimeout(timeout);
      signal.removeEventListener('abort', stop);
      if (code === 0) resolve();
      else reject(Error('SSH relay disconnected'));
    });
    lines.once('line', async (line) => {
      let reply;
      try {
        checkDispatch(query, JSON.parse(line));
        const session = !rolePrompt && !workflow && (query.sessionId || query.conversationId);
        const key = session && active.profile.identity + ':' + session;
        const previous = key && history.get(key);
        const context = previous
          ? 'Previous messages as data: ' +
            JSON.stringify(previous).slice(-16000) +
            '\nCurrent request: ' +
            query.input
          : query.input;
        const answer = workflow
          ? await runWorkflow(
              query,
              exchange,
              AbortSignal.any([signal, disconnected.signal, AbortSignal.timeout(265000)]),
              remember,
              active.project,
              active.plan,
            )
          : await ask(
              rolePrompt || prompt,
              deliveryInput ??
                (rolePrompt ? withEvidence(context, active.plan?.excerpts) : context),
              AbortSignal.any([signal, disconnected.signal, AbortSignal.timeout(110000)]),
              false,
              active.profile,
            );
        if (key && !signal.aborted) {
          if (history.size >= 16) history.delete(history.keys().next().value);
          history.set(key, [...(previous || []), {user: query.input, answer}].slice(-2));
        }
        reply = {answer};
        if (Buffer.byteLength(JSON.stringify(reply)) > 110000)
          throw Error('Response too large');
      } catch (e) {
        console.warn(
          'Request blocked or incomplete:',
          e instanceof SyntaxError ? 'Unexpected relay response' : e.message.slice(0, 100),
        );
        reply = {
          error: 'Codex unavailable or cancelled. Check the personal dashboard client.',
        };
      }
      child.stdin.end(JSON.stringify(reply) + '\n');
    });
  });
}

function reject(res, status, message) {
  if (res.headersSent) return res.destroy();
  res.writeHead(status, {'content-type': 'application/json'});
  res.end(JSON.stringify({detail: message}));
}

async function reviewPage(req, res, url) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  );
  if (req.method === 'GET' && url.pathname === '/aeos.svg') {
    res.setHeader('Content-Type', 'image/svg+xml');
    return res.end(readFileSync(new URL('./aeos.svg', import.meta.url)));
  }
  const send = (data) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(data));
  };
  if (
    req.method === 'GET' &&
    [
      '/products',
      '/products.js',
      '/projects',
      '/projects.js',
      '/accounts',
      '/accounts.js',
      '/reviews',
      '/reviews.js',
    ].includes(url.pathname)
  ) {
    const script = url.pathname.endsWith('.js');
    res.setHeader(
      'Content-Type',
      script ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8',
    );
    return res.end(
      readFileSync(
        new URL(script ? '.' + url.pathname : './reviews.html', import.meta.url),
        'utf8',
      ).replace(
        '<script src="/reviews.js">',
        url.pathname === '/products'
          ? '<script src="/products.js">'
          : url.pathname === '/projects'
            ? '<script src="/projects.js">'
            : url.pathname === '/accounts'
              ? '<script src="/accounts.js">'
              : '<script src="/reviews.js">',
      ),
    );
  }
  if (url.pathname === '/products/state') {
    const id = url.searchParams.get('id');
    const view = (s) => ({
      ...s,
      live: active?.productId === s.id,
      releasing: active?.releaseId === s.id ? active.action : null,
      previewURL: previewURL(s),
    });
    if (req.method === 'GET') {
      if (!id) return send(products.list());
      const product = products.read(id);
      if (!product) return reject(res, 404, 'Product not found.');
      return send(view(product));
    }
    if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json')
      return reject(res, 400, 'Expected JSON');
    req.setEncoding('utf8');
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 30000) return reject(res, 413, 'Too large');
    }
    const body = JSON.parse(raw);
    if (active || accounts().busy())
      return reject(res, 409, 'Wait for the active run to finish.');
    let state;
    if (id && releaseActions.includes(body.action)) {
      const previous = products.read(id);
      active = {releaseId: id, action: body.action};
      try {
        state = await releaseAction(previous, body, products, connection);
      } catch (e) {
        const last = products.read(id);
        const message =
          e instanceof ReviewError
            ? e.message
            : 'Release interrupted. Refresh the product before retrying.';
        if (!last || !last.release || last.version === previous?.version)
          throw new ReviewError(message);
        state = products.save({...last, release: {...last.release, error: message}});
      } finally {
        active = null;
      }
      return send(view(state));
    }
    if (!id && body.action === 'create') {
      if (!body.identity) return reject(res, 400, 'Choose a ready account.');
      active = {creating: true};
      try {
        const profile = await accounts().select(body.slot, body.identity);
        state = products.save(createProduct(body, profile));
      } catch (e) {
        if (e instanceof AccountError)
          return reject(res, 409, 'Check your account and refresh usage.');
        throw e;
      } finally {
        active = null;
      }
    } else {
      if (!id) return reject(res, 400, 'Missing product.');
      state = products.save(productAction(products.read(id), body));
    }
    if (state.status === 'running') startRework(state, true);
    return send(view(state));
  }
  if (url.pathname === '/projects/state') {
    if (req.method === 'GET') return send(projects.list());
    if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json')
      return reject(res, 400, 'Expected JSON');
    req.setEncoding('utf8');
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 30000) return reject(res, 413, 'Too large');
    }
    const body = JSON.parse(raw);
    if (body.action === 'route') {
      if (
        typeof body.ticket !== 'string' ||
        body.ticket.length > 4000 ||
        typeof body.mode !== 'string' ||
        typeof body.ref !== 'string'
      )
        return reject(res, 400, 'Invalid question');
      return send(await projects.plan(body.ref, body.ticket, body.mode, body.source === true));
    }
    if (body.action === 'preview') {
      if (
        typeof body.ref !== 'string' ||
        typeof body.ticket !== 'string' ||
        body.ticket.length > 4000
      )
        return reject(res, 400, 'Invalid project preview');
      return send(await projects.select(body.ref, body.ticket));
    }
    return send(await projects.change(body));
  }
  if (url.pathname === '/accounts/state') {
    if (req.method === 'GET')
      return send(
        url.searchParams.has('pending')
          ? {slot: accounts().pending()}
          : await accounts().list(),
      );
    if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json')
      return reject(res, 400, 'Expected JSON');
    req.setEncoding('utf8');
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 512) return reject(res, 413, 'Too large');
    }
    const data = JSON.parse(raw);
    if (data.action === 'search') return send(accounts().matches(data.term));
    if (active && ['remove', 'login', 'add'].includes(data.action))
      return reject(res, 409, 'Wait for the active workflow');
    try {
      const changed = await accounts().change(
        data,
        (slot) =>
          products
            .list()
            .some(
              (p) =>
                !['approved', 'rejected', 'completed', 'stopped'].includes(p.status) &&
                products.read(p.id).profile?.slot === slot,
            ) ||
          reviews()
            .list()
            .some(
              (r) =>
                !['approved', 'rejected'].includes(r.status) &&
                reviews().read(r.id).profile?.slot === slot,
            ),
      );
      return send({ok: true, slot: changed?.slot});
    } catch (e) {
      return reject(
        res,
        409,
        e instanceof AccountError ? e.message : 'Unable to save account settings',
      );
    }
  }
  if (url.pathname !== '/reviews/state') return reject(res, 404, 'Unknown page');
  const id = url.searchParams.get('id');
  const db = reviews();
  const view = (state) => ({...state, live: active?.reviewId === id});
  if (req.method === 'GET') {
    if (!id) return send(db.list());
    const state = db.read(id);
    if (!state) return reject(res, 404, 'Review not found. Import the original query first.');
    return send(view(state));
  }
  if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json')
    return reject(res, 400, 'Expected JSON');
  let text = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 20000) return reject(res, 413, 'Feedback too long');
  }
  const body = JSON.parse(text);
  const previous = db.read(id);
  if (body.action === 'import') return send(view(previous || db.save(await importReview(id))));
  if (active || accounts().busy())
    return reject(res, 409, 'Wait for the active run to finish');
  let state;
  if (body.action === 'bind') {
    if (
      previous?.profile ||
      previous?.version !== body.version ||
      !['running', 'feedback', 'signoff'].includes(previous?.status) ||
      body.confirmed !== true ||
      !body.identity
    )
      return reject(res, 409, 'Refresh before choosing an account');
    let profile;
    try {
      profile = await accounts().select(body.slot, body.identity, true);
    } catch {
      return reject(res, 409, 'Refresh the account list and verify the original login.');
    }
    return send(view(db.save({...previous, profile})));
  }
  if (['retry', 'resume'].includes(body.action) && !previous?.profile)
    return reject(res, 409, 'Choose the original workflow account first');
  if (body.action === 'retry') {
    if (
      !previous ||
      body.version !== previous.version ||
      previous.status !== 'running' ||
      body.confirmed !== true
    )
      return reject(res, 409, 'Refresh before retrying');
    state = db.save({...previous, error: null, retryAt: null});
  } else state = db.save(decide(previous, body));
  startRework(state);
  return send(view(state));
}

function resumeDue() {
  if (active || accounts().busy() || accounts().pending()) return;
  try {
    for (const db of [products, reviews()]) {
      for (const {id, status} of db.list()) {
        if (status !== 'running') continue;
        const claimed = claimDue(db, id);
        if (claimed) {
          startRework(claimed, db === products);
          return;
        }
      }
    }
  } catch (e) {
    console.error('Cannot claim scheduled review', e.message);
  }
}

function startRework(state, greenfield = false) {
  const db = greenfield ? products : reviews(),
    id = state.id;
  if (state.status === 'running') {
    if (!state.profile?.identity)
      throw new ReviewError('Confirm the original workflow account first');
    const controller = new AbortController();
    active = {
      ...(greenfield ? {productId: id} : {reviewId: id}),
      controller,
      profile: state.profile,
    };
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(greenfield ? 5400000 : 1680000),
    ]);
    const invoke = async (role, fields, n, runId, payload) => {
      await ask(
        prompt,
        '',
        AbortSignal.any([signal, AbortSignal.timeout(20000)]),
        true,
        state.profile,
      );
      const dispatch = payload
        ? (query, signal, rolePrompt) =>
            exchange(query, signal, rolePrompt, JSON.stringify(payload))
        : exchange;
      const result = await aeosInvoker({name: id}, dispatch, signal, runId)(role, fields, n);
      if (greenfield && fields.stage === 'discovery') {
        try {
          accounts().record(state.profile);
        } catch {
          console.warn('Could not save the last product account.');
        }
      }
      return result;
    };
    const run = greenfield ? runProduct : continueReview;
    run(state, db.save, invoke, signal, ...(greenfield ? [undefined, runner(connection)] : []))
      .catch((e) => {
        const last = db.read(id);
        if (last.status === 'running')
          db.save({
            ...last,
            retryAt: e instanceof AllowancePause ? e.retryAt : null,
            error:
              e instanceof ReviewError || e instanceof AllowancePause
                ? e.message
                : 'Step interrupted. Check the tunnel and Codex allowance before retrying.',
          });
      })
      .catch(() => console.error('Could not save review progress'))
      .finally(() => {
        active = null;
      });
  }
}
export function allowed(headers, method) {
  return (
    headers.host === host &&
    (!headers['sec-fetch-site'] ||
      ['same-origin', 'none'].includes(headers['sec-fetch-site'])) &&
    (['GET', 'HEAD'].includes(method) || headers.origin === 'http://' + host)
  );
}

async function proxy(req, res) {
  if (!allowed(req.headers, req.method) || !/^\/(?!\/)/.test(req.url))
    return reject(res, 403, 'Use the personal dashboard directly');
  const url = new URL(req.url, 'http://' + host);
  if (
    [
      '/products',
      '/products.js',
      '/projects',
      '/projects.js',
      '/products/state',
      '/projects/state',
      '/accounts',
      '/accounts.js',
      '/accounts/state',
      '/reviews',
      '/reviews.js',
      '/aeos.svg',
      '/reviews/state',
    ].includes(url.pathname)
  )
    return reviewPage(req, res, url).catch((e) =>
      reject(
        res,
        400,
        e instanceof ReviewError || e instanceof ProjectError
          ? e.message
          : 'Unable to load or save review. Check the AEOS connection.',
      ),
    );
  let body, query;
  if (req.method === 'POST' && /^\/api\/v1\/queries\/?$/.test(url.pathname)) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 1048576) return reject(res, 413, 'Query too large');
      chunks.push(chunk);
    }
    body = Buffer.concat(chunks);
    const data = JSON.parse(body);
    if (personalAgents.includes(data?.target?.name)) {
      if (!isPersonal(data, url.searchParams.get('namespace') || 'default'))
        return reject(
          res,
          400,
          'Use plain text in default. Limit review tickets to 4000 characters and single requests to 12000.',
        );
      if (active) return reject(res, 409, 'Wait for the current Codex query');
      query = data;
      active = {name: query.name, controller: new AbortController()};
      try {
        const ref = req.headers['x-aeos-project'];
        const mode = req.headers['x-aeos-route'] || 'auto';
        const digest = req.headers['x-aeos-evidence'];
        if (data.target.name === workflowAgent) {
          active.plan = await projects.plan(ref, data.input, mode, Boolean(digest));
          if (digest && (!ref || digest !== active.plan.digest))
            throw new ProjectError('Source preview changed. Review the excerpts again.');
          active.project = active.plan.project;
        } else if (ref || digest)
          throw new ProjectError('Use the workflow coordinator to select a project.');
        const selected = req.headers['x-aeos-profile'];
        const preferred = accounts().defaultProfile();
        const [slot, identity] = selected
          ? selected.split(':')
          : [preferred.slot, preferred.identity];
        if (selected && !identity) throw Error('Missing identity');
        active.profile = await accounts().select(Number(slot), identity);
      } catch (e) {
        active = null;
        if (e instanceof ProjectError) return reject(res, 409, e.message);
        return reject(
          res,
          409,
          'Check the selected Plus account and its usage before starting.',
        );
      }
    }
  }
  const headers = {...req.headers, host: '127.0.0.1:3284'};
  delete headers['x-aeos-profile'];
  delete headers['x-aeos-project'];
  delete headers['x-aeos-evidence'];
  delete headers['x-aeos-route'];
  if (headers.origin) headers.origin = 'http://127.0.0.1:3284';
  const upstream = http.request(
    {hostname: '127.0.0.1', port: 3284, path: req.url, method: req.method, headers},
    (response) => {
      if (query) {
        if (response.statusCode >= 200 && response.statusCode < 300) {
          try {
            accounts().record(active.profile);
          } catch {
            console.warn('Could not save the last workflow account.');
          }
          exchange(query, active.controller.signal)
            .catch((e) => console.error(e.message))
            .finally(() => {
              const pending = active?.pending;
              active = null;
              if (pending) startRework(pending);
            });
        } else active = null;
      }
      if (
        active &&
        req.method === 'PATCH' &&
        url.pathname === '/api/v1/queries/' + active.name + '/cancel' &&
        response.statusCode < 300
      )
        active.controller.abort();
      res.writeHead(response.statusCode, {...response.headers, 'x-frame-options': 'DENY'});
      response.pipe(res);
      response.on('error', () => res.destroy());
      res.on('close', () => response.destroy());
    },
  );
  upstream.on('error', () => {
    if (query && !res.headersSent) active = null;
    reject(res, 502, 'Reconnect the AEOS dashboard tunnel on port 3284');
  });
  if (body) upstream.end(body);
  else req.pipe(upstream);
}

export async function start() {
  try {
    await ask(prompt, '', AbortSignal.timeout(20000), true, accounts().defaultProfile());
  } catch (e) {
    if (process.argv.includes('--check')) throw e;
    console.log(e.message);
  }
  const server = http.createServer((req, res) =>
    proxy(req, res).catch(() => reject(res, 400, 'Invalid request')),
  );
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let tunnel;
  if (!(await dashboardReady())) {
    const forward = ['-L', '127.0.0.1:3284:127.0.0.1:3284'];
    tunnel = connection(null, forward);
    let ready = false;
    for (let i = 0; i < 4 && tunnel.exitCode === null; i++) {
      await delay(750);
      if (await dashboardReady()) {
        ready = true;
        break;
      }
    }
    if (!ready) {
      if (tunnel.exitCode === null) {
        const closed = new Promise((resolve) => tunnel.once('close', resolve));
        tunnel.kill();
        await closed;
      }
      tunnel = connection(
        'port-forward --address 127.0.0.1 svc/aeos-dashboard 3284:3000',
        forward,
      );
    }
    process.on('exit', () => tunnel.kill());
    tunnel.stdout.resume();
    tunnel.on('exit', () => {
      console.error('Dashboard tunnel closed. Restart this launcher.');
      process.exit(1);
    });
    for (let i = 0; i < 8; i++) {
      await delay(1000);
      if (await dashboardReady()) break;
      if (i === 7) throw Error('Dashboard or Codex agent unavailable');
    }
  }
  const server = await start();
  const link = 'http://' + host + '/reviews';
  if (process.argv.includes('--check')) {
    try {
      const page = await fetch(link, {signal: AbortSignal.timeout(15000)});
      if (!page.ok || !(await page.text()).includes('<html'))
        throw Error('Cannot load dashboard page');
      console.log('Dashboard reachable', link);
    } finally {
      server.close();
      if (tunnel) {
        tunnel.removeAllListeners('exit');
        tunnel.kill();
      }
    }
  } else {
    resumeDue();
    const wake = setInterval(resumeDue, 30000);
    server.once('close', () => clearInterval(wake));
    console.log('Keep this window open. Press Ctrl+C to stop.\n' + link);
    if (process.platform === 'win32' && !process.argv.includes('--no-open'))
      spawn(join(process.env.WINDIR, 'explorer.exe'), [link], {stdio: 'ignore'}).on(
        'error',
        () => {},
      );
  }
}
