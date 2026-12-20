# aeos-sdk library build configuration

AEOS_SDK_LIB_NAME := aeos-sdk
AEOS_SDK_LIB_DIR := lib/$(AEOS_SDK_LIB_NAME)
AEOS_SDK_OUT := $(OUT)/$(AEOS_SDK_LIB_NAME)

# Library-specific variables
AEOS_SDK_VERSION := $(shell cat version.txt)
# Normalize version to PEP 440 format for wheel filename (e.g., 0.1.58-rc.3 -> 0.1.58rc3)
AEOS_SDK_PEP440_VERSION := $(shell echo '$(AEOS_SDK_VERSION)' | sed 's/-rc\.\([0-9]*\)/rc\1/;s/-rc$$/rc0/')
AEOS_SDK_WHEEL_NAME := aeos_sdk-$(AEOS_SDK_PEP440_VERSION)-py3-none-any.whl
AEOS_SDK_WHL := $(AEOS_SDK_OUT)/py-sdk/dist/$(AEOS_SDK_WHEEL_NAME)
AEOS_SDK_CRD_FILES := $(wildcard aeos/config/crd/bases/aeos*.yaml)
AEOS_SDK_OPENAPI := $(AEOS_SDK_OUT)/aeos_schema.json
AEOS_SDK_OVERLAY_FILES := $(shell find $(AEOS_SDK_LIB_DIR)/gen_sdk/overlay/python -name '*.py' -not -path '*/.venv/*')
# Code-generation inputs: generator modules and templates that produce base_client.py,
# versioned clients and tests. Changes here must force a wheel rebuild.
AEOS_SDK_GEN_FILES := $(shell find $(AEOS_SDK_LIB_DIR)/gen_sdk -maxdepth 1 -name '*.py') $(shell find $(AEOS_SDK_LIB_DIR)/gen_sdk/template -type f)

# Pre-calculate all stamp paths
AEOS_SDK_STAMP_BUILD := $(AEOS_SDK_OUT)/stamp-build
AEOS_SDK_STAMP_TEST := $(AEOS_SDK_OUT)/stamp-test
AEOS_SDK_STAMP_NPM_INSTALL := $(AEOS_SDK_OUT)/stamp-npm-install

# Add library output directory to clean targets
CLEAN_TARGETS += $(AEOS_SDK_OUT)
# Clean up Python artifacts from uv sync
CLEAN_TARGETS += $(AEOS_SDK_LIB_DIR)/__pycache__
CLEAN_TARGETS += $(AEOS_SDK_LIB_DIR)/.pytest_cache
CLEAN_TARGETS += $(AEOS_SDK_LIB_DIR)/node_modules
CLEAN_TARGETS += $(AEOS_SDK_LIB_DIR)/.openapi-generator-cli
CLEAN_TARGETS += $(AEOS_SDK_LIB_DIR)/out

# Define phony targets
.PHONY: $(AEOS_SDK_LIB_NAME)-build $(AEOS_SDK_LIB_NAME)-test $(AEOS_SDK_LIB_NAME)-clean-stamps

# Generate clean-stamps target
$(eval $(call CLEAN_STAMPS_TEMPLATE,$(AEOS_SDK_LIB_NAME)))

# Build target
$(AEOS_SDK_LIB_NAME)-build: $(AEOS_SDK_STAMP_BUILD) # HELP: Build AEOS Python SDK wheel
$(AEOS_SDK_STAMP_BUILD): $(AEOS_SDK_WHL)
	@touch $@

# Generate OpenAPI schema from CRDs
$(AEOS_SDK_OPENAPI): $(AEOS_SDK_CRD_FILES) | $(OUT)
	@mkdir -p $(dir $@)
	cd $(AEOS_SDK_LIB_DIR) && uv run python crd_to_openapi.py $(addprefix $(BUILD_ROOT)/,$(AEOS_SDK_CRD_FILES)) > $@

# Install the pinned openapi-generator-cli npm wrapper into a deterministic
# node_modules path so its downloaded generator JAR can be cached by CI.
$(AEOS_SDK_STAMP_NPM_INSTALL): $(AEOS_SDK_LIB_DIR)/package.json $(AEOS_SDK_LIB_DIR)/package-lock.json | $(OUT)
	@mkdir -p $(dir $@)
	cd $(AEOS_SDK_LIB_DIR) && npm ci
	@touch $@

# Build Python wheel in $(OUT) directory
$(AEOS_SDK_WHL): $(AEOS_SDK_OPENAPI) $(AEOS_SDK_LIB_DIR)/generate_aeos_clients.py $(AEOS_SDK_LIB_DIR)/pyproject.toml $(AEOS_SDK_OVERLAY_FILES) $(AEOS_SDK_GEN_FILES) $(AEOS_SDK_STAMP_NPM_INSTALL) | $(OUT)
	@mkdir -p $(AEOS_SDK_OUT)/py-sdk
	cd $(AEOS_SDK_LIB_DIR) && PATH="$(BUILD_EXTRA_PATH)" ./retry.sh npx @openapitools/openapi-generator-cli generate -i $(AEOS_SDK_OPENAPI) -g python -o $(AEOS_SDK_OUT)/py-sdk --package-name aeos_sdk
	cd $(AEOS_SDK_LIB_DIR) && tar -cf - -C gen_sdk/overlay/python . | tar -xf - -C $(AEOS_SDK_OUT)/py-sdk
	cd $(AEOS_SDK_LIB_DIR) && uv run python generate_aeos_clients.py -v $(AEOS_SDK_OPENAPI) > $(AEOS_SDK_OUT)/py-sdk/aeos_sdk/versions.py
	cd $(AEOS_SDK_LIB_DIR) && uv run python generate_aeos_clients.py -t $(AEOS_SDK_OPENAPI) > $(AEOS_SDK_OUT)/py-sdk/test/test_aeos_client.py
	cd $(AEOS_SDK_LIB_DIR) && uv sync
	cd $(AEOS_SDK_OUT)/py-sdk && uv build --wheel .

# Test target
$(AEOS_SDK_LIB_NAME)-test: $(AEOS_SDK_STAMP_TEST) # HELP: Run AEOS SDK tests
$(AEOS_SDK_STAMP_TEST): $(AEOS_SDK_WHL)
	cd $(AEOS_SDK_OUT)/py-sdk && uv sync
	cd $(AEOS_SDK_OUT)/py-sdk && uv run python -m pytest test test_overlay
	@touch $@
