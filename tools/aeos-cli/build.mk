# aeos-cli service build configuration

AEOS_CLI_SERVICE_NAME := aeos-cli
AEOS_CLI_SERVICE_DIR := tools/$(AEOS_CLI_SERVICE_NAME)
AEOS_CLI_OUT := $(OUT)/$(AEOS_CLI_SERVICE_NAME)

# Service-specific variables
AEOS_CLI_DIST := $(AEOS_CLI_SERVICE_DIR)/dist
AEOS_CLI_IMAGE := agents-at-scale/aeos
AEOS_CLI_TAG ?= alpine

# Pre-calculate all stamp paths
AEOS_CLI_STAMP_DEPS := $(AEOS_CLI_OUT)/stamp-deps
AEOS_CLI_STAMP_BUILD := $(AEOS_CLI_OUT)/stamp-build
AEOS_CLI_STAMP_DOCKER := $(AEOS_CLI_OUT)/stamp-docker
AEOS_CLI_STAMP_INSTALL := $(AEOS_CLI_OUT)/stamp-install
AEOS_CLI_STAMP_TEST := $(AEOS_CLI_OUT)/stamp-test

# Add service output directory to clean targets
CLEAN_TARGETS += $(AEOS_CLI_OUT)
# Clean up Node.js artifacts
CLEAN_TARGETS += $(AEOS_CLI_SERVICE_DIR)/node_modules
CLEAN_TARGETS += $(AEOS_CLI_SERVICE_DIR)/dist
CLEAN_TARGETS += $(AEOS_CLI_SERVICE_DIR)/coverage

# Define phony targets
.PHONY: $(AEOS_CLI_SERVICE_NAME)-build $(AEOS_CLI_SERVICE_NAME)-docker $(AEOS_CLI_SERVICE_NAME)-install $(AEOS_CLI_SERVICE_NAME)-dev $(AEOS_CLI_SERVICE_NAME)-test $(AEOS_CLI_SERVICE_NAME)-uninstall

# Dependencies
$(AEOS_CLI_SERVICE_NAME)-deps: $(AEOS_CLI_STAMP_DEPS)
$(AEOS_CLI_STAMP_DEPS): $(AEOS_CLI_SERVICE_DIR)/package.json | $(OUT)
	@mkdir -p $(dir $@)
	cd $(AEOS_CLI_SERVICE_DIR) && npm install
	@touch $@

# Build target (TypeScript compilation)
$(AEOS_CLI_SERVICE_NAME)-build: $(AEOS_CLI_STAMP_BUILD) # HELP: Build AEOS CLI tool
$(AEOS_CLI_STAMP_BUILD): $(AEOS_CLI_STAMP_DEPS)
	cd $(AEOS_CLI_SERVICE_DIR) && npm run build
	@touch $@

# Docker build target
$(AEOS_CLI_SERVICE_NAME)-docker: $(AEOS_CLI_STAMP_DOCKER) # HELP: Build AEOS CLI tool Docker image
$(AEOS_CLI_STAMP_DOCKER): $(AEOS_CLI_SERVICE_DIR)/Dockerfile $(AEOS_CLI_SERVICE_DIR)/package.json | $(OUT)
	@mkdir -p $(dir $@)
	cd $(AEOS_CLI_SERVICE_DIR) && docker build -t $(AEOS_CLI_IMAGE):$(AEOS_CLI_TAG) .
	@touch $@

# Install target (installs globally on local machine)
$(AEOS_CLI_SERVICE_NAME)-install: $(AEOS_CLI_STAMP_INSTALL) # HELP: Install AEOS CLI tool globally
$(AEOS_CLI_STAMP_INSTALL): $(AEOS_CLI_STAMP_BUILD)
	cd $(AEOS_CLI_SERVICE_DIR) && npm link
	@touch $@

# Dev target
$(AEOS_CLI_SERVICE_NAME)-dev: $(AEOS_CLI_STAMP_DEPS)
	cd $(AEOS_CLI_SERVICE_DIR) && npm run dev

# Test target
$(AEOS_CLI_SERVICE_NAME)-test: $(AEOS_CLI_STAMP_TEST) # HELP: Run tests for AEOS CLI tool
$(AEOS_CLI_STAMP_TEST): $(AEOS_CLI_STAMP_DEPS) | $(OUT)
	@mkdir -p $(dir $@)
	@printf '\033[0;31m⚠️  NO TESTS ARE DEFINED for $(AEOS_CLI_SERVICE_NAME)\033[0m\n'
	@touch $@

# Uninstall target
$(AEOS_CLI_SERVICE_NAME)-uninstall: # HELP: Uninstall AEOS CLI tool
	cd $(AEOS_CLI_SERVICE_DIR) && npm unlink --silent 2>/dev/null || true
	@rm -f $(AEOS_CLI_STAMP_INSTALL)
