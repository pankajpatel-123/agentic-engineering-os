# Local Makefile for tools/aeos-cli
MAKEFILE_DIR := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
PROJECT_ROOT := $(abspath $(MAKEFILE_DIR)/../../)

.PHONY: build install dev test uninstall clean help

# Delegate to root makefile with aeos-cli prefix
build: ## Build aeos-cli
	cd $(PROJECT_ROOT) && make aeos-cli-build

install: ## Install aeos-cli globally
	cd $(PROJECT_ROOT) && make aeos-cli-install

dev: ## Run aeos-cli in development mode
	cd $(PROJECT_ROOT) && make aeos-cli-dev

test: ## Run aeos-cli tests
	cd $(PROJECT_ROOT) && make aeos-cli-test

uninstall: ## Uninstall aeos-cli
	cd $(PROJECT_ROOT) && make aeos-cli-uninstall

clean: ## Clean local build artifacts
	rm -rf dist node_modules coverage
	rm -f $(PROJECT_ROOT)/out/aeos-cli/stamp-*

help: ## Show this help
	@awk 'BEGIN {FS = ":.*?## "} /^[a-zA-Z_-]+:.*?## / {printf "\033[36m%-20s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)