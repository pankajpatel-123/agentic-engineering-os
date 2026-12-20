import {createHash} from 'node:crypto';
export const routes = {
  overview: {title: 'Project walkthrough', agents: ['repository-analyst']},
  flow: {title: 'Explain code', agents: ['code-explainer']},
  locate: {title: 'Find code', agents: ['code-search']},
  qa: {title: 'Test plan', agents: ['qa-engineer']},
  bug: {title: 'Bug analysis', agents: ['business-analyst', 'solution-architect']},
  review: {
    title: 'Full design review',
    agents: ['business-analyst', 'solution-architect', 'qa-engineer', 'ticket-reviewer'],
  },
};
export function intent(text) {
  const t = text.toLowerCase().replace(/\s+/g, ' ').trim();
  if (
    /\b(write|generate|prepare|provide|suggest|list|create|design|add)\b.{0,30}\b(test cases?|test scenarios?|unit tests?|tests?|test plan|qa plan)\b/.test(
      t,
    ) &&
    !/\b(implement|fix|refactor|build)\b.+\band\b/.test(t)
  )
    return 'qa';
  if (/\b(acceptance criteria|user story|full (design |ticket )?review)\b/.test(t))
    return 'review';
  if (
    /\b(full (design |ticket )?review|acceptance criteria|implement|build|develop|refactor|fix|enhance|modify|add|introduce|feature request|user story)\b/.test(
      t,
    ) &&
    !/\b(how (is|does|do|can)|where (is|do|can))\b/.test(t)
  )
    return 'review';
  if (
    /\b(where|locate|which (file|class|method|endpoint)|find)\b/.test(t) &&
    /\b(implemented|api|controller|class|endpoint|handler)\b/.test(t)
  )
    return 'locate';
  if (
    /\b(bugs?|debug|diagnose|troubleshoot|errors?|exceptions?|crash(es|ing)?|fails?|failing|broken|not working|root cause|why (is|does|did|are)|unable to)\b/.test(
      t,
    )
  )
    return 'bug';
  if (
    /\b(where|locate|which (file|class|method|endpoint)|find|search for|show me the (file|endpoint|controller))\b/.test(
      t,
    )
  )
    return 'locate';
  if (/\b(test cases?|test plan|qa plan|test scenarios?|how (can i|to|do i) test)\b/.test(t))
    return 'qa';
  if (
    /\b(flow|sequence|trace|logic|method|function|class|controller|endpoint|api|login|auth(entication)?|module)\b/.test(
      t,
    ) &&
    /\b(explain|describe|walk|how|show|understand|trace|through|flow|what)\b/.test(t)
  )
    return 'flow';
  if (
    /\b(overview|walkthrough|walk through|go through[t]?|project|repo(sitory)?|codebase|architecture|tech stack|what does this (app|application|system) do)\b/.test(
      t,
    ) &&
    !/\b(create|update|design a|new feature|change|remove)\b/.test(t)
  )
    return 'overview';
  if (/\b(explain|how does|how do|what does|describe|understand|trace)\b/.test(t))
    return 'flow';
  return 'review';
}
export function planFor(ticket, mode = 'auto', project, excerpts = []) {
  const key = mode === 'auto' ? intent(ticket) : mode;
  if (!Object.hasOwn(routes, key)) throw Error('Invalid route');
  const plan = {key, ...routes[key], project, excerpts};
  const digest = createHash('sha256').update(JSON.stringify({ticket, plan})).digest('hex');
  return {...plan, digest};
}
export function withEvidence(input, excerpts) {
  if (!excerpts?.length) return input;
  return JSON.stringify({...JSON.parse(input), sourceExcerpts: excerpts});
}
export async function runFocused(ticket, plan, invoke, signal) {
  if (plan.key === 'review') throw Error('Full review requires its approval workflow');
  const steps = [];
  for (const role of plan.agents) {
    signal.throwIfAborted();
    const fields = {
      ticket,
      intent: plan.title,
      ...(plan.project ? {project: plan.project} : {}),
      ...(steps.length ? {analysis: steps[0].text} : {}),
    };
    const result = await invoke(role, fields, steps.length + 1);
    if (!result.text?.trim()) throw Error('Empty agent response');
    steps.push({role, ...result});
  }
  return [
    '# ' + plan.title,
    ...steps.map((s) => '## ' + s.role + '\n\n' + s.text + '\n\nAEOS query ' + s.id),
  ].join('\n\n');
}
