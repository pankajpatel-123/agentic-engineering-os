# Build the manager binary
FROM golang:1.26.12-bookworm@sha256:d82c8c8dab5c865232fec0667bc1d1e7796800739ec1cac0c9ba88dd744adeb0 AS builder
ARG TARGETOS
ARG TARGETARCH
ARG ENABLE_COVERAGE=false
ARG VERSION=dev
ARG GIT_COMMIT=unknown

WORKDIR /workspace
# Set GOTOOLCHAIN to auto so Go will download the required toolchain version
ENV GOTOOLCHAIN=auto
# Copy the Go Modules manifests
COPY go.mod go.mod
COPY go.sum go.sum
# cache deps before building and copying source so that we don't need to re-download as much
# and so that source changes don't invalidate our downloaded layer
RUN go mod download

# Copy the go source
COPY cmd/main.go cmd/main.go
COPY api/ api/
COPY executors/ executors/
COPY internal/ internal/
COPY config/crd/bases/ internal/apiserver/crds/
COPY version.txt version.txt

# Build
# the GOARCH has not a default value to allow the binary be built according to the host where the command
# was called. For example, if we call make docker-build in a local env which has the Apple Silicon M1 SO
# the docker BUILDPLATFORM arg will be linux/arm64 when for Apple x86 it will be linux/amd64. Therefore,
# by leaving it empty we can ensure that the container and binary shipped on it will have the same platform.
RUN if [ "$ENABLE_COVERAGE" = "true" ]; then \
        CGO_ENABLED=0 GOOS=${TARGETOS:-linux} GOARCH=${TARGETARCH} GOTOOLCHAIN=auto \
            go build -cover -covermode=atomic \
                -ldflags "-X main.Version=${VERSION} -X main.GitCommit=${GIT_COMMIT}" \
                -o manager cmd/main.go; \
    else \
        CGO_ENABLED=0 GOOS=${TARGETOS:-linux} GOARCH=${TARGETARCH} GOTOOLCHAIN=auto \
            go build \
                -ldflags "-X main.Version=${VERSION} -X main.GitCommit=${GIT_COMMIT}" \
                -o manager cmd/main.go; \
    fi

# Use distroless as minimal base image to package the manager binary
# Refer to https://github.com/GoogleContainerTools/distroless for more details
COPY cmd/probe/ cmd/probe/
RUN CGO_ENABLED=0 GOOS=${TARGETOS:-linux} GOARCH=${TARGETARCH} go build -o /probe ./cmd/probe

FROM gcr.io/distroless/static:nonroot@sha256:8ce6dd87e9823c5b48dcfb2c8604714ccb351ce59607327bcc4957448da279b5
COPY --from=builder /probe /probe
WORKDIR /
COPY --from=builder /workspace/manager .
USER 65532:65532

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD ["/probe", "8081/healthz"]
ENTRYPOINT ["/manager"]
