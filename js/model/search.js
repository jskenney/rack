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

/** Devices matching every word of `query`, in layout order. */
export function searchDevices(site, config, query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return site.devices.filter((device) => {
    const text = searchText(device, site, config);
    return words.every((word) => text.includes(word));
  });
}
