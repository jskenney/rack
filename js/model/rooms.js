// Rooms, rows and the order of racks within them (DESIGN.md 4.2, 5.7).
// A rack with no row (or a row that no longer exists) is "unassigned".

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
  const groups = rows.map(({ room, row }) => ({
    room, row, racks: site.racks.filter((r) => r.row === row.id).sort(inOrder),
  }));
  const loose = site.racks.filter((r) => !known.has(r.row)).sort(inOrder);
  if (loose.length || !groups.length) groups.push({ room: null, row: null, racks: loose });
  return groups;
}

export const sortedRacks = (site) => rackGroups(site).flatMap((g) => g.racks);

const unique = (name, taken) => {
  if (!taken.includes(name)) return name;
  let n = 2;
  while (taken.includes(`${name} ${n}`)) n++;
  return `${name} ${n}`;
};

export function addRoom(site, name = 'Room') {
  site.rooms ??= [];
  const room = { id: newId('rm'), name: unique(name, site.rooms.map((r) => r.name)), rows: [] };
  site.rooms.push(room);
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
  if (target) rack.row = target;
  else delete rack.row;
  others.forEach((r, i) => { r.order = i + 1; });
}
