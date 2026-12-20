const root = document.querySelector('#root');
const message = document.querySelector('#alert');
document.title = 'Plus accounts · AEOS';
root.innerHTML = `<div class="row"><div><h1>Plus accounts</h1><small id="count">Checking accounts…</small></div><button class="primary" id="add">+ Add account</button></div>
<div class="row tools"><input type="search" maxlength="160" placeholder="Search by name or email" aria-label="Search by name or email"><button id="refresh">Refresh usage</button><button hidden id="restore">Restore Account 1</button></div>
<div class="profiles" aria-live="polite"></div><p hidden id="empty">No matching accounts.</p>
<section id="new"><h2>Ask a question or review a ticket</h2>
<p>Preview the agent selection before sending. One Plus account runs the workflow.</p>
<form><label>Workflow account<br><select disabled></select></label><small id="accountHint" role="status"></small>
<label>Project <small>Optional</small><br><select id="project" disabled><option value="">No project</option></select></label>
<a href="/projects">Manage projects</a>
<label>Question or ticket<textarea required maxlength="4000" placeholder="Explain the login flow, find an API, generate test cases or describe a change."></textarea></label>
<label>Routing<br><select id="mode"><option value="auto">Automatic</option><option value="overview">Project walkthrough</option><option value="flow">Explain code</option><option value="locate">Find code</option><option value="qa">Test plan</option><option value="bug">Bug analysis</option><option value="review">Full design review</option></select></label>
<label class="check"><input type="checkbox" id="sources" checked>Read relevant committed source when a project is selected</label>
<div id="projectInfo" aria-live="polite"></div>
<div class="row"><button class="primary" disabled>Send query</button><small id="cost">Choose a project for source-backed answers.</small></div>
<p id="result" role="status"></p></form><div id="answer"></div></section>`;
const select = root.querySelector('select'),
  form = root.querySelector('form'),
  start = form.querySelector('button'),
  result = form.querySelector('#result'),
  refresh = root.querySelector('#refresh'),
  cards = root.querySelector('.profiles');
function add(parent, tag, text, cls) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.textContent = text;
  parent.append(node);
  return node;
}
const search = root.querySelector('[type=search]'),
  create = root.querySelector('#add'),
  restore = root.querySelector('#restore');
let profiles = [],
  submitting = false,
  polling,
  debounce,
  loading = false,
  changed = false,
  reload = false;
async function post(data) {
  const res = await fetch('/accounts/state', {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify(data),
  });
  const value = await res.json();
  if (!res.ok) throw Error(value.detail);
  return value;
}
async function filter() {
  const term = search.value.trim().toLowerCase();
  const matches = term ? await post({action: 'search', term}) : [];
  if (term !== search.value.trim().toLowerCase()) return;
  let visible = 0;
  for (const section of cards.children) {
    section.hidden = !(
      section.dataset.text.includes(term) || matches.includes(Number(section.dataset.slot))
    );
    if (!section.hidden) visible++;
  }
  root.querySelector('#empty').hidden = visible !== 0 || !profiles.length;
}
search.oninput = () => {
  clearTimeout(debounce);
  debounce = setTimeout(() => filter().catch((e) => (message.textContent = e.message)), 180);
};
async function update(action, p = {}) {
  const payload = {action, slot: p.slot, identity: p.identity};
  if (action === 'rename') {
    payload.name = prompt('Account name', p.name);
    if (payload.name === null) return;
  }
  if (
    action === 'login' &&
    p.label &&
    !confirm(
      'Reconnect ' +
        p.name +
        '? ' +
        (p.slot === 1 && !p.dedicated ? 'This changes the main Codex login. ' : '') +
        'Saved reviews require the original account.',
    )
  )
    return;
  if (action === 'remove') {
    if (
      !confirm(
        p.slot === 1 && !p.dedicated
          ? 'Remove the main login from AEOS? This leaves Codex signed in.'
          : 'Sign out of ' +
              p.name +
              ' and remove it from AEOS? Saved review history will remain.',
      )
    )
      return;
    payload.confirmed = true;
  }
  if (action === 'add' || action === 'restore') search.value = '';
  message.textContent = '';
  try {
    const result = await post(payload);
    if (action === 'default') {
      changed = true;
      select.value = p.slot + ':' + p.identity;
    }
    if (action === 'clear') changed = false;
    await load();
    if (action === 'add')
      cards
        .querySelector('[data-slot="' + result.slot + '"]')
        ?.scrollIntoView({block: 'center'});
  } catch (e) {
    message.textContent = e.message;
  }
}
create.onclick = () => update('add');
restore.onclick = () => update('restore');
function control(node, label, action, p, cls) {
  const button = add(node, 'button', label, cls);
  button.onclick = () => update(action, p);
  return button;
}
async function poll() {
  try {
    const response = await fetch('/accounts/state?pending=1');
    if ((await response.json()).slot) polling = setTimeout(poll, 1800);
    else await load();
  } catch {
    message.textContent = 'Refresh usage to check sign-in.';
  }
}
function show(p, signing) {
  const section = add(cards, 'section', '');
  section.dataset.slot = p.slot;
  section.dataset.text = [p.name, p.label, 'Account ' + p.slot].join(' ').toLowerCase();
  const head = add(section, 'div', '', 'row');
  add(head, 'h2', p.name);
  add(head, 'small', p.status, 'tag ' + (p.status === 'Ready' ? 'ready' : ''));
  const line = add(section, 'p', p.label ? [p.label, p.plan].join(' · ') : '', 'muted');
  if (p.slot === 1)
    add(line, 'span', p.dedicated ? ' Separate AEOS login' : ' Main login', 'marker');
  if (p.slot === 1 && p.dedicated && p.status === 'Disconnected')
    add(
      section,
      'p',
      'Sign in with the original ChatGPT account for this slot. Your desktop Codex login stays unchanged.',
    );
  if (p.lastUsed) add(line, 'span', 'Last used', 'marker');
  if (p.preferred) add(line, 'span', '★ Default', 'marker');
  for (const w of p.windows || []) {
    const row = add(section, 'div', '', 'row');
    const mins = w.windowDurationMins;
    add(row, 'strong', mins === 10080 ? 'Weekly' : mins ? mins / 60 + ' hours' : 'Usage');
    add(row, 'span', w.usedPercent + '% used');
    const bar = add(section, 'progress', '');
    bar.max = 100;
    bar.value = w.usedPercent;
    bar.setAttribute('aria-label', 'Usage for ' + p.name);
    add(section, 'small', 'Resets ' + new Date(w.resetsAt * 1000).toLocaleString(), 'reset');
  }
  if (p.notice) add(section, 'p', p.notice);
  const actions = add(section, 'div', '', 'actions');
  if (p.status === 'Signing in') {
    add(actions, 'p', 'Finish signing in through the browser on this laptop.');
    control(actions, 'Cancel login', 'cancel', p, 'danger');
  } else {
    if (['Ready', 'Waiting'].includes(p.status))
      control(
        actions,
        p.preferred ? 'Clear default' : 'Set default',
        p.preferred ? 'clear' : 'default',
        p,
      );
    control(actions, 'Rename', 'rename', p);
    control(actions, p.label ? 'Reconnect' : 'Connect with ChatGPT', 'login', p).disabled =
      signing;
    control(actions, 'Remove', 'remove', p, 'danger');
  }
}
async function load() {
  if (loading) {
    reload = true;
    return;
  }
  loading = true;
  clearTimeout(polling);
  refresh.disabled = true;
  try {
    const res = await fetch('/accounts/state');
    if (!res.ok) throw Error('Could not read account usage.');
    profiles = await res.json();
    if (profiles.some((p) => !p.name))
      throw Error('Restart the AEOS launcher to load account management.');
    const old = select.value;
    select.replaceChildren(new Option('Choose a Plus account', ''));
    cards.replaceChildren();
    const signing = profiles.some((p) => p.status === 'Signing in');
    create.disabled = signing;
    restore.hidden = profiles.some((p) => p.slot === 1);
    for (const p of profiles) {
      show(p, signing);
      if (p.status === 'Ready')
        select.add(
          new Option(
            p.name +
              ' · ' +
              p.label +
              (p.lastUsed ? ' · Last used' : '') +
              (p.preferred ? ' · Default' : '') +
              (p.suggested ? ' · Most available' : '') +
              ' · ' +
              (p.windows || []).map((w) => w.usedPercent + '%').join(' / ') +
              ' used',
            p.slot + ':' + p.identity,
            !changed && p.selected,
            !changed && p.selected,
          ),
        );
    }
    if (changed) select.value = old;
    updateHint();
    select.disabled = select.options.length === 1;
    start.disabled = submitting || !select.value;
    root.querySelector('#count').textContent =
      profiles.length +
      ' slots · ' +
      (select.options.length - 1) +
      ' ready · Checked ' +
      new Date().toLocaleTimeString();
    if (signing) polling = setTimeout(poll, 1800);
    await filter();
    if (location.hash === '#new' && !signing) form.scrollIntoView({block: 'nearest'});
  } catch (e) {
    message.textContent = e.message;
  } finally {
    loading = false;
    refresh.disabled = false;
    if (reload) {
      reload = false;
      await load();
    }
  }
}
function updateHint() {
  const p = profiles.find((p) => p.slot + ':' + p.identity === select.value);
  const last = profiles.find((p) => p.lastUsed);
  const suggestion = profiles.find((p) => p.suggested);
  const hint = root.querySelector('#accountHint');
  if (p)
    hint.textContent =
      (p.lastUsed
        ? 'Last used account selected. '
        : p.preferred
          ? 'Default account selected. '
          : 'Account selected. ') + 'You can change it before sending.';
  else if (select.options.length === 1)
    hint.textContent = 'No accounts ready. Check usage and reset times above.';
  else
    hint.textContent =
      (last && last.status !== 'Ready'
        ? last.name + ' is ' + last.status.toLowerCase() + '. '
        : '') +
      (suggestion
        ? suggestion.name + ' has the most capacity across both usage windows. '
        : '') +
      'Choose an account for this new query.';
}
select.onchange = () => {
  updateHint();
  changed = true;
  start.disabled = submitting || !select.value;
};
refresh.onclick = () => {
  message.textContent = '';
  load();
};
const projectPicker = form.querySelector('#project');
const projectInfo = form.querySelector('#projectInfo');
const requested = new URLSearchParams(location.search).get('project');
const ticketInput = form.querySelector('textarea');
const mode = form.querySelector('#mode'),
  sources = form.querySelector('#sources'),
  answer = root.querySelector('#answer');
let previewId = 0,
  previewTimer,
  lastPlan,
  watchId = 0;
function selection() {
  return {
    action: 'route',
    ref: projectPicker.value,
    ticket: ticketInput.value.trim(),
    mode: mode.value,
    source: sources.checked && !!projectPicker.value,
  };
}
async function preview() {
  const current = ++previewId;
  const data = selection();
  lastPlan = null;
  projectInfo.replaceChildren();
  root.querySelector('#cost').textContent = '';
  if (!data.ticket) return;
  add(projectInfo, 'p', 'Checking route…');
  try {
    const response = await fetch('/projects/state', {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify(data),
    });
    const plan = await response.json();
    if (current !== previewId) return;
    if (!response.ok) throw Error(plan.detail);
    projectInfo.replaceChildren();
    add(projectInfo, 'h3', plan.title);
    add(
      projectInfo,
      'p',
      plan.agents
        .map((a) =>
          a
            .split('-')
            .map((w) => (w === 'qa' ? 'QA' : w[0].toUpperCase() + w.slice(1)))
            .join(' '),
        )
        .join(' → '),
    );
    root.querySelector('#cost').textContent =
      plan.key === 'review'
        ? '4 initial turns · Up to 9 automatic follow-up turns'
        : plan.agents.length +
          ' Codex turn' +
          (plan.agents.length === 1 ? '' : 's') +
          ' · Direct answer';
    if (plan.project) {
      const box = add(projectInfo, 'details', '');
      add(box, 'summary', 'Project summary sent to AEOS · ' + plan.project.commit.slice(0, 10));
      add(box, 'pre', JSON.stringify(plan.project, null, 2));
      if (data.source && !plan.excerpts.length)
        add(
          projectInfo,
          'p',
          'No matching source found. Only the project summary will be used.',
        );
      if (plan.excerpts.length) {
        add(
          projectInfo,
          'p',
          'Check these excerpts before sending them to Codex. Sensitive-line filtering is best effort. AEOS stores references and responses. Uncheck source reading for summary only.',
        );
        for (const f of plan.excerpts) {
          const item = add(projectInfo, 'details', '');
          add(item, 'summary', f.path + ' · lines ' + f.start + '–' + f.end);
          add(
            item,
            'pre',
            f.text
              .split('\n')
              .map((l, i) => f.start + i + '  ' + l)
              .join('\n'),
          );
        }
      }
    }
    lastPlan = {data: JSON.stringify(data), plan};
    return plan;
  } catch (e) {
    if (current === previewId) projectInfo.textContent = e.message;
  }
}
function updatePreview() {
  clearTimeout(previewTimer);
  previewId++;
  lastPlan = null;
  projectInfo.textContent = 'Checking route…';
  previewTimer = setTimeout(preview, 550);
}
ticketInput.addEventListener('input', updatePreview);
for (const field of [mode, projectPicker, sources]) field.onchange = updatePreview;
async function watch(name, full) {
  const current = ++watchId;
  answer.replaceChildren();
  const link = '/api/v1/queries/' + name + '?namespace=default';
  add(answer, 'a', 'Open AEOS query').href = link;
  const status = add(answer, 'p', 'Waiting for agents…');
  for (let i = 0; i < 155; i++) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    if (current !== watchId) return;
    try {
      const response = await fetch(link);
      if (!response.ok) continue;
      const q = await response.json();
      if (q.status?.phase === 'done') {
        status.textContent = full ? 'Initial review complete.' : 'Answer';
        if (full)
          add(answer, 'a', 'Open review and revisions').href =
            '/reviews?id=' + encodeURIComponent(name);
        add(answer, 'pre', q.status.response.content);
        return;
      }
      if (['error', 'failed', 'cancelled', 'canceled'].includes(q.status?.phase)) {
        status.textContent = 'Query stopped. Open the AEOS query for details.';
        return;
      }
    } catch {
      status.textContent = 'Reconnecting to AEOS…';
    }
  }
  status.textContent = 'Open the AEOS query for the latest status.';
}
async function loadProjects() {
  try {
    const response = await fetch('/projects/state');
    if (!response.ok) throw Error('Unable to load projects.');
    for (const p of await response.json()) {
      const chosen = p.id === requested;
      projectPicker.add(
        new Option(
          p.name + ' · ' + p.branch + ' · ' + p.commit.slice(0, 9),
          p.id + ':' + p.commit,
          chosen,
          chosen,
        ),
      );
    }
    projectPicker.disabled = false;
    if (requested && !projectPicker.value)
      throw Error(
        'Project is no longer connected. Select another project or open New ticket.',
      );
    await preview();
  } catch (e) {
    projectInfo.textContent = e.message;
  }
}
loadProjects();
form.onsubmit = async (event) => {
  event.preventDefault();
  const ticket = form.querySelector('textarea').value.trim();
  if (!ticket || !select.value || submitting) return;
  if (requested && !projectPicker.value) {
    result.textContent = 'Select a project or use Ask AEOS for a standalone review.';
    return;
  }
  const ref = projectPicker.value;
  if (lastPlan?.data !== JSON.stringify(selection())) {
    clearTimeout(previewTimer);
    if (await preview())
      result.textContent =
        'Check the route and any source excerpts, then click Send query again.';
    return;
  }
  const {plan} = lastPlan;
  if (
    plan.excerpts.length &&
    !confirm(
      'Send ' +
        plan.excerpts.length +
        ' displayed source excerpts from ' +
        plan.project.name +
        ' to Codex for this query?',
    )
  )
    return;
  submitting = true;
  start.disabled = true;
  const name = 'ticket-' + crypto.randomUUID();
  result.textContent = 'Submitting to AEOS…';
  try {
    const resp = await fetch('/api/v1/queries?namespace=default', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-aeos-profile': select.value,
        'x-aeos-route': mode.value,
        ...(plan.excerpts.length ? {'x-aeos-evidence': plan.digest} : {}),
        ...(ref ? {'x-aeos-project': ref} : {}),
      },
      body: JSON.stringify({
        name,
        type: 'user',
        input: ticket,
        target: {type: 'agent', name: 'ticket-review'},
        timeout: '5m',
        sessionId: name,
      }),
    });
    if (!resp.ok) {
      const error = await resp.json().catch(() => ({}));
      throw Error(
        typeof error.detail === 'string'
          ? error.detail
          : 'Submission failed. Check account usage, the AEOS connection and any active review.',
      );
    }
    changed = false;
    load();
    result.textContent = 'Submitted · ' + plan.title + ' · ' + plan.agents.join(' → ');
    watch(name, plan.key === 'review');
  } catch (e) {
    result.textContent = e.message;
  } finally {
    submitting = false;
    start.disabled = !select.value;
  }
};
load();
