# Aeos Tenant Chart

Provisions namespaces for Aeos workloads with appropriate RBAC permissions and service accounts.

## What it does

- Creates a service account for query execution
- Sets up RBAC permissions for Aeos and Kubernetes resources within the namespace
- Provisions builtin tools (terminate, noop) for agent workflows
- Optionally configures resource quotas and network policies
- Refuses `helm install` (never `helm upgrade`) when no `aeos-broker` Service exists in the namespace, so a tenant is never provisioned without a default Memory

## Installation

```bash
helm install aeos-tenant oci://ghcr.io/pankajpatel-123/agentic-engineering-os/charts/aeos-tenant \
  -n tenant-1 \
  --create-namespace
```

Install `aeos-broker` in the namespace first, or pass `--set memory.requireBroker=false` to skip the check.

## Configuration

Tenant accounts can read infrastructure by default. Secret access requires an explicit list of names in `rbac.readableSecrets`, such as `[model-credentials]`. Set `rbac.manageInfrastructure=true` only for trusted tenants that require the previous infrastructure and Secret management permissions.

See `values.yaml` for all configuration options including service accounts, builtin tools (terminate, noop), resource quotas, network policies, and the broker requirement (`memory.requireBroker`, `memory.brokerService`).