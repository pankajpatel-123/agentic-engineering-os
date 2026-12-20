const root = document.querySelector('#root');
const message = document.querySelector('#alert');
let id = new URLSearchParams(location.search).get('id');
let timer;
const title = {
  waiting: 'Waiting for Codex',
  feedback: 'Feedback needed',
  running: 'Rework in progress',
  signoff: 'Awaiting final approval',
  approved: 'Approved',
  rejected: 'Rejected',
};
const names = {
  'business-analyst': 'Business Analyst',
  'solution-architect': 'Solution Architect',
  'qa-engineer': 'QA Engineer',
  'ticket-reviewer': 'Reviewer',
};
const esc = (x) =>
  String(x ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const badge = (s) => '<span class="tag ' + s + '">' + title[s] + '</span>';
const formatTime = (x) => new Date(x).toLocaleString();
const heading = (t) =>
  esc(
    t
      .split('\n')[0]
      .replace(/^JIRA ID:\s*/i, '')
      .slice(0, 90),
  );
async function request(body) {
  const r = await fetch(
    '/reviews/state' + (id ? '?id=' + encodeURIComponent(id) : ''),
    body
      ? {
          method: 'POST',
          headers: {'content-type': 'application/json'},
          body: JSON.stringify(body),
        }
      : {},
  );
  const result = await r.json();
  if (!r.ok) throw Error(result.detail);
  return result;
}
async function load() {
  try {
    const s = await request();
    if (id) render(s);
    else {
      root.innerHTML =
        '<h1>Human review</h1><p class="muted">Open a ticket to resolve findings or sign off on a revised design.</p>' +
        (s
          .map(
            (item) =>
              `<a class="queue" href="/reviews?id=${encodeURIComponent(item.id)}"><article><div class="row"><h2>${heading(item.title)}</h2>${badge(item.status)}</div><small>${item.project ? esc(item.project) + ' · ' : ''}${esc(item.id)} · ${formatTime(item.updated)}</small></article></a>`,
          )
          .join('') ||
          '<section>No saved reviews yet. Start a new ticket or import a completed review.</section>') +
        '<details id="form"><summary>Import an earlier ticket review</summary><label>Parent AEOS query name<input type="text" id="query" placeholder="bank-101-review-fcd98c37"></label><p><button id="import">Import review</button></p></details>';
      document.querySelector('#import').onclick = async () => {
        id = document.querySelector('#query').value.trim();
        try {
          await request({action: 'import'});
          location.href = '/reviews?id=' + encodeURIComponent(id);
        } catch (e) {
          message.textContent = e.message;
          id = null;
        }
      };
    }
  } catch (e) {
    message.textContent = e.message;
  }
}
function logSteps(steps) {
  return steps
    .map(
      (s) =>
        `<p><strong>${names[s.role]}</strong><br><a href="/api/v1/queries/${encodeURIComponent(s.id)}?namespace=default" target="_blank" rel="noopener"><code>${esc(s.id)}</code></a></p>`,
    )
    .join('');
}
function render(s) {
  clearTimeout(timer);
  const running = s.status === 'running',
    signoff = s.status === 'signoff',
    editable = signoff || s.status === 'feedback';
  const round = s.rounds.at(-1);
  const roles = signoff
    ? Object.keys(names)
    : Object.keys(names).slice(Object.keys(names).indexOf(s.review.owner));
  const timeline = s.rounds
    .map(
      (r, i) =>
        `<section><h2>Rework ${i + 1}</h2><small>${r.cycle ? 'Automatic cycle ' + r.cycle + ' of 3' : 'Authorized'} · ${formatTime(r.at)}</small>${r.guidance.responses.map((a, j) => `<p>${esc(r.previous.findings[j])}</p><strong>Your feedback</strong><pre>${esc(a.answer)}</pre>`).join('')}<pre>${esc(r.guidance.note)}</pre>${r.cycle ? r.previous.findings.map((f) => `<p>${esc(f)}</p>`).join('') : ''}${logSteps(r.completed)}</section>`,
    )
    .reverse()
    .join('');
  const findings = s.review.findings
    .map(
      (f, i) =>
        `<article><h3>Finding ${i + 1}</h3><p>${esc(f)}</p>${editable ? `<label>Your feedback<textarea class="answer" maxlength="600" placeholder="Specify the decision, correction or evidence required.">${esc(s.draft?.answers[i])}</textarea></label>` : ''}</article>`,
    )
    .join('');
  const buttons =
    running && s.retryAt && !s.profile
      ? '<small>Confirm the original account to enable automatic retry.</small>'
      : running && s.retryAt
        ? `<small>Waiting for Codex capacity. Automatic retry after ${formatTime(s.retryAt)} with the updated launcher open.</small>`
        : running
          ? s.live
            ? '<small>Updating automatically…</small>'
            : '<button class="primary" data-action="retry">Retry unfinished steps</button>'
          : editable
            ? `<button class="primary" data-action="resume">${signoff ? 'Request further changes' : 'Approve feedback & resume'}</button><button data-action="draft">Save draft</button><button class="danger" data-action="reject">Reject and close</button>`
            : '';
  root.innerHTML = `<a href="/reviews">← All reviews</a>
 <div class="row"><h1>${heading(s.ticket)} · ${esc(s.ticket.match(/^Title:\s*(.+)$/im)?.[1] || 'Ticket review')}</h1>${s.retryAt ? badge('waiting') : badge(s.status)}</div>
 <small>${esc(s.id)} · Updated ${formatTime(s.updated)}</small>
 ${s.project ? '<details><summary>Project · ' + esc(s.project.name) + ' · ' + esc(String(s.project.commit).slice(0, 10)) + '</summary><pre>' + esc(JSON.stringify(s.project, null, 2)) + '</pre></details>' : ''}
 ${s.profile ? '<p>' + esc(s.profile.name || 'Account ' + s.profile.slot) + ' · ' + esc(s.profile.label) + '</p>' : running || editable ? '<section id="bind"><h2>Confirm original account</h2><p>This review predates account tracking. Choose its original Plus login to enable rework. Scheduled retries keep their existing time.</p><select aria-label="Original account"><option value="">Checking accounts…</option></select> <button disabled>Link account</button> <a href="/accounts">Manage accounts</a></section>' : ''}
 <nav>${['Review', 'Ticket', 'Analysis', 'Design', 'QA plan', 'History'].map((n, i) => `<button aria-selected="${i === 0}" data-tab="${i}">${n}</button>`).join('')}</nav>
 <div class="grid"><div>
 <div data-panel="0"><section><h2>${s.escalated ? 'Three automatic cycles completed · Escalation' : s.status === 'feedback' && s.review.owner === 'business-analyst' ? 'Business decision required' : 'Reviewer assessment'}</h2>${esc(s.review.summary)}${s.final ? `<p><strong>Human decision · ${title[s.status]}</strong></p><small>${formatTime(s.final.at)}</small><pre>${esc(s.final.note)}</pre>` : ''}</section>${findings}
 ${editable ? `<section><label>Additional instructions or decision note<textarea id="note" maxlength="600" placeholder="Required for rejection or requesting more changes after review.">${esc(s.draft?.note)}</textarea></label></section>` : ''}</div>
 ${['ticket', 'analysis', 'design', 'testPlan'].map((k, i) => `<section hidden data-panel="${i + 1}"><pre>${esc(s[k] || 'No QA plan saved yet.')}</pre></section>`).join('')}
 <div hidden data-panel="5">${timeline}<section><h2>Original workflow</h2>${logSteps(s.steps)}</section></div>
 </div><aside><h2>${running ? 'Rework progress' : editable ? 'Your decision' : 'Review closed'}</h2>
 ${signoff ? '<p>The reviewer found no blockers. Final approval closes the review without a model call.</p><button data-action="approve" class="primary">Approve final design</button>' : ''}
 ${
   running || editable
     ? `<small>${running ? (round.cycle ? 'Automatic cycle ' + round.cycle + ' of 3' : 'Current steps') : 'Rework path'}</small><ol>${(running ? round.roles : roles).map((r, i) => `<li class="${running && i < round.completed.length ? 'done' : ''}">${names[r]}${running && i < round.completed.length ? ' ✓' : ''}</li>`).join('')}</ol>
 <small>${running ? (s.retryAt ? 'The latest design and QA progress are saved.' : esc(s.error || (!s.live ? 'Execution paused. Retry uses completed steps.' : 'Keep the launcher open.'))) : 'Resuming runs these steps and up to three automatic technical revisions. Final approval stays with you.'}</small>`
     : ''
 }
 ${buttons}
 <div id="notice" role="alert"></div>
 </aside></div>`;
  const bind = root.querySelector('#bind');
  if (bind) {
    const picker = bind.querySelector('select'),
      button = bind.querySelector('button');
    root
      .querySelectorAll('[data-action=resume],[data-action=retry]')
      .forEach((b) => (b.disabled = true));
    fetch('/accounts/state')
      .then((r) => r.json())
      .then((profiles) => {
        picker.replaceChildren(new Option('Choose original account', ''));
        for (const p of profiles)
          if (p.status === 'Ready' || p.status === 'Waiting')
            picker.add(
              new Option(
                (p.name || 'Account ' + p.slot) + ' · ' + p.label,
                p.slot + ':' + p.identity,
              ),
            );
      })
      .catch(() => {
        message.textContent = 'Could not load accounts.';
      });
    picker.onchange = () => (button.disabled = !picker.value);
    button.onclick = async () => {
      if (
        !picker.value ||
        !confirm(
          'Link this review to its original account? Any scheduled work will continue on that account.',
        )
      )
        return;
      const [slot, identity] = picker.value.split(':');
      button.disabled = true;
      try {
        render(
          await request({
            action: 'bind',
            confirmed: true,
            slot: Number(slot),
            identity,
            version: s.version,
          }),
        );
      } catch (e) {
        message.textContent = e.message;
        button.disabled = false;
      }
    };
  }
  for (const button of root.querySelectorAll('[data-tab]'))
    button.onclick = () => {
      for (const tab of root.querySelectorAll('[data-tab]'))
        tab.setAttribute('aria-selected', tab === button);
      for (const panel of root.querySelectorAll('[data-panel]'))
        panel.hidden = panel.dataset.panel !== button.dataset.tab;
    };
  for (const b of root.querySelectorAll('[data-action]'))
    b.onclick = async () => {
      const action = b.dataset.action;
      const answers = Array.from(root.querySelectorAll('.answer'), (x) => x.value);
      const note = document.querySelector('#note')?.value || '';
      const notice = document.querySelector('#notice');
      if (
        action === 'resume' &&
        (answers.some((a) => !a.trim()) || (!answers.length && !note.trim()))
      ) {
        notice.textContent = 'Complete all findings or explain the changes.';
        return;
      }
      if (action === 'reject' && !note.trim()) {
        notice.textContent = 'Enter a rejection reason in the decision note.';
        return;
      }
      const question = {
        approve: 'Approve this final design and close the review?',
        reject: 'Reject and close this review?',
        resume:
          'Send your feedback and authorize rework including up to three automatic technical revisions?',
        retry: 'Continue the previously authorized cycle from its last saved step?',
      };
      if (question[action] && !confirm(question[action])) return;
      const controls = root.querySelectorAll('button[data-action]');
      controls.forEach((x) => (x.disabled = true));
      try {
        const next = await request({
          action,
          version: s.version,
          answers,
          note,
          confirmed: action !== 'draft',
        });
        message.textContent = action === 'draft' ? 'Draft saved. No queries submitted.' : '';
        render(next);
        window.scrollTo(0, 0);
      } catch (e) {
        notice.textContent = e.message;
        controls.forEach((x) => (x.disabled = false));
      }
    };
  if (running && (s.live || (s.retryAt && s.profile)))
    timer = setTimeout(load, s.retryAt ? 30000 : 1800);
}
load();
