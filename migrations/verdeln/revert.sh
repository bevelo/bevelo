#!/bin/bash
# Reverse every patch (reverse order) from the working tree.
set -eu
WORK=${1:-/tmp/verdeln-work}
DIR=$(cd "$(dirname "$0")" && pwd)
for p in $(ls -r "$DIR"/*.patch); do
  echo "== $(basename "$p")"
  patch -R -p1 -d "$WORK" < "$p"
done
echo "reverted in $WORK"
