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
  delete device.mount;
  // A node dropped into a rack has left its chassis.
  delete device.chassis;
  delete device.bay;
  if (h === 1) delete device.height;
  else device.height = h;
  return true;
}

/** Fix a device to the side of a rack, where it takes no rack units. */
export function mountZeroU(site, deviceId, rackId, side = 'right') {
  const device = find(site.devices, deviceId);
  const rack = find(site.racks, rackId);
  if (!device || !rack || device.bays) return false;
  device.rack = rack.id;
  device.mount = side === 'left' ? 'left' : 'right';
  delete device.u;
  delete device.chassis;
  delete device.bay;
  return true;
}

export function unrackDevice(site, deviceId) {
  const device = find(site.devices, deviceId);
  if (!device) return;
  delete device.rack;
  delete device.u;
  delete device.mount;
}

export function cablesOf(site, deviceId) {
  return site.cables.filter((c) => c.a.device === deviceId || c.b.device === deviceId);
}

/** Remove a device and every cable attached to it. */
export function removeDevice(site, deviceId) {
  site.cables = site.cables.filter((c) => c.a.device !== deviceId && c.b.device !== deviceId);
  site.devices = site.devices.filter((d) => d.id !== deviceId);
  // Nodes of a deleted chassis are kept, as unracked devices.
  for (const d of site.devices) {
    if (d.chassis === deviceId) {
      delete d.chassis;
      delete d.bay;
    }
  }
  // Forget where it sat in any saved explorer arrangement.
  const layouts = site.views?.explorer || {};
  delete layouts[deviceId];
  for (const layout of Object.values(layouts)) delete layout[deviceId];
}

const UNIQUE_FIELDS = ['chassis', 'bay', 'serial', 'assetTag', 'trackingNumber', 'hostname', 'ports', 'alert', 'status'];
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

// ---- templates (DESIGN.md 4.4) -------------------------------------------

// Fields that describe one physical unit rather than a model.
const NOT_IN_TEMPLATE = [
  'id', 'rack', 'u', 'chassis', 'bay', 'name', 'hostname', 'domain', 'role', 'status', 'alert', 'notes', 'serial',
  'assetTag', 'trackingNumber', 'owner', 'purchased', 'warrantyEnds', 'ports', 'template', 'tags',
];

function stripComponentSerials(obj) {
  if (obj.motherboard) delete obj.motherboard.serial;
  for (const list of COMPONENT_LISTS) for (const item of obj[list] || []) delete item.serial;
}

/** Create a template from a device and link the device to it. */
export function saveAsTemplate(site, deviceId) {
  const device = find(site.devices, deviceId);
  if (!device) return null;
  const template = structuredClone(device);
  for (const key of NOT_IN_TEMPLATE) delete template[key];
  stripComponentSerials(template);
  template.id = newId('t');
  template.name = [device.manufacturer, device.model].filter(Boolean).join(' ') || device.name;
  site.templates.push(template);
  device.template = template.id;
  return template;
}

/** What a new device made from this template starts as. */
export function templateProto(template) {
  const proto = structuredClone(template);
  delete proto.id;
  proto.template = template.id;
  return proto;
}

/**
 * Copy a template's fields onto the devices made from it: all of them, or
 * only those in `onlyIds`. A height change is skipped for a device that would
 * no longer fit where it is.
 * @returns {{updated: number, heightSkipped: string[]}}
 */
export function applyTemplate(site, config, templateId, onlyIds = null) {
  const template = find(site.templates, templateId);
  const result = { updated: 0, heightSkipped: [] };
  if (!template) return result;
  for (const device of site.devices) {
    if (device.template !== templateId) continue;
    if (onlyIds && !onlyIds.includes(device.id)) continue;
    result.updated++;
    for (const [key, value] of Object.entries(template)) {
      if (key === 'id' || key === 'name') continue;
      if (key === 'height' && isRacked(device)) {
        if (!placeDevice(site, config, device.id, device.rack, device.u, value)) {
          result.heightSkipped.push(device.name);
        }
        continue;
      }
      device[key] = structuredClone(value);
    }
  }
  return result;
}

/** Remove a template. Devices made from it are kept as they are. */
export function removeTemplate(site, templateId) {
  site.templates = site.templates.filter((t) => t.id !== templateId);
  for (const device of site.devices) if (device.template === templateId) delete device.template;
}

// ---- ports ---------------------------------------------------------------

/**
 * Reasons a port group cannot shrink to `newCount` ports (0 to remove it):
 * ports that would disappear but have a cable or recorded details.
 */
export function portGroupBlockers(site, device, groupId, newCount) {
  const group = (device.portGroups || []).find((g) => g.id === groupId);
  if (!group) return [];
  const reasons = [];
  for (let i = newCount + 1; i <= (group.count || 0); i++) {
    const id = `${groupId}:${i}`;
    const cabled = site.cables.some(
      (c) => (c.a.device === device.id && c.a.port === id) || (c.b.device === device.id && c.b.port === id)
    );
    if (cabled) reasons.push(`port ${i} has a cable`);
    else if (device.ports?.[id]) reasons.push(`port ${i} has details recorded`);
  }
  return reasons;
}
