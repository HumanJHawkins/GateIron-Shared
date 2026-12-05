#!/usr/bin/env bash
# Bundles the parts of Tiptap that assets/editor.js uses, and Mention and
# Suggestion for a site's own extensions (configureEditors), into one classic
# script, assets/vendor/tiptap/tiptap.min.js, which defines the global Tiptap,
# and gathers the licenses of every package in it into LICENSES.txt beside it.
# Run after changing a Tiptap, marked or esbuild version in package.json.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=assets/vendor/tiptap
META=$(mktemp)
trap 'rm -f "$META"' EXIT
mkdir -p "$OUT"
node_modules/.bin/esbuild --bundle --minify --format=iife --global-name=Tiptap --target=es2022 \
  --legal-comments=none --metafile="$META" --outfile="$OUT/tiptap.min.js" --log-level=warning <<'EOF'
export { Editor, Extension, InputRule, Mark, markInputRule } from '@tiptap/core';
export { Plugin, PluginKey } from '@tiptap/pm/state';
export { StarterKit } from '@tiptap/starter-kit';
export { Underline } from '@tiptap/extension-underline';
export { Placeholder } from '@tiptap/extensions';
export { Markdown } from '@tiptap/markdown';
export { Highlight } from '@tiptap/extension-highlight';
export { TableKit } from '@tiptap/extension-table';
export { Marked } from 'marked';
export { TaskList, TaskItem } from '@tiptap/extension-list';
export { Mention } from '@tiptap/extension-mention';
export { Suggestion } from '@tiptap/suggestion';
EOF
node - "$META" "$OUT/LICENSES.txt" <<'EOF'
const fs = require('node:fs');
const path = require('node:path');
const [meta, out] = process.argv.slice(2);
const dirs = new Set(Object.keys(JSON.parse(fs.readFileSync(meta, 'utf8')).inputs)
  .map((f) => /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(f)?.[1]).filter(Boolean));
const parts = [...dirs].sort().map((dir) => {
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const file = fs.readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
  const text = file ? fs.readFileSync(path.join(dir, file), 'utf8').trim() : `License: ${pkg.license}`;
  return `${pkg.name} ${pkg.version} (${pkg.license})\n\n${text}\n`;
});
fs.writeFileSync(out, parts.join(`\n${'-'.repeat(72)}\n\n`));
console.log(`${dirs.size} packages`);
EOF
ls -l "$OUT/tiptap.min.js"
echo "gzipped: $(gzip -9c "$OUT/tiptap.min.js" | wc -c) bytes"
