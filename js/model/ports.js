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

export const MAX_ROWS = 64;
export const groupRows = (group) => (Number.isInteger(group.rows) && group.rows > 1 ? Math.min(group.rows, MAX_ROWS) : 1);

const countOf = (group) => (Number.isInteger(group.count) && group.count > 0 ? group.count : 0);

/** The rows of the squarest block `count` ports make: 8 → 2 (2 × 4), 9 → 3, 24 → 4. */
export function squareRows(count) {
  let best = 1;
  for (let r = 1; r * r <= count; r++) if (count % r === 0) best = r;
  return best === 1 && count > 3 ? Math.floor(Math.sqrt(count)) : best;
}

/**
 * How a block's ports are arranged: 'row' (a horizontal line), 'column' (a
 * vertical line), 'square' (the squarest block), or its number of rows as text.
 */
export function arrangementOf(group) {
  const count = countOf(group);
  const rows = Math.min(groupRows(group), Math.max(count, 1));
  if (rows <= 1) return 'row';
  if (rows >= count) return 'column';
  return rows === squareRows(count) ? 'square' : String(rows);
}

/** The arrangements offered for a block, as [value, label]; the one it has is always among them. */
export function arrangementChoices(group) {
  const count = countOf(group);
  const square = squareRows(count);
  const out = [['row', 'Horizontal line']];
  if (count > 1) out.push(['column', 'Vertical line']);
  if (square > 1 && square < count) out.push(['square', `Square block (${square} × ${Math.ceil(count / square)})`]);
  for (const n of [2, 3, 4]) if (n < count && n !== square) out.push([String(n), `${n} rows`]);
  const now = arrangementOf(group);
  if (!out.some(([value]) => value === now)) out.push([now, `${now} rows`]);
  return out;
}

export function setArrangement(group, value) {
  const count = countOf(group);
  const rows = value === 'row' ? 1 : value === 'column' ? count : value === 'square' ? squareRows(count) : Number(value);
  if (Number.isInteger(rows) && rows > 1) group.rows = Math.min(rows, MAX_ROWS);
  else delete group.rows;
}

/** Change how many ports a block has; a vertical line or a square block stays one. */
export function setGroupCount(group, count) {
  const was = arrangementOf(group);
  group.count = count;
  if (was === 'column' || was === 'square') setArrangement(group, was);
}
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

// ---- designed layouts (DESIGN.md 4.5.2) --------------------------------------
//
// A group may also be placed: `x` and `y` are the column and row of its top
// left port on the faceplate, counted in ports from the top left corner. A
// group that is not placed follows the placed ones, left to right, as before.
// `label` names the block ("PCIe slot 2").

const isCell = (n) => Number.isInteger(n) && n >= 0;
export const isPlaced = (group) => isCell(group.x) && isCell(group.y);
/** Whether a group shows on a side of the device ('front' or 'rear'); one with no side shows on both. */
export const onFace = (group, face) => !face || !group.face || group.face === face;

/**
 * A device's port blocks with where each sits on one side of the device.
 * @returns {{group: object, grid: (object|null)[][], x: number, y: number, w: number, h: number}[]}
 */
export function layoutBlocks(device, face) {
  const blocks = portBlocks(device, face).map((b) => ({ ...b, w: b.grid[0]?.length ?? 0, h: b.grid.length }));
  let next = blocks.filter((b) => isPlaced(b.group)).reduce((n, b) => Math.max(n, b.group.x + b.w + 1), 0);
  for (const block of blocks) {
    if (isPlaced(block.group)) {
      block.x = block.group.x;
      block.y = block.group.y;
    } else {
      block.x = next;
      block.y = 0;
      next += block.w + 1;
    }
  }
  return blocks;
}

/** How many columns and rows a side's blocks take up. */
export function layoutExtent(blocks) {
  return { cols: blocks.reduce((n, b) => Math.max(n, b.x + b.w), 0), rows: blocks.reduce((n, b) => Math.max(n, b.y + b.h), 0) };
}

const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** The sides a group shows on. */
const facesOf = (group) => (group.face === 'front' || group.face === 'rear' ? [group.face] : ['front', 'rear']);

/** Whether a group could sit at (x, y) without covering another block on any side it shows on. */
export function canPlaceGroup(device, groupId, x, y) {
  const group = (device.portGroups || []).find((g) => g.id === groupId);
  if (!group || !isCell(x) || !isCell(y)) return false;
  return facesOf(group).every((face) => {
    const blocks = layoutBlocks(device, face);
    const mine = blocks.find((b) => b.group.id === groupId);
    return !blocks.some((b) => b.group.id !== groupId && overlap({ ...mine, x, y }, b));
  });
}

/**
 * Put a group at (x, y). The first time a block is placed, the others are
 * pinned where they are drawn, so nothing else shifts. Returns false,
 * changing nothing, if it would cover another block.
 */
export function placeGroup(device, groupId, x, y) {
  if (!canPlaceGroup(device, groupId, x, y)) return false;
  pinLayout(device);
  const group = device.portGroups.find((g) => g.id === groupId);
  group.x = x;
  group.y = y;
  return true;
}

/** Record every block's current position, so that later changes move only what is moved. */
export function pinLayout(device) {
  for (const face of ['front', 'rear']) {
    for (const block of layoutBlocks(device, face)) {
      if (isPlaced(block.group)) continue;
      block.group.x = block.x;
      block.group.y = block.y;
    }
  }
}

/** Where a block of this size first fits, a cell clear of its neighbours, on the sides the group shows on: along the top row, then lower rows. */
export function freeSpot(device, group, { maxCols = 60, maxRows = 8 } = {}) {
  const probe = { ...group, id: group.id ?? '\u0000new' };
  const trial = { ...device, portGroups: [...(device.portGroups || []).filter((g) => g.id !== probe.id), probe] };
  for (let y = 0; y < maxRows; y++) {
    for (let x = 0; x < maxCols; x++) {
      if (canPlaceGroup(trial, probe.id, x, y) && (x === 0 || canPlaceGroup(trial, probe.id, x - 1, y)) && canPlaceGroup(trial, probe.id, x + 1, y)) return { x, y };
    }
  }
  return null;
}

/** Forget every position: blocks go back to following one another left to right. */
export function clearLayout(device) {
  for (const group of device.portGroups || []) {
    delete group.x;
    delete group.y;
  }
}

/**
 * Split a block in two after its port `at` (1-based): the second block takes
 * the rest, right beside the first. Cables, addresses and other per-port
 * details follow their ports. `site` may be null for a template.
 * @returns {object|null} the new group
 */
export function splitGroup(site, device, groupId, at) {
  const groups = device.portGroups || [];
  const index = groups.findIndex((g) => g.id === groupId);
  const group = groups[index];
  if (!group || !Number.isInteger(at) || at < 1 || at >= group.count) return null;
  pinLayout(device);
  const rest = { ...structuredClone(group), id: newId('g'), count: group.count - at };
  delete rest.label;
  // Default names carry on from the first block; a prefixed or explicitly numbered block needs its start moved.
  if (Number.isInteger(group.start) || group.prefix) rest.start = (Number.isInteger(group.start) ? group.start : 1) + at;
  const moved = (portId) => {
    const [g, n] = String(portId).split(':');
    return g === groupId && Number(n) > at ? `${rest.id}:${Number(n) - at}` : portId;
  };
  group.count = at;
  groups.splice(index + 1, 0, rest);
  for (const [id, value] of Object.entries(device.ports || {})) {
    const to = moved(id);
    if (to === id) continue;
    device.ports[to] = value;
    delete device.ports[id];
  }
  for (const cable of site?.cables || []) {
    for (const end of [cable.a, cable.b]) if (end?.device === device.id && end.port) end.port = moved(end.port);
  }
  // Beside the first block if there is room, else the first free place.
  const first = layoutBlocks(device, facesOf(group)[0]).find((b) => b.group.id === groupId);
  delete rest.x;
  delete rest.y;
  const beside = { x: first.x + first.w + 1, y: first.y };
  const spot = canPlaceGroup(device, rest.id, beside.x, beside.y) ? beside : freeSpot(device, rest);
  if (spot) Object.assign(rest, spot);
  return rest;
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
