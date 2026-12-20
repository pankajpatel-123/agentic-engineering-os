#!/bin/bash
set -e

# Ensure AEOS SDK wheel exists before DevSpace sync
# This file is run from services/aeos-api
cd ../..

# Check we're at repo root and it's the agentic-engineering-os repo (allow forks)
if [ "$(git rev-parse --show-toplevel)" != "$(pwd)" ] || ! git remote get-url origin | grep -q "agentic-engineering-os"; then
    echo "Error: Must run from AEOS repository root"
    exit 1
fi

echo "Building AEOS SDK wheel..."

make aeos-sdk-build
rm -rf services/aeos-api/out
rm -rf services/aeos-api/aeos-api/out
mkdir -p services/aeos-api/out services/aeos-api/aeos-api/out
cp out/aeos-sdk/py-sdk/dist/aeos_sdk-*.whl services/aeos-api/out/
cp out/aeos-sdk/py-sdk/dist/aeos_sdk-*.whl services/aeos-api/aeos-api/out/
echo "AEOS SDK wheel ready"