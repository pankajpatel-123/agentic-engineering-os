FROM python:3.14.8-slim@sha256:fbecd461fc72d21b2143c6eaba25143738079154a6d0ea3da3aec724f50eed4a

WORKDIR /app

RUN adduser --system --uid 10001 --home /home/exporter exporter && \
    apt-get update && \
    apt-get upgrade -y libsocket-perl perl-base && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/*

COPY --from=ghcr.io/astral-sh/uv:0.11.21 /uv /uvx /bin/

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project --no-build

COPY src/ ./src/

USER 10001:10001

ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONPATH="/app/src"

HEALTHCHECK --interval=30s --timeout=5s --start-period=90s CMD ["python", "-c", "import os,time,sys; sys.exit(time.time()-os.stat('/tmp/aeos-exporter-poll').st_mtime > max(120,3*float(os.getenv('POLL_INTERVAL_SECONDS','15'))))"]
CMD ["python", "-m", "argo_workflows_exporter.main"]
