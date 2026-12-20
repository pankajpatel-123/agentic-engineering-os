const {chromium} = require('/deps/tools/node_modules/playwright-core');
const esbuild = require('/deps/tools/node_modules/esbuild');
const fs = require('node:fs');
const path = require('node:path');
const {gunzipSync} = require('node:zlib');

async function check() {
  const files = JSON.parse(gunzipSync(Buffer.from(process.argv.slice(1).join(''), 'base64')));
  const sources = new Map(files.map((f) => [f.path, f.content]));
  const steps = JSON.parse(sources.get('browser.qa.json') || '[]');
  fs.mkdirSync('web');
  process.chdir('web');
  fs.symlinkSync('/deps/node_modules', 'node_modules');
  for (const [name, content] of sources) {
    fs.mkdirSync(path.dirname(name), {recursive: true});
    fs.writeFileSync(name, content, {flag: 'wx'});
  }
  const assets = new Map();
  const browser = await chromium.launch({headless: true});
  try {
    for (const width of [1366, 390]) {
      const context = await browser.newContext({
        viewport: {width, height: 850},
        serviceWorkers: 'block',
        acceptDownloads: false,
      });
      const errors = [];
      const report = (msg) => {
        errors.push(msg);
        console.error(msg.slice(0, 1000));
      };
      await context.route('**/*', async (route) => {
        try {
          const url = new URL(route.request().url());
          const name = decodeURIComponent(url.pathname.slice(1)) || 'index.html';
          if (url.origin !== 'https://aeos.invalid' || !sources.has(name))
            throw Error('Unexpected request ' + url.pathname);
          let body = sources.get(name);
          const ext = path.extname(name);
          const contentType =
            {
              '.html': 'text/html',
              '.css': 'text/css',
              '.json': 'application/json',
              '.webmanifest': 'application/manifest+json',
            }[ext] || 'text/javascript';
          if (/\.(jsx?|mjs|tsx?)$/.test(name) && route.request().resourceType() === 'script') {
            const result = await esbuild.build({
              absWorkingDir: process.cwd(),
              entryPoints: ['./' + name],
              bundle: true,
              format: 'esm',
              platform: 'browser',
              write: false,
              jsx: 'automatic',
              logLevel: 'silent',
            });
            if (result.outputFiles.length !== 1)
              throw Error('Link stylesheets directly in index.html');
            body = result.outputFiles[0].text;
          }
          if (process.env.AEOS_CAPTURE === '1') assets.set(name, {name, contentType, body});
          await route.fulfill({body, contentType});
        } catch (e) {
          report(e.message);
          await route.abort().catch(() => {});
        }
      });
      const page = await context.newPage();
      page.setDefaultTimeout(3500);
      page.on('pageerror', (e) => report(e.message));
      page.on('console', (msg) => {
        if (msg.type() === 'error') report(msg.text());
      });
      await page.goto('https://aeos.invalid/', {waitUntil: 'load', timeout: 12000});
      if (errors.length) throw Error(errors[0]);
      await page.locator('body').waitFor({state: 'visible'});
      for (const step of steps) {
        const target = page.locator('css=' + step.selector);
        if (step.action === 'click') await target.click();
        else if (step.action === 'fill') await target.fill(step.value);
        else if (step.action === 'select') await target.selectOption(step.value);
        else {
          await target.waitFor({state: 'visible'});
          if (step.action === 'text')
            await page.waitForFunction(
              ({selector, value}) =>
                globalThis.document.querySelector(selector)?.innerText.includes(value),
              step,
            );
        }
      }
      if (await page.evaluate(() => globalThis.document.documentElement.scrollWidth > globalThis.innerWidth + 2))
        report('Horizontal overflow');
      if (errors.length) throw Error(errors.join('\n').slice(0, 2500));
      console.log('Chromium ' + width + 'px passed ' + steps.length + ' steps');
      await context.close();
    }
    if (process.env.AEOS_CAPTURE === '1') {
      const payload = require('node:zlib')
        .gzipSync(JSON.stringify([...assets.values()]))
        .toString('base64');
      if (payload.length > 680000) throw Error('Browser bundle exceeds deployment limit');
      console.log('AEOS_BUNDLE ' + payload);
    }
  } finally {
    await browser.close();
  }
}
check().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
