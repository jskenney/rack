import { mergeConfig } from '../js/config.js';
import { inventoryRows } from '../js/model/inventory.js';
import { importDevices, parseCsv } from '../js/model/import.js';
import { toCsv } from '../js/io/export.js';
import { equal, test } from './harness.js';

const config = mergeConfig(null).config;
const blank = () => ({ rooms: [], racks: [], templates: [], devices: [], cables: [] });

test('parseCsv reads quoted cells, doubled quotes, line breaks in cells and a byte-order mark', () => {
  equal(parseCsv('﻿Name,Notes\r\n"a, b","say ""hi""\nline 2"\r\n\r\nc,\r\n'), [['Name', 'Notes'], ['a, b', 'say "hi"\nline 2'], ['c', '']]);
  equal(parseCsv('Name;Rack\nx;1\n'), [['Name', 'Rack'], ['x', '1']]);
});

test('importDevices adds devices, creates missing racks and places them', () => {
  const site = blank();
  const r = importDevices(site, config, parseCsv('Name,Kind,Rack,U,Height (U),Serial,Tags\nweb-1,Server,R1,10,2,S1,"prod web"\nsw-1,switch,R1,,,S2,\nloose,,,,,,\n'));
  equal([r.created, r.updated, r.racks, r.notes], [3, 0, ['R1'], []]);
  const [web, sw, loose] = site.devices;
  equal([web.u, web.height, web.serial, web.tags, web.kind], [10, 2, 'S1', ['prod', 'web'], 'server']);
  equal([sw.kind, sw.rack === site.racks[0].id, sw.u], ['switch', true, 42]);
  equal([loose.rack, loose.u], [undefined, undefined]);
});

test('importDevices updates by serial, then by name, and leaves empty cells alone', () => {
  const site = blank();
  importDevices(site, config, parseCsv('Name,Rack,U,Serial,Model,Notes\na,R1,5,S1,M1,keep\nb,R1,6,,M2,\n'));
  const r = importDevices(site, config, parseCsv('Name,Rack,U,Serial,Model,Notes,Status\nrenamed,R1,8,s1,,,Spare\nB,,,,M3,,\n'));
  equal([r.created, r.updated, site.devices.length], [0, 2, 2]);
  const [a, b] = site.devices;
  equal([a.name, a.u, a.model, a.notes, a.status], ['renamed', 8, 'M1', 'keep', 'spare']);
  equal([b.model, b.u], ['M3', 6]);
});

test('importDevices keeps a device it cannot place and says why', () => {
  const site = blank();
  const r = importDevices(site, config, parseCsv('Name,Rack,U,Height (U),Kind\na,R1,5,2,\nb,R1,6,,nonsense\nc,R1,99,,\n,,,,\n'));
  equal([r.created, site.devices.map((d) => d.u)], [3, [5, undefined, undefined]]);
  equal(r.notes.length, 3);
  equal(importDevices(blank(), config, [['Rack', 'U'], ['R1', '1']]).error !== undefined, true);
});

test('an exported device list imports back without changing anything', () => {
  const site = blank();
  importDevices(site, config, parseCsv('Name,Rack,U,Height (U),Serial,Status,Tags\na,R1,5,2,S1,Spare,x y\nb,R2,1,,S2,,\n'));
  const before = JSON.stringify(site);
  const r = importDevices(site, config, parseCsv(toCsv(inventoryRows(site, config))));
  equal([r.created, r.updated, r.notes, JSON.stringify(site) === before], [0, 2, [], true]);
});

test('import: address, hardware and unknown columns are used when the file has them', () => {
  const site = { rooms: [], racks: [], templates: [], cables: [], devices: [{ id: 'd1', name: 'web-1', portGroups: [{ id: 'g1', count: 2, speed: '10G', connector: 'RJ45' }, { id: 'g2', count: 1, speed: '1G', connector: 'RJ45', role: 'ipmi' }] }] };
  const rows = parseCsv([
    'Name,IP Address,MAC,VLAN,IPMI IP,CPU,CPUs,Cores,RAM,Storage,BIOS,Power draw (W),Cost centre,Hardware',
    'web-1,10.0.0.5,aa:bb:cc:00:00:01,20,10.9.0.5,EPYC 7313,2,16,8 x 32GB DDR4,"2 x 960GB SSD, 4 x 8TB HDD",2.4,450,CC-17,ignored',
    'new-1,10.0.0.6,,,10.9.0.6,,,,,,,,,',
  ].join('\n'));
  const result = importDevices(site, config, rows);
  equal([result.created, result.updated, result.notes, result.extraColumns], [1, 1, [], ['Cost centre']]);
  const web = site.devices[0];
  equal(web.ports, { 'g1:1': { ip: '10.0.0.5', mac: 'aa:bb:cc:00:00:01', vlan: '20' }, 'g2:1': { ip: '10.9.0.5' } });
  equal(web.cpus, [{ model: 'EPYC 7313', count: 2, cores: 16 }]);
  equal(web.memory, [{ count: 8, sizeGB: 32, type: 'DDR4' }]);
  equal(web.storage, [{ count: 2, size: '960GB', type: 'ssd' }, { count: 4, size: '8TB', type: 'hdd' }]);
  equal([web.firmware, web.powerW, web.custom], [[{ component: 'BIOS', version: '2.4' }], 450, { 'Cost centre': 'CC-17' }]);
  // A device with no ports gains one for its address and an IPMI port for that one.
  const made = site.devices[1];
  equal(made.portGroups.map((g) => [g.count, g.role ?? 'data']), [[1, 'data'], [1, 'ipmi']]);
  equal(Object.values(made.ports).map((p) => p.ip), ['10.0.0.6', '10.9.0.6']);
  equal(made.custom, undefined);
});

test('import: the export\'s own Ports and IP addresses columns come back in', () => {
  const site = { rooms: [], racks: [], templates: [], cables: [], devices: [] };
  const rows = [['Name', 'Ports', 'IP addresses'], ['sw-1', '2 x 10G RJ45, 1 x 1G RJ45 (IPMI)', '2: 10.0.0.2; 3: 10.9.0.2; nine: 1.1.1.1']];
  const result = importDevices(site, config, rows);
  const sw = site.devices[0];
  equal(sw.portGroups.map((g) => [g.count, g.speed, g.role ?? 'data']), [[2, '10G', 'data'], [1, '1G', 'ipmi']]);
  equal(Object.values(sw.ports).map((p) => p.ip), ['10.0.0.2', '10.9.0.2']);
  equal(result.notes.length, 1); // no port named "nine"
  // Importing the same file again leaves the ports alone and says nothing new about them.
  const again = importDevices(site, config, rows);
  equal([again.updated, sw.portGroups.length, again.notes.length], [1, 2, 1]);
});
