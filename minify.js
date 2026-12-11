#!/usr/bin/env node
'use strict';
// gateiron-minify: the scripts and stylesheets a site serves, minified at Docker build time (GN-2649).
//
//   gateiron-minify <dir>[=<copy>]... [--skip <path>]...
//
// <dir> alone is minified in place; <dir>=<copy> replaces <copy> with a copy of <dir> and minifies
// the copy. Each file is minified on its own, never bundled, so an import, an import map and a
// script's globals keep their names. Left as they are: anything under a vendor/ folder, *.min.js and
// *.min.css, and each --skip path (relative to its <dir>), for a file the server also reads.
const fs = require('fs');
const path = require('path');

const KINDS = { '.js': 'js', '.mjs': 'js', '.css': 'css' };

function filesUnder(dir, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = path.posix.join(rel, e.name);
    if (e.isDirectory()) { if (e.name !== 'vendor') out.push(...filesUnder(dir, r)); } else if (e.isFile()) out.push(r);
  }
  return out;
}

/**
 * Minifies dir (or a fresh copy of it at `copy`); returns the files minified and their sizes before and after.
 * @param {string} dir @param {{ copy?: string, skip?: string[] }} [opts] @returns {{ files: number, before: number, after: number }}
 */
function minifyDir(dir, { copy, skip = [] } = {}) {
  const { transformSync } = require('esbuild');
  let root = dir;
  if (copy) {
    fs.rmSync(copy, { recursive: true, force: true });
    fs.cpSync(dir, copy, { recursive: true });
    root = copy;
  }
  const skipped = new Set(skip.map((s) => path.posix.normalize(s.split(path.sep).join('/'))));
  const result = { files: 0, before: 0, after: 0 };
  for (const rel of filesUnder(root)) {
    const loader = KINDS[path.extname(rel)];
    if (!loader || /\.min\.(js|css)$/.test(rel) || skipped.has(rel)) continue;
    const file = path.join(root, rel);
    const text = fs.readFileSync(file, 'utf8');
    let code;
    try {
      ({ code } = transformSync(text, { loader, minify: true, sourcefile: rel, logLevel: 'silent' }));
    } catch (err) {
      throw new Error(`gateiron-minify: ${path.join(dir, rel)}: ${err.message}`);
    }
    fs.writeFileSync(file, code);
    result.files += 1;
    result.before += Buffer.byteLength(text);
    result.after += Buffer.byteLength(code);
  }
  return result;
}

function main(argv) {
  const dirs = [];
  const skip = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--skip') skip.push(argv[++i]);
    else dirs.push(argv[i]);
  }
  if (!dirs.length || skip.includes(undefined)) {
    console.error('usage: gateiron-minify <dir>[=<copy>]... [--skip <path>]...');
    return 2;
  }
  for (const arg of dirs) {
    const [dir, copy] = arg.split('=');
    const r = minifyDir(dir, { copy, skip });
    console.log(`${dir}${copy ? ' -> ' + copy : ''}: ${r.files} files, ${Math.round(r.before / 1024)}KB -> ${Math.round(r.after / 1024)}KB`);
  }
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { minifyDir };
