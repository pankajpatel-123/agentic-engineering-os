FROM golang:1.26.12-alpine@sha256:4d2cf55d41880773be5cf6ad35fbdd53d3555d44e476a7892594482eac973bbe AS faeos-builder

WORKDIR /build

# Copy aeos module (required by faeos's replace directive)
COPY aeos/go.mod aeos/go.sum ./aeos/
COPY aeos/api ./aeos/api
COPY aeos/internal ./aeos/internal

# Copy faeos source
COPY tools/faeos/go.mod tools/faeos/go.sum ./tools/faeos/
WORKDIR /build/tools/faeos
RUN GOTOOLCHAIN=auto go mod download

COPY tools/faeos/cmd ./cmd
RUN CGO_ENABLED=0 GOOS=linux GOTOOLCHAIN=auto go build -o /build/faeos ./cmd/faeos

FROM node:26.14.0-alpine@sha256:454d0b047f8c94058fee4e5c4c05c6ff84eb61989321c334cbb6f343f295a9eb AS aeos-builder

WORKDIR /build

COPY tools/aeos-cli/package.json tools/aeos-cli/package-lock.json ./
RUN npm ci

COPY tools/aeos-cli/tsconfig.json ./
COPY tools/aeos-cli/src ./src
COPY tools/aeos-cli/templates ./templates

RUN npx tsc && chmod +x dist/index.js

FROM alpine:3.22@sha256:49340b346798875b5592e5d420241f2f9cfba5f47e62ebb1446a1b34734e898f

WORKDIR /tools

# Install kubectl
RUN apk add --no-cache curl ca-certificates bash openssl && \
    KUBECTL_VERSION=$(curl -L -s https://dl.k8s.io/release/stable.txt) && \
    curl -LO "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/amd64/kubectl" && \
    chmod +x kubectl && \
    mv kubectl /usr/local/bin/

# Install helm
RUN curl -fsSL https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash

# Install argo CLI. Pinned to the Argo Workflows version this repo deploys
# (services/argo-workflows/chart/values.yaml executor image tag) so the CLI
# matches the server and the build does not hit the anonymous GitHub API, which
# is rate-limited on shared CI runners.
ARG ARGO_VERSION=v4.1.5
RUN curl -fsSLO "https://github.com/argoproj/argo-workflows/releases/download/${ARGO_VERSION}/argo-linux-amd64.gz" && \
    gunzip argo-linux-amd64.gz && \
    chmod +x argo-linux-amd64 && \
    mv argo-linux-amd64 /usr/local/bin/argo

# Install Node.js for aeos CLI
RUN apk add --no-cache nodejs npm

# Copy faeos binary
COPY --from=faeos-builder /build/faeos /usr/local/bin/faeos

# Copy aeos CLI
COPY --from=aeos-builder /build/dist ./aeos/dist
COPY --from=aeos-builder /build/templates ./aeos/templates
COPY --from=aeos-builder /build/node_modules ./aeos/node_modules
COPY --from=aeos-builder /build/package.json ./aeos/package.json

# Create symlink for aeos
RUN ln -s /tools/aeos/dist/index.js /usr/local/bin/aeos && \
    chmod +x /tools/aeos/dist/index.js

# Clean up
RUN rm -rf /var/cache/apk/*

# Create non-root user
RUN adduser --system --uid 1001 aeostools

USER aeostools

CMD ["/bin/sh"]

HEALTHCHECK NONE
