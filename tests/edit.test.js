import { mergeConfig } from '../js/config.js';
import {
  addDevice, addRack, duplicateDevice, firstFit, highestUsedUnit, placeDevice, removeDevice,
  mountZeroU, removeRack, unrackDevice,
} from '../js/model/edit.js';
import { isZeroU } from '../js/model/placement.js';
import { findIssues, parseSite } from '../js/model/schema.js';
import { createStore } from '../js/store.js';
import { assert, equal, test } from './harness.js';

const config = mergeConfig(null).config;
const site = () =>
  parseSite({
    racks: [{ id: 'r1', name: 'A1', height: 10 }, { id: 'r2', name: 'A2', height: 10 }],
    devices: [
      { id: 'a', name: 'a', rack: 'r1', u: 9, height: 2, serial: 'S1', ports: { 'g1:1': { ip: '10.0.0.1' } } },
      { id: 'b', name: 'b', rack: 'r1', u: 5 },
      { id: 'c', name: 'c' },
    ],
    cables: [{ id: 'k', a: { device: 'a' }, b: { device: 'b' }, label: 'K1' }],
  }).site;

test('edit: a new rack gets a unique name and the default height', () => {
  const s = site();
  s.racks.push({ id: 'x', name: 'Rack 3' });
  const rack = addRack(s, config);
  equal(rack.name, 'Rack 4');
  equal(rack.height, 42);
});

test('edit: placing checks fit and moves between racks', () => {
  const s = site();
  assert(!placeDevice(s, config, 'b', 'r1', 9), 'occupied');
  equal(s.devices[1].u, 5, 'a rejected move changes nothing');
  assert(placeDevice(s, config, 'b', 'r2', 9));
  equal([s.devices[1].rack, s.devices[1].u], ['r2', 9]);
  assert(placeDevice(s, config, 'c', 'r1', 1), 'unracked device can be placed');
  assert(placeDevice(s, config, 'a', 'r1', 8), 'a device may overlap its own old position');
});

test('edit: placing with a height resizes, and 1U drops the property', () => {
  const s = site();
  assert(placeDevice(s, config, 'b', 'r1', 5, 3));
  equal(s.devices[1].height, 3);
  assert(!placeDevice(s, config, 'b', 'r1', 5, 5), 'would run into the device above');
  assert(placeDevice(s, config, 'b', 'r1', 5, 1));
  equal('height' in s.devices[1], false);
});

test('edit: first fit searches from the top of the rack', () => {
  const s = site();
  equal(firstFit(s, config, s.racks[0], { height: 1 }), 8);
  equal(firstFit(s, config, s.racks[0], { height: 4 }), 1);
  equal(firstFit(s, config, s.racks[1], { height: 2 }), 9);
  equal(firstFit(s, config, s.racks[1], { height: 11 }), null);
  equal(firstFit(s, { ...config, uNumbering: 'top-down' }, s.racks[1], { height: 2 }), 1);
});

test('edit: unracking keeps the device; removing a rack unracks its devices', () => {
  const s = site();
  unrackDevice(s, 'b');
  equal(['rack' in s.devices[1], 'u' in s.devices[1]], [false, false]);
  equal(highestUsedUnit(s, 'r1'), 10);
  removeRack(s, 'r1');
  equal(s.racks.map((r) => r.id), ['r2']);
  equal(s.devices.length, 3);
  equal('rack' in s.devices[0], false);
});

test('edit: removing a device removes its cables', () => {
  const s = site();
  removeDevice(s, 'a');
  equal(s.devices.map((d) => d.id), ['b', 'c']);
  equal(s.cables, []);
});

test('edit: a duplicate is unracked and carries no serials or addresses', () => {
  const s = site();
  const copy = duplicateDevice(s, 'a');
  equal(copy.name, 'a copy');
  equal(copy.height, 2);
  assert(copy.id !== 'a');
  equal(['serial' in copy, 'ports' in copy, 'rack' in copy], [false, false, false]);
  equal(s.devices[0].serial, 'S1', 'the original is untouched');
});

test('edit: a device added from a palette entry does not share state with it', () => {
  const s = site();
  const proto = { name: 'Panel', portGroups: [{ id: 'g1', count: 24 }] };
  addDevice(s, proto).portGroups[0].count = 48;
  equal(proto.portGroups[0].count, 24);
});

test('store: changes are undoable, rejected changes leave no trace', () => {
  let saves = 0;
  const store = createStore(config, { persist: () => saves++ });
  store.setSite(site(), 'test');
  equal([store.state.dirty, store.state.canUndo], [false, false]);

  store.change((s) => placeDevice(s, config, 'b', 'r2', 3));
  equal([store.state.site.devices[1].rack, store.state.dirty, store.state.canUndo], ['r2', true, true]);

  const rejected = store.change((s) => {
    s.devices[1].name = 'half-applied';
    return false;
  });
  equal([rejected, store.state.site.devices[1].name], [false, 'b']);

  store.undo();
  equal([store.state.site.devices[1].rack, store.state.canRedo], ['r1', true]);
  store.redo();
  equal(store.state.site.devices[1].rack, 'r2');

  store.select({ type: 'device', id: 'c' });
  store.change((s) => removeDevice(s, 'c'));
  equal(store.state.selected, null, 'selection is dropped when its device goes');
  store.markSaved();
  equal(store.state.dirty, false);
  assert(saves >= 5);
});

test('zero-U: a device on the side of a rack takes no units and leaves cleanly', () => {
  const s = { racks: [{ id: 'r', name: 'R' }], devices: [{ id: 'p', name: 'PDU', kind: 'pdu' }, { id: 'x', name: 'x', rack: 'r', u: 42 }], cables: [], rooms: [], templates: [] };
  equal(mountZeroU(s, 'p', 'r', 'left'), true);
  equal([isZeroU(s.devices[0]), s.devices[0].u, findIssues(s, config).length], [true, undefined, 0]);
  equal(placeDevice(s, config, 'p', 'r', 10), true);
  equal([s.devices[0].mount, s.devices[0].u], [undefined, 10]);
  mountZeroU(s, 'p', 'r');
  unrackDevice(s, 'p');
  equal([s.devices[0].rack, s.devices[0].mount], [undefined, undefined]);
});
