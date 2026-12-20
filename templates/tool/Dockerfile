FROM python:3.12.11-slim@sha256:47ae396f09c1303b8653019811a8498470603d7ffefc29cb07c88f1f8cb3d19f

WORKDIR /app

RUN pip install uv && \
    mkdir -p /home/appuser/.cache/uv && \
    groupadd -r appuser && \
    useradd -r -g appuser appuser

COPY pyproject.toml uv.lock ./

RUN uv sync --frozen

COPY src/ ./src/

RUN chown -R appuser:appuser /app /home/appuser/.cache

USER appuser

EXPOSE 8000


HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD ["python", "-c", "import socket; socket.create_connection(('127.0.0.1', 8000), timeout=4).close()"]
CMD ["uv", "run", "python", "-m", "src.main"]