#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

# Keep reporting type cycles and file growth even when the runtime graph fails.
status=0
npx --no-install depcruise --config .dependency-cruiser.js --output-type err MiaoxunRN/src || status=1
node scripts/architecture/report.mjs || status=1
exit "$status"
