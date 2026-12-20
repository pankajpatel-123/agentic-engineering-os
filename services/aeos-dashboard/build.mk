# aeos-dashboard service build configuration

AEOS_DASHBOARD_SERVICE_NAME := aeos-dashboard
AEOS_DASHBOARD_SERVICE_DIR := services/$(AEOS_DASHBOARD_SERVICE_NAME)
AEOS_DASHBOARD_SERVICE_SOURCE_DIR := $(AEOS_DASHBOARD_SERVICE_DIR)/aeos-dashboard
AEOS_DASHBOARD_OUT := $(OUT)/$(AEOS_DASHBOARD_SERVICE_NAME)

# Service-specific variables
DASHBOARD_IMAGE := aeos-dashboard
DASHBOARD_TAG ?= latest
DASHBOARD_NAMESPACE ?= default
DASHBOARD_OPENAPI := $(AEOS_DASHBOARD_OUT)/openapi.json

# Pre-calculate all stamp paths
AEOS_DASHBOARD_STAMP_DEPS := $(AEOS_DASHBOARD_OUT)/stamp-deps
AEOS_DASHBOARD_STAMP_TEST := $(AEOS_DASHBOARD_OUT)/stamp-test
AEOS_DASHBOARD_STAMP_BUILD := $(AEOS_DASHBOARD_OUT)/stamp-build
AEOS_DASHBOARD_STAMP_INSTALL := $(AEOS_DASHBOARD_OUT)/stamp-install

# Add install stamp to global install targets
INSTALL_TARGETS += $(AEOS_DASHBOARD_STAMP_INSTALL)

CLEAN_TARGETS += $(AEOS_DASHBOARD_OUT)
CLEAN_TARGETS += $(AEOS_DASHBOARD_SERVICE_DIR)/out
CLEAN_TARGETS += $(AEOS_DASHBOARD_SERVICE_SOURCE_DIR)/node_modules
CLEAN_TARGETS += $(AEOS_DASHBOARD_SERVICE_SOURCE_DIR)/aeos-dashboard/node_modules
CLEAN_TARGETS += $(AEOS_DASHBOARD_SERVICE_SOURCE_DIR)/.next
CLEAN_TARGETS += $(AEOS_DASHBOARD_SERVICE_SOURCE_DIR)/coverage
CLEAN_TARGETS += $(AEOS_DASHBOARD_SERVICE_SOURCE_DIR)/dist
CLEAN_TARGETS += $(AEOS_DASHBOARD_SERVICE_SOURCE_DIR)/out

# Cross-service dependency: AEOS API OpenAPI specification file
AEOS_API_OPENAPI := services/aeos-api/openapi.json
AEOS_API_STAMP_TEST := $(OUT)/aeos-api/stamp-test

# Define phony targets
.PHONY: $(AEOS_DASHBOARD_SERVICE_NAME)-build $(AEOS_DASHBOARD_SERVICE_NAME)-install $(AEOS_DASHBOARD_SERVICE_NAME)-uninstall $(AEOS_DASHBOARD_SERVICE_NAME)-dev $(AEOS_DASHBOARD_SERVICE_NAME)-test $(AEOS_DASHBOARD_SERVICE_NAME)-clean-stamps

# Generate clean-stamps target
$(eval $(call CLEAN_STAMPS_TEMPLATE,$(AEOS_DASHBOARD_SERVICE_NAME)))

# OpenAPI dependency: Copy AEOS API's OpenAPI specification to dashboard build directories
# Prerequisites:
# 1. AEOS API tests must complete successfully (generates fresh openapi.json)
# 2. The actual openapi.json file must exist
$(DASHBOARD_OPENAPI): $$(AEOS_API_STAMP_TEST) $(AEOS_API_OPENAPI) | $(OUT)
	@mkdir -p $(AEOS_DASHBOARD_SERVICE_DIR)/out
	@mkdir -p $(dir $@)
	cp $(AEOS_API_OPENAPI) $(AEOS_DASHBOARD_SERVICE_DIR)/out/openapi.json
	cp $(AEOS_API_OPENAPI) $@

# Dependencies: Install AEOS Dashboard dependencies and generate TypeScript types
$(AEOS_DASHBOARD_SERVICE_NAME)-deps: $(AEOS_DASHBOARD_STAMP_DEPS) # HELP: Install AEOS Dashboard dependencies
$(AEOS_DASHBOARD_STAMP_DEPS): $(AEOS_DASHBOARD_SERVICE_SOURCE_DIR)/package.json $(DASHBOARD_OPENAPI) | $(OUT)
	@mkdir -p $(dir $@)
	cd $(AEOS_DASHBOARD_SERVICE_SOURCE_DIR) && npm ci && npm run generate:api
	@touch $@

# Test target
$(AEOS_DASHBOARD_SERVICE_NAME)-test: $(AEOS_DASHBOARD_STAMP_TEST) # HELP: Run AEOS Dashboard UI tests
$(AEOS_DASHBOARD_STAMP_TEST): $(AEOS_DASHBOARD_STAMP_DEPS) # This command will fail if any critical vulnerabilities are identified
	cd $(AEOS_DASHBOARD_SERVICE_SOURCE_DIR) && npm audit --audit-level=critical && npm run test -- --coverage
	@touch $@

# Build target
$(AEOS_DASHBOARD_SERVICE_NAME)-build: $(AEOS_DASHBOARD_STAMP_BUILD) # HELP: Build AEOS Dashboard UI Docker image
$(AEOS_DASHBOARD_STAMP_BUILD): $(AEOS_DASHBOARD_STAMP_TEST)
	cd $(AEOS_DASHBOARD_SERVICE_DIR) && docker build -t $(DASHBOARD_IMAGE):$(DASHBOARD_TAG) .
	@touch $@

# Install target
$(AEOS_DASHBOARD_SERVICE_NAME)-install: $(AEOS_DASHBOARD_STAMP_INSTALL) # HELP: Deploy AEOS Dashboard UI to cluster
$(AEOS_DASHBOARD_STAMP_INSTALL): $(AEOS_DASHBOARD_STAMP_BUILD) $$(AEOS_API_STAMP_INSTALL) $$(LOCALHOST_GATEWAY_STAMP_INSTALL)
	@echo "Installing aeos-dashboard..."
	./scripts/build-and-push.sh -i $(DASHBOARD_IMAGE) -t $(DASHBOARD_TAG) -f $(AEOS_DASHBOARD_SERVICE_DIR)/Dockerfile -c $(AEOS_DASHBOARD_SERVICE_DIR)
	helm upgrade --install $(AEOS_DASHBOARD_SERVICE_NAME) $(AEOS_DASHBOARD_SERVICE_DIR)/chart \
		--namespace $(DASHBOARD_NAMESPACE) \
		--create-namespace \
		--set app.image.repository=$(DASHBOARD_IMAGE) \
		--set app.image.tag=$(DASHBOARD_TAG) \
		--set httpRoute.enabled=true \
		--wait \
		--timeout=5m
	@echo "aeos-dashboard installed successfully"
	@echo ""
	@echo "Dashboard hostnames (use with localhost-gateway port):"
	@kubectl get httproute localhost-gateway-routes -n default --no-headers -o custom-columns="HOSTNAMES:.spec.hostnames" 2>/dev/null | tr ',' '\n' | sed 's/^[[:space:]]*/  /' || echo "  Routes not found"
	@touch $@

# Uninstall target
$(AEOS_DASHBOARD_SERVICE_NAME)-uninstall: # HELP: Remove AEOS Dashboard UI from cluster
	@echo "Uninstalling aeos-dashboard..."
	helm uninstall $(AEOS_DASHBOARD_SERVICE_NAME) -n $(DASHBOARD_NAMESPACE) --ignore-not-found
	@echo "aeos-dashboard uninstalled"
	rm -f $(AEOS_DASHBOARD_STAMP_INSTALL)

# Dev target
$(AEOS_DASHBOARD_SERVICE_NAME)-dev: $(AEOS_DASHBOARD_STAMP_DEPS) # HELP: Run AEOS Dashboard UI in development mode
	cd $(AEOS_DASHBOARD_SERVICE_SOURCE_DIR) && npm run dev

