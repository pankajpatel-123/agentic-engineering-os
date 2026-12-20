# Personal Codex executor for AEOS

This Windows client connects one local AEOS dashboard to a personal ChatGPT Plus session. Submit one text request at a time in the `default` namespace.

New installations store data in `%LOCALAPPDATA%\AEOS`. Existing installations keep their original data directory, including profiles and saved reviews. Run only one launcher per data directory.

## Configure the dashboard host

Install the relay on a dedicated AEOS cluster using the [cluster instructions](#install-on-an-existing-aeos-cluster). The launcher expects a Windows SSH host with the Ubuntu-24.04 WSL distribution. Verify the SSH host fingerprint independently and configure key-based access before launching.

Set the destination and key in the same PowerShell session as the launcher. Replace the example values with your own.

```powershell
$env:AEOS_SSH_TARGET = 'user@host.example'
$env:AEOS_SSH_KEY = Join-Path $HOME '.ssh\id_ed25519'
.\Start-AEOS-Codex.cmd --check
```

## Start

1. Sign in to Codex with ChatGPT on the main laptop. Run `codex login status` to check.
2. Run `Start-AEOS-Codex.cmd`. Keep its console open and use [the review workflow](http://127.0.0.1:3285/agents/ticket-review) or [the single analyst](http://127.0.0.1:3285/agents/ticket-analyst-codex).
3. Send a ticket in the chat panel. Wait for a complete answer. Press Ctrl+C in the console to stop the client.

The launcher uses the existing private dashboard tunnel on port 3284 or opens one over SSH if needed. Restart the launcher after a tunnel disconnect. Requests submitted on port 3284 alone cannot use this executor.

## Greenfield products

1. Open [Projects](http://127.0.0.1:3285/projects) and select **Create new application**. Enter a name and idea, check the account and select **Start discovery**.
2. Answer the Product Manager's questions. Save a draft or select **Generate and review PRD**.
3. Return via [Products](http://127.0.0.1:3285/products). The PRD Reviewer can request business answers or trigger one automatic revision per round.
4. Download the Markdown, request changes, reject the project or confirm approval of the latest cleared version. PRD approval starts the Solution Architect on the same account. Previously approved PRDs have a **Start architecture** button.
5. The Architecture Reviewer checks the design against the approved PRD. AEOS can revise and recheck once per round or ask for a decision. Open the approved PRD alongside the architecture and download either document.
6. Request changes, reject the design or approve its latest reviewed version. Confirm architecture approval to start implementation. Older approved designs have a **Start implementation** button.

### Implementation and QA

AEOS plans up to 24 ordered tasks against the approved FR IDs. Developers work sequentially. Large products pass a file manifest and selected sources to coding and QA, and send every file through review in batches. QA writes a separate regression suite. AEOS reruns review and the frozen suite after repairs. Two automatic repair attempts are available before AEOS asks for guidance.

- The launcher binds the full handoff to an AEOS query using a digest and supplies the matching content to Codex. Generated source appears in AEOS responses, the local history and the temporary Kubernetes Job.
- Use root `package.json` dependencies and devDependencies with exact x.y.z versions and no scripts, or `requirements.txt` with package==version on each line. Up to 60 direct packages are allowed. AEOS installs public npm packages with lifecycle scripts disabled or PyPI wheels in a separate Job. Only package names and versions go to the installer. Transitive versions may change between runs.
- The cluster needs a default storage class and enforced NetworkPolicy. Tests mount packages read-only and run offline with Node 22 or Python 3.12. Temporary jobs run without a service account token. Storage is released after job cleanup.
- For Node web apps, use root `index.html` with module script entries and directly linked CSS. AEOS bundles JS and TS with esbuild. QA supplies `browser.qa.json` with up to 24 CSS-selector actions (fill, click, select, visible, text). Playwright checks desktop and mobile Chromium for assertion failures, page errors and overflow. No live backend or external resources are available.
- After review and all applicable checks pass, Git creates a new repository under `%LOCALAPPDATA%\AEOS\builds` on the main laptop. The dashboard shows the path and commit on main. Git records the source and tests as AEOS Builder. No existing checkout, remote, push or deployment is involved.
- The combined source and tests allow 400 files and 384,000 serialized bytes. Keep files below 40,000 characters. Check the reported QA coverage before using the code.

The launcher saves plaintext history under `%LOCALAPPDATA%\AEOS\products`. AEOS queries and Codex receive the idea, answers and documents. Keep secrets out of the inputs. For long histories, the handoff keeps the latest decisions and uses the PRD for older context.

Use **Resume step** after an interruption. The launcher checks for a matching completed AEOS query before starting another turn. Keep the original account connected.

### Publish and deploy

1. Use an initialized GitHub.com repository with no conflicting file paths. A dedicated repository with a README is sufficient. Connect Git Credential Manager on the main laptop with `git credential-manager github login`. The launcher also accepts GH_TOKEN or GITHUB_TOKEN. Keep credentials out of product forms.
2. On a completed product, enter `owner/repository` and choose **Review destination**. Check the account, visibility, branch, default branch commit and files. GitHub permissions must allow repository contents and pull requests.
3. **Approve push and draft PR** sends the tested files through GitHub's Git Data API. AEOS creates a commit based on the default branch and a new codex/aeos- branch. The GitHub SHA differs from the local root commit. Repository workflows may run. AEOS never merges or force-pushes.
4. **Approve deployment** checks the PR head, repeats QA on the spare laptop and deploys the web assets served during Chromium testing. Only Node web builds with a root index.html and browser.qa.json qualify. Server applications, external APIs and assets outside the exercised routes are not deployed. Bundles are limited to 680,000 base64 characters.
5. **Connect private preview** opens a loopback SSH tunnel until the launcher exits. The deployment stays on K3s. Reconnect after restarting the launcher. To remove an application, use `kubectl -n default delete deployment <exact-name-from-product>` on the spare laptop.

GitHub publication and deployment require separate confirmations. Interrupted actions require another confirmation. The product history stores branch, commit, PR, deployment and approval metadata. No GitHub credentials go to the cluster.

The installer registers `ticket-analyst` and `ticket-analyst-codex` with the personal executor. The launcher accepts either name on port 3285.

## Ask AEOS

Choose a profile and project in [Ask AEOS](http://127.0.0.1:3285/accounts#new). Type a question, check the route and preview the selected lines. The local router uses English patterns and supports a manual override. Unrecognized requests default to the full design review.

| Intent | Agents |
| --- | --- |
| Project walkthrough | Repository Analyst |
| Explain behavior | Code Explainer |
| Locate an implementation | Code Search |
| Generate test scenarios | QA Engineer |
| Investigate a bug | Business Analyst → Solution Architect |
| Design a change | Business Analyst → Solution Architect → QA Engineer → Reviewer |

Focused requests display the answer inline and in AEOS Queries. Only full reviews create an approval record. No route edits files, runs tests or implements changes.

Source preview ranks up to 1,600 committed files (128 KiB per file, 16 MiB total) by filename, content and intent. It shows up to six short excerpts. Sensitive-line redaction is best effort. Confirm only excerpts you can share with Codex. Uncheck source reading for summary-only requests. The client verifies the preview digest and commit at submission, then adds excerpts to the initial local Codex requests. AEOS stores references and answers, which can quote code. Later revisions use the saved summaries, agent responses and references.

## Local Git projects

Open [Projects](http://127.0.0.1:3285/projects) on the main laptop with Git installed. Paste a trusted checkout's absolute root path and choose **Connect & analyze**. Use **New ticket** on its card or choose a project in [New ticket review](http://127.0.0.1:3285/accounts#new). Choose a Plus account and review the project context before submitting.

The launcher reads committed Git objects without running build scripts. It counts supported source and build files and samples up to 160 files no larger than 64 KiB each. Framework, command, layer and test detection are heuristics. Local edits, symlinks, submodules, generated directories and common sensitive filenames are excluded. Use **Analyze again** after changing commits.

The local registry at `%LOCALAPPDATA%\AEOS\projects\projects.json` stores checkout paths and analysis. A project ticket sends the project name, ID, commit, summary and up to ten relative paths ranked against ticket words from the first 5,000 indexed files to AEOS and Codex. Check path names for confidential information. The launcher excludes absolute checkout paths and source bodies from AEOS query inputs. Removing a project leaves the checkout and prior review snapshots intact.

## Plus accounts

Open [Accounts](http://127.0.0.1:3285/accounts). **Add account** creates a separate Codex home and starts browser sign-in. Finish or cancel one login before starting another. Search by friendly name or email. **Refresh usage** checks two accounts at a time without starting model turns.

Profiles use `%LOCALAPPDATA%\AEOS\accounts\plus-N`. Slot 1 follows desktop Codex only on installations without a `plus-1` directory. Create that directory before signing in to keep slot 1 separate. The dashboard counts duplicate identities once and prefers the last used or default slot. Keep these private. The manager discovers existing local sign-ins on first run and stores names, IDs and the preferred account fingerprint in `profiles.json` beside those folders. Full email search uses memory only.

Ask AEOS remembers the slot and identity of the last new query accepted by AEOS. It preselects that account if ready. **Set default** supplies the initial choice until a last-used account is available. If the last login is unavailable, choose manually. The suggested account has the lowest maximum usage across both windows. Check the account before starting. Saved reviews keep their original slot and identity fingerprint. **Reconnect** requires the same identity to resume its old workflows. The manager never rotates accounts when usage is limited.

**Remove** signs out a dedicated profile or unlinks the main profile without signing the main Codex client out. **Restore Account 1** restores the first slot. Close linked open reviews before removal. Local folders and completed review history remain.

Reviews created before account tracking need one confirmation of the original account on the review page. Automatic retry stays paused until linked. The original retry time is preserved. Selecting a new account for a new ticket leaves existing reviews unchanged.

## Review a ticket

Submit the full ticket to `ticket-review` with a five-minute timeout. Each submission starts a fresh review of up to 4,000 characters. The client coordinates four initial Codex turns and up to nine automatic follow-up turns. Each specialist uses an independent session with the context shown below.

| Step | Context in the AEOS query |
| --- | --- |
| Business analyst | Original ticket |
| Solution architect | Ticket and analysis |
| QA engineer | Ticket, analysis and design |
| Reviewer | Ticket, analysis, design and QA plan |

The parent query reports the initial review. Follow the review link for later steps. Keep the launcher open. A design gap starts Architect → QA → Reviewer. A test gap starts QA → Reviewer. Each cycle saves the revised artifacts, prior verdict and AEOS query names. QA writes verification scenarios without executing them.

Business questions pause for human input before Analyst → Architect → QA → Reviewer. Automatic technical rework stops after three cycles per submission or human response. Remaining blockers or unreadable verdicts require escalation. Reviewer approval always waits for human sign-off.

## Resume a review

1. Restart the client after updating it. Open the [review inbox](http://127.0.0.1:3285/reviews). To recover an older run, import its completed ticket-review query name while its child queries still exist.
2. Check the analysis and design. Answer each finding. **Save draft** stores your answers locally without running an agent.
3. Confirm **Approve feedback & resume** to authorize the indicated steps and up to three automatic technical cycles. The client sends your feedback and the original query name to each required agent in new AEOS queries. Keep the client running. If interrupted, use **Retry unfinished steps** to recover completed results.
4. Review any remaining findings. Once the reviewer clears the design, choose **Approve final design** or request changes. **Reject and close** requires a reason. Closing a review uses no model turns.

If a rework step reaches the 95% Codex limit, the client records a retry time one minute after the reported reset. The updated launcher checks for due work every 30 seconds and on startup. Keep the laptop awake and the launcher and tunnel available. The client checks capacity again before dispatch. A stopped client picks up scheduled work when relaunched.

The original AEOS query stays complete. History links to individual steps. This single-user client keeps versioned plaintext snapshots under `%LOCALAPPDATA%\AEOS\reviews` on the main laptop until removed locally. AEOS's query retention does not remove these files. Submitted feedback also appears in AEOS and goes to Codex. Keep secrets out of the form.

Use the coordinator to start the workflow. The specialist agents are internal targets. Each step is a separate AEOS query and the client checks subscription limits before every model call. Earlier queries remain in AEOS if a later stage fails. The client allows 265 seconds for the initial workflow and rejects handoffs longer than 24,000 characters.

## Access and usage

- Use only on a trusted personal machine and private cluster. The local dashboard uses open authentication. Other programs running locally could submit requests while the launcher is running. Never expose or forward port 3285.
- Requires Node.js 22.18 or newer, Windows OpenSSH, Codex with App Server support, and a pinned SSH host key. Set `AEOS_CODEX`, `AEOS_SSH_TARGET` and `AEOS_SSH_KEY` to override the executable, SSH destination and key path.
- The SSH login needs permission to run kubectl in Ubuntu-24.04. The defaults use the SSH alias `aeos-host` and `~/.ssh/id_ed25519`. The remote relay uses no Kubernetes API token and has no outbound network access.
- The client checks for ChatGPT Plus, zero extra credit balance, and both usage windows below 95% before each turn. The threshold is a local precaution. Codex usage still counts against your plan. This check cannot enforce a billing cap. There is no API-key fallback.
- Use the tool for personal, interactive requests only. Submitted text goes to Codex. AEOS retains queries and answers according to its own retention policy. The client holds up to two previous exchanges per session in memory, with a limit of 16 sessions.
- The client pins the prompts in `prompt.txt` and `roles.json`. Run the installer and restart the client after editing them. The executor does not fetch Jira issues, use agent tools, process files or apply dashboard overrides.

## Install on an existing AEOS cluster

Use a dedicated cluster with the matching AEOS controller, API, dashboard and broker. The installer checks for the AEOS resource definitions and dashboard before writing anything. Load the image named in cluster.yaml into the cluster before installation. The registry paths are build targets and do not imply published images.

The local console listens on 3285, with 3286 available as an alternative. Its dashboard tunnel uses 3284. Configure AEOS_SSH_TARGET for the dedicated host. The client does not inherit the previous runtime's SSH target.

Copy `relay.py`, `install.sh`, `cluster.yaml`, `roles.json` and `prompt.txt` into one directory in Ubuntu. Run the following in that directory with cluster administrator access.

```bash
export KUBECONFIG=/etc/rancher/k3s/k3s.yaml
bash install.sh
kubectl -n default get executionengine codex-personal
kubectl -n default get agent ticket-analyst-codex
```

Use a dedicated development cluster. Check for existing agents with the same names before running the installer. The installer keeps agents, execution engine and QA policies in `default`. The relay Deployment, Service, policy and ConfigMap live in `aeos-relay`. Update the dashboard and installer together. For an older installation, set `AEOS_RELAY_NAMESPACE=default` in the dashboard process until migration. Verify the new relay before retiring any legacy relay in `default`. It reuses the Python runtime in the locally built aeos-api 0.3.0-rc image. Run installation while idle because it restarts the relay.

## Relay timing

The dashboard and relay each wait up to 60 seconds for the other side. A specialist query allows 200 seconds overall, including up to 110 seconds for Codex. The parent workflow deadline still applies. If the connection drops, reopen the saved product and choose **Resume step**.

Update the dashboard and reinstall the relay together so both sides use the same connection window.

## Request path

The dashboard client forwards a user submission to AEOS. The controller dispatches the query through A2A to the cluster relay. After the dashboard accepts the submission, the local client opens a single SSH exchange for that name, verifies the dispatched text, and starts an ephemeral Codex turn. The relay returns its output to the controller as an A2A message. No Codex login data is sent to Kubernetes.

## Verify

```powershell
node --test release.test.mjs delivery.test.mjs products.test.mjs routing.test.mjs projects.test.mjs accounts.test.mjs dashboard.test.mjs workflow.test.mjs reviews.test.mjs
.\Start-AEOS-Codex.cmd --check
```

Check mode starts no model turn. For a live test, submit a synthetic ticket in the client and confirm the query reaches `done` in AEOS.

## Remove

Stop the local client first. Run in Ubuntu with the same Kubernetes context.

```bash
kubectl -n default delete networkpolicy/aeos-delivery-install networkpolicy/aeos-delivery-qa agent/delivery-planner agent/logic-developer agent/ui-developer agent/implementation-reviewer agent/implementation-qa agent/product-manager agent/prd-reviewer agent/architecture-reviewer agent/ticket-review agent/business-analyst agent/solution-architect agent/qa-engineer agent/ticket-reviewer agent/code-search agent/code-explainer agent/repository-analyst
kubectl -n default delete agent/ticket-analyst agent/ticket-analyst-codex executionengine/codex-personal
kubectl -n aeos-relay delete deployment/codex-personal service/codex-personal networkpolicy/codex-personal configmap/codex-personal
```
