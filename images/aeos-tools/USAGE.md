# aeos-tools Usage Examples

## Quick Reference

### Check Tool Versions

```bash
docker run --rm agents-at-scale/aeos-tools:alpine aeos --version
docker run --rm agents-at-scale/aeos-tools:alpine faeos --version
docker run --rm agents-at-scale/aeos-tools:alpine kubectl version --client
docker run --rm agents-at-scale/aeos-tools:alpine helm version
docker run --rm agents-at-scale/aeos-tools:alpine argo version
```

### Interactive Development

```bash
# Start interactive shell with kubeconfig mounted
docker run -it --rm \
  -v ~/.kube:/home/aeostools/.kube:ro \
  -v $(pwd):/workspace \
  -w /workspace \
  agents-at-scale/aeos-tools:alpine

# Inside the container:
$ aeos query list
$ faeos get agents
$ kubectl get pods -n aeos-system
$ helm list -A
```

### Batch Operations

```bash
# Apply all manifests in a directory
docker run --rm \
  -v ~/.kube:/home/aeostools/.kube:ro \
  -v $(pwd)/manifests:/manifests:ro \
  agents-at-scale/aeos-tools:alpine \
  aeos apply -f /manifests/
```

## Common Patterns

### Read-only kubeconfig

Always mount kubeconfig as read-only (`:ro`) for security:

```bash
-v ~/.kube:/home/aeostools/.kube:ro
```

### Working Directory

Mount your project directory and set working directory:

```bash
-v $(pwd):/workspace -w /workspace
```

### Network Access

If you need to access services on the host:

```bash
--network host
```