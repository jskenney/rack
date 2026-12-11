// Changes to a layout. Each function mutates `site` in place and has no other
// side effects; the store wraps calls to provide undo and autosave.

import { newId } from './ids.js';
import { mergeModelPorts } from './models.js';
import { deviceFace, deviceHeight, devicesOverlap, fits, isRacked, isZeroU, rackHeight } from './placement.js';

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
  for (const device of site.devices) {
    if (device.rack === rackId) unrackDevice(site, device.id);
    if (device.planned?.rack === rackId) delete device.planned;
  }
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

/**
 * Planned moves (DESIGN.md 5.19). `device.planned = {rack, u}` records where
 * a device is going while it stays where it is. A plan may point at a space
 * that is still occupied — the occupant is often moving too — so only the
 * rack's own range is enforced here; clashes are listed under Issues, and
 * `carryOutMove` insists on a real fit.
 */
export function canPlanMove(device) {
  return Boolean(device) && !device.chassis && !isZeroU(device);
}

export function planMove(site, config, deviceId, rackId, u) {
  const device = find(site.devices, deviceId);
  const rack = find(site.racks, rackId);
  if (!canPlanMove(device) || !rack) return false;
  const height = deviceHeight(device);
  const face = deviceFace(device);
  const spot = u ?? firstFit(site, config, rack, { height, face, ignoreId: device.id });
  if (!Number.isInteger(spot) || spot < 1 || spot + height - 1 > rackHeight(rack, config)) return false;
  if (device.rack === rack.id && device.u === spot) delete device.planned; // back where it is: no move
  else device.planned = { rack: rack.id, u: spot };
  return true;
}

export function cancelPlannedMove(site, deviceId) {
  const device = find(site.devices, deviceId);
  if (!device?.planned) return false;
  delete device.planned;
  return true;
}

/** Move a device to its planned place. Returns false, changing nothing, if it does not fit there now. */
export function carryOutMove(site, config, deviceId) {
  const device = find(site.devices, deviceId);
  const plan = device?.planned;
  if (!plan || !placeDevice(site, config, deviceId, plan.rack, plan.u)) return false;
  delete device.planned;
  return true;
}

/** The devices standing where this device's planned move would put it. */
export function plannedBlockers(site, device) {
  const plan = device?.planned;
  if (!plan) return [];
  const probe = { rack: plan.rack, u: plan.u, height: deviceHeight(device), face: deviceFace(device) };
  return site.devices.filter((d) => d.id !== device.id && isRacked(d) && d.rack === plan.rack && devicesOverlap(probe, d));
}

/**
 * Carry out every planned move that can be, repeating so that a device
 * waiting for another to leave gets its turn. Returns how many moved; the
 * rest (a swap, or a space still in use) keep their plans.
 */
export function carryOutAllMoves(site, config) {
  let moved = 0;
  for (let again = true; again; ) {
    again = false;
    for (const device of site.devices) {
      if (device.planned && carryOutMove(site, config, device.id)) {
        moved += 1;
        again = true;
      }
    }
  }
  return moved;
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

const UNIQUE_FIELDS = ['planned', 'chassis', 'bay', 'serial', 'assetTag', 'trackingNumber', 'hostname', 'ports', 'alert', 'status'];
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
  'id', 'rack', 'u', 'mount', 'planned', 'chassis', 'bay', 'name', 'hostname', 'domain', 'role', 'status', 'alert', 'notes', 'serial',
  'assetTag', 'trackingNumber', 'owner', 'purchased', 'warrantyEnds', 'ports', 'template', 'tags',
];

function stripComponentSerials(obj) {
  if (obj.motherboard) delete obj.motherboard.serial;
  for (const list of COMPONENT_LISTS) for (const item of obj[list] || []) delete item.serial;
}

/** Create a template from a device and link the device to it. */
/**
 * A copy of some devices to paste later: the devices, the nodes of any
 * chassis among them, and the cables that run between them.
 */
export function copyDevices(site, ids) {
  const wanted = new Set(ids);
  for (const d of site.devices) if (wanted.has(d.chassis)) wanted.add(d.id);
  const devices = site.devices.filter((d) => wanted.has(d.id));
  const cables = site.cables.filter((c) => wanted.has(c.a.device) && wanted.has(c.b.device));
  return structuredClone({ devices, cables });
}

/**
 * Add copies of copied devices. Serials, addresses and other one-per-unit
 * details are left behind; the cables between them come along.
 * With `rackId`, racked devices go into that rack: at the same units when
 * `keepPositions` is set and they are free, else the first place each fits.
 * Whatever cannot be placed is added as unracked.
 * @returns {object[]} the new devices
 */
export function pasteDevices(site, config, clip, { rackId = null, keepPositions = false, suffix = ' copy', full = false } = {}) {
  const rack = rackId ? find(site.racks, rackId) : null;
  const ids = new Map();
  const made = [];
  for (const original of clip.devices) {
    const copy = structuredClone(original);
    const where = { rack: copy.rack, u: copy.u, mount: copy.mount, chassis: copy.chassis, bay: copy.bay };
    // `full` is for devices cut from another layout: they arrive as they were, serials and addresses included.
    for (const key of full ? ['planned', 'chassis', 'bay'] : UNIQUE_FIELDS) delete copy[key];
    for (const key of ['rack', 'u', 'mount']) delete copy[key];
    if (!full) {
      if (copy.motherboard) delete copy.motherboard.serial;
      for (const list of COMPONENT_LISTS) for (const item of copy[list] || []) delete item.serial;
    }
    if (copy.template && !site.templates?.some((t) => t.id === copy.template)) delete copy.template; // from another layout
    copy.name = full ? original.name : `${original.name}${suffix}`;
    copy.id = newId('d');
    ids.set(original.id, copy.id);
    site.devices.push(copy);
    made.push([copy, where]);
  }
  for (const [copy, where] of made) {
    if (where.chassis && ids.has(where.chassis)) {
      copy.chassis = ids.get(where.chassis); // a node stays in its (copied) chassis
      copy.bay = where.bay;
      continue;
    }
    const target = rack ?? (keepPositions ? null : find(site.racks, where.rack));
    if (!target) continue;
    if (where.mount && !Number.isInteger(where.u)) {
      mountZeroU(site, copy.id, target.id, where.mount);
      continue;
    }
    if (!Number.isInteger(where.u)) continue;
    const size = { height: deviceHeight(copy), face: deviceFace(copy), ignoreId: copy.id };
    const u = keepPositions && fits(site, config, target, { ...size, u: where.u }) ? where.u : firstFit(site, config, target, size);
    if (u != null) placeDevice(site, config, copy.id, target.id, u);
  }
  for (const cable of clip.cables) {
    const copy = structuredClone(cable);
    copy.id = newId('c');
    copy.a.device = ids.get(cable.a.device);
    copy.b.device = ids.get(cable.b.device);
    delete copy.breakout; // legs of a breakout are not copied as one
    site.cables.push(copy);
  }
  return made.map(([copy]) => copy);
}

/**
 * Where each device of a group lands when one of them (`leadId`) is dragged
 * to `u` of `rackId`: all shift by the same number of units; those in the
 * lead's rack go to the target rack, the others stay in their own. Returns
 * null if any would leave its rack or land on a device outside the group.
 */
export function groupTargets(site, config, ids, leadId, rackId, u) {
  const lead = find(site.devices, leadId);
  if (!lead || !isRacked(lead)) return null;
  const moving = new Set(ids);
  const delta = u - lead.u;
  const targets = [];
  for (const device of site.devices) {
    if (!moving.has(device.id) || device.chassis || !isRacked(device)) continue;
    const rack = find(site.racks, device.rack === lead.rack ? rackId : device.rack);
    if (!rack) return null;
    const probe = { rack: rack.id, u: device.u + delta, height: deviceHeight(device), face: deviceFace(device) };
    if (probe.u < 1 || probe.u + probe.height - 1 > rackHeight(rack, config)) return null;
    if (site.devices.some((d) => !moving.has(d.id) && isRacked(d) && d.rack === rack.id && devicesOverlap(probe, d))) return null;
    targets.push({ id: device.id, rack: rack.id, u: probe.u });
  }
  return targets.length ? targets : null;
}

/** Move a group of selected devices together (see groupTargets). Returns false, changing nothing, if they do not all fit. */
export function moveGroup(site, config, ids, leadId, rackId, u) {
  const targets = groupTargets(site, config, ids, leadId, rackId, u);
  if (!targets) return false;
  for (const t of targets) {
    const device = find(site.devices, t.id);
    device.rack = t.rack;
    device.u = t.u;
  }
  return true;
}

/**
 * Move devices that were cut into a rack: each at its own units when they
 * are free there, else the first place it fits. Nodes travel with their
 * chassis. Returns false, changing nothing that matters, if one has no room
 * (the caller discards the attempt).
 */
export function moveDevicesTo(site, config, ids, rackId) {
  const rack = find(site.racks, rackId);
  if (!rack) return false;
  const wanted = new Set(ids);
  const movers = site.devices.filter((d) => wanted.has(d.id) && !(d.chassis && wanted.has(d.chassis)));
  const was = movers.map((d) => ({ u: d.u, mount: d.mount, zero: isZeroU(d) }));
  for (const d of movers) unrackDevice(site, d.id); // out of the way first, so they can trade places
  for (const [i, device] of movers.entries()) {
    if (was[i].zero) {
      mountZeroU(site, device.id, rack.id, was[i].mount);
      continue;
    }
    const size = { height: deviceHeight(device), face: deviceFace(device), ignoreId: device.id };
    const u = Number.isInteger(was[i].u) && fits(site, config, rack, { ...size, u: was[i].u }) ? was[i].u : firstFit(site, config, rack, size);
    if (u == null || !placeDevice(site, config, device.id, rack.id, u)) return false;
  }
  return true;
}

/** A second rack like this one: same size, devices at the same units, and the cables among them. */
export function duplicateRack(site, config, rackId) {
  const rack = find(site.racks, rackId);
  if (!rack) return null;
  const names = new Set(site.racks.map((r) => r.name));
  let name = `${rack.name} copy`;
  for (let n = 2; names.has(name); n++) name = `${rack.name} copy ${n}`;
  const copy = { ...structuredClone(rack), id: newId('r'), name };
  delete copy.col;
  delete copy.order;
  site.racks.push(copy);
  const clip = copyDevices(site, site.devices.filter((d) => d.rack === rack.id).map((d) => d.id));
  pasteDevices(site, config, clip, { rackId: copy.id, keepPositions: true, suffix: '' });
  return copy;
}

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
  const result = { updated: 0, heightSkipped: [], portsKept: [] };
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
      // Port blocks are merged, so the device's own blocks and what is cabled stay (DESIGN.md 4.5.3).
      if (key === 'portGroups') {
        result.portsKept.push(...mergeModelPorts(site, device, template).kept);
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
