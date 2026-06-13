#!/usr/bin/env node
// Stamp package.json's version into the UI so there is a single source of truth.
// Run automatically by the npm `version` lifecycle (see package.json) during
// `npm run release:*`, before the version commit + tag are created.
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const { version } = require(path.join(root, 'package.json'));
const htmlPath = path.join(root, 'index.html');

const badge = /(<span class="version">)v[\d.]+(<\/span>)/;
let html = fs.readFileSync(htmlPath, 'utf8');

if (!badge.test(html)) {
    console.error('sync-version: version badge not found in index.html');
    process.exit(1);
}

html = html.replace(badge, `$1v${version}$2`);
fs.writeFileSync(htmlPath, html);
console.log(`sync-version: index.html stamped to v${version}`);
