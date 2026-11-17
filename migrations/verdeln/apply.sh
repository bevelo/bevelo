#!/bin/bash
# Apply every patch to a fresh copy of the pristine verdeln tree and report.
set -eu
SRC=${1:-/tmp/verdeln-orig}
WORK=${2:-/tmp/verdeln-work}
DIR=$(cd "$(dirname "$0")" && pwd)
rm -rf "$WORK"
cp -R "$SRC" "$WORK"
for p in "$DIR"/*.patch; do
  echo "== $(basename "$p")"
  patch -p1 -d "$WORK" < "$p"
done
echo "applied to $WORK"
