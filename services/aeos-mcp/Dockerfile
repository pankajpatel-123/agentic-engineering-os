FROM python:3.14.8-alpine@sha256:f6a589d43c42b9e7f7dc67a12d37132491f362859a5d750607710cc56da3bc72 AS builder
WORKDIR /app
COPY --from=ghcr.io/astral-sh/uv:0.11.21 /uv /uvx /bin/

# Copy dependency files and install dependencies (cached unless deps change)
COPY aeos-mcp/pyproject.toml aeos-mcp/uv.lock ./
COPY aeos-mcp/out/aeos*.whl ./
RUN uv sync --frozen --no-dev --no-install-project

COPY aeos-mcp/src/ ./src/
RUN uv sync --frozen --no-dev --no-editable

FROM python:3.14.8-alpine@sha256:f6a589d43c42b9e7f7dc67a12d37132491f362859a5d750607710cc56da3bc72
RUN apk upgrade --no-cache && python -m pip uninstall -y pip
WORKDIR /app
COPY --from=builder /app/.venv /app/.venv
COPY --from=builder /app/src /app/src
ENV PATH="/app/.venv/bin:${PATH}" PYTHONDONTWRITEBYTECODE=1 HOME=/tmp XDG_CACHE_HOME=/tmp/.cache PYTHONPATH=/app/src
ENV FASTMCP_CHECK_FOR_UPDATES=off
USER 10001:10001
EXPOSE 2627
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:2627/health', timeout=4)"]
CMD ["python", "-m", "aeos_mcp"]
