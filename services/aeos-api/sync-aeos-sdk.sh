#!/usr/bin/env bash

## This script copies the build AEOS SDK file into the current service directory
## so it can be used a dependency

set -euo pipefail

# Get PEP 440 normalized version for wheel filename (e.g., 0.1.58-rc.3 -> 0.1.58rc3)
PEP440_VERSION=$(cat ../../version.txt | sed 's/-rc\.\([0-9]*\)/rc\1/;s/-rc$/rc0/')
WHEEL_NAME="aeos_sdk-${PEP440_VERSION}-py3-none-any.whl"

rm -rf out
rm -rf aeos-api/out
mkdir -p out aeos-api/out
cp ../../out/aeos-sdk/py-sdk/dist/aeos_sdk-*.whl out/
cp ../../out/aeos-sdk/py-sdk/dist/aeos_sdk-*.whl aeos-api/out/

cd aeos-api
sed -i.bak "s|path = \"../../out/aeos-sdk/py-sdk/dist/aeos_sdk-.*\.whl\"|path = \"./out/${WHEEL_NAME}\"|" pyproject.toml && \
uv remove aeos_sdk || true && \
uv add "./out/${WHEEL_NAME}" && \
uv lock && uv sync
cd ../