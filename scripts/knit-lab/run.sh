#!/bin/bash
# Pictures of the lab: scripts/knit-lab/run.sh OUT_DIR [webkit|chromium] < shots ("name|query|WxH" lines). It needs a graphics card.
set -euo pipefail
cd "$(dirname "$0")/../.."
out=$1 which=${2:-webkit}
lab=$(mktemp -d); trap 'rm -rf "$lab"' EXIT
cat > "$lab/shots.txt"
bun build scripts/knit-lab/lab.js --outdir "$lab" --target browser >/dev/null
cp scripts/knit-lab/lab.html "$lab/"
node scripts/knit-lab/shoot.mjs "$lab" "$which"
mkdir -p "$out"
cp -r "$lab/out/." "$out/"
