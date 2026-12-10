// Changes to a layout. Each function mutates `site` in place and has no other
// side effects; the store wraps calls to provide undo and autosave.

import { newId } from './ids.js';
import { deviceFace, deviceHeight, fits, isRacked, rackHeight } from './placement.js';

const find = (list, id) => list.find((item) => item.id === id);

/** Set a property, or remove it when the value is empty. */
export function setOrDelete(obj, key, value) {
  if (value == null || value === '') delete obj[key];
  else obj[key] = value;
}

export function addRack(site, config) {
  const names = new Set(site.racks.map((r) => r.name));
  let n = site.racks.length + 1;
  while (names.has(`Rack ${n}`)) n++;
  const rack = { id: newId('r'), name: `Rack ${n}`, height: config.defaultRackHeight };
  site.racks.push(rack);
  return rack;
}

/** Remove a rack. Its devices are kept and become unracked. */
export function removeRack(site, rackId) {
  for (const device of site.devices) if (device.rack === rackId) unrackDevice(site, device.id);
  site.racks = site.racks.filter((r) => r.id !== rackId);
}

/** Highest unit in use in a rack, or 0 when it is empty. */
export function highestUsedUnit(site, rackId) {
  return site.devices
    .filter((d) => d.rack === rackId && isRacked(d))
    .reduce((top, d) => Math.max(top, d.u + deviceHeight(d) - 1), 0);
}

/** Add an unracked device copied from `proto`. */
export function addDevice(site, proto) {
  const device = { ...structuredClone(proto), id: newId('d') };
  delete device.rack;
  delete device.u;
  site.devices.push(device);
  return device;
}

/** Topmost position where a device of this size fits, or null. */
export function firstFit(site, config, rack, { height = 1, face = 'full', ignoreId } = {}) {
  const units = rackHeight(rack, config);
  const bottomUp = config.uNumbering !== 'top-down';
  for (let i = 0; i <= units - height; i++) {
    const u = bottomUp ? units - height + 1 - i : i + 1;
    if (fits(site, config, rack, { u, height, face, ignoreId })) return u;
  }
  return null;
}

/** Put a device at `u` in a rack. Returns false, changing nothing, if it does not fit. */
export function placeDevice(site, config, deviceId, rackId, u, height) {
  const device = find(site.devices, deviceId);
  const rack = find(site.racks, rackId);
  if (!device || !rack) return false;
  const h = height ?? deviceHeight(device);
  if (!fits(site, config, rack, { u, height: h, face: deviceFace(device), ignoreId: device.id })) {
    return false;
  }
  device.rack = rack.id;
  device.u = u;
  if (h === 1) delete device.height;
  else device.height = h;
  return true;
}

export function unrackDevice(site, deviceId) {
  const device = find(site.devices, deviceId);
  if (!device) return;
  delete device.rack;
  delete device.u;
}

export function cablesOf(site, deviceId) {
  return site.cables.filter((c) => c.a.device === deviceId || c.b.device === deviceId);
}

/** Remove a device and every cable attached to it. */
export function removeDevice(site, deviceId) {
  site.cables = site.cables.filter((c) => c.a.device !== deviceId && c.b.device !== deviceId);
  site.devices = site.devices.filter((d) => d.id !== deviceId);
}

const UNIQUE_FIELDS = ['serial', 'assetTag', 'trackingNumber', 'hostname', 'ports', 'alert', 'status'];
const COMPONENT_LISTS = ['memory', 'storage', 'controllers', 'cards', 'psus'];

/**
 * Copy a device into the unracked list. Anything that identifies one physical
 * unit (serials, tags, per-port addresses, cables) is left behind.
 */
export function duplicateDevice(site, deviceId) {
  const original = find(site.devices, deviceId);
  if (!original) return null;
  const copy = structuredClone(original);
  for (const key of UNIQUE_FIELDS) delete copy[key];
  if (copy.motherboard) delete copy.motherboard.serial;
  for (const list of COMPONENT_LISTS) for (const item of copy[list] || []) delete item.serial;
  copy.name = `${original.name} copy`;
  return addDevice(site, copy);
}
