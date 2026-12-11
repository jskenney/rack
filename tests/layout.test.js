import { mergeConfig } from '../js/config.js';
import { addCable } from '../js/model/cables.js';
import { applyTemplate, saveAsTemplate, templateProto } from '../js/model/edit.js';
import { adoptModel, layoutDifference, mergeModelPorts, modelBlocks, modelTemplate } from '../js/model/models.js';
import { canPlaceGroup, expandPorts, freeSpot, layoutBlocks, layoutExtent, placeGroup, splitGroup } from '../js/model/ports.js';
import { assert, equal, test } from './harness.js';

const config = mergeConfig(null).config;
const sw = () => ({
  id: 'sw', name: 'sw', kind: 'switch', manufacturer: 'Acme', model: 'S-24',
  portGroups: [
    { id: 'a', count: 8, speed: '10G', connector: 'SFP+', rows: 2 },
    { id: 'b', count: 2, speed: '100G', connector: 'QSFP28' },
  ],
});
const pos = (device, face) => layoutBlocks(device, face).map((b) => [b.group.id, b.x, b.y, b.w, b.h]);

test('blocks follow one another until placed, and placing one pins the rest', () => {
  const d = sw();
  equal(pos(d), [['a', 0, 0, 4, 2], ['b', 5, 0, 2, 1]]);
  assert(!canPlaceGroup(d, 'b', 3, 1)); // on top of block a
  assert(!placeGroup(d, 'b', 3, 1));
  assert(placeGroup(d, 'b', 8, 1));
  equal(pos(d), [['a', 0, 0, 4, 2], ['b', 8, 1, 2, 1]]);
  equal([d.portGroups[0].x, d.portGroups[0].y], [0, 0]);
  equal(layoutExtent(layoutBlocks(d)), { cols: 10, rows: 2 });
  equal(freeSpot(d, { count: 2, connector: 'RJ45' }), { x: 5, y: 0 });
});

test('front and rear are separate grids; a block with no side is on both', () => {
  const d = sw();
  d.portGroups[1].face = 'rear';
  d.portGroups.push({ id: 'c', count: 1, speed: '1G', connector: 'RJ45', face: 'rear' });
  equal(pos(d, 'front'), [['a', 0, 0, 4, 2]]);
  equal(pos(d, 'rear').map((b) => b[0]), ['a', 'b', 'c']);
  d.portGroups[0].face = 'front';
  assert(placeGroup(d, 'c', 0, 0) === false); // b is drawn there on the rear
  assert(placeGroup(d, 'c', 3, 0));
});

test('splitting a block keeps cables, details and port names', () => {
  const site = { racks: [], rooms: [], templates: [], cables: [], devices: [sw(), { id: 'srv', name: 'srv' }] };
  const d = site.devices[0];
  d.ports = { 'a:6': { ip: '10.0.0.6' }, 'a:2': { name: 'up' } };
  addCable(site, { device: 'sw', port: 'a:7' }, { device: 'srv' });
  const before = expandPorts(d).map((p) => p.name);
  const rest = splitGroup(site, d, 'a', 4);
  equal([d.portGroups[0].count, rest.count, d.portGroups[1].id], [4, 4, rest.id]);
  equal(expandPorts(d).map((p) => p.name), before);
  equal(d.ports, { 'a:2': { name: 'up' }, [`${rest.id}:2`]: { ip: '10.0.0.6' } });
  equal(site.cables[0].a.port, `${rest.id}:3`);
  equal(splitGroup(site, d, 'a', 4), null);
  assert(layoutBlocks(d).every((b, i, all) => all.every((o) => o === b || o.x >= b.x + b.w || b.x >= o.x + o.w || o.y >= b.y + b.h || b.y >= o.y + o.h)));
});

test('a template is the default layout for its make and model', () => {
  const site = { racks: [], rooms: [], templates: [], cables: [], devices: [sw()] };
  const t = saveAsTemplate(site, 'sw');
  equal(modelTemplate(site, { model: 's-24 ' })?.id, t.id);
  equal(modelTemplate(site, { manufacturer: 'acme', model: 'S-24' })?.id, t.id);
  equal(modelTemplate(site, { manufacturer: 'Other', model: 'S-24' }), null);
  equal(modelTemplate(site, { model: '' }), null);
  const fresh = { id: 'n', name: 'new', model: 'S-24' };
  site.devices.push(fresh);
  equal(adoptModel(site, fresh, t).added, 2);
  equal([fresh.template, fresh.portGroups.map((g) => g.id)], [t.id, ['a', 'b']]);
});

test('applying a model again keeps a device\'s own blocks and what is cabled', () => {
  const site = { racks: [], rooms: [], templates: [], cables: [], devices: [sw(), { id: 'srv', name: 'srv' }] };
  const t = saveAsTemplate(site, 'sw');
  const d = site.devices[0];
  d.portGroups.push({ id: 'card', count: 2, speed: '25G', connector: 'SFP28', label: 'PCIe slot 2', x: 0, y: 3 });
  d.ports = { 'card:1': { ip: '10.0.0.9' }, 'a:8': { xcvr: 'RJ45' } };
  addCable(site, { device: 'sw', port: 'a:8' }, { device: 'srv' });
  equal([...modelBlocks(site, d)], [['a', true], ['b', true], ['card', false]]);
  equal(layoutDifference(site, d), { added: 1, changed: 0, missing: 0 });

  // The model changes: block a shrinks and moves, block b grows, a new block arrives.
  t.portGroups[0] = { ...t.portGroups[0], count: 4, x: 0, y: 3 };
  t.portGroups[1].count = 4;
  t.portGroups.push({ id: 'm', count: 1, speed: '1G', connector: 'RJ45', role: 'management' });
  const result = applyTemplate(site, config, t.id);
  equal(result.updated, 1);
  equal(result.portsKept.length, 1); // port a:8 has a cable, so a keeps its 8 ports
  equal(d.portGroups.map((g) => [g.id, g.count]), [['a', 8], ['b', 4], ['m', 1], ['card', 2]]);
  equal(d.ports['card:1'], { ip: '10.0.0.9' });
  equal(site.cables[0].a.port, 'a:8');
  const card = d.portGroups.find((g) => g.id === 'card');
  equal([card.label, card.x], ['PCIe slot 2', undefined]); // gave way to block a, which now sits there
  equal(mergeModelPorts(site, d, t).updated, 0);
});

test('a device made from a template shares its block ids', () => {
  const site = { racks: [], rooms: [], templates: [], cables: [], devices: [sw()] };
  const t = saveAsTemplate(site, 'sw');
  equal(templateProto(t).portGroups.map((g) => g.id), ['a', 'b']);
});
