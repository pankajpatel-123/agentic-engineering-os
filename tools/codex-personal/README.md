# Agentic Engineering OS (AEOS)

A personal engineering dashboard that turns a product idea into a reviewed, tested Git repository. It also answers questions about an existing codebase using selected excerpts from a pinned commit.

Built with **Node.js, Python, Kubernetes, Codex and Playwright**. This is a single-user prototype for a private development environment.

## Try the workflow

Try this product idea in the Greenfield form.

> Build a reading-time estimator. Show the estimate as I type, handle empty input and explain how you round partial minutes.

The Product Manager asks about reading speed, rounding and other unresolved decisions. Your answers become requirements with stable IDs. An independent reviewer checks the PRD before you approve a specific version. The same pattern applies to the architecture.

```mermaid
flowchart TD
  A[Idea and business answers] --> B[PRD and independent review]
  B --> C{Approve PRD?}
  C -->|Changes| B
  C -->|Yes| D[Architecture and review]
  D --> E{Approve design?}
  E -->|Changes| D
  E -->|Yes| F[Plan and assign tasks]
  F --> G[Implement and review code]
  G --> H[Install dependencies and run QA]
  H -->|Findings| G
  H -->|Pass| I[New local Git repository]
  I -->|Publish approval| J[GitHub branch and draft PR]
  J -->|Deployment approval| K[Private web preview on K3s]
```

The planner maps requirements to ordered tasks. Developers work sequentially. QA writes regression tests, then Kubernetes runs them. Web projects also run Chromium scenarios at 1366 px and 390 px. Two automatic repair attempts are available before the workflow asks for guidance.

## Explore the implementation

| Area | Entry points |
| --- | --- |
| Agent dispatch and Codex sessions | [Dashboard](dashboard.mjs), [relay](relay.py), [executor](codex.mjs) |
| Existing project analysis | [Git inspection](projects.mjs), [source ranking](sources.mjs), [routing](routing.mjs) |
| Human decisions and recovery | [Product state machine](products.mjs), [review journal](reviews.mjs) |
| Implementation and testing | [Task orchestration](delivery.mjs), [QA jobs](qa-runner.mjs), [browser checks](browser-check.cjs) |
| Publication and private deployment | [Local Git](publish.mjs), [release gates](release.mjs), [GitHub](github.mjs), [K3s](deploy.mjs) |

## Run the tests

Use Node.js 22.18 or newer and Git. The local tests use fixtures, temporary repositories and simulated provider responses. They need no credentials or cluster.

```sh
npm ci --ignore-scripts
npm test
```

For the full checks, install GNU Make, Bash, Python and Ruff, then run `make lint` and `make test`. The [setup guide](SETUP.md) covers installation, account management, review, deployment and removal.

## Runtime and boundaries

A Windows dashboard talks to an existing Kubernetes cluster running the AEOS controller and API over SSH. A Python relay delivers AEOS queries to the local Codex client. The dashboard saves workflow snapshots locally and checks the selected account before each model turn.

- Keep the dashboard on loopback. It has no multi-user authentication. Local history is plaintext.
- Review any source excerpts before sending them to Codex. Avoid confidential code and secrets.
- Generated projects support up to 24 tasks, 400 files and 384,000 serialized bytes. Web previews serve the assets exercised by browser QA. Server applications and databases require separate deployment.
- Build the [AEOS runtime](../../README.md) from this repository before installing the client. Run client commands from `tools/codex-personal`. See the [upstream license](upstream/LICENSE) and [copyright notice](upstream/NOTICE).
