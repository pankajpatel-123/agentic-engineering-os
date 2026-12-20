# aeos-mcp service build configuration

AEOS_MCP_SERVICE_NAME := aeos-mcp
AEOS_MCP_SERVICE_DIR := services/$(AEOS_MCP_SERVICE_NAME)
AEOS_MCP_SERVICE_SOURCE_DIR := $(AEOS_MCP_SERVICE_DIR)/aeos-mcp
AEOS_MCP_OUT := $(OUT)/$(AEOS_MCP_SERVICE_NAME)

# Service-specific variables
AEOS_MCP_IMAGE := aeos-mcp
AEOS_MCP_TAG ?= latest
AEOS_MCP_NAMESPACE ?= default

# Pre-calculate all stamp paths
AEOS_MCP_STAMP_DEPS := $(AEOS_MCP_OUT)/stamp-deps
AEOS_MCP_STAMP_BUILD := $(AEOS_MCP_OUT)/stamp-build
AEOS_MCP_STAMP_INSTALL := $(AEOS_MCP_OUT)/stamp-install
AEOS_MCP_STAMP_TEST := $(AEOS_MCP_OUT)/stamp-test

# Add service output directory to clean targets
CLEAN_TARGETS += $(AEOS_MCP_OUT)
# Clean up local out directory that shouldn't exist
CLEAN_TARGETS += $(AEOS_MCP_SERVICE_DIR)/out
CLEAN_TARGETS += $(AEOS_MCP_SERVICE_DIR)/aeos-mcp/out

# Clean up Python artifacts
CLEAN_TARGETS += $(AEOS_MCP_SERVICE_SOURCE_DIR)/__pycache__
CLEAN_TARGETS += $(AEOS_MCP_SERVICE_SOURCE_DIR)/.pytest_cache
CLEAN_TARGETS += $(AEOS_MCP_SERVICE_SOURCE_DIR)/.ruff_cache
CLEAN_TARGETS += $(AEOS_MCP_SERVICE_SOURCE_DIR)/*.egg-info
CLEAN_TARGETS += $(AEOS_MCP_SERVICE_SOURCE_DIR)/dist
CLEAN_TARGETS += $(AEOS_MCP_SERVICE_SOURCE_DIR)/build
CLEAN_TARGETS += $(AEOS_MCP_SERVICE_SOURCE_DIR)/.coverage
CLEAN_TARGETS += $(AEOS_MCP_SERVICE_SOURCE_DIR)/htmlcov
# Clean up build artifacts
CLEAN_TARGETS += $(AEOS_MCP_SERVICE_SOURCE_DIR)/aeos_sdk-*.whl
CLEAN_TARGETS += $(AEOS_MCP_SERVICE_SOURCE_DIR)/pyproject.toml.bak

# Define phony targets
.PHONY: $(AEOS_MCP_SERVICE_NAME)-build $(AEOS_MCP_SERVICE_NAME)-install $(AEOS_MCP_SERVICE_NAME)-uninstall $(AEOS_MCP_SERVICE_NAME)-dev $(AEOS_MCP_SERVICE_NAME)-dev-deps $(AEOS_MCP_SERVICE_NAME)-test $(AEOS_MCP_SERVICE_NAME)-clean-stamps

# Generate clean-stamps target
$(eval $(call CLEAN_STAMPS_TEMPLATE,$(AEOS_MCP_SERVICE_NAME)))

# Dependencies
$(AEOS_MCP_SERVICE_NAME)-deps: $(AEOS_MCP_STAMP_DEPS)
$(AEOS_MCP_STAMP_DEPS): $(AEOS_MCP_SERVICE_SOURCE_DIR)/pyproject.toml $(AEOS_SDK_WHL) | $(OUT)
	@mkdir -p $(dir $@)
	# Remove old wheels before copying new one
	rm -f $(AEOS_MCP_SERVICE_SOURCE_DIR)/aeos_sdk-*.whl
	# Copy wheel to service directory for Docker build
	cp $(AEOS_SDK_WHL) $(AEOS_MCP_SERVICE_SOURCE_DIR)/
	# Update pyproject.toml to use local wheel file (use actual wheel filename from AEOS_SDK_WHL)
	cd $(AEOS_MCP_SERVICE_SOURCE_DIR) && \
	sed -i.bak 's|path = "../../../out/aeos-sdk/py-sdk/dist/aeos_sdk-.*\.whl"|path = "./$(notdir $(AEOS_SDK_WHL))"|' pyproject.toml && \
	uv remove aeos_sdk || true && \
	uv add ./$(notdir $(AEOS_SDK_WHL)) && \
	rm -f uv.lock && uv sync
	@touch $@

# Build target
$(AEOS_MCP_SERVICE_NAME)-build: $(AEOS_MCP_STAMP_BUILD) # HELP: Build aeos-mcp Docker image
$(AEOS_MCP_STAMP_BUILD): $(AEOS_MCP_STAMP_DEPS) $(AEOS_SDK_WHL)
	@mkdir -p $(AEOS_MCP_SERVICE_DIR)/aeos-mcp/out
	cp $(AEOS_SDK_WHL) $(AEOS_MCP_SERVICE_DIR)/aeos-mcp/out/
	cd $(AEOS_MCP_SERVICE_DIR) && docker build -t $(AEOS_MCP_IMAGE):$(AEOS_MCP_TAG) .
	@rm -rf $(AEOS_MCP_SERVICE_DIR)/aeos-mcp/out
	@touch $@

# Install target
$(AEOS_MCP_SERVICE_NAME)-install: $(AEOS_MCP_STAMP_INSTALL) # HELP: Deploy aeos-mcp MCP server to cluster
$(AEOS_MCP_STAMP_INSTALL): $(AEOS_MCP_STAMP_BUILD)
	@mkdir -p $(AEOS_MCP_SERVICE_DIR)/aeos-mcp/out
	cp $(AEOS_SDK_WHL) $(AEOS_MCP_SERVICE_DIR)/aeos-mcp/out/
	./scripts/build-and-push.sh -i $(AEOS_MCP_IMAGE) -t $(AEOS_MCP_TAG) -f $(AEOS_MCP_SERVICE_DIR)/Dockerfile -c $(AEOS_MCP_SERVICE_DIR)
	@rm -rf $(AEOS_MCP_SERVICE_DIR)/aeos-mcp/out
	cd $(AEOS_MCP_SERVICE_DIR) && helm upgrade --install aeos-mcp ./chart -n $(AEOS_MCP_NAMESPACE) --create-namespace --set app.image.repository=$(AEOS_MCP_IMAGE) --set app.image.tag=$(AEOS_MCP_TAG) --set httpRoute.enabled=true
	@touch $@

# Dev target dependencies - prepare local environment  
$(AEOS_MCP_SERVICE_NAME)-dev-deps: $(AEOS_SDK_WHL)
	cd $(AEOS_MCP_SERVICE_SOURCE_DIR) && \
	uv add $(AEOS_SDK_WHL) && \
	uv sync

# Dev target
$(AEOS_MCP_SERVICE_NAME)-dev: $(AEOS_MCP_SERVICE_NAME)-dev-deps # HELP: Run aeos-mcp server locally for development
	cd $(AEOS_MCP_SERVICE_SOURCE_DIR) && \
	uv run python -m aeos_mcp

# Uninstall target
$(AEOS_MCP_SERVICE_NAME)-uninstall: # HELP: Remove aeos-mcp MCP server from cluster
	helm uninstall aeos-mcp -n $(AEOS_MCP_NAMESPACE) --ignore-not-found
	rm -f $(AEOS_MCP_STAMP_INSTALL)

# Test target
$(AEOS_MCP_SERVICE_NAME)-test: $(AEOS_MCP_STAMP_TEST) # HELP: Run tests for aeos-mcp
$(AEOS_MCP_STAMP_TEST): $(AEOS_MCP_STAMP_DEPS)
	cd $(AEOS_MCP_SERVICE_SOURCE_DIR) && ruff check
	@touch $@