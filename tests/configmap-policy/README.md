# Configmap Policy Test

Checks the ValidatingAdmissionPolicy that limits aeos-api to the configmaps it owns.

## What it tests

- Denies a configmap without the `aeos.pankajpatel-123.github.io/resource-type: configuration` marker
- Allows `aeos-export-metadata` and `marketplace-sources`, which the export and
  marketplace endpoints write without a marker
- Allows creating and updating a configuration
- Denies adding the marker to an existing configmap, so aeos-api cannot adopt one
  it did not create

The policy is rendered from `services/aeos-api/chart` into the test namespace and
exercised with `kubectl --as`, since it matches on the service account username.

Requires Kubernetes 1.30 or later.

## Running
```bash
chainsaw test
```
