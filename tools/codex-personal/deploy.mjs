import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createServer} from 'node:net';
import {gunzipSync} from 'node:zlib';
import {setTimeout as delay} from 'node:timers/promises';
import {images, runner} from './qa-runner.mjs';
import {ReviewError} from './reviews.mjs';
import {verifiedSource} from './github.mjs';
const previews = new Map();
const fail = (msg) => {
  throw new ReviewError(msg);
};
export function deployment(commit, bundle) {
  if (
    !/^[a-f0-9]{40}$/.test(commit) ||
    !bundle ||
    bundle.length > 680000 ||
    !/^[a-zA-Z0-9+/=]+$/.test(bundle)
  )
    fail('Invalid deployment artifact.');
  const assets = JSON.parse(
    gunzipSync(Buffer.from(bundle, 'base64'), {maxOutputLength: 8000000}),
  );
  if (
    !assets.some((a) => a.name === 'index.html' && a.contentType === 'text/html') ||
    !assets.every(
      (a) =>
        typeof a.body === 'string' &&
        [
          'text/html',
          'text/css',
          'application/json',
          'application/manifest+json',
          'text/javascript',
        ].includes(a.contentType),
    )
  )
    fail('Invalid web bundle.');
  const name = 'aeos-web-' + commit.slice(0, 20);
  const labels = {app: 'aeos-delivery-qa', 'aeos-build': name};
  const digest = createHash('sha256').update(bundle).digest('hex');
  const command = [
    'node',
    '-e',
    readFileSync(new URL('./web-server.cjs', import.meta.url), 'utf8'),
    ...bundle.match(/.{1,64000}/g),
  ];
  return {
    apiVersion: 'apps/v1',
    kind: 'Deployment',
    metadata: {name, annotations: {'aeos.local/commit': commit, 'aeos.local/bundle': digest}},
    spec: {
      replicas: 1,
      selector: {matchLabels: labels},
      template: {
        metadata: {labels},
        spec: {
          automountServiceAccountToken: false,
          enableServiceLinks: false,
          terminationGracePeriodSeconds: 2,
          securityContext: {
            runAsNonRoot: true,
            runAsUser: 10001,
            runAsGroup: 10001,
            seccompProfile: {type: 'RuntimeDefault'},
          },
          containers: [
            {
              name: 'web',
              command,
              image: images.node,
              ports: [{containerPort: 8080}],
              securityContext: {
                allowPrivilegeEscalation: false,
                readOnlyRootFilesystem: true,
                capabilities: {drop: ['ALL']},
              },
              resources: {
                requests: {cpu: '10m', memory: '32Mi'},
                limits: {cpu: '250m', memory: '128Mi'},
              },
              readinessProbe: {httpGet: {path: '/', port: 8080}, periodSeconds: 3},
            },
          ],
        },
      },
    },
  };
}
export function kubectl(connection) {
  return (command, input = '') =>
    new Promise((resolve, reject) => {
      const child = connection(command);
      const timer = setTimeout(() => child.kill(), 115000);
      let out = '';
      child.stdout.setEncoding('utf8').on('data', (chunk) => (out += chunk));
      child.on('error', () => reject(new ReviewError('Spare laptop unavailable.')));
      child.stdin.on('error', () => child.kill());
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code !== 0)
          reject(
            new ReviewError('Kubernetes command failed. Check the spare laptop and retry.'),
          );
        else resolve(out.trim());
      });
      child.stdin.end(input);
    });
}
export async function deploy(s, connection, verify) {
  const files = verifiedSource(s);
  if (
    !s.release?.deployApprovedAt ||
    !s.release.number ||
    s.release.commit !== s.delivery.commit ||
    s.delivery.runtime !== 'node' ||
    !files.some((f) => f.path === 'index.html') ||
    !files.some((f) => f.path === 'browser.qa.json')
  )
    fail('Approve a browser-tested web application first.');
  const result = await runner(connection)('node', files, new AbortController().signal, true);
  if (!result.passed || !result.bundle)
    fail('Deployment QA failed. ' + result.summary.slice(-450));
  const spec = deployment(s.delivery.commit, result.bundle);
  const name = spec.metadata.name;
  const client = kubectl(connection);
  await verify();
  const existing = await client('get deployment ' + name + ' --ignore-not-found -o json');
  if (existing) {
    const item = JSON.parse(existing);
    if (
      item.metadata.annotations?.['aeos.local/bundle'] !==
        spec.metadata.annotations['aeos.local/bundle'] ||
      item.metadata.annotations?.['aeos.local/commit'] !== s.delivery.commit
    )
      fail('An existing deployment differs. Nothing was replaced.');
  } else await client('create -f -', JSON.stringify(spec));
  await client('rollout status deployment/' + name + ' --timeout=90s');
  return {
    name,
    uid: await client('get deployment ' + name + ' -o jsonpath={.metadata.uid}'),
    at: new Date().toISOString(),
    checks: result.checks.map((c) => c.job),
  };
}
export function previewURL(s) {
  return previews.get(s.release?.deployment?.uid)?.url;
}
export async function openPreview(s, connection) {
  const {name, uid} = s.release?.deployment || {};
  if (
    !uid ||
    !/^aeos-web-[a-f0-9]{20}$/.test(name) ||
    name !== 'aeos-web-' + s.delivery.commit.slice(0, 20)
  )
    fail('Deploy this application first.');
  if (previewURL(s)) return;
  if (
    (await kubectl(connection)('get deployment ' + name + ' -o jsonpath={.metadata.uid}')) !==
    uid
  )
    fail('Deployment identity changed.');
  const remote = connection('port-forward --address 127.0.0.1 deployment/' + name + ' :8080');
  let tunnel;
  const close = () => {
    previews.delete(uid);
    if (remote.exitCode === null && !remote.killed) remote.kill();
    if (tunnel && tunnel.exitCode === null && !tunnel.killed) tunnel.kill();
  };
  remote.once('close', close);
  remote.once('error', close);
  try {
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error()), 20000);
      let text = '';
      remote.stdout.on('data', (data) => {
        text += data;
        const m = text.match(/127\.0\.0\.1:(\d+) -> 8080/);
        if (m) {
          clearTimeout(timer);
          resolve(Number(m[1]));
        }
      });
      remote.once('close', () => {
        clearTimeout(timer);
        reject(Error());
      });
    });
    const local = await new Promise((resolve, reject) => {
      const server = createServer();
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const port = server.address().port;
        server.close(() => resolve(port));
      });
    });
    tunnel = connection(null, ['-L', '127.0.0.1:' + local + ':127.0.0.1:' + port]);
    tunnel.once('close', close);
    tunnel.once('error', close);
    const url = 'http://127.0.0.1:' + local + '/';
    for (let i = 0; i < 12; i++) {
      await delay(650);
      if (tunnel.exitCode !== null || remote.exitCode !== null) break;
      const res = await fetch(url, {method: 'HEAD', signal: AbortSignal.timeout(2000)}).catch(
        () => null,
      );
      if (res?.ok) {
        previews.set(uid, {url, close});
        return;
      }
    }
    throw Error();
  } catch {
    close();
    fail('Could not open the private SSH preview. Retry the connection.');
  }
}
process.on('exit', () => {
  for (const p of previews.values()) p.close();
});
