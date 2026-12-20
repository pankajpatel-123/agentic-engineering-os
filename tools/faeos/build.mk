# faeos service build configuration

FAEOS_SERVICE_NAME := faeos
FAEOS_SERVICE_DIR := tools/$(FAEOS_SERVICE_NAME)
FAEOS_OUT := $(OUT)/$(FAEOS_SERVICE_NAME)

# Service-specific variables
FAEOS_BINARY := $(FAEOS_OUT)/faeos
FAEOS_IMAGE := faeos
FAEOS_TAG ?= latest

# Pre-calculate all stamp paths
FAEOS_STAMP_TEST := $(FAEOS_OUT)/stamp-test
FAEOS_STAMP_BUILD := $(FAEOS_OUT)/stamp-build
FAEOS_STAMP_INSTALL := $(FAEOS_OUT)/stamp-install

# Add service output directory to clean targets
CLEAN_TARGETS += $(FAEOS_OUT)
# Clean up Go artifacts
CLEAN_TARGETS += $(FAEOS_SERVICE_DIR)/cover.out
CLEAN_TARGETS += $(FAEOS_SERVICE_DIR)/.cover
CLEAN_TARGETS += $(FAEOS_SERVICE_DIR)/vendor

# Define phony targets
.PHONY: $(FAEOS_SERVICE_NAME)-build $(FAEOS_SERVICE_NAME)-install $(FAEOS_SERVICE_NAME)-dev $(FAEOS_SERVICE_NAME)-test $(FAEOS_SERVICE_NAME)-uninstall

# Test target
$(FAEOS_SERVICE_NAME)-test: $(FAEOS_STAMP_TEST)
$(FAEOS_STAMP_TEST): $(FAEOS_SERVICE_DIR)/go.mod $(FAEOS_SERVICE_DIR)/go.sum | $(OUT)
	@mkdir -p $(dir $@)
	cd $(FAEOS_SERVICE_DIR) && go fmt ./... && go vet ./... && go test ./... -coverprofile cover.out
	@touch $@

# Build binary
$(FAEOS_BINARY): $(FAEOS_STAMP_TEST) | $(OUT)
	@mkdir -p $(dir $@)
	cd $(FAEOS_SERVICE_DIR) && go mod vendor && go build -o $@ ./cmd/faeos

# Build target (Docker)
$(FAEOS_SERVICE_NAME)-build: $(FAEOS_STAMP_BUILD)
$(FAEOS_STAMP_BUILD): $(FAEOS_BINARY)
	cd $(FAEOS_SERVICE_DIR) && docker build -t $(FAEOS_IMAGE):$(FAEOS_TAG) .
	@touch $@

# Install target
$(FAEOS_SERVICE_NAME)-install: $(FAEOS_STAMP_INSTALL)
$(FAEOS_STAMP_INSTALL): $(FAEOS_BINARY)
	@mkdir -p "$(HOME)/.local/bin" 2>/dev/null || true
	@echo "Installing faeos to $(HOME)/.local/bin..."
	@if cp $(FAEOS_BINARY) "$(HOME)/.local/bin/faeos" 2>/dev/null && chmod +x "$(HOME)/.local/bin/faeos" 2>/dev/null; then \
		echo "faeos installed to $(HOME)/.local/bin/faeos"; \
		if ! echo "$$PATH" | grep -q "$(HOME)/.local/bin"; then \
			echo ""; \
			echo "NOTE: Please add $(HOME)/.local/bin to your PATH if not already added:"; \
			echo '  export PATH="$$HOME/.local/bin:$$PATH"'; \
		fi \
	else \
		echo "Failed to install faeos to $(HOME)/.local/bin"; \
		echo "Attempting with /usr/local/bin..."; \
		if cp $(FAEOS_BINARY) /usr/local/bin/faeos 2>/dev/null && chmod +x /usr/local/bin/faeos 2>/dev/null; then \
			echo "faeos installed to /usr/local/bin/faeos"; \
		else \
			echo "Attempting with sudo..."; \
			sudo cp $(FAEOS_BINARY) /usr/local/bin/faeos && \
			sudo chmod +x /usr/local/bin/faeos && \
			echo "faeos installed to /usr/local/bin/faeos (with sudo)"; \
		fi \
	fi
	@touch $@

# Dev target
$(FAEOS_SERVICE_NAME)-dev: $(FAEOS_BINARY)
	$(FAEOS_BINARY)

# Uninstall target
$(FAEOS_SERVICE_NAME)-uninstall:
	@echo "Checking for faeos installations..."
	@if [ -f "$(HOME)/.local/bin/faeos" ]; then \
		echo "Removing faeos from $(HOME)/.local/bin..."; \
		rm -f "$(HOME)/.local/bin/faeos" && \
		echo "faeos removed from $(HOME)/.local/bin"; \
	fi
	@if [ -f "/usr/local/bin/faeos" ]; then \
		echo "Removing faeos from /usr/local/bin..."; \
		if rm -f /usr/local/bin/faeos 2>/dev/null; then \
			echo "faeos removed from /usr/local/bin"; \
		else \
			echo "Attempting with sudo..."; \
			sudo rm -f /usr/local/bin/faeos && \
			echo "faeos removed from /usr/local/bin (with sudo)"; \
		fi; \
	fi
