# Service name
AEOS_TOOLS_SERVICE_NAME := aeos-tools
AEOS_TOOLS_SERVICE_DIR := images/$(AEOS_TOOLS_SERVICE_NAME)
AEOS_TOOLS_OUT := $(OUT)/$(AEOS_TOOLS_SERVICE_NAME)

# Service-specific variables
AEOS_TOOLS_IMAGE := agents-at-scale/aeos-tools
AEOS_TOOLS_TAG ?= alpine

# Pre-calculate stamp path
AEOS_TOOLS_STAMP_DOCKER := $(AEOS_TOOLS_OUT)/stamp-docker

# Define phony targets
.PHONY: $(AEOS_TOOLS_SERVICE_NAME)-docker $(AEOS_TOOLS_SERVICE_NAME)-push

# Docker build target
$(AEOS_TOOLS_SERVICE_NAME)-docker: $(AEOS_TOOLS_STAMP_DOCKER) # HELP: Build aeos-tools Docker image with all CLI tools
$(AEOS_TOOLS_STAMP_DOCKER): $(AEOS_TOOLS_SERVICE_DIR)/Dockerfile | $(OUT)
	@mkdir -p $(dir $@)
	docker build -t $(AEOS_TOOLS_IMAGE):$(AEOS_TOOLS_TAG) -f $(AEOS_TOOLS_SERVICE_DIR)/Dockerfile .
	@touch $@

# Push target
$(AEOS_TOOLS_SERVICE_NAME)-push: $(AEOS_TOOLS_STAMP_DOCKER) # HELP: Push aeos-tools Docker image
	docker push $(AEOS_TOOLS_IMAGE):$(AEOS_TOOLS_TAG)
