import { mergeConfig } from '../js/config.js';
import { inventoryRows } from '../js/model/inventory.js';
import {
  addRoom, addRow, insertRow, lineName, moveRack, placeRack, rackGroups, removeRoom, removeRow, resizeRoom, roomCols, sortedRacks,
} from '../js/model/rooms.js';
import { findIssues, parseSite } from '../js/model/schema.js';
import { rackDigest } from '../js/ui/floor.js';
import { assert, equal, test } from './harness.js';

const config = mergeConfig(null).config;
const site = () =>
  parseSite({
    rooms: [{ id: 'rm', name: 'Hall', rows: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }] }],
    racks: [
      { id: 'r2', name: 'A2', row: 'A' }, { id: 'r1', name: 'A1', row: 'A' }, { id: 'r10', name: 'A10', row: 'A' },
      { id: 'b1', name: 'B1', row: 'B', order: 2 }, { id: 'b2', name: 'B2', row: 'B', order: 1 },
      { id: 'x', name: 'X' }, { id: 'gone', name: 'G', row: 'nope' },
    ],
    devices: [
      { id: 'd1', name: 'one', rack: 'r1', u: 1, height: 2, serial: 'S-1', alert: { text: 'hot', severity: 'warning' }, ports: { 'g:1': { ip: '10.0.0.5' } } },
      { id: 'd2', name: 'two', rack: 'r1', u: 5, serial: 's-1', alert: { text: 'dead', severity: 'critical' }, ports: { 'g:1': { ip: '10.0.0.5' } } },
      { id: 'd3', name: 'three', serial: 'S-3' },
    ],
  }).site;
const names = (s) => rackGroups(s).map((g) => [g.row?.name ?? null, g.racks.map((r) => r.name).join(' ')]);

test('rooms: racks group by row in order, then by name; the rest are unassigned', () => {
  const s = site();
  equal(names(s), [['A', 'A1 A2 A10'], ['B', 'B2 B1'], [null, 'G X']]);
  equal(sortedRacks(s).map((r) => r.name).join(' '), 'A1 A2 A10 B2 B1 G X');
  equal(names(parseSite({ racks: [{ id: 'a', name: 'b' }] }).site), [[null, 'b']]);
  equal(names(parseSite({}).site), [[null, '']]);
});

test('rooms: a rack can be moved to a place in a row, or out of every row', () => {
  const s = site();
  moveRack(s, 'x', 'A', 1);
  equal(names(s)[0], ['A', 'A1 X A2 A10']);
  moveRack(s, 'r10', 'A', 0);
  equal(names(s)[0], ['A', 'A10 A1 X A2']);
  moveRack(s, 'r10', 'A', 4);
  equal(names(s)[0], ['A', 'A1 X A2 A10']);
  moveRack(s, 'b1', null);
  equal([names(s)[1], names(s)[2]], [['B', 'B2'], [null, 'G B1']]);
  moveRack(s, 'r1', 'missing');
  equal(s.racks.find((r) => r.id === 'r1').row, undefined);
});

test('rooms: removing a row or room keeps its racks', () => {
  const s = site();
  removeRow(s, 'A');
  equal(names(s), [['B', 'B2 B1'], [null, 'A1 A2 A10 G X']]);
  const room = addRoom(s, 'Hall');
  equal([room.name, addRow(s, room.id, 'A').name, addRow(s, room.id, 'A').name], ['Hall 2', 'A', 'A 2']);
  removeRoom(s, 'rm');
  equal([s.rooms.length, s.racks.length, s.racks.some((r) => r.row)], [1, 7, true]);
  equal(s.racks.filter((r) => r.row && r.row !== 'nope').length, 0);
});

test('floor: a rack tile reports how full it is and its worst alert', () => {
  const s = site();
  const d = rackDigest(s, config, s.racks.find((r) => r.id === 'r1'));
  equal([d.used, d.units, d.devices, d.alerts, d.color], [3, 42, 2, 2, config.severities.critical]);
  equal(rackDigest(s, config, s.racks.find((r) => r.id === 'x')).color, null);
});

test('issues: duplicate serials and addresses, and racks in missing rows', () => {
  const messages = findIssues(site(), config).map((i) => i.message);
  assert(messages.some((m) => m.includes('Rack G refers to a row')), 'missing row');
  assert(messages.some((m) => m.startsWith('Serial number s-1 is recorded on both one and two')), 'serial');
  assert(messages.some((m) => m.startsWith('IP address 10.0.0.5')), 'ip');
  equal(messages.length, 3);
});

test('export: the device inventory lists every device once', () => {
  const rows = inventoryRows(site(), config);
  equal([rows.length, rows[0][0], rows[0].length === rows[1].length], [4, 'Name', true]);
  equal(rows.slice(1).map((r) => r[0]), ['two', 'one', 'three']);
});

test('rooms: a room is a grid of rack spaces', () => {
  const s = site();
  const groupOf = (name) => rackGroups(s).find((g) => g.row?.name === name);
  const spaces = (name) => groupOf(name).racks.map((rack) => `${rack.name}@${groupOf(name).cells.get(rack)}`).join(' ');
  equal(spaces('A'), 'A1@1 A2@2 A10@3', 'racks with no space take the first free ones in order');
  equal(roomCols(s, s.rooms[0]), 8, 'a room with no size is wide enough to work in');

  equal(placeRack(s, 'r10', 'A', 6), null);
  equal(spaces('A'), 'A1@1 A2@2 A10@6', 'the others stay where they were');
  equal(s.racks.filter((r) => r.row === 'A').map((r) => r.col).sort(), [1, 2, 6], 'and their spaces are written down');
  assert(/A1 already stands there/.test(placeRack(s, 'r2', 'A', 1)), 'a space holds one rack');
  equal(placeRack(s, 'r2', 'B', 5), null, 'a rack can go to another row');
  equal([spaces('A'), spaces('B')], ['A1@1 A10@6', 'B2@1 B1@2 A2@5']);
  equal(sortedRacks(s).map((r) => r.name).join(' '), 'A1 A10 B2 B1 A2 G X', 'the rack view follows the floor');

  assert(/space 6/.test(resizeRoom(s, 'rm', 5, 2)), 'a room cannot be narrower than its racks');
  assert(/Row B still has racks/.test(resizeRoom(s, 'rm', 8, 1)), 'a row with racks is not removed');
  equal(resizeRoom(s, 'rm', 12, 4), null);
  equal([s.rooms[0].cols, s.rooms[0].rows.map((r) => r.name).join('')], [12, 'ABCD'], 'new rows are named in sequence');
  equal(resizeRoom(s, 'rm', 12, 2), null, 'empty rows at the far end can go');
  const mid = insertRow(s, 'rm', 'A');
  equal(s.rooms[0].rows.map((r) => r.name).join(''), `A${mid.name}B`, 'a walkway can be put between two rows');

  moveRack(s, 'r10', 'B');
  equal(spaces('B'), 'B2@1 B1@2 A10@3 A2@5', 'a rack moved by row alone takes the first free space');
  placeRack(s, 'x', 'A', 20);
  equal(s.rooms[0].cols, 20, 'placing beyond the edge widens the room');
  const fresh = parseSite({}).site;
  const room = addRoom(fresh, 'Hall', { cols: 6, lines: 3 });
  equal([room.cols, room.rows.map((r) => r.name).join(''), lineName(26), lineName(27)], [6, 'ABC', 'AA', 'AB']);
});
