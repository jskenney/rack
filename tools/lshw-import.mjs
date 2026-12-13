#!/usr/bin/env node
// Update a layout from `lshw -json` reports, one file per machine, each named
// after the device's name or hostname:
//
//   node tools/lshw-import.mjs site.json reports/*.json > site.new.json
//   node tools/lshw-import.mjs site.json reports/*.json -o site.json
//
// What was read, and any report that matched no device, is listed on stderr.

import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { mergeConfig } from '../js/config.js';
import { importLshw } from '../js/model/lshw.js';

const args = process.argv.slice(2);
const at = args.indexOf('-o');
const out = at >= 0 ? args.splice(at, 2)[1] : null;
const [sitePath, ...reports] = args;
if (!sitePath || !reports.length || (at >= 0 && !out)) {
  console.error('usage: node tools/lshw-import.mjs site.json report.json [report.json ...] [-o out.json]');
  process.exit(2);
}
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const site = read(sitePath);
if (!Array.isArray(site.devices)) { console.error(`${sitePath} has no devices.`); process.exit(1); }
const files = [];
for (const path of reports) {
  try { files.push({ name: basename(path), data: read(path) }); } catch (e) { console.error(`${path}: not valid JSON (${e.message}); skipped.`); }
}
const result = importLshw(site, mergeConfig(null).config, files);
for (const u of result.updated) console.error(`${u.name}: ${u.text}`);
for (const note of result.notes) console.error(note);
console.error(`${result.updated.length} of ${reports.length} reports used.`);
if (result.updated.length) {
  site.modified = new Date().toISOString();
  if (Number.isInteger(site.revision)) site.revision += 1;
}
const text = `${JSON.stringify(site, null, 2)}\n`;
if (out) writeFileSync(out, text); else process.stdout.write(text);
