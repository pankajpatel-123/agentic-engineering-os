# argo-workflows

Argo Workflows with AEOS tenant for workflow orchestration.

## Installation

```bash
helm dependency build ./chart
helm upgrade --install argo-workflows ./chart -n argo-workflows --create-namespace
```

The chart uses the local AEOS tenant dependency, namespace-scoped roles and client authentication. Install it in a dedicated namespace. The workflow controller can create and delete pods there. Keep privileged service accounts and unrelated secrets outside this namespace.

The executor tag already includes the non-root suffix and an immutable digest. The upstream suffix switch stays off to keep it from appending text to that digest.

Only enable `allowAgentCARead` for workflows that need the agent CA Secret. The legacy service account token requires `legacyServiceAccountToken=true`. To restore upstream RBAC, disable `restrictedRoles` and enable both `argo-workflows.controller.rbac.create` and `argo-workflows.server.rbac.create`. Review the extra permissions before doing so.

### With Minio Artifact Storage

To enable Minio for artifact storage, first install the Minio Operator:

```bash
helm upgrade minio-operator operator \
  --install \
  --repo https://operator.min.io \
  --namespace minio-operator \
  --create-namespace \
  --version 7.1.1
```

Use a private values file outside Git with unique values for `minio.tenant.configSecret.accessKey` and `minio.tenant.configSecret.secretKey`. Restrict access to the Helm release and its Secrets.

```bash
helm dependency build ./chart
helm upgrade --install argo-workflows ./chart -n argo-workflows --create-namespace \
  --set minio.enabled=true -f "$MINIO_VALUES_FILE"
```

## Local Development

From the root of the repo, enable Argo with the `ENABLE_ARGO` env var:

```bash
ENABLE_ARGO=true devspace dev
```

Or deploy standalone:

```bash
devspace deploy -n argo-workflows
devspace dev -n argo-workflows  # Port-forward to http://localhost:2746
devspace purge -n argo-workflows
```

For DevSpace, supply `AEOS_MINIO_ACCESS_KEY` and `AEOS_MINIO_SECRET_KEY` before enabling Minio. If enabled, it automatically installs the Minio Operator and tenant.

See [documentation](../../docs/content/developer-guide/workflows/index.mdx) for full details.
