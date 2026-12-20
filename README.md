# Agentic Engineering OS (AEOS)

AEOS coordinates requirements, architecture, implementation and QA with approval gates for product decisions. This checkout contains the Kubernetes runtime and the [personal engineering console](tools/codex-personal/README.md).

## Repository layout

- [Personal console](tools/codex-personal/README.md) covers project analysis, approval workflows, coding, QA and delivery.
- [Controller](aeos/), [services](services/) and [SDK](lib/aeos-sdk/) provide the runtime.
- [CLI](tools/aeos-cli/) and [samples](samples/) support local development.

The console is a single-user prototype. Keep it on loopback and use a dedicated development cluster. Run its commands from `tools/codex-personal`, including `Start-AEOS-Codex.cmd` on Windows. The inherited [GitHub automation](.github/inactive/) stays inactive pending review of permissions, secrets and publication targets.

## Quickstart

Use a dedicated development cluster. Follow the [runtime setup](docs/content/quickstart.mdx) and [console setup](tools/codex-personal/SETUP.md).

Use the locally built CLI and SDK. The controller owns resources under `aeos.pankajpatel-123.github.io`. Build images locally before installing the charts. Registry paths describe build targets. This checkout does not publish them.

## Isolated runtime check

Run the following in Linux with Go, Make, Python 3, kubectl and Kubernetes 1.37 envtest binaries. Set KUBEBUILDER_ASSETS to the directory containing kube-apiserver and etcd.

    cd aeos
    make build
    go run ./test/runtime

The check creates a temporary control plane, starts the controller and sends a query through the personal relay. A local test client supplies a deterministic answer. The test uses a private kubeconfig and needs no account or existing cluster.

## Attribution

This distribution adapts the [upstream runtime](https://github.com/mckinsey/agents-at-scale-ark). See [LICENSE](LICENSE) and [NOTICE](NOTICE).
