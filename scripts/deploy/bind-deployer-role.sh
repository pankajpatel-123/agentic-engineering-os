#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 3 || $3 != --allow-helm-writes || ! $1 =~ ^[a-zA-Z0-9][a-zA-Z0-9-]*/[a-zA-Z0-9_.-]+$ || ! $2 =~ ^[a-z0-9]([-a-z0-9]*[a-z0-9])?$ || ${#2} -gt 63 ]]; then
    echo "Usage: $0 <owner/repository> <workload-namespace> --allow-helm-writes" >&2
    exit 1
fi

repo=$1
namespace=$2
case "$namespace" in
    default|kube-*|aeos-system|aeos-relay|aeos-qa)
        echo "Choose a dedicated workload namespace." >&2
        exit 1
        ;;
esac

if [[ $(kubectl get namespace "$namespace" -o jsonpath='{.metadata.labels.pod-security\.kubernetes\.io/enforce}') != restricted ]]; then
    echo "Require restricted Pod Security enforcement in the workload namespace." >&2
    exit 1
fi

root=$(cd "$(dirname "$0")/../.." && pwd)
binding="aeos-deployer-${repo//\//-}"
legacy=$(kubectl get clusterrolebinding "$binding" --ignore-not-found -o name)
if [[ -n "$legacy" ]]; then
    echo "Review and retire the existing cluster-wide binding $binding before migrating." >&2
    exit 1
fi

helm template aeos-access "$root/charts/aeos-access" --namespace "$namespace" --set deployer=true |
    kubectl -n "$namespace" apply -f -
kubectl -n "$namespace" create rolebinding "$binding" --role=aeos-deployer --group="$repo" --dry-run=client -o yaml |
    kubectl -n "$namespace" apply -f -
