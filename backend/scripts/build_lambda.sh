#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

rm -rf build
mkdir -p build/package

uv export --frozen --no-dev --no-hashes --no-emit-project \
  | grep -v -E '^(boto3|botocore|s3transfer|jmespath)==' > build/requirements.txt

uv pip install \
  --target build/package \
  --python-platform aarch64-manylinux2014 \
  --python-version 3.12 \
  --only-binary :all: \
  --no-compile \
  -r build/requirements.txt

cp app.py analytics.py app_config.py auth_utils.py build_info.py consent.py logging_config.py oauth_providers.py secrets_source.py usernames.py run.sh build/package/
cp -R api database fire_health ingestion jobs scraping build/package/

COMMIT="$(git rev-parse HEAD)"
if [ -n "$(git status --porcelain)" ]; then
  COMMIT="$COMMIT-dirty"
fi
printf '{"version": "%s", "built_at": "%s"}\n' "$COMMIT" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > build/package/build_info.json

find build/package -name '__pycache__' -type d -prune -exec rm -rf {} +
chmod +x build/package/run.sh

(cd build/package && zip -qr ../api.zip .)

echo "Built build/api.zip ($(du -h build/api.zip | cut -f1))"
