// Free-text search across everything a device records (DESIGN.md 5.8).

import { kindOf, statusOf } from '../config.js';
import { cablesOf } from './edit.js';

function collect(value, out) {
  if (value == null) return;
  if (typeof value === 'object') for (const v of Object.values(value)) collect(v, out);
  else out.push(String(value));
}

// Everything on a device is searchable except internal references.
const SKIP = new Set(['id', 'rack', 'template', 'portGroups', 'u', 'height', 'face']);

export function searchText(device, site, config) {
  const parts = [];
  for (const [key, value] of Object.entries(device)) if (!SKIP.has(key)) collect(value, parts);
  for (const group of device.portGroups || []) parts.push(group.speed, group.connector, group.role);
  parts.push(kindOf(config, device).label, statusOf(config, device)?.label);
  const rack = site.racks.find((r) => r.id === device.rack);
  if (rack) parts.push(rack.name);
  for (const cable of cablesOf(site, device.id)) parts.push(cable.label, cable.labelA, cable.labelB);
  return parts.filter(Boolean).join('\n').toLowerCase();
}

/**
 * Where a device's warranty stands on `today`.
 * @returns {{state: 'expired'|'soon'|'ok', days: number} | null} null when no end date is recorded
 */
export function warrantyState(device, warnDays = 60, today = new Date()) {
  const end = device.warrantyEnds ? new Date(`${device.warrantyEnds}T23:59:59`) : null;
  if (!end || Number.isNaN(end.getTime())) return null;
  const days = Math.ceil((end - today) / 86400000);
  return { state: days <= 0 ? 'expired' : days <= warnDays ? 'soon' : 'ok', days };
}

// Filters typed into the search box as key:value (DESIGN.md 5.8).
const has = (v) => v != null && v !== '' && !(Array.isArray(v) && !v.length);
const PRESENT = {
  ip: (d) => Object.values(d.ports || {}).some((p) => has(p?.ip)),
  serial: (d) => has(d.serial), alert: (d) => has(d.alert?.text), ports: (d) => has(d.portGroups),
  cables: (d, site) => cablesOf(site, d.id).length > 0, warranty: (d) => has(d.warrantyEnds),
  owner: (d) => has(d.owner), model: (d) => has(d.model), tag: (d) => has(d.tags), tags: (d) => has(d.tags),
  move: (d) => Boolean(d.planned), transceiver: (d) => Object.values(d.ports || {}).some((p) => has(p?.xcvr)), power: (d) => d.powerW > 0, weight: (d) => d.weightKg > 0, hostname: (d) => has(d.hostname),
};
const within = (text, value) => String(text ?? '').toLowerCase().includes(value);
const FILTERS = {
  kind: (d, v, site, config) => within(d.kind || 'other', v) || within(kindOf(config, d).label, v),
  status: (d, v, site, config) => (v === 'none' ? !d.status : within(d.status, v) || within(statusOf(config, d)?.label, v)),
  owner: (d, v) => within(d.owner, v),
  tag: (d, v) => (d.tags || []).some((t) => String(t).toLowerCase() === v),
  rack: (d, v, site) => String(site.racks.find((r) => r.id === d.rack)?.name ?? '').toLowerCase() === v || (v === 'none' && !d.rack && !d.chassis),
  model: (d, v) => within(d.model, v),
  make: (d, v) => within(d.manufacturer, v),
  role: (d, v) => within(d.role, v),
  has: (d, v, site) => Boolean(PRESENT[v]?.(d, site)),
  no: (d, v, site) => (PRESENT[v] ? !PRESENT[v](d, site) : false),
  warranty: (d, v, site, config) => {
    const days = /^(\d+)d?$/.exec(v);
    const w = warrantyState(d, days ? Number(days[1]) : config.warrantyWarnDays);
    if (v === 'none') return !w;
    if (!w) return false;
    if (v === 'expired') return w.state === 'expired';
    if (v === 'ok') return w.state === 'ok';
    return (v === 'soon' || Boolean(days)) && w.state === 'soon'; // "soon", or within a number of days
  },
};
export const FILTER_KEYS = Object.keys(FILTERS);

/** Split a query into plain words and key:value filters ("status:failed", tag:"needs work"). */
export function parseQuery(query) {
  const words = [];
  const filters = [];
  for (const m of String(query).toLowerCase().matchAll(/(\w+):"([^"]*)"|(\w+):(\S+)|(\S+)/g)) {
    const key = m[1] ?? m[3];
    if (key && FILTERS[key]) filters.push({ key, value: m[2] ?? m[4] });
    else words.push(m[0]);
  }
  return { words, filters };
}

/** Devices matching every word and every filter of `query`, in layout order. */
export function searchDevices(site, config, query) {
  const { words, filters } = parseQuery(query);
  if (!words.length && !filters.length) return [];
  return site.devices.filter((device) => {
    if (!filters.every((f) => FILTERS[f.key](device, f.value, site, config))) return false;
    if (!words.length) return true;
    const text = searchText(device, site, config);
    return words.every((word) => text.includes(word));
  });
}
