const root = document.querySelector('#root');
const notice = document.querySelector('#alert');
const params = new URLSearchParams(location.search);
const id = params.get('id');
const url = '/products/state' + (id ? '?id=' + encodeURIComponent(id) : '');
const labels = {
  completed: 'Review and tests passed',
  blocked: 'Repair guidance needed',
  stopped: 'Implementation stopped',
  questions: 'Business questions',
  running: 'In progress',
  changes: 'Needs direction',
  signoff: 'Awaiting your approval',
  approved: 'Approved',
  rejected: 'Closed',
};
const stages = {
  planning: 'Breaking down requirements',
  coding: 'Implementing tasks',
  codeReview: 'Independent code review',
  qa: 'Writing regression tests',
  testing: 'Regression tests',
  dependencies: 'Dependency installation',
  browser: 'Chromium browser QA',
  repair: 'Repairing findings',
  architecture: 'Solution Architect · Designing architecture',
  architectureReview: 'Architecture Reviewer · Checking the design',
  discovery: 'Product Manager · Discovery',
  draft: 'Product Manager · Writing PRD',
  review: 'PRD Reviewer · Independent review',
};
document.title = 'Products · AEOS';
root.className = 'prd';
root.textContent = 'Loading products…';
function add(parent, tag, text = '', cls = '') {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = cls;
  parent.append(el);
  return el;
}
const row = (p) => add(p, 'div', '', 'row');
function link(parent, name, href, cls) {
  const a = add(parent, 'a', name, cls);
  a.href = href;
  return a;
}
function button(parent, name, fn, cls) {
  const b = add(parent, 'button', name, cls);
  b.onclick = fn;
  return b;
}
function field(parent, title, max, value = '') {
  const el = add(add(parent, 'label', title), max === 80 ? 'input' : 'textarea');
  if (max === 80) el.type = 'text';
  el.maxLength = max;
  el.value = value;
  return el;
}
function fold(parent, title) {
  const el = add(parent, 'details');
  add(el, 'summary', title);
  return el;
}
async function read(path, body) {
  const res = await fetch(
    path,
    body
      ? {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify(body),
        }
      : {},
  );
  const data = await res.json();
  if (!res.ok) throw Error(data.detail || 'Unable to open product.');
  return data;
}
function error(e) {
  notice.textContent = e.message;
  notice.scrollIntoView();
}
async function submit(action, s, data = {}) {
  const controls = root.querySelectorAll('button,input,textarea,select');
  controls.forEach((c) => (c.disabled = true));
  notice.textContent =
    {
      prepareRelease: 'Checking GitHub access and the base branch…',
      publishRelease: 'Publishing the approved branch and opening a draft PR…',
      deployRelease: 'Rechecking the PR, running QA and waiting for the spare laptop…',
      openPreview: 'Connecting the private preview…',
    }[action] || 'Saving…';
  try {
    const next = await read(url, {action, version: s?.version, ...data});
    if (!id) {
      location.assign('/products?id=' + next.id);
      return;
    }
    render(next);
    notice.textContent = action === 'save' ? 'Draft saved.' : '';
    if (action !== 'save') window.scrollTo(0, 0);
  } catch (e) {
    controls.forEach((c) => (c.disabled = false));
    error(e);
  }
}
async function create() {
  root.replaceChildren();
  link(root, '← Products', '/products');
  add(root, 'h1', 'Create a new application');
  add(root, 'p', 'Start with a product idea. No repository required.', 'muted');
  const grid = add(root, 'div', '', 'grid');
  const panel = add(grid, 'section');
  const name = field(panel, 'Product name', 80);
  name.placeholder = 'Reading list';
  const idea = field(panel, 'What do you want to build?', 4000);
  idea.id = 'idea';
  idea.placeholder =
    'Who is it for? What problem should it solve? Include any constraints or must-have features.';
  const select = add(add(panel, 'label', 'Codex account'), 'select');
  select.add(new Option('Checking usage…', ''));
  add(
    panel,
    'small',
    'This workflow stays with the chosen account. AEOS stores drafts locally and sends workflow inputs to AEOS and Codex. Leave out secrets.',
  );
  const actions = row(panel);
  const start = button(
    actions,
    'Start discovery',
    () => {
      const p = profiles.find((p) => String(p.slot) === select.value);
      if (!p || !idea.value.trim() || !name.value.trim())
        return error(Error('Enter a name, an idea and a ready account.'));
      submit('create', null, {
        name: name.value,
        idea: idea.value,
        slot: p.slot,
        identity: p.identity,
      });
    },
    'primary',
  );
  start.disabled = true;
  link(actions, 'Manage accounts', '/accounts');
  const side = add(grid, 'aside');
  add(side, 'h2', 'From idea to tested code');
  for (const [title, body] of [
    [
      '1 · Discovery',
      'The Product Manager asks business questions. Save answers and return anytime.',
    ],
    [
      '2 · Requirements',
      'Your answers shape a versioned product requirements document (PRD).',
    ],
    [
      '3 · Independent review',
      'The reviewer can ask for decisions or trigger one automatic rewrite and recheck.',
    ],
    ['4 · PRD approval', 'Approve a version to start architecture on this account.'],
    [
      '5 · Architecture',
      'The Solution Architect designs against the approved PRD. A separate reviewer checks the design.',
    ],
    [
      '6 · Architecture approval',
      'Approval starts planning, coding, review, dependency installation and QA. Passing builds are committed to a new local Git repository.',
    ],
  ]) {
    add(side, 'strong', title);
    add(side, 'p', body, 'muted');
  }
  add(
    side,
    'small',
    'Each coding task and review batch uses a Codex turn. Web projects run Chromium checks at desktop and mobile widths. GitHub publication requires separate approval.',
  );
  const profiles = (await read('/accounts/state')).filter((p) => p.status === 'Ready');
  select.replaceChildren(new Option('Choose a ready account', ''));
  for (const p of profiles)
    select.add(
      new Option(
        p.name +
          ' · ' +
          p.label +
          (p.lastUsed ? ' · Last used' : '') +
          (p.suggested ? ' · Most available' : ''),
        p.slot,
        p.selected || p.suggested,
        p.selected || p.suggested,
      ),
    );
  if (!profiles.length) notice.textContent = 'No accounts ready. Check usage in Accounts.';
  start.disabled = !profiles.length;
}
function review(parent, doc, kind = 'PRD') {
  const r = doc.review;
  if (!r) return;
  add(
    parent,
    'h2',
    kind +
      ' Reviewer · v' +
      doc.number +
      ' · ' +
      {
        approve: 'Cleared for your decision',
        questions: 'Input needed',
        revise: 'Changes requested',
      }[r.decision],
  );
  add(parent, 'p', r.summary);
  const list = add(parent, 'ul');
  for (const item of [...r.findings, ...r.questions]) add(list, 'li', item);
}
function documentView(parent, doc, kind = 'PRD') {
  const head = row(parent);
  add(head, 'h2', kind + ' v' + doc.number);
  button(head, 'Download Markdown', () => {
    const href = URL.createObjectURL(new Blob([doc.text], {type: 'text/markdown'}));
    const a = link(head, '', href);
    a.download = id + '-' + kind.toLowerCase() + '-v' + doc.number + '.md';
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 10000);
  });
  let table;
  for (const line of doc.text.split(/\n/)) {
    if (/^\s*\|.*\|\s*$/.test(line)) {
      const cells = line
        .trim()
        .slice(1, -1)
        .split('|')
        .map((value) => value.trim().replaceAll('**', ''));
      if (cells.every((value) => /^:?-+:?$/.test(value))) continue;
      const tag = table ? 'td' : 'th';
      if (!table) table = add(add(parent, 'div', '', 'documentTable'), 'table');
      const tr = add(table, 'tr');
      for (const cell of cells) add(tr, tag, cell);
      continue;
    }
    table = null;
    if (!line.trim()) continue;
    const heading = line.match(/^(#{1,6})\s+(.+)/);
    add(
      parent,
      heading ? (heading[1].length < 3 ? 'h2' : 'h3') : 'p',
      (heading ? heading[2] : line).replaceAll('**', '').replace(/^[-*] /, '• '),
    );
  }
}
function releasePanel(s) {
  const r = s.release;
  const d = s.delivery;
  const card = add(root, 'section');
  add(
    card,
    'h2',
    'Release · ' +
      (r?.deployment
        ? 'Deployed on the spare laptop'
        : r?.number
          ? 'Draft pull request opened'
          : r
            ? 'Awaiting GitHub approval'
            : 'Ready for GitHub'),
  );
  if (s.releasing) {
    add(card, 'p', 'Release step in progress. You can return to this page.');
    setTimeout(load, 3000);
    return;
  }
  if (r?.error) add(card, 'p', r.error, 'danger');
  const data = {
    commit: d.commit,
    repo: r?.repo,
    baseSha: r?.baseSha,
    branch: r?.branch,
    confirmed: true,
  };
  if (!r?.number) {
    const setup = r ? fold(card, 'Change GitHub destination') : card;
    add(
      setup,
      'p',
      'Use a dedicated GitHub.com repository initialized with a README. Check its visibility and workflows. AEOS will stop on conflicting paths.',
      'muted',
    );
    const repo = field(setup, 'GitHub repository', 80, r?.repo || '');
    repo.maxLength = 140;
    repo.placeholder = 'owner/repository';
    button(row(setup), 'Review destination', () =>
      submit('prepareRelease', s, {repo: repo.value.trim(), commit: d.commit}),
    );
    if (!r) return;
  }
  add(card, 'p', r.account + ' · ' + r.visibility + ' · ' + r.repo);
  add(card, 'pre', r.branch + ' → ' + r.base + ' @ ' + r.baseSha.slice(0, 12));
  if (!r.number) {
    add(
      card,
      'p',
      'Publish ' +
        (d.files.length + d.tests.length) +
        ' files including tests from ' +
        r.commit +
        '. GitHub Actions may run. The PR stays unmerged.',
    );
    if (r.head) add(card, 'small', 'GitHub commit prepared · ' + r.head);
    button(
      row(card),
      'Approve push and draft PR',
      () => {
        if (
          confirm(
            'Publish ' +
              r.commit +
              ' to ' +
              r.visibility +
              ' repository ' +
              r.repo +
              ' as ' +
              r.branch +
              ' and open a draft PR against ' +
              r.base +
              '?',
          )
        )
          submit('publishRelease', s, data);
      },
      'primary',
    );
    return;
  }
  link(
    card,
    'Open GitHub PR #' + r.number + ' ↗',
    'https://github.com/' + r.repo + '/pull/' + r.number,
  );
  add(card, 'small', 'GitHub commit · ' + r.head);
  if (r.deployment) {
    add(card, 'p', r.deployment.name + ' · ' + new Date(r.deployment.at).toLocaleString());
    if (s.previewURL) link(row(card), 'Open private application ↗', s.previewURL, 'primary');
    else
      button(
        row(card),
        'Connect private preview',
        () => submit('openPreview', s, {commit: d.commit}),
        'primary',
      );
    add(
      card,
      'small',
      'This private link works on the main laptop while the dashboard and SSH tunnel are running.',
    );
    return;
  }
  if (
    d.runtime !== 'node' ||
    !d.files.some((f) => f.path === 'index.html') ||
    !d.tests.some((f) => f.path === 'browser.qa.json')
  ) {
    add(
      card,
      'p',
      'Deployment requires a Node web build with index.html and a passing browser suite. This build can be reviewed on GitHub.',
    );
    return;
  }
  add(
    card,
    'p',
    'Deploy this PR snapshot to the spare laptop’s private K3s cluster after a fresh QA run. The application stays private and the PR stays unmerged.',
  );
  button(
    row(card),
    'Approve deployment',
    () => {
      if (confirm('Deploy PR #' + r.number + ' at ' + r.head + ' to the spare laptop?'))
        submit('deployRelease', s, {...data, head: r.head, number: r.number});
    },
    'primary',
  );
}
function implementation(s) {
  const d = s.delivery;
  const card = add(root, 'section');
  add(card, 'h2', 'Implementation · ' + labels[s.status]);
  add(
    card,
    'p',
    'Approved PRD v' +
      s.prd.approval.document +
      ' · Architecture v' +
      s.final.document +
      ' · ' +
      d.cursor +
      ' of ' +
      d.tasks.length +
      ' tasks written',
  );
  if (d.output) {
    add(card, 'strong', 'Source and tests saved on this laptop');
    add(card, 'pre', d.output);
    if (d.commit) {
      add(card, 'strong', 'Local Git commit · main');
      add(card, 'pre', d.commit);
      link(card, 'Connect this folder in Projects', '/projects');
    }
    add(
      card,
      'small',
      'Automated checks passed. Review the coverage and source before release.',
    );
  }
  for (const [i, t] of d.tasks.entries()) {
    const group = fold(
      card,
      (t.summary
        ? 'Written'
        : i === d.cursor && s.stage === 'coding'
          ? 'In progress'
          : 'Queued') +
        ' · ' +
        (i + 1) +
        '. ' +
        t.title +
        ' · ' +
        t.agent,
    );
    add(group, 'small', t.requirements.join(', '));
    add(group, 'p', t.instructions);
    if (t.summary) {
      add(group, 'p', t.summary);
      add(group, 'small', t.paths.join(', '));
    }
  }
  if (d.coverage) add(card, 'p', 'QA plan before execution · ' + d.coverage);
  for (const c of d.checks) {
    const panel = fold(
      card,
      stages[c.stage] +
        (c.part ? ' · Part ' + c.part : '') +
        (c.job ? ' · ' + c.job : '') +
        (c.passed === undefined ? '' : c.passed ? ' · Passed' : ' · Findings'),
    );
    panel.open = c === d.checks.at(-1);
    add(panel, c.job ? 'pre' : 'p', c.summary);
    for (const item of c.findings || []) add(panel, 'p', item);
  }
  if (s.status === 'blocked') {
    const note = field(card, 'Repair guidance for ' + d.owner, 1000);
    button(
      card,
      'Retry repairs',
      () => submit('repair', s, {note: note.value, confirmed: true}),
      'primary',
    );
    button(
      card,
      'Stop implementation',
      () => {
        if (confirm('Stop this implementation?')) submit('stopDelivery', s, {confirmed: true});
      },
      'danger',
    );
  }
  const files = [...d.files, ...(d.tests || [])];
  if (files.length) {
    const group = fold(card, 'Source and tests · ' + files.length + ' files');
    for (const f of files) add(fold(group, f.path), 'pre', f.content);
  }
}
function render(s) {
  root.replaceChildren();
  const doc = s.documents.at(-1);
  const kind = s.prd ? 'Architecture' : 'PRD';
  const decision = 'Approve ' + kind + ' v' + doc?.number;
  link(root, '← Products', '/products');
  add(root, 'h1', s.ticket, 'productTitle');
  add(
    root,
    'small',
    (s.delivery ? 'Implementation' : kind) +
      ' · ' +
      labels[s.status] +
      ' · Account ' +
      s.profile.slot +
      ' · ' +
      new Date(s.updated).toLocaleString(),
  );
  const bar = add(root, 'div', '', 'productStages');
  const index = s.delivery
    ? s.status === 'completed'
      ? s.release?.deployment
        ? 14
        : s.release?.number
          ? 13
          : 12
      : {planning: 8, coding: 9, repair: 9, codeReview: 10, qa: 11, testing: 11}[s.stage]
    : s.prd
      ? s.status === 'approved'
        ? 8
        : s.status === 'signoff'
          ? 7
          : s.stage === 'architecture'
            ? 5
            : 6
      : s.status === 'questions'
        ? 1
        : s.status === 'running'
          ? ['discovery', '', 'draft', 'review'].indexOf(s.stage)
          : s.status === 'changes'
            ? 3
            : 4;
  if (s.status !== 'rejected')
    [
      'Idea',
      'Questions',
      'PRD',
      'PRD review',
      'PRD approval',
      'Architecture',
      'Design review',
      'Design approval',
      'Tasks',
      'Coding',
      'Code review',
      'QA',
      'GitHub PR',
      'Deploy',
    ].forEach((name, i) =>
      add(bar, 'span', name, i < index ? 'passed' : i === index ? 'current' : ''),
    );
  if (s.status === 'completed' && s.delivery?.commit) releasePanel(s);
  if (s.delivery) implementation(s);
  if (s.prd) {
    const panel = add(root, 'section');
    const approval = s.prd.approval;
    const details = fold(
      panel,
      'Approved PRD v' + approval.document + ' · ' + new Date(approval.at).toLocaleString(),
    );
    add(details, 'p', approval.note);
    for (const item of s.prd.documents.slice().reverse()) {
      const target =
        item.number === approval.document ? details : fold(details, 'PRD v' + item.number);
      review(target, item);
      documentView(target, item);
    }
  }
  if (s.status === 'running') {
    const progress = add(root, 'article');
    add(
      progress,
      'h2',
      s.stage === 'testing' ? 'Installing dependencies and running QA' : stages[s.stage],
    );
    if (s.live) {
      add(progress, 'p', 'Working… You can leave this page and return from Products.');
      setTimeout(load, 2500);
    } else {
      add(progress, 'p', s.error || 'This step was interrupted.');
      if (s.retryAt) {
        add(progress, 'p', 'Scheduled retry · ' + new Date(s.retryAt).toLocaleString());
        setTimeout(load, 15000);
      }
      button(progress, 'Resume step', () => submit('retry', s, {confirmed: true}), 'primary');
    }
  }
  if (s.final && !s.delivery) {
    const panel = add(root, 'article');
    add(
      panel,
      'h2',
      labels[s.status] + (s.final.document ? ' · ' + kind + ' v' + s.final.document : ''),
    );
    add(panel, 'small', new Date(s.final.at).toLocaleString());
    add(panel, 'p', s.final.note);
    if (s.status === 'approved') {
      if (s.prd)
        button(
          panel,
          'Start implementation',
          () => {
            if (confirm('Start coding, installation, QA and a local Git commit on success?'))
              submit('startDelivery', s, {confirmed: true, document: doc.number});
          },
          'primary',
        );
      else
        button(
          panel,
          'Start architecture',
          () => {
            if (
              confirm(
                'Generate and review architecture for approved PRD v' +
                  doc.number +
                  ' using this account?',
              )
            )
              submit('startArchitecture', s, {document: doc.number, confirmed: true});
          },
          'primary',
        );
    }
  }
  if (doc?.review && !s.delivery) review(add(root, 'section'), doc, kind);
  if (s.status === 'questions') {
    const panel = add(root, 'section');
    add(
      panel,
      'h2',
      s.prd ? 'Resolve architecture decisions' : 'Answer the business questions',
    );
    const fields = s.questions.map((q, i) =>
      field(panel, i + 1 + '. ' + q, 800, s.answers[i]),
    );
    const actions = row(panel);
    for (const [action, name] of [
      ['answer', doc ? 'Revise and review ' + kind : 'Generate and review PRD'],
      ['save', 'Save draft'],
    ]) {
      button(
        actions,
        name,
        () => submit(action, s, {answers: fields.map((f) => f.value)}),
        action === 'answer' ? 'primary' : '',
      );
    }
  }
  if (doc) {
    const panel = add(root, 'section');
    if (s.delivery) {
      const detail = fold(
        panel,
        'Approved architecture v' + doc.number + ' · ' + new Date(s.final.at).toLocaleString(),
      );
      add(detail, 'p', s.final.note);
      review(detail, doc, kind);
      documentView(detail, doc, kind);
    } else documentView(panel, doc, kind);
  }
  if (!s.final && s.status !== 'running') {
    const panel = add(root, 'section');
    add(
      panel,
      'h2',
      s.status === 'questions'
        ? 'Close this project'
        : s.status === 'changes'
          ? 'Guide the next revision'
          : 'Your decision',
    );
    const note = field(
      panel,
      s.status === 'questions'
        ? 'Reason for closing'
        : 'Feedback for changes or rejection, or an approval note for your records',
      1000,
    );
    const actions = row(panel);
    if (s.status === 'signoff')
      button(
        actions,
        decision + (s.prd ? ' and start coding' : ''),
        () => {
          if (
            confirm(
              decision +
                ' for ' +
                s.ticket +
                (s.prd
                  ? ' and start coding, installation, QA and a local Git commit on success? Uses multiple Codex turns. Publishing and deployment require separate approval.'
                  : ' and start architecture and independent review on this account?'),
            )
          )
            submit('approve', s, {
              phase: s.prd ? 'architecture' : 'prd',
              implement: Boolean(s.prd),
              document: doc.number,
              confirmed: true,
              note: note.value,
            });
        },
        'primary',
      );
    if (s.status !== 'questions')
      button(actions, 'Request changes', () => submit('revise', s, {note: note.value}));
    button(
      actions,
      'Reject and close',
      () => {
        if (confirm('Reject this phase and close the workflow?'))
          submit('reject', s, {confirmed: true, note: note.value});
      },
      'danger',
    );
  }
  const history = add(root, 'section');
  add(history, 'h2', 'Product history');
  add(history, 'p', s.idea);
  for (const d of [...(s.prd?.decisions || []), ...s.decisions]) {
    const panel = fold(
      history,
      (d.changes ? 'Change request' : 'Business answers') +
        ' · ' +
        new Date(d.at).toLocaleString(),
    );
    if (d.changes) add(panel, 'p', d.changes);
    for (const r of d.responses || []) {
      add(panel, 'strong', r.question);
      add(panel, 'p', r.answer);
    }
  }
  for (const old of s.documents.slice(0, -1).reverse()) {
    const panel = fold(history, kind + ' v' + old.number + ' and review');
    review(panel, old, kind);
    documentView(panel, old, kind);
  }
  const queries = fold(history, 'AEOS queries · ' + s.steps.length);
  for (const step of s.steps) {
    add(
      queries,
      'p',
      (step.role || stages[step.stage]) + (step.invalid ? ' · Invalid response' : ''),
    );
    link(queries, step.id, '/api/v1/queries/' + step.id + '?namespace=default');
  }
}
async function load() {
  try {
    if (!id && params.has('new')) return await create();
    const data = await read(url);
    if (id) return render(data);
    root.replaceChildren();
    const head = row(root);
    add(head, 'h1', 'Greenfield products');
    link(head, '+ Create new application', '/products?new=1', 'primary');
    if (!data.length)
      add(root, 'section', 'No products yet. Start with an idea to create your first PRD.');
    for (const item of data) {
      const panel = add(root, 'article');
      link(add(panel, 'h2'), item.title, '/products?id=' + item.id);
      add(
        panel,
        'small',
        (item.phase || 'PRD') +
          ' · ' +
          labels[item.status] +
          ' · ' +
          new Date(item.updated).toLocaleString(),
      );
    }
  } catch (e) {
    error(e);
  }
}
load();
