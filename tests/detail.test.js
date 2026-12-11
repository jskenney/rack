import { mergeConfig } from '../js/config.js';
import {
  addDevice, applyTemplate, portGroupBlockers, removeTemplate, saveAsTemplate, templateProto,
} from '../js/model/edit.js';
import { groupGrid, moveGroup, portBlocks, parsePortShorthand } from '../js/model/ports.js';
import { parseSite } from '../js/model/schema.js';
import { searchDevices } from '../js/model/search.js';
import { assert, equal, test } from './harness.js';

const config = mergeConfig(null).config;
const site = () =>
  parseSite({
    racks: [{ id: 'r1', name: 'A1', height: 10 }],
    devices: [
      {
        id: 'a', name: 'web-01', rack: 'r1', u: 5, kind: 'server', role: 'Web', status: 'failed',
        manufacturer: 'Dell', model: 'R650', serial: 'SN123', tags: ['prod'],
        cpus: [{ model: 'Xeon Gold 6338', count: 2, cores: 32 }],
        storage: [{ type: 'ssd', serial: 'DRV9' }],
        portGroups: [{ id: 'g1', count: 4, speed: '10G', connector: 'RJ45' }],
        ports: { 'g1:4': { ip: '10.1.8.29' } },
      },
      { id: 'b', name: 'sw-01', rack: 'r1', u: 6, kind: 'switch' },
    ],
    cables: [{ id: 'k', a: { device: 'a', port: 'g1:2' }, b: { device: 'b' }, label: 'A-17' }],
  }).site;

test('ports: shorthand parses quantities, speeds, connectors and roles', () => {
  const { groups, errors } = parsePortShorthand('10x10G RJ45, 10 x 25Gb sfp28; 2×100G QSFP28\n1 x 1Gb RJ45 (IPMI), 4x', config);
  equal(errors, []);
  equal(groups, [
    { count: 10, speed: '10G', connector: 'RJ45' },
    { count: 10, speed: '25G', connector: 'SFP28' },
    { count: 2, speed: '100G', connector: 'QSFP28' },
    { count: 1, speed: '1G', connector: 'RJ45', role: 'ipmi' },
    { count: 4 },
  ]);
});

test('ports: shorthand reports what it cannot read', () => {
  const { groups, errors } = parsePortShorthand('ten ports, 4x10G RJ99, 2x1G RJ45', config);
  equal(groups, [{ count: 2, speed: '1G', connector: 'RJ45' }]);
  equal(errors.length, 2);
});

test('ports: a group cannot shrink past a cabled or documented port', () => {
  const s = site();
  equal(portGroupBlockers(s, s.devices[0], 'g1', 4), []);
  equal(portGroupBlockers(s, s.devices[0], 'g1', 3), ['port 4 has details recorded']);
  equal(portGroupBlockers(s, s.devices[0], 'g1', 0).length, 2);
});

test('templates: saved from a device without its identity, and linked', () => {
  const s = site();
  const t = saveAsTemplate(s, 'a');
  equal(t.name, 'Dell R650');
  equal(s.devices[0].template, t.id);
  for (const key of ['serial', 'rack', 'u', 'status', 'ports', 'tags', 'role']) assert(!(key in t), key);
  equal(t.storage, [{ type: 'ssd' }]);
  equal(s.devices[0].storage[0].serial, 'DRV9', 'the device keeps its serials');

  const made = addDevice(s, templateProto(t));
  equal([made.name, made.template, made.model, 'rack' in made], ['Dell R650', t.id, 'R650', false]);
  made.cpus[0].count = 4;
  equal(t.cpus[0].count, 2, 'devices do not share state with their template');
});

test('templates: applying pushes fields but keeps identity; height only where it fits', () => {
  const s = site();
  const t = saveAsTemplate(s, 'a');
  t.cpus = [{ model: 'EPYC 9354', count: 1, cores: 32 }];
  t.height = 2;
  const result = applyTemplate(s, config, t.id);
  equal(result, { updated: 1, heightSkipped: ['web-01'], portsKept: [] });
  equal(s.devices[0].cpus[0].model, 'EPYC 9354');
  equal([s.devices[0].name, s.devices[0].serial, 'height' in s.devices[0]], ['web-01', 'SN123', false]);

  removeTemplate(s, t.id);
  equal([s.templates.length, 'template' in s.devices[0]], [0, false]);
});

test('search: matches any recorded field, all words required', () => {
  const s = site();
  const names = (q) => searchDevices(s, config, q).map((d) => d.name);
  equal(names('sn123'), ['web-01']);
  equal(names('10.1.8'), ['web-01']);
  equal(names('xeon gold'), ['web-01']);
  equal(names('drv9'), ['web-01'], 'component serials');
  equal(names('a-17'), ['web-01', 'sw-01'], 'cable labels find both ends');
  equal(names('failed'), ['web-01'], 'status');
  equal(names('switch'), ['sw-01'], 'kind');
  equal(names('a1'), ['web-01', 'sw-01'], 'rack name');
  equal(names('prod web'), ['web-01']);
  equal(names('prod switch'), []);
  equal(names('   '), []);
});

test('ports: a group is laid out as a grid, numbered down or across', () => {
  equal(groupGrid({ count: 4 }), [[1, 2, 3, 4]]);
  equal(groupGrid({ count: 6, rows: 2 }), [[1, 3, 5], [2, 4, 6]]);
  equal(groupGrid({ count: 6, rows: 2, order: 'across' }), [[1, 2, 3], [4, 5, 6]]);
  equal(groupGrid({ count: 5, rows: 2 }), [[1, 3, 5], [2, 4, null]]);
  equal(groupGrid({ count: 1, rows: 3 }), [[1]]);
  equal(groupGrid({ count: 0 }), [[]]);
});

test('ports: blocks follow the group order and can be limited to one face', () => {
  const device = { id: 'd', portGroups: [
    { id: 'a', count: 4, rows: 2 }, { id: 'm', count: 1, role: 'ipmi', face: 'rear' }, { id: 'f', count: 2, face: 'front' },
  ], ports: { 'a:3': { role: 'uplink' } } };
  equal(portBlocks(device).map((b) => b.group.id), ['a', 'm', 'f']);
  equal(portBlocks(device, 'rear').map((b) => b.group.id), ['a', 'm']);
  equal(portBlocks(device, 'front').map((b) => b.group.id), ['a', 'f']);
  equal(portBlocks(device)[0].grid.map((row) => row.map((p) => `${p.name}${p.role === 'data' ? '' : `/${p.role}`}`)), [['1', '3/uplink'], ['2', '4']]);
  equal([moveGroup(device, 'f', -1), device.portGroups.map((g) => g.id).join('')], [true, 'afm']);
  equal([moveGroup(device, 'a', -1), moveGroup(device, 'm', 1), moveGroup(device, 'zz', 1)], [false, false, false]);
});

test('templates: applying to chosen devices leaves the others alone', () => {
  const s = site();
  const t = saveAsTemplate(s, 'a');
  const twin = addDevice(s, { name: 'web-02', template: t.id });
  t.model = 'R660';
  equal(applyTemplate(s, config, t.id, [twin.id]).updated, 1);
  equal([twin.model, s.devices[0].model === 'R660'], ['R660', false]);
  equal(applyTemplate(s, config, t.id, []).updated, 0);
});
