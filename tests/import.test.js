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
