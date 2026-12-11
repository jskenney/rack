// Port groups (DESIGN.md 4.5). A port is addressed as "<group id>:<index>".

import { newId } from './ids.js';

/**
 * Expand a device's port groups into individual ports, applying the sparse
 * per-port overrides in device.ports.
 */
export function expandPorts(device) {
  const out = [];
  const overrides = device.ports || {};
  // Groups without a prefix are numbered straight through (1-8, then 9-10), so
  // default port names are unique on the device. A prefix starts again at 1.
  // Power inlets and outlets are numbered on their own, apart from network ports.
  const next = { net: 1, power: 1 };
  for (const group of device.portGroups || []) {
    const count = Number.isInteger(group.count) && group.count > 0 ? group.count : 0;
    const prefix = typeof group.prefix === 'string' ? group.prefix : '';
    const run = group.role === 'power' ? 'power' : 'net';
    const start = Number.isInteger(group.start) ? group.start : prefix ? 1 : next[run];
    if (!prefix) next[run] = start + count;
    for (let i = 1; i <= count; i++) {
      const id = `${group.id}:${i}`;
      const extra = overrides[id] || {};
      // A transceiver fitted in the port (`xcvr`) decides what plugs into it:
      // an SFP+ cage with an RJ45 transceiver takes a copper cable. `cage`
      // keeps what the port itself is.
      const xcvr = typeof extra.xcvr === 'string' && extra.xcvr && isCage(group.connector) ? extra.xcvr : undefined;
      out.push({
        id,
        group: group.id,
        index: i,
        speed: group.speed,
        role: group.role || 'data',
        face: group.face,
        ...extra,
        connector: xcvr ?? group.connector,
        cage: group.connector,
        xcvr,
        name: extra.name || `${prefix}${start + i - 1}`,
      });
    }
  }
  return out;
}

// ---- transceivers (DESIGN.md 4.5.1) ------------------------------------------

/** Whether a connector is a cage that takes a pluggable transceiver (SFP, SFP+, SFP28, QSFP…). */
export const isCage = (connector) => /SFP|XFP|CFP|GBIC/i.test(String(connector ?? ''));

/** What a transceiver can present: the site's connectors that are not themselves cages. */
export const transceiverChoices = (config) => config.connectors.filter((c) => !isCage(c));

/** "SFP+ with RJ45 transceiver", or the plain connector. */
export const connectorText = (port) => (port.xcvr ? `${port.cage} with ${port.xcvr} transceiver` : port.connector ?? '');

/**
 * Fit (or, with no connector, remove) a transceiver in one port, or in every
 * port of a group when `portId` is a group id. Returns how many ports changed.
 */
export function setTransceiver(device, portId, connector) {
  const ids = portId.includes(':')
    ? [portId]
    : expandPorts(device).filter((p) => p.group === portId).map((p) => p.id);
  let changed = 0;
  for (const id of ids) {
    const group = (device.portGroups || []).find((g) => g.id === id.split(':')[0]);
    if (!group || !isCage(group.connector)) continue;
    const own = device.ports?.[id];
    if ((own?.xcvr ?? '') === (connector || '')) continue;
    changed += 1;
    if (connector) {
      device.ports ??= {};
      device.ports[id] = { ...(own || {}), xcvr: connector };
    } else {
      delete own.xcvr;
      if (!Object.keys(own).length) delete device.ports[id];
      if (!Object.keys(device.ports).length) delete device.ports;
    }
  }
  return changed;
}

/** How many transceivers a device has fitted, by what they present: [['RJ45', 12], …]. */
export function transceiverCounts(device) {
  const counts = new Map();
  for (const port of expandPorts(device)) if (port.xcvr) counts.set(port.xcvr, (counts.get(port.xcvr) || 0) + 1);
  return [...counts];
}

// ---- faceplate layout (DESIGN.md 4.5) --------------------------------------
//
// A group may say how its ports sit on the device: `rows` (how many rows the
// block has), `order` ("down": numbered top to bottom in each column, as on
// most switches, or "across": left to right along each row) and `face`
// ("front" or "rear"). Groups appear left to right in the order they are listed.

export const groupRows = (group) => (Number.isInteger(group.rows) && group.rows > 1 ? Math.min(group.rows, 8) : 1);
export const groupOrder = (group) => (group.order === 'across' ? 'across' : 'down');

/**
 * The grid a group's ports form: rows of port numbers (1-based within the
 * group), with null where the block has no port.
 */
export function groupGrid(group) {
  const count = Number.isInteger(group.count) && group.count > 0 ? group.count : 0;
  const rows = Math.min(groupRows(group), Math.max(count, 1));
  const cols = Math.ceil(count / rows);
  const grid = Array.from({ length: rows }, () => Array(cols).fill(null));
  for (let i = 0; i < count; i++) {
    const [r, c] = groupOrder(group) === 'across' ? [Math.floor(i / cols), i % cols] : [i % rows, Math.floor(i / rows)];
    grid[r][c] = i + 1;
  }
  return grid;
}

/**
 * A device's ports as blocks laid out as on its faceplate.
 * @param {'front'|'rear'} [face] leave out the groups that are on the other face
 * @returns {{group: object, grid: (object|null)[][]}[]} grid cells are ports from expandPorts
 */
export function portBlocks(device, face) {
  const ports = new Map(expandPorts(device).map((p) => [p.id, p]));
  return (device.portGroups || [])
    .filter((g) => !face || !g.face || g.face === face)
    .map((group) => ({
      group,
      grid: groupGrid(group).map((row) => row.map((n) => (n ? ports.get(`${group.id}:${n}`) : null))),
    }));
}

/** Move a group one place earlier or later on the faceplate. */
export function moveGroup(device, groupId, by) {
  const groups = device.portGroups || [];
  const from = groups.findIndex((g) => g.id === groupId);
  const to = from + by;
  if (from < 0 || to < 0 || to >= groups.length) return false;
  groups.splice(to, 0, ...groups.splice(from, 1));
  return true;
}

/** "8 × 25G SFP28, 2 × 100G QSFP28" */
export function describePortGroups(device) {
  return (device.portGroups || [])
    .map((g) => {
      const parts = [g.speed, g.connector].filter(Boolean).join(' ');
      const role = g.role && g.role !== 'data' ? ` (${g.role.toUpperCase()})` : '';
      return `${g.count} × ${parts || (g.count === 1 ? 'port' : 'ports')}${role}`;
    })
    .join(', ');
}

/**
 * Add one data port to a device and return its id. The port joins the last
 * group when that group is of the same kind, so ports added one cable at a
 * time still read as "3 × 10G RJ45" and not as three groups.
 */
export function addPort(device, { speed, connector, role = 'data' } = {}) {
  device.portGroups ??= [];
  // A power inlet joins the last power group, a network port the last group of all.
  const last = role === 'power' ? device.portGroups.findLast((g) => g.role === 'power') : device.portGroups.at(-1);
  const plain = (g) => (g.role || 'data') === role && !g.prefix && g.start == null && !g.face;
  // With nothing known about the new port, it is assumed to be like the last one.
  const same = !last || (!speed && !connector) || ((last.speed || '') === (speed || '') && (last.connector || '') === (connector || ''));
  if (last && plain(last) && same) {
    last.count += 1;
    return `${last.id}:${last.count}`;
  }
  const group = { id: newId('g'), count: 1, ...(speed && { speed }), ...(connector && { connector }), ...(role !== 'data' && { role }) };
  device.portGroups.push(group);
  return `${group.id}:1`;
}

export const PORT_ROLES = ['data', 'ipmi', 'mgmt', 'console', 'uplink', 'power'];
/** Roles one port can be given by itself; power is set for a whole group. */
export const SINGLE_PORT_ROLES = PORT_ROLES.filter((r) => r !== 'power');

/**
 * Parse shorthand such as "10x10G RJ45, 2x100G QSFP28, 1 x 1Gb RJ45 (IPMI)".
 * @returns {{groups: {count: number, speed?: string, connector?: string, role?: string}[], errors: string[]}}
 */
export function parsePortShorthand(text, config) {
  const groups = [];
  const errors = [];
  for (const raw of text.split(/[,;\n]+/)) {
    const part = raw.trim();
    if (!part) continue;
    const match = part.match(/^(\d+)\s*[x×*]\s*(.*)$/i);
    if (!match || Number(match[1]) < 1) {
      errors.push(`"${part}" should start with a quantity, like "4x10G RJ45".`);
      continue;
    }
    const group = { count: Number(match[1]) };
    let unknown = null;
    for (const token of match[2].split(/[\s()]+/).filter(Boolean)) {
      const speed = token.match(/^(\d+(?:\.\d+)?)(m|g)(?:b|be|bps|bit)?$/i);
      const connector = config.connectors.find((c) => c.toLowerCase() === token.toLowerCase());
      const role = PORT_ROLES.find((r) => r === token.toLowerCase());
      if (speed && !group.speed) group.speed = `${speed[1]}${speed[2].toUpperCase()}`;
      else if (connector && !group.connector) group.connector = connector;
      else if (role && !group.role) group.role = role;
      else unknown ??= token;
    }
    if (unknown) errors.push(`"${part}": "${unknown}" is not a known speed, connector or role.`);
    else groups.push(group);
  }
  return { groups, errors };
}
