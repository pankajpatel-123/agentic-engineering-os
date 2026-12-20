"""Main entry point for the AEOS MCP server."""

import logging
import os
import sys
from .server import create_app

logger = logging.getLogger(__name__)


def _resolve_level(default: int = logging.INFO) -> int:
    """Resolve the log level from the LOG_LEVEL env var, falling back to INFO."""
    name = os.getenv("LOG_LEVEL", "").strip().upper()
    if not name:
        return default
    return logging.getLevelNamesMapping().get(name, default)


def setup_logging():
    """Configure logging for the application."""
    logging.basicConfig(
        level=_resolve_level(),
        format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
        handlers=[logging.StreamHandler(sys.stdout)]
    )


def main():
    """Main application entry point."""
    setup_logging()
    logger.info("Starting AEOS MCP Server")

    app = create_app()

    try:
        # Run the MCP server on port 2627 (AMCP on dial pad)
        hosts = os.getenv("AEOS_MCP_ALLOWED_HOSTS", "localhost,127.0.0.1,::1,aeos-mcp")
        app.run(
            transport="http",
            host="0.0.0.0",
            port=2627,
            path="/mcp",
            host_origin_protection=True,
            allowed_hosts=[host.strip() for host in hosts.split(",") if host.strip()],
            allowed_origins=[],
        )
    except KeyboardInterrupt:
        logger.info("Received shutdown signal")
    finally:
        logger.info("AEOS MCP Server stopped")


if __name__ == "__main__":
    main()
