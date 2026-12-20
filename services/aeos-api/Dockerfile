FROM golang:1.26.12-bookworm@sha256:d82c8c8dab5c865232fec0667bc1d1e7796800739ec1cac0c9ba88dd744adeb0 AS helm-builder
ENV GOTOOLCHAIN=local
WORKDIR /src
RUN go mod download helm.sh/helm/v3@v3.22.2 && \
    cp -R "$(go env GOPATH)/pkg/mod/helm.sh/helm/v3@v3.22.2/." . && \
    chmod -R u+w . && \
    go get golang.org/x/crypto@v0.60.0 golang.org/x/net@v0.64.0 && \
    CGO_ENABLED=0 go build -mod=readonly -ldflags='-s -w -X helm.sh/helm/v3/internal/version.version=v3.22.2' -o /helm ./cmd/helm

FROM python:3.14.8-alpine@sha256:f6a589d43c42b9e7f7dc67a12d37132491f362859a5d750607710cc56da3bc72 AS builder
WORKDIR /app
COPY --from=ghcr.io/astral-sh/uv:0.11.21 /uv /uvx /bin/

# Copy dependency files and install dependencies (cached unless deps change)
COPY aeos-api/pyproject.toml aeos-api/uv.lock ./
COPY README.md ./
COPY aeos-api/out/aeos*.whl ./out/
RUN uv sync --frozen --no-dev --no-install-project

# Copy source code and install the project
COPY aeos-api/src/ ./src/
COPY aeos-api/*.py ./
RUN uv sync --frozen --no-dev --no-editable

FROM python:3.14.8-alpine@sha256:f6a589d43c42b9e7f7dc67a12d37132491f362859a5d750607710cc56da3bc72
RUN apk upgrade --no-cache && python -m pip uninstall -y pip
WORKDIR /app
COPY --from=builder /app/.venv /app/.venv
COPY --from=builder /app/src /app/src
ENV PATH="/app/.venv/bin:${PATH}" PYTHONDONTWRITEBYTECODE=1 HOME=/tmp XDG_CACHE_HOME=/tmp/.cache PYTHONPATH=/app/src
COPY --from=helm-builder /helm /usr/local/bin/helm
ENV HELM_CONFIG_HOME=/tmp/helm/config HELM_CACHE_HOME=/tmp/helm/cache HELM_DATA_HOME=/tmp/helm/data
USER 10001:10001
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)"]
CMD ["python", "-m", "uvicorn", "aeos_api.main:app", "--host", "0.0.0.0", "--port", "8000"]
