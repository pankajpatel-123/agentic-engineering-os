# aeos-api service build configuration

AEOS_API_SERVICE_NAME := aeos-api
AEOS_API_SERVICE_DIR := services/$(AEOS_API_SERVICE_NAME)
AEOS_API_SERVICE_SOURCE_DIR := $(AEOS_API_SERVICE_DIR)/aeos-api
AEOS_API_OUT := $(OUT)/$(AEOS_API_SERVICE_NAME)

# Service-specific variables
AEOS_API_IMAGE := aeos-api
AEOS_API_TAG ?= latest
AEOS_API_NAMESPACE ?= default
CORS_ORIGINS ?= http://localhost:3000

# Pre-calculate all stamp paths
AEOS_API_STAMP_DEPS := $(AEOS_API_OUT)/stamp-deps
AEOS_API_STAMP_TEST := $(AEOS_API_OUT)/stamp-test
AEOS_API_STAMP_BUILD := $(AEOS_API_OUT)/stamp-build
AEOS_API_STAMP_INSTALL := $(AEOS_API_OUT)/stamp-install

# Add service output directory to clean targets
CLEAN_TARGETS += $(AEOS_API_OUT)
# Clean up local out directory that shouldn't exist
CLEAN_TARGETS += $(AEOS_API_SERVICE_DIR)/out
CLEAN_TARGETS += $(AEOS_API_SERVICE_DIR)/aeos-api/out

# Add install stamp to global install targets
INSTALL_TARGETS += $(AEOS_API_STAMP_INSTALL)

# Clean up Python artifacts
CLEAN_TARGETS += $(AEOS_API_SERVICE_SOURCE_DIR)/__pycache__
CLEAN_TARGETS += $(AEOS_API_SERVICE_SOURCE_DIR)/.pytest_cache
CLEAN_TARGETS += $(AEOS_API_SERVICE_SOURCE_DIR)/.ruff_cache
CLEAN_TARGETS += $(AEOS_API_SERVICE_SOURCE_DIR)/*.egg-info
CLEAN_TARGETS += $(AEOS_API_SERVICE_SOURCE_DIR)/dist
CLEAN_TARGETS += $(AEOS_API_SERVICE_SOURCE_DIR)/build
CLEAN_TARGETS += $(AEOS_API_SERVICE_SOURCE_DIR)/.coverage
CLEAN_TARGETS += $(AEOS_API_SERVICE_SOURCE_DIR)/htmlcov
CLEAN_TARGETS += $(AEOS_API_SERVICE_SOURCE_DIR)/coverage
# Clean up build artifacts
CLEAN_TARGETS += $(AEOS_API_SERVICE_SOURCE_DIR)/pyproject.toml.bak

# Define phony targets
.PHONY: $(AEOS_API_SERVICE_NAME)-build $(AEOS_API_SERVICE_NAME)-install $(AEOS_API_SERVICE_NAME)-uninstall $(AEOS_API_SERVICE_NAME)-dev $(AEOS_API_SERVICE_NAME)-test $(AEOS_API_SERVICE_NAME)-clean-stamps

# Generate clean-stamps target
$(eval $(call CLEAN_STAMPS_TEMPLATE,$(AEOS_API_SERVICE_NAME)))

# Dependencies
$(AEOS_API_SERVICE_NAME)-deps: $(AEOS_API_STAMP_DEPS)
$(AEOS_API_STAMP_DEPS): $(AEOS_API_SERVICE_SOURCE_DIR)/pyproject.toml $(AEOS_SDK_WHL) | $(OUT)
	@mkdir -p $(dir $@)
	# Remove old wheels before copying new one
	rm -f $(AEOS_API_SERVICE_SOURCE_DIR)/out/aeos_sdk-*.whl
	@mkdir -p $(AEOS_API_SERVICE_SOURCE_DIR)/out
	# Copy wheel to service directory for Docker build
	cp $(AEOS_SDK_WHL) $(AEOS_API_SERVICE_SOURCE_DIR)/out/
	# Update pyproject.toml to use local wheel file (use actual wheel filename from AEOS_SDK_WHL)
	cd $(AEOS_API_SERVICE_SOURCE_DIR) && \
	sed -i.bak 's|path = "../../../out/aeos-sdk/py-sdk/dist/aeos_sdk-.*\.whl"|path = "./out/$(notdir $(AEOS_SDK_WHL))"|' pyproject.toml && \
	uv remove aeos_sdk || true && \
	uv add ./out/$(notdir $(AEOS_SDK_WHL)) && \
	uv lock && uv sync
	@touch $@

# OpenAPI generation (side effect of test)
$(AEOS_API_SERVICE_DIR)/openapi.json: $(AEOS_API_STAMP_DEPS)
	cd $(AEOS_API_SERVICE_SOURCE_DIR) && uv run python generate_openapi.py && cp openapi.json ..

# Test target
$(AEOS_API_SERVICE_NAME)-test: $(AEOS_API_STAMP_TEST) # HELP: Run AEOS API server tests
$(AEOS_API_STAMP_TEST): $(AEOS_API_STAMP_DEPS)
	cd $(AEOS_API_SERVICE_SOURCE_DIR) && mkdir -p coverage && \
	uv run coverage run -m unittest discover -s tests -p 'test_*.py' -v && \
	uv run coverage html && \
	uv run coverage lcov && \
	uv run python generate_openapi.py && cp openapi.json ..
	@touch $@

# Build target
$(AEOS_API_SERVICE_NAME)-build: $(AEOS_API_STAMP_BUILD) # HELP: Build AEOS API server Docker image
$(AEOS_API_STAMP_BUILD): $(AEOS_API_STAMP_TEST) $(AEOS_SDK_WHL)
	@mkdir -p $(AEOS_API_SERVICE_DIR)/aeos-api/out
	cp $(AEOS_SDK_WHL) $(AEOS_API_SERVICE_DIR)/aeos-api/out/
	cd $(AEOS_API_SERVICE_DIR) && docker build -t $(AEOS_API_IMAGE):$(AEOS_API_TAG) .
	@rm -rf $(AEOS_API_SERVICE_DIR)/aeos-api/out
	@touch $@

# Install target
$(AEOS_API_SERVICE_NAME)-install: $(AEOS_API_STAMP_INSTALL) # HELP: Deploy AEOS API server to cluster
$(AEOS_API_STAMP_INSTALL): $(AEOS_API_STAMP_BUILD) $$(LOCALHOST_GATEWAY_STAMP_INSTALL)
	echo "Installing aeos-api..."
	@mkdir -p $(AEOS_API_SERVICE_DIR)/aeos-api/out
	cp $(AEOS_SDK_WHL) $(AEOS_API_SERVICE_DIR)/aeos-api/out/
	# Update pyproject.toml to use local wheel file (use actual wheel filename from AEOS_SDK_WHL)
	cd $(AEOS_API_SERVICE_DIR)/aeos-api && \
	sed -i.bak 's|path = "../../out/aeos-sdk/py-sdk/dist/aeos_sdk-.*\.whl"|path = "./out/$(notdir $(AEOS_SDK_WHL))"|' pyproject.toml && \
	uv remove aeos_sdk || true && \
	uv add ./out/$(notdir $(AEOS_SDK_WHL)) && \
	uv lock && uv sync
	cd ${AEOS_API_SERVICE_DIR}
	./scripts/build-and-push.sh -i $(AEOS_API_IMAGE) -t $(AEOS_API_TAG) -f $(AEOS_API_SERVICE_DIR)/Dockerfile -c $(AEOS_API_SERVICE_DIR)
	helm upgrade --install $(AEOS_API_SERVICE_NAME) $(AEOS_API_SERVICE_DIR)/chart \
		--namespace $(AEOS_API_NAMESPACE) \
		--create-namespace \
		--set app.image.repository=$(AEOS_API_IMAGE) \
		--set app.image.tag=$(AEOS_API_TAG) \
		--set httpRoute.enabled=true \
		--wait \
		--timeout=5m
	@echo "aeos-api installed successfully"
	@echo "Routes available via localhost-gateway:"
	@echo "  http://aeos-api.default.127.0.0.1.nip.io"
	@touch $@

# Uninstall target
$(AEOS_API_SERVICE_NAME)-uninstall: # HELP: Remove AEOS API server from cluster
	@echo "Uninstalling aeos-api..."
	helm uninstall $(AEOS_API_SERVICE_NAME) --namespace $(AEOS_API_NAMESPACE) --ignore-not-found
	@echo "aeos-api uninstalled successfully"
	rm -f $(AEOS_API_STAMP_INSTALL)

# Dev target
$(AEOS_API_SERVICE_NAME)-dev: $(AEOS_API_STAMP_TEST) $(AEOS_API_STAMP_DEPS) # HELP: Run AEOS API server in development mode
	cd $(AEOS_API_SERVICE_SOURCE_DIR) && uv add $(AEOS_SDK_WHL) && uv sync && \
	PYTHONPATH=../../../lib/aeos-sdk/gen_sdk/overlay/python:$$PYTHONPATH CORS_ORIGINS=$(CORS_ORIGINS) uv run python -m uvicorn --host 0.0.0.0 --port 8000 --reload src.aeos_api.main:app


