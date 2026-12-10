// Rooms, rows and the order of racks within them (DESIGN.md 4.2, 5.7).
// A rack with no row (or a row that no longer exists) is "unassigned".
//
// A room is a grid of rack spaces: `cols` spaces across, and one line per
// entry in `rows`. A rack stands in a space of its row (`col`, 1-based); a
// space with no rack is floor to walk on, and so is a row with no racks.
// A rack with no `col` yet takes the first free space of its row.

import { newId } from './ids.js';

const byName = (a, b) =>
  String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: 'base' });

/** Every row with its room, in display order. */
export function rowList(site) {
  return (site.rooms || []).flatMap((room) => (room.rows || []).map((row) => ({ room, row })));
}

export const rowName = (entry) => `${entry.room.name} / ${entry.row.name}`;

/**
 * Racks grouped for display: one group per row in room order, then the
 * unassigned racks. Within a group racks follow `order`, then their names.
 * Empty rows are included so they can be seen and dropped into.
 * @returns {{room: object|null, row: object|null, racks: object[]}[]}
 */
export function rackGroups(site) {
  const rows = rowList(site);
  const known = new Set(rows.map((e) => e.row.id));
  const inOrder = (a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || byName(a, b);
  const groups = rows.map(({ room, row }) => {
    const cells = spacesOf(site.racks.filter((r) => r.row === row.id).sort(inOrder));
    const racks = [...cells.keys()].sort((a, b) => cells.get(a) - cells.get(b));
    return { room, row, racks, cells };
  });
  const loose = site.racks.filter((r) => !known.has(r.row)).sort(inOrder);
  if (loose.length || !groups.length) groups.push({ room: null, row: null, racks: loose, cells: new Map() });
  return groups;
}

/**
 * The space each rack of one row stands in: its own `col` where that is a
 * whole number no other rack has claimed, else the first free space.
 * @param {object[]} racks the row's racks, in their fallback order
 * @returns {Map<object, number>} rack -> space (1-based)
 */
function spacesOf(racks) {
  const taken = new Set();
  const cells = new Map();
  const waiting = [];
  for (const rack of racks) {
    if (Number.isInteger(rack.col) && rack.col > 0 && !taken.has(rack.col)) {
      taken.add(rack.col);
      cells.set(rack, rack.col);
    } else waiting.push(rack);
  }
  let next = 1;
  for (const rack of waiting) {
    while (taken.has(next)) next++;
    taken.add(next);
    cells.set(rack, next);
  }
  return cells;
}

export const DEFAULT_ROOM = { cols: 10, lines: 4 };

/**
 * How many rack spaces across a room is: what it records, or enough for what stands in it.
 * @param {object[]} [groups] rackGroups(site), when the caller already has it
 */
export function roomCols(site, room, groups = rackGroups(site)) {
  const used = Math.max(0, ...groups.filter((g) => g.room?.id === room.id).flatMap((g) => [...g.cells.values()]));
  const own = Number.isInteger(room.cols) && room.cols > 0 ? room.cols : Math.max(8, used + 2);
  return Math.max(own, used);
}

/** "A", "B", … "Z", "AA", … for naming the lines of a room. */
export function lineName(index) {
  let n = index;
  let out = '';
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

/**
 * Stand a rack in a space of a row. Every rack of the rows involved has its
 * space written down first, so nothing else shifts.
 * @returns {string|null} why not, or null on success
 */
export function placeRack(site, rackId, rowId, col) {
  const rack = site.racks.find((r) => r.id === rackId);
  if (!rack) return 'That rack no longer exists.';
  if (!(Number.isInteger(col) && col > 0)) return 'That is not a space in the room.';
  const groups = rackGroups(site);
  const target = groups.find((g) => g.row?.id === rowId);
  if (!target) return 'That row no longer exists.';
  const holder = [...target.cells.entries()].find(([other, at]) => at === col && other !== rack);
  if (holder) return `Rack ${holder[0].name} already stands there.`;
  for (const group of groups) {
    if (group !== target && !group.cells.has(rack)) continue;
    for (const [other, at] of group.cells) other.col = at;
  }
  rack.row = rowId;
  rack.col = col;
  if (Number.isInteger(target.room.cols) && target.room.cols < col) target.room.cols = col;
  return null;
}

/**
 * Change a room to `cols` spaces across and `lines` rows deep. Rows are
 * added to or taken from the far end; a row with racks is never removed.
 * @returns {string|null} why not, or null on success
 */
export function resizeRoom(site, roomId, cols, lines) {
  const room = (site.rooms || []).find((r) => r.id === roomId);
  if (!room) return 'That room no longer exists.';
  if (![cols, lines].every((n) => Number.isInteger(n) && n > 0 && n <= 200)) return 'A room is from 1 to 200 spaces each way.';
  const mine = rackGroups(site).filter((g) => g.room === room);
  const used = Math.max(0, ...mine.flatMap((g) => [...g.cells.values()]));
  if (cols < used) return `${room.name} has a rack in space ${used}; move it before making the room narrower.`;
  const going = mine.slice(lines).filter((g) => g.racks.length);
  if (going.length) return `Row ${going[0].row.name} still has racks; move them before removing it.`;
  room.cols = cols;
  room.rows = (room.rows || []).slice(0, lines);
  const names = new Set(room.rows.map((r) => r.name));
  for (let i = 0; room.rows.length < lines; i++) {
    if (names.has(lineName(i))) continue;
    room.rows.push({ id: newId('rw'), name: lineName(i) });
  }
  return null;
}

/** Add an empty row to a room, straight after the row given. */
export function insertRow(site, roomId, afterRowId) {
  const room = (site.rooms || []).find((r) => r.id === roomId);
  if (!room) return null;
  room.rows ??= [];
  const names = new Set(room.rows.map((r) => r.name));
  let i = 0;
  while (names.has(lineName(i))) i++;
  const row = { id: newId('rw'), name: lineName(i) };
  const at = room.rows.findIndex((r) => r.id === afterRowId);
  room.rows.splice(at < 0 ? room.rows.length : at + 1, 0, row);
  return row;
}

export const sortedRacks = (site) => rackGroups(site).flatMap((g) => g.racks);

const unique = (name, taken) => {
  if (!taken.includes(name)) return name;
  let n = 2;
  while (taken.includes(`${name} ${n}`)) n++;
  return `${name} ${n}`;
};

export function addRoom(site, name = 'Room', size = null) {
  site.rooms ??= [];
  const room = { id: newId('rm'), name: unique(name, site.rooms.map((r) => r.name)), rows: [] };
  site.rooms.push(room);
  if (size) resizeRoom(site, room.id, size.cols, size.lines);
  return room;
}

export function addRow(site, roomId, name = 'Row') {
  const room = (site.rooms || []).find((r) => r.id === roomId);
  if (!room) return null;
  room.rows ??= [];
  const row = { id: newId('rw'), name: unique(name, room.rows.map((r) => r.name)) };
  room.rows.push(row);
  return row;
}

const unassign = (site, rowIds) => {
  for (const rack of site.racks) {
    if (rowIds.includes(rack.row)) {
      delete rack.row;
      delete rack.order;
      delete rack.col;
    }
  }
};

/** Remove a room; its racks are kept and become unassigned. */
export function removeRoom(site, roomId) {
  const room = (site.rooms || []).find((r) => r.id === roomId);
  if (!room) return;
  unassign(site, (room.rows || []).map((r) => r.id));
  site.rooms = site.rooms.filter((r) => r.id !== roomId);
}

/** Remove a row; its racks are kept and become unassigned. */
export function removeRow(site, rowId) {
  unassign(site, [rowId]);
  for (const room of site.rooms || []) room.rows = (room.rows || []).filter((r) => r.id !== rowId);
}

/**
 * Put a rack into a row (null: unassigned) at `index` among that row's racks,
 * or at the end. Every rack in the row is renumbered so the order is explicit.
 */
export function moveRack(site, rackId, rowId, index = Infinity) {
  const rack = site.racks.find((r) => r.id === rackId);
  if (!rack) return;
  const target = rowId && rowList(site).some((e) => e.row.id === rowId) ? rowId : null;
  const group = rackGroups(site).find((g) => (g.row?.id ?? null) === target);
  const others = (group ? group.racks : []).filter((r) => r.id !== rackId);
  const before = (group ? group.racks : []).slice(0, index).filter((r) => r.id !== rackId).length;
  others.splice(Math.min(before, others.length), 0, rack);
  // In a different row the rack takes the first free space; where spaces
  // have been set by hand they, not this order, decide where racks stand.
  if ((rack.row ?? null) !== target) delete rack.col;
  if (target) rack.row = target;
  else delete rack.row;
  others.forEach((r, i) => { r.order = i + 1; });
}
