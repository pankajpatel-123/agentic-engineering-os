# aeos-tools

Docker image containing AEOS CLI tools and common Kubernetes utilities.

## Included Tools

- **aeos** - AEOS CLI for managing agents, queries, and workflows
- **faeos** - Fast AEOS CLI optimized for resource management
- **kubectl** - Kubernetes command-line tool
- **helm** - Kubernetes package manager
- **argo** - Argo Workflows CLI

## Usage

### Interactive Shell

```bash
docker run -it --rm agents-at-scale/aeos-tools:alpine
```

### Run Single Command

```bash
# Check AEOS CLI version
docker run --rm agents-at-scale/aeos-tools:alpine aeos --version

# List Kubernetes resources
docker run --rm -v ~/.kube:/home/aeostools/.kube:ro \
  agents-at-scale/aeos-tools:alpine kubectl get pods

# Deploy with Helm
docker run --rm -v ~/.kube:/home/aeostools/.kube:ro \
  agents-at-scale/aeos-tools:alpine helm list
```

### With kubeconfig

Mount your kubeconfig to use kubectl/helm/argo. For kubeconfigs with embedded certificates (most cloud providers), simply mount the .kube directory:

```bash
docker run -it --rm \
  -v ~/.kube:/home/aeostools/.kube:ro \
  agents-at-scale/aeos-tools:alpine
```

## Building

```bash
# Build the image
make aeos-tools-docker

# Build with custom tag
AEOS_TOOLS_TAG=latest make aeos-tools-docker
```

## Image Details

- **Base**: Alpine Linux 3.22
- **User**: Non-root user `aeostools` (UID 1001)
- **Size**: ~300MB (optimized for size)
