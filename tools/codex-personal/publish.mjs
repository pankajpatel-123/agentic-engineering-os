import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {ReviewError} from './reviews.mjs';

export function publish(root, files, product) {
  mkdirSync(root, {recursive: true});
  const output = mkdtempSync(join(root, 'build-'));
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)),
  );
  env.GIT_TERMINAL_PROMPT = '0';
  const installed = join(
    process.env.ProgramFiles || 'C:\\Program Files',
    'Git',
    'cmd',
    'git.exe',
  );
  const git = (...args) =>
    execFileSync(
      process.platform === 'win32' && existsSync(installed) ? installed : 'git',
      [
        '-c',
        'core.autocrlf=false',
        '-c',
        'user.name=AEOS Builder',
        '-c',
        'user.email=aeos@localhost',
        ...args,
      ],
      {
        env,
        cwd: output,
        windowsHide: true,
        timeout: 30000,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
  try {
    git('init', '-b', 'main');
    for (const file of files) {
      const path = join(output, file.path);
      mkdirSync(dirname(path), {recursive: true});
      writeFileSync(path, file.content, {flag: 'wx'});
    }
    git('add', '--force', '--', '.');
    git(
      'commit',
      '-m',
      'feat: implement approved product',
      '-m',
      product.id +
        ' PRD v' +
        product.prd.approval.document +
        ' architecture v' +
        product.final.document,
    );
    const commit = git('rev-parse', 'HEAD').trim();
    if (
      !/^[a-f0-9]{40,64}$/.test(commit) ||
      git('status', '--porcelain') ||
      git('ls-files', '-z').split('\0').length !== files.length + 1
    )
      throw Error();
    return {output, commit};
  } catch {
    throw new ReviewError(
      'Local Git publication failed. Check Git and disk space, then resume. Incomplete folder ' +
        output,
    );
  }
}
