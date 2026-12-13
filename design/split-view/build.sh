#!/usr/bin/env bash
# Assemble each option into a self-contained folder (dist/a, dist/b, dist/c) ready for
# `publish.sh dist/<x>`: the option's index.html plus the shared base, font and logo.
#
# Live copies (here.now, permanent). Republish to the same URL with --slug:
#   a  https://radiant-realm-7ajb.here.now/    publish.sh dist/a --slug radiant-realm-7ajb
#   b  https://stellar-glacier-848q.here.now/  publish.sh dist/b --slug stellar-glacier-848q
#   c  https://pure-castle-8x3m.here.now/      publish.sh dist/c --slug pure-castle-8x3m
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
rm -rf "$here/dist"
for o in a b c; do
  [ -f "$here/$o/index.html" ] || continue
  mkdir -p "$here/dist/$o"
  cp "$here/$o/index.html" "$here"/shared/* "$here/../../public/logo/1/icon.svg" "$here/dist/$o/"
done
echo "built: $(ls "$here/dist" | tr '\n' ' ')"
