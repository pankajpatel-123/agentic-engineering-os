import {gzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {dependencies, browserSteps} from './build-plan.mjs';
import {setTimeout as delay} from 'node:timers/promises';
import {randomUUID} from 'node:crypto';
import {ReviewError} from './reviews.mjs';
import {validateFiles} from './delivery.mjs';

export const images = {
  node: 'docker.io/library/node@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400',
  python:
    'docker.io/library/python@sha256:3ed2b2d6f92e4b4fce1ae0ea0e6759f05799626387ec288962e947565ab7d3dc',
};
const browserImage =
  'mcr.microsoft.com/playwright@sha256:9bd26ad900bb5e0f4dee75839e957a89ae89c2b7ab1e76050e559790e946b948';
const unpack = {
  node: "const fs=require('node:fs');for(const f of JSON.parse(require('node:zlib').gunzipSync(Buffer.from(process.argv.slice(1).join(''),'base64')))){fs.mkdirSync(require('node:path').dirname(f.path),{recursive:true});fs.writeFileSync(f.path,f.content,{flag:'wx'})}if(fs.existsSync('/deps/node_modules'))fs.symlinkSync('/deps/node_modules','node_modules');require('node:child_process').execFileSync(process.execPath,['--experimental-strip-types','--test-reporter=tap','--test','qa.test.mjs'],{stdio:'inherit'})",
  python:
    "import sys,os,json,base64,pathlib,gzip\nfor f in json.loads(gzip.decompress(base64.b64decode(''.join(sys.argv[1:])))):\n p=pathlib.Path(f['path']);p.parent.mkdir(parents=True,exist_ok=True);p.write_text(f['content'])\nos.environ['PYTHONPATH']='/deps/python'\nos.execv(sys.executable,[sys.executable,'-B','-m','unittest','-v','test_qa.py'])",
};
const installNode = `const fs=require('node:fs')
const {execFileSync}=require('node:child_process')
function install(prefix,dependencies){
fs.mkdirSync(prefix,{recursive:true})
fs.writeFileSync(prefix+'/package.json',JSON.stringify({private:true,dependencies}))
execFileSync('npm',['install','--prefix',prefix,'--registry=https://registry.npmjs.org','--ignore-scripts','--no-audit','--no-fund','--fetch-retries=1','--cache=/tmp/cache'],{stdio:'inherit'})
}
const deps=JSON.parse(process.argv[1])
if(Object.keys(deps).length)install('/deps',deps)
if(process.argv[2]==='web')install('/deps/tools',{'playwright-core':'1.60.0',esbuild:'0.25.12'})
console.log('Dependencies installed')`;
const installPython =
  "import sys,json,subprocess;deps=json.loads(sys.argv[1]);subprocess.run([sys.executable,'-m','pip','--isolated','--disable-pip-version-check','install','--no-cache-dir','--target=/deps/python','--only-binary=:all:','--index-url=https://pypi.org/simple',*[k+'=='+v for k,v in deps.items()]],check=True);print('Dependencies installed')";
export function job(runtime, files, stage = 'testing', claim) {
  validateFiles(files);
  if (!Object.hasOwn(images, runtime)) throw new ReviewError('Unknown QA runtime.');
  const name = 'aeos-qa-' + randomUUID();
  const browser = stage === 'browser';
  const install = stage === 'dependencies';
  const chunks = gzipSync(JSON.stringify(files))
    .toString('base64')
    .match(/.{1,64000}/g);
  const web = files.some((f) => f.path === 'index.html');
  const deps = dependencies(runtime, files);
  const image = browser || (install && web) ? browserImage : images[runtime];
  const command = install
    ? runtime === 'python'
      ? ['python', '-I', '-c', installPython, JSON.stringify(deps)]
      : ['node', '-e', installNode, JSON.stringify(deps), web ? 'web' : 'unit']
    : browser
      ? [
          'node',
          '-e',
          readFileSync(new URL('./browser-check.cjs', import.meta.url), 'utf8'),
          ...chunks,
        ]
      : runtime === 'node'
        ? ['node', '-e', unpack.node, ...chunks]
        : ['python', '-I', '-c', unpack.python, ...chunks];
  const volumes = [{name: 'work', emptyDir: {sizeLimit: '256Mi'}}];
  const volumeMounts = [{name: 'work', mountPath: '/tmp'}];
  if (claim) {
    volumes.push({
      name: 'packages',
      persistentVolumeClaim: {claimName: claim, readOnly: !install},
    });
    volumeMounts.push({name: 'packages', mountPath: '/deps', readOnly: !install});
  }
  return {
    apiVersion: 'batch/v1',
    kind: 'Job',
    metadata: {name},
    spec: {
      ttlSecondsAfterFinished: install ? 600 : 120,
      activeDeadlineSeconds: install ? 210 : 100,
      backoffLimit: 0,
      template: {
        metadata: {labels: {app: install ? 'aeos-delivery-install' : 'aeos-delivery-qa'}},
        spec: {
          restartPolicy: 'Never',
          automountServiceAccountToken: false,
          enableServiceLinks: false,
          terminationGracePeriodSeconds: 1,
          securityContext: {
            runAsNonRoot: true,
            runAsUser: 10001,
            runAsGroup: 10001,
            fsGroup: 10001,
            seccompProfile: {type: 'RuntimeDefault'},
          },
          containers: [
            {
              name: 'qa',
              image,
              command,
              workingDir: '/tmp',
              env: [{name: 'HOME', value: '/tmp'}],
              resources: {
                limits: {
                  memory: browser ? '900Mi' : '512Mi',
                  cpu: '1',
                  'ephemeral-storage': '512Mi',
                },
              },
              securityContext: {
                allowPrivilegeEscalation: false,
                readOnlyRootFilesystem: true,
                capabilities: {drop: ['ALL']},
              },
              volumeMounts,
            },
          ],
          volumes,
        },
      },
    },
  };
}
export function runner(connection) {
  return async (runtime, files, signal, capture = false) => {
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(480000)]);
    const command = (args, input = '') =>
      new Promise((resolve, reject) => {
        timeout.throwIfAborted();
        const child = connection(args);
        let output = '';
        const abort = () => child.kill();
        timeout.addEventListener('abort', abort, {once: true});
        child.stdout
          .setEncoding('utf8')
          .on(
            'data',
            (chunk) => (output = (output + chunk).slice(capture ? -720000 : -20000)),
          );
        child.stdin.on('error', abort);
        child.on('error', reject);
        child.on('close', (code) => {
          timeout.removeEventListener('abort', abort);
          if (code !== 0)
            reject(new ReviewError('QA runner unavailable. Check the cluster and resume.'));
          else resolve(output);
        });
        child.stdin.end(input);
      });
    const policy = JSON.parse(await command('get networkpolicy aeos-delivery-qa -o json'));
    if (
      Object.keys(policy.spec.podSelector.matchLabels || {}).length !== 1 ||
      policy.spec.podSelector.matchExpressions?.length ||
      policy.spec.podSelector.matchLabels?.app !== 'aeos-delivery-qa' ||
      policy.spec.egress?.length ||
      policy.spec.ingress?.length ||
      !['Ingress', 'Egress'].every((t) => policy.spec.policyTypes.includes(t))
    )
      throw new ReviewError('QA isolation policy unavailable.');
    const deps = dependencies(runtime, files);
    const web = files.some((f) => f.path === 'index.html');
    browserSteps(files);
    if (web && runtime !== 'node')
      throw new ReviewError('Browser QA requires a Node web project.');
    const checks = [];
    let bundle;
    const claim = web || Object.keys(deps).length ? 'aeos-packages-' + randomUUID() : undefined;
    async function execute(stage) {
      const spec = job(runtime, files, stage, claim);
      const name = spec.metadata.name;
      if (capture && stage === 'browser')
        spec.spec.template.spec.containers[0].env.push({name: 'AEOS_CAPTURE', value: '1'});
      const uid = (
        await command('create -f - -o jsonpath={.metadata.uid}', JSON.stringify(spec))
      ).trim();
      if (stage === 'dependencies') {
        if (!/^[a-f0-9-]{36}$/.test(uid))
          throw new ReviewError('Cannot verify installation job.');
        await command(
          'create -f -',
          JSON.stringify({
            apiVersion: 'v1',
            kind: 'PersistentVolumeClaim',
            metadata: {
              name: claim,
              ownerReferences: [{apiVersion: 'batch/v1', kind: 'Job', name, uid}],
            },
            spec: {accessModes: ['ReadWriteOnce'], resources: {requests: {storage: '512Mi'}}},
          }),
        );
      }
      while (true) {
        await delay(2200, null, {signal: timeout});
        const status = JSON.parse(await command('get job ' + name + ' -o jsonpath={.status}'));
        if (
          !status.succeeded &&
          !status.failed &&
          !status.conditions?.some((c) => c.type === 'Failed' && c.status === 'True')
        )
          continue;
        let logs = await command(
          'logs job/' +
            name +
            ' --limit-bytes=' +
            (capture && stage === 'browser' ? 710000 : 9000),
        );
        if (capture && stage === 'browser') {
          bundle = logs.match(/^AEOS_BUNDLE ([a-zA-Z0-9+/=]+)\r?$/m)?.[1];
          logs = logs.replace(/^AEOS_BUNDLE .*$/m, '');
        }
        const summary = logs.trim().slice(-9000);
        const evidence =
          stage === 'dependencies'
            ? summary.includes('Dependencies installed')
            : stage === 'browser'
              ? summary.includes('Chromium 1366px passed') &&
                summary.includes('Chromium 390px passed')
              : runtime === 'node'
                ? /^# pass [1-9]\d*\s*$/m.test(summary) &&
                  /^# fail 0\s*$/m.test(summary) &&
                  /^# skipped 0\s*$/m.test(summary) &&
                  /^# todo 0\s*$/m.test(summary)
                : /Ran [1-9]\d* tests? in [^\n]+\s+OK$/.test(summary);
        const result = {
          stage,
          passed: status.succeeded === 1 && evidence,
          summary: summary || 'No test output',
          job: name,
        };
        checks.push(result);
        return result;
      }
    }
    try {
      let result;
      if (claim) {
        const policy = JSON.parse(
          await command('get networkpolicy aeos-delivery-install -o json'),
        );
        if (
          policy.spec.podSelector.matchLabels?.app !== 'aeos-delivery-install' ||
          !policy.spec.egress?.length
        )
          throw new ReviewError('Missing package installation policy.');
        result = await execute('dependencies');
      }
      if (!result || result.passed) result = await execute('testing');
      if (result.passed && web) result = await execute('browser');
      return {...result, checks, bundle};
    } finally {
      if (claim)
        await command('delete pvc ' + claim + ' --ignore-not-found --wait=false').catch(
          () => {},
        );
    }
  };
}
