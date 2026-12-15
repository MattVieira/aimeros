#!/bin/sh
# Rebuild ../codemirror.js (CodeMirror 6, one minified ES module) from entry.mjs. Needs network and npm, once:
#   sh public/next/features/viewers/vendor/codemirror-src/build.sh
set -e
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
cp "$here/entry.mjs" "$tmp/"
cd "$tmp"
npm init -y >/dev/null
npm i --silent esbuild @codemirror/view @codemirror/state @codemirror/language @codemirror/commands @codemirror/search \
  @codemirror/autocomplete @codemirror/legacy-modes @lezer/highlight \
  @codemirror/lang-javascript @codemirror/lang-python @codemirror/lang-html @codemirror/lang-css @codemirror/lang-json \
  @codemirror/lang-markdown @codemirror/lang-xml @codemirror/lang-sql @codemirror/lang-yaml @codemirror/lang-rust \
  @codemirror/lang-go @codemirror/lang-java @codemirror/lang-cpp @codemirror/lang-php
npx esbuild entry.mjs --bundle --format=esm --minify --legal-comments=none --outfile="$here/../codemirror.js"
npm ls --depth=0 | tail -n +2 > "$here/versions.txt"
rm -rf "$tmp"
