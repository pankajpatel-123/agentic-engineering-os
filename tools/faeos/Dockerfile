FROM golang:1.26.9-alpine@sha256:3082400e369fa24d5fc60bca20edab3f6d604e0c5a690ec66b295eff4dd87ade AS builder

WORKDIR /app

# Copy go.mod, go.sum and vendor directory
COPY go.mod go.sum ./
COPY vendor ./vendor

# Copy source code
COPY cmd/ ./cmd/
# Build with vendored dependencies
RUN CGO_ENABLED=0 GOOS=linux go build -mod=vendor -o faeos ./cmd/faeos

FROM alpine:3.22@sha256:49340b346798875b5592e5d420241f2f9cfba5f47e62ebb1446a1b34734e898f

RUN adduser --system --uid 1001 faeos && \
    apk --no-cache add ca-certificates
    
WORKDIR /root/

COPY --from=builder /app/faeos .

USER faeos

EXPOSE 8080

CMD ["./faeos"]

HEALTHCHECK NONE
