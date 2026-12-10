import { mergeConfig } from '../js/config.js';
import {
  addNode, bayCount, carrierOf, freeBays, hostOf, isChassis, isLoose, locationText, nodesOf,
  removeFromChassis, setBay, setBays,
} from '../js/model/chassis.js';
import { duplicateDevice, placeDevice, removeDevice } from '../js/model/edit.js';
import { inventoryRows } from '../js/model/inventory.js';
import { findIssues, parseSite } from '../js/model/schema.js';
import { assert, equal, test } from './harness.js';

const config = mergeConfig(null).config;
const site = () =>
  parseSite({
    racks: [{ id: 'r', name: 'A1' }],
    devices: [
      { id: 'c', name: 'box', kind: 'chassis', rack: 'r', u: 5, height: 3, bays: { rows: 2, cols: 4 } },
      { id: 'n1', name: 'node-1', chassis: 'c', bay: 1 },
      { id: 'n3', name: 'node-3', chassis: 'c', bay: 3, alert: { text: 'x', severity: 'critical' } },
      { id: 'loose', name: 'spare' },
      { id: 'srv', name: 'srv', rack: 'r', u: 1 },
    ],
  }).site;
const dev = (s, id) => s.devices.find((d) => d.id === id);

test('chassis: nodes are devices that sit in a bay', () => {
  const s = site();
  equal([isChassis(dev(s, 'c')), bayCount(dev(s, 'c')), isChassis(dev(s, 'srv'))], [true, 8, false]);
  equal([hostOf(s, dev(s, 'n1')).id, carrierOf(s, dev(s, 'n1')).id, carrierOf(s, dev(s, 'loose'))], ['c', 'c', null]);
  equal(nodesOf(s, 'c').map((n) => n.name), ['node-1', 'node-3']);
  equal([isLoose(s, dev(s, 'n1')), isLoose(s, dev(s, 'loose')), isLoose(s, dev(s, 'c'))], [false, true, false]);
  equal([locationText(s, dev(s, 'n3')), locationText(s, dev(s, 'c')), locationText(s, dev(s, 'loose'))], ['Rack A1 · U5–7 · bay 3', 'Rack A1 · U5–7', 'Unracked']);
  equal(freeBays(s, dev(s, 'c')), [2, 4, 5, 6, 7, 8]);
  equal(findIssues(s, config), []);
});

test('chassis: adding, moving and removing nodes', () => {
  const s = site();
  const made = addNode(s, 'c');
  equal([made.name, made.bay, made.chassis, made.kind], ['box-2', 2, 'c', 'server']);
  equal(addNode(s, 'c', 1), null);
  equal(setBay(s, 'loose', 'c', 1), 'Bay 1 of box is not free.');
  equal([setBay(s, 'loose', 'c', 8), dev(s, 'loose').bay], [null, 8]);
  equal([setBay(s, 'srv', 'c', 4), dev(s, 'srv').rack, dev(s, 'srv').u], [null, undefined, undefined]);
  equal(setBay(s, 'c', 'c', 5), 'A chassis cannot go inside a chassis.');
  equal(setBay(s, 'n1', 'n1', 5), 'That chassis no longer exists.');
  removeFromChassis(s, 'n1');
  equal([dev(s, 'n1').chassis, isLoose(s, dev(s, 'n1'))], [undefined, true]);
  assert(placeDevice(s, config, 'n3', 'r', 20), 'a node can be racked on its own');
  equal([dev(s, 'n3').chassis, dev(s, 'n3').bay], [undefined, undefined]);
});

test('chassis: bays cannot be removed from under a node, and deleting keeps the nodes', () => {
  const s = site();
  equal(setBays(s, 'c', 1, 2), 'node-3 would have no bay; move or remove it first.');
  equal([setBays(s, 'c', 1, 4), bayCount(dev(s, 'c'))], [null, 4]);
  equal(duplicateDevice(s, 'n1').chassis, undefined);
  removeDevice(s, 'c');
  equal(s.devices.filter((d) => d.chassis).length, 0);
  equal(s.devices.map((d) => d.name).sort(), ['node-1', 'node-1 copy', 'node-3', 'spare', 'srv']);
  equal([setBays(s, 'srv', 0, 0), isChassis(dev(s, 'srv'))], [null, false]);
});

test('chassis: problems are reported', () => {
  const s = site();
  s.devices.push({ id: 'x', name: 'x', chassis: 'gone', bay: 1 }, { id: 'y', name: 'y', chassis: 'c', bay: 9 }, { id: 'z', name: 'z', chassis: 'c', bay: 1 });
  const messages = findIssues(s, config).map((i) => i.message);
  equal(messages.length, 3);
  assert(messages[0].includes('chassis that does not exist') && messages[1].includes('bays 1 to 8') && messages[2].includes('both in bay 1'));
});

test('chassis: nodes are listed in the inventory with their chassis and bay', () => {
  const rows = inventoryRows(site(), config);
  const at = (name) => rows.find((r) => r[0] === name);
  const col = (label) => rows[0].indexOf(label);
  equal([at('node-3')[col('Rack')], at('node-3')[col('U')], at('node-3')[col('Chassis')], at('node-3')[col('Bay')]], ['A1', 5, 'box', 3]);
  equal(rows.slice(1).map((r) => r[0]), ['box', 'node-1', 'node-3', 'srv', 'spare']);
});
