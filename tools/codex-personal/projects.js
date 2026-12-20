const root = document.querySelector('#root');
const alertBox = document.querySelector('#alert');
document.title = 'Projects · AEOS';
root.innerHTML = `<div class="row"><h1>Projects</h1><a class="primary" href="/products?new=1">+ Create new application</a></div><p class="muted">Start a product from an idea or connect an existing Git repository.</p><section><div class="row"><strong>Greenfield projects</strong><a href="/products">View products →</a></div><div id="products"></div></section>
<div class="projects"><div><div class="row"><h2 id="count">Connected repositories</h2><a href="/accounts#new">Ask AEOS ↗</a></div><div id="repos" aria-live="polite">Loading projects…</div></div>
<aside><h2>Connect repository</h2><form><label>Project name<input type="text" name="name" maxlength="80" placeholder="Defaults to folder name"></label>
<label>Local Git root<input type="text" name="path" required placeholder="C:\\Projects\\my-app" autocomplete="off"></label><p class="muted">Paste the full folder path from File Explorer on this laptop.</p>
<button class="primary">Connect & analyze</button></form><small>Read-only scan of the current commit. Uncommitted edits are excluded. No project scripts or tests run.</small></aside></div>`;
const form = root.querySelector('form'),
  list = root.querySelector('#repos');
function add(parent, tag, text, cls) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (cls) el.className = cls;
  parent.append(el);
  return el;
}
function render(items) {
  list.replaceChildren();
  root.querySelector('#count').textContent = 'Connected repositories · ' + items.length;
  if (!items.length)
    add(
      list,
      'section',
      'No projects connected yet. Use Connect repository to analyze your first local checkout.',
    );
  for (const p of items) {
    const card = add(list, 'article', '');
    const head = add(card, 'div', '', 'row');
    add(head, 'h2', p.name);
    add(head, 'code', p.branch + ' · ' + p.commit.slice(0, 10));
    add(card, 'small', p.path, 'path');
    add(
      card,
      'p',
      p.files +
        ' source and build files · ' +
        p.testFiles +
        ' likely test files · ' +
        p.inspected +
        ' sampled',
    );
    const chips = add(card, 'div', '');
    for (const [lang, count] of Object.entries(p.languages))
      add(chips, 'span', lang + ' · ' + count, 'marker');
    add(card, 'p', p.technologies.join(' · ') || 'No recognized framework in the sample.');
    const detail = add(card, 'details', '');
    add(detail, 'summary', 'Analysis details');
    add(detail, 'p', 'Analyzed ' + new Date(p.analyzed).toLocaleString());
    add(detail, 'strong', 'Architecture hints from paths');
    add(
      detail,
      'p',
      Object.entries(p.layers)
        .map(([k, v]) => k + ' (' + v + ')')
        .join(' · ') || 'No matching paths',
    );
    add(detail, 'strong', 'Code patterns · sampled file counts');
    add(
      detail,
      'p',
      Object.entries(p.signals || {})
        .map(([k, v]) => k + ' (' + v + ')')
        .join(' · ') || 'No recognized patterns',
    );
    add(detail, 'strong', 'Suggested commands');
    add(detail, 'pre', p.suggestions.join('\n') || 'None detected');
    add(detail, 'strong', 'Sample project files');
    add(detail, 'pre', p.examples.join('\n') || 'No supported source files');
    add(
      detail,
      'small',
      'Scans up to 160 source and build files of 64 KiB or less. Ticket matching uses up to 5,000 relative paths. Generated and sensitive paths are filtered by name.',
    );
    const actions = add(card, 'div', '', 'actions');
    add(actions, 'a', 'Ask AEOS', 'primary').href =
      '/accounts?project=' + encodeURIComponent(p.id) + '#new';
    add(actions, 'button', 'Analyze again').onclick = () =>
      update({action: 'analyze', id: p.id});
    add(actions, 'button', 'Remove', 'danger').onclick = () => {
      if (confirm('Disconnect ' + p.name + '? Your files and saved reviews will remain.'))
        update({action: 'remove', id: p.id});
    };
  }
}
async function update(data) {
  root.querySelectorAll('button').forEach((b) => (b.disabled = true));
  alertBox.textContent = data && data.action !== 'remove' ? 'Analyzing committed files…' : '';
  try {
    if (data) {
      const res = await fetch('/projects/state', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify(data),
      });
      if (!res.ok) throw Error((await res.json()).detail);
      if (data.action === 'add') form.reset();
    }
    const res = await fetch('/projects/state');
    if (!res.ok) throw Error('Cannot list projects. Check your local launcher.');
    render(await res.json());
    alertBox.textContent = '';
  } catch (e) {
    alertBox.textContent = e.message;
  } finally {
    root.querySelectorAll('button').forEach((b) => (b.disabled = false));
  }
}
form.onsubmit = (e) => {
  e.preventDefault();
  const {name, path} = Object.fromEntries(new FormData(form));
  update({action: 'add', name, path: path.trim().replace(/^"|"$/g, '')});
};
update();
fetch('/products/state')
  .then((r) => r.json())
  .then((items) => {
    const target = root.querySelector('#products');
    if (!items.length)
      add(
        target,
        'p',
        'Start with a product idea. AEOS will ask business questions and draft a PRD for your approval.',
        'muted',
      );
    for (const item of items.slice(0, 5)) {
      const line = add(target, 'p', '');
      add(line, 'a', item.title).href = '/products?id=' + encodeURIComponent(item.id);
      add(line, 'small', ' · ' + (item.phase || 'PRD') + ' · ' + item.status);
    }
  })
  .catch(() => {
    root.querySelector('#products').textContent = 'Unable to read product list.';
  });
