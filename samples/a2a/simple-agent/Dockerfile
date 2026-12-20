FROM python:3.12.11-slim@sha256:47ae396f09c1303b8653019811a8498470603d7ffefc29cb07c88f1f8cb3d19f

WORKDIR /app

RUN adduser --system --uid 1001 --home /home/aeos aeos && \
    mkdir -p /home/aeos && \
    chown -R aeos:nogroup /home/aeos

COPY --from=ghcr.io/astral-sh/uv:0.11.21 /uv /uvx /bin/

COPY pyproject.toml uv.lock README.md ./
COPY src/ ./src/

RUN uv sync --frozen --no-install-project

RUN chown -R aeos:nogroup /app

USER aeos
ENV HOME=/tmp PYTHONPATH=/app/src PYTHONDONTWRITEBYTECODE=1

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s CMD ["/app/.venv/bin/python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)"]
CMD ["/app/.venv/bin/python", "-m", "simple_a2a_server", "--host", "0.0.0.0"]
