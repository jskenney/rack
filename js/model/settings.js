// Helpers for the settings designer (DESIGN.md 5.28): what a config.json
// needs to hold is only what differs from the built-in defaults.

import { DEFAULTS, mergeConfig } from '../config.js';

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** "Patch panel" → "patch-panel", for the id of a new kind or status. */
export const slug = (text) => String(text ?? '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** "RJ45, SFP+ ,," → ["RJ45", "SFP+"], without repeats. */
export const parseList = (text) => [...new Set(String(text ?? '').split(/[,\n]+/).map((x) => x.trim()).filter(Boolean))];

/** One group per line, each a comma-separated list. */
export const parseGroups = (text) => String(text ?? '').split('\n').map(parseList).filter((g) => g.length);

/** Every setting with its value: the defaults with a config.json laid over them. */
export function fullSettings(overrides) {
  return mergeConfig(overrides).config;
}

/**
 * The config.json for a full set of settings: only the keys that differ from
 * the defaults, in the defaults' order, then any keys this program does not
 * know (they are carried, never dropped).
 */
export function settingsFile(values) {
  const out = {};
  for (const key of Object.keys(DEFAULTS)) {
    if (key in values && !sameJson(values[key], DEFAULTS[key])) out[key] = values[key];
  }
  // Of the buttons, only the ones switched away from their default are written.
  if (out.buttons) out.buttons = Object.fromEntries(Object.entries(values.buttons).filter(([key, value]) => value !== DEFAULTS.buttons[key]));
  for (const key of Object.keys(values)) {
    if (!(key in DEFAULTS)) out[key] = values[key];
  }
  return out;
}

/** Which of these keys differ from the defaults. */
export const changedKeys = (values, keys) => keys.filter((key) => !sameJson(values[key], DEFAULTS[key]));

// Kinds whose id the program itself looks for.
export const BUILT_IN_KINDS = ['server', 'switch', 'chassis', 'patch-panel', 'ups', 'pdu', 'blank', 'other'];
const OPEN = /^(https?|ssh):\/\//i;

/** Things worth telling the person about a set of settings, beyond what loading it reports. */
export function settingsWarnings(values) {
  const out = [...mergeConfig(settingsFile(values)).warnings];
  const repeats = (list) => [...new Set(list.filter((x, i) => x && list.indexOf(x) !== i))];
  for (const [key, name] of [['kinds', 'kind'], ['statuses', 'status']]) {
    const ids = (values[key] || []).map((k) => k?.id);
    if (ids.some((id) => !id)) out.push(`Every ${name} needs an id.`);
    for (const id of repeats(ids)) out.push(`Two ${key} share the id "${id}".`);
  }
  const kinds = (values.kinds || []).map((k) => k?.id);
  const missing = BUILT_IN_KINDS.filter((id) => !kinds.includes(id));
  if (missing.length) out.push(`These kinds have built-in behaviour and are no longer listed: ${missing.join(', ')}. Devices of those kinds are shown as "Other".`);
  if (!(values.statuses || []).some((s) => s?.id === 'planned')) out.push('The status "planned" is what marks a device as not yet installed; without it, planned devices are not drawn as outlines.');
  const logon = values.api?.logon;
  if (logon && /^[a-z][a-z0-9+.-]*:/i.test(logon) && !/^https?:/i.test(logon)) out.push('The log-on address must be an http(s) or relative address; this one is ignored.');
  for (const link of values.links || []) {
    if (link?.url && !OPEN.test(link.url)) out.push(`The link "${link.label || link.url}" is never shown: its address must start with https://, http:// or ssh://.`);
  }
  for (const size of values.labelSizes || []) {
    if (![size?.width, size?.height].every((v) => /^\d+(\.\d+)?(in|mm)$/.test(String(v ?? '')))) out.push(`The label size "${size?.label || '?'}" needs a width and height such as 3in or 50mm.`);
  }
  for (const [key, min] of [['historyLimit', 0], ['rollbackDepth', 0], ['warrantyWarnDays', 0]]) {
    if (!(Number.isInteger(values[key]) && values[key] >= min)) out.push(`"${key}" must be a whole number, ${min} or more.`);
  }
  return out;
}
