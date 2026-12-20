# Global TTL Test

Tests the mutation webhook's handling of `spec.ttl` on Query resources based on the presence and content of `AeosConfig/default`.

## What it tests

- **Fallback TTL** — when no `AeosConfig` exists, a Query with no `spec.ttl` is defaulted to `720h`
- **Injected TTL** — when `AeosConfig.spec.queryTTL` is set, it is injected into Queries with no `spec.ttl`
- **Explicit TTL preserved** — a Query with an explicit `spec.ttl` keeps its value even when `AeosConfig` sets a different `queryTTL`

## Notes

`AeosConfig/default` is cluster-scoped, so this test runs with `concurrent: false` to avoid interfering with other tests that may also create or delete it.

The test is labeled `etcd-only` because the AeosConfig CRD is only installed in etcd mode. In postgresql mode, Aeos resources are served by an aggregated API server which does not implement AeosConfig.

## Running

```bash
chainsaw test --include-test-regex global-ttl
```
