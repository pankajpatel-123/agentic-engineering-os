include ../../helpers.mk

# Local aeos-mcp convenience commands
.DEFAULT_GOAL := help

# Service variables
AEOS_MCP_DEFAULT_NAMESPACE ?= default
AEOS_MCP_PORT ?= 2627

.PHONY: help dev install uninstall build

help: # show help for each of the Makefile recipes
	@grep -E '^[a-zA-Z0-9 -]+:.*#'  Makefile | sort | while read -r l; do printf "\033[1;32m$$(echo $$l | cut -f 1 -d':')\033[00m:$$(echo $$l | cut -f 2- -d'#')\n"; done

build: # build Docker image
	@$(MAKE) -C ../.. aeos-mcp-build

install: # deploy to cluster
	@$(MAKE) -C ../.. aeos-mcp-install

uninstall: # remove from cluster
	@$(MAKE) -C ../.. aeos-mcp-uninstall

clean-stamps: # clean dependencies
	@$(MAKE) -C ../.. aeos-mcp-clean-stamps

dev: # run MCP server locally for development
	@echo "Starting aeos-mcp server on port $(AEOS_MCP_PORT)..."
	@cd aeos-mcp && AEOS_MCP_DEFAULT_NAMESPACE=$(AEOS_MCP_DEFAULT_NAMESPACE) uv run python -m aeos_mcp
