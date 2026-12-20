# aeos-broker service build configuration

AEOS_BROKER_SERVICE_NAME := aeos-broker
AEOS_BROKER_SERVICE_DIR := services/$(AEOS_BROKER_SERVICE_NAME)
AEOS_BROKER_OUT := $(OUT)/$(AEOS_BROKER_SERVICE_NAME)

# Service-specific variables
AEOS_BROKER_IMAGE := aeos-broker
AEOS_BROKER_MIGRATE_IMAGE := aeos-broker-migrate
AEOS_BROKER_TAG ?= latest
AEOS_BROKER_NAMESPACE ?= default

# Pre-calculate all stamp paths
AEOS_BROKER_STAMP_DEPS := $(AEOS_BROKER_OUT)/stamp-deps
AEOS_BROKER_STAMP_TEST := $(AEOS_BROKER_OUT)/stamp-test
AEOS_BROKER_STAMP_BUILD := $(AEOS_BROKER_OUT)/stamp-build
AEOS_BROKER_STAMP_INSTALL := $(AEOS_BROKER_OUT)/stamp-install

# Add service output directory to clean targets
CLEAN_TARGETS += $(AEOS_BROKER_OUT)
# Clean up Node.js artifacts
CLEAN_TARGETS += $(AEOS_BROKER_SERVICE_DIR)/aeos-broker/node_modules
CLEAN_TARGETS += $(AEOS_BROKER_SERVICE_DIR)/aeos-broker/dist
CLEAN_TARGETS += $(AEOS_BROKER_SERVICE_DIR)/aeos-broker/coverage

# Add install stamp to global install targets
INSTALL_TARGETS += $(AEOS_BROKER_STAMP_INSTALL)

# Define phony targets
.PHONY: $(AEOS_BROKER_SERVICE_NAME)-build $(AEOS_BROKER_SERVICE_NAME)-install $(AEOS_BROKER_SERVICE_NAME)-uninstall $(AEOS_BROKER_SERVICE_NAME)-dev $(AEOS_BROKER_SERVICE_NAME)-test

# Dependencies
$(AEOS_BROKER_SERVICE_NAME)-deps: $(AEOS_BROKER_STAMP_DEPS)
$(AEOS_BROKER_STAMP_DEPS): $(AEOS_BROKER_SERVICE_DIR)/aeos-broker/package.json $(AEOS_BROKER_SERVICE_DIR)/aeos-broker/package-lock.json | $(OUT)
	@mkdir -p $(dir $@)
	cd $(AEOS_BROKER_SERVICE_DIR)/aeos-broker && npm ci
	@touch $@

# Test target
$(AEOS_BROKER_SERVICE_NAME)-test: $(AEOS_BROKER_STAMP_TEST)
$(AEOS_BROKER_STAMP_TEST): $(AEOS_BROKER_STAMP_DEPS)
	cd $(AEOS_BROKER_SERVICE_DIR)/aeos-broker && npm run lint && npm run type-check && npm run format:check && npm run test
	@touch $@

# Build target
$(AEOS_BROKER_SERVICE_NAME)-build: $(AEOS_BROKER_STAMP_BUILD) # HELP: Build AEOS broker service Docker images
$(AEOS_BROKER_STAMP_BUILD): $(AEOS_BROKER_STAMP_DEPS)
	cd $(AEOS_BROKER_SERVICE_DIR)/aeos-broker && docker build -t $(AEOS_BROKER_IMAGE):$(AEOS_BROKER_TAG) .
	cd $(AEOS_BROKER_SERVICE_DIR)/aeos-broker && docker build -f Dockerfile.migrate -t $(AEOS_BROKER_MIGRATE_IMAGE):$(AEOS_BROKER_TAG) .
	@touch $@

# Install target
$(AEOS_BROKER_SERVICE_NAME)-install: $(AEOS_BROKER_STAMP_INSTALL) # HELP: Deploy AEOS broker service to cluster
$(AEOS_BROKER_STAMP_INSTALL): $(AEOS_BROKER_STAMP_BUILD)
	./scripts/build-and-push.sh -i $(AEOS_BROKER_IMAGE) -t $(AEOS_BROKER_TAG) -f $(AEOS_BROKER_SERVICE_DIR)/aeos-broker/Dockerfile -c $(AEOS_BROKER_SERVICE_DIR)/aeos-broker
	helm upgrade --install $(AEOS_BROKER_SERVICE_NAME) $(AEOS_BROKER_SERVICE_DIR)/chart \
		--namespace $(AEOS_BROKER_NAMESPACE) \
		--create-namespace \
		--set app.image.repository=$(AEOS_BROKER_IMAGE) \
		--set app.image.tag=$(AEOS_BROKER_TAG) \
		--wait \
		--timeout=5m
	@touch $@

# Uninstall target
$(AEOS_BROKER_SERVICE_NAME)-uninstall: # HELP: Remove AEOS broker service from cluster
	helm uninstall $(AEOS_BROKER_SERVICE_NAME) --namespace $(AEOS_BROKER_NAMESPACE) --ignore-not-found
	rm -f $(AEOS_BROKER_STAMP_INSTALL)

# Dev target
$(AEOS_BROKER_SERVICE_NAME)-dev: $(AEOS_BROKER_STAMP_DEPS)
	cd $(AEOS_BROKER_SERVICE_DIR)/aeos-broker && npm run dev