# Release security checks

Run from the repository root with Helm 3, Python 3 and PyYAML. Use a clean disposable checkout and an unused export path. No cluster connection is needed.

```bash
helm dependency build services/argo-workflows/chart
helm dependency build services/localhost-gateway/chart
helm lint --strict services/argo-workflows/chart -n aeos-audit
helm lint --strict services/localhost-gateway/chart -n aeos-audit
python3 scripts/test_greenfield_security.py
python3 scripts/test_release_charts.py
python3 scripts/check-workload-images.py --greenfield --release-charts --export "$AUDIT_DIR/verified"
trivy config --config-data "$AUDIT_DIR/verified/data" "$AUDIT_DIR/verified/manifests"
```

The registry data applies only to the exported manifests after exact image matching. The API server uses synthetic database settings. Test generated projects, MCP Dockerfiles and the optional gateway controller separately. Do not apply this registry data to arbitrary manifests.

Install workloads into dedicated namespaces. The API server can read only the Secret names supplied in `parameterSecretNames` within `parameterNamespaces`. Generated projects use `secretReaderNames` with a dedicated service account. Both lists default to empty. Check for stale Secret reader hooks on upgrades.

The MCP server accepts local and Kubernetes service names. Add trusted proxy hostnames through chart `allowedHosts` or set `AEOS_MCP_ALLOWED_HOSTS` for standalone processes. Host and origin validation does not authenticate callers. Keep the service internal.
