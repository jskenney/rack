import { mergeConfig } from '../js/config.js';
import { hostOfFile, importLshw, looksLikeLshw, readLshw } from '../js/model/lshw.js';
import { expandPorts } from '../js/model/ports.js';
import { SAMPLE } from './lshw-sample.js';
import { equal, test } from './harness.js';

const config = mergeConfig(null).config;
const layout = () => ({
  rooms: [], racks: [{ id: 'r', name: 'R1', height: 42 }], templates: [],
  cables: [{ id: 'c', a: { device: 'a', port: 'q:2' }, b: { device: 'b' } }],
  devices: [
    { id: 'a', name: 'Web one', hostname: 'web-01', domain: 'example.net', rack: 'r', u: 10, notes: 'keep me', manufacturer: 'Acme', model: 'Chassis 9',
      cpus: [{ model: '6330P', count: 2, speedGHz: 2 }],
      storage: [{ type: 'nvme-u2', model: 'EXAMPLE NV1920', bay: '7' }],
      portGroups: [{ id: 'i', count: 1, speed: '1G', connector: 'RJ45', role: 'ipmi' }, { id: 'g', count: 2, speed: '10G', connector: 'RJ45' }, { id: 'q', count: 2, speed: '100G', connector: 'QSFP28' }],
      ports: { 'i:1': { ip: '10.9.0.21' }, 'g:2': { mac: '02:00:5E:10:00:0C', vlan: '10' } } },
    { id: 'b', name: 'web-02' },
  ],
});

test('looksLikeLshw tells a report from a layout or a templates file', () => {
  equal([looksLikeLshw(SAMPLE), looksLikeLshw([SAMPLE]), looksLikeLshw(layout()), looksLikeLshw({ templates: [] }), looksLikeLshw(null)], [true, true, false, false, false]);
});

test('hostOfFile strips folders, extensions and an lshw prefix', () => {
  equal(['web-01.json', 'out/lshw-web-01.txt', 'web-01.example.net.lshw.json', 'web-01'].map(hostOfFile), ['web-01', 'web-01', 'web-01.example.net', 'web-01']);
});

test('readLshw reads identity, hardware and physical network ports', () => {
  const f = readLshw(SAMPLE, config);
  // A SKU or unfilled field in brackets is dropped from the model.
  equal([f.manufacturer, f.model, f.serial, f.bios], ['Example Systems', 'ES-1100', 'ESX1100A0042', '2.4 (03/14/2025)']);
  equal(f.board, { manufacturer: 'Example Boards', model: 'X12-EX', serial: 'BRD0042' });
  // No rated speed in the name, so none is recorded: `size` is only the speed at that moment.
  equal(f.cpus, [{ model: 'Example EX 6330P', cores: 28, count: 2 }]);
  // DDR5 is told by its speed, and the speed comes from the description, not the wrapped clock.
  equal(f.memory, [{ type: 'DDR5', sizeGB: 32, speedMHz: 4800, count: 4 }]);
  equal(f.storage.map((d) => [d.count, d.size, d.type ?? '', d.model, d.serial ?? '']), [
    [1, '72TB', '', 'RAID volume on EXAMPLE ER9560-16i', ''], [2, '960GB', 'ssd', 'EXAMPLE SSD 960', ''], [1, '1.92TB', '', 'EXAMPLE NV1920', 'N1']]);
  // The onboard SATA controller is left out; the RAID card is named after its volumes.
  equal(f.controllers, [{ type: 'RAID', model: 'EXAMPLE ER9560-16i' }]);
  equal(f.cards, [{ type: 'GPU', model: 'Example Graphics EX 4000 Compute' }]);
  equal(f.psus, [{ model: 'Example Power PWS-800', watts: 800, count: 2 }]);
  equal(f.nics.map((n) => [n.name, n.mac, n.ip, n.speed, n.connector, n.link]), [
    ['eno1', '02:00:5e:10:00:0c', '10.10.0.12', '10G', 'RJ45', true], ['eno2', '02:00:5e:10:00:0d', '', '10G', 'RJ45', false],
    ['enp193s0f0np0', '02:00:5e:30:00:01', '', '40G', 'QSFP+', false], ['enp193s0f1np1', '02:00:5e:30:00:02', '172.16.0.12', '40G', 'QSFP+', true]]);
});

test('importLshw updates the device named by the file and leaves the rest alone', () => {
  const site = layout();
  const r = importLshw(site, config, [{ name: 'web-01.example.net.json', data: SAMPLE }, { name: 'db-09.json', data: SAMPLE }, { name: 'x.json', data: { racks: [] } }]);
  const d = site.devices[0];
  equal([r.updated.map((u) => u.name), r.notes.length], [['Web one'], 2]);
  // Make and model typed by hand stay; the serial, board and BIOS are taken from the report.
  equal([d.name, d.rack, d.u, d.notes, d.serial, d.manufacturer, d.model], ['Web one', 'r', 10, 'keep me', 'ESX1100A0042', 'Acme', 'Chassis 9']);
  equal([d.motherboard, d.firmware], [{ model: 'X12-EX', serial: 'BRD0042' }, [{ component: 'BIOS', version: '2.4 (03/14/2025)' }]]);
  // The rated speed recorded for "6330P" is kept for "Example EX 6330P".
  equal(d.cpus, [{ model: 'Example EX 6330P', cores: 28, count: 2, speedGHz: 2 }]);
  // The MAC already recorded on port 2 claims eno1 and eno2 takes the other. The 100G pair takes the
  // card that reports 40G, and its cabled port gets the interface that has a link. Nothing is added.
  equal(d.portGroups.map((g) => [g.count, g.speed]), [[1, '1G'], [2, '10G'], [2, '100G']]);
  equal(d.ports, {
    'i:1': { ip: '10.9.0.21' }, 'g:2': { mac: '02:00:5e:10:00:0c', vlan: '10', ip: '10.10.0.12', name: 'eno1' }, 
    'q:2': { mac: '02:00:5e:30:00:02', ip: '172.16.0.12', name: 'enp193s0f1np1' }, 'q:1': { mac: '02:00:5e:30:00:01', name: 'enp193s0f0np0' },
    'g:1': { mac: '02:00:5e:10:00:0d', name: 'eno2' },
  });
  // The NVMe drive keeps the bay type and bay recorded before.
  equal(d.storage[2], { size: '1.92TB', model: 'EXAMPLE NV1920', serial: 'N1', count: 1, type: 'nvme-u2', bay: '7' });
  equal(site.devices[1], { id: 'b', name: 'web-02' });
});

test('importLshw adds ports to a device that has none, and falls back to the host name in the report', () => {
  const site = { devices: [{ id: 'a', name: 'WEB-01' }] };
  const r = importLshw(site, config, [{ name: 'report.json', data: [SAMPLE] }]);
  equal(r.updated.length, 1);
  equal([site.devices[0].manufacturer, site.devices[0].model], ['Example Systems', 'ES-1100']);
  equal(expandPorts(site.devices[0]).map((p) => [p.name, p.speed, p.connector]), [['eno1', '10G', 'RJ45'], ['eno2', '10G', 'RJ45'], ['enp193s0f0np0', '40G', 'QSFP+'], ['enp193s0f1np1', '40G', 'QSFP+']]);
  // A second run changes nothing more.
  const before = JSON.stringify(site);
  importLshw(site, config, [{ name: 'report.json', data: SAMPLE }]);
  equal(JSON.stringify(site), before);
});

test('importLshw finds "web-01 (apt)" by its leading host name, and grows a block its card only half fits', () => {
  const site = { cables: [{ id: 'c', a: { device: 'a', port: 'q:1' }, b: { device: 'b' } }], devices: [{ id: 'a', name: 'web-01 (apt)', portGroups: [{ id: 'g', count: 2, speed: '10G', connector: 'RJ45' }, { id: 'q', count: 1, speed: '100G', connector: 'QSFP28' }] }, { id: 'b', name: 'web-011' }] };
  const r = importLshw(site, config, [{ name: 'web-01.json', data: SAMPLE }]);
  equal([r.updated.map((u) => u.name), site.devices[0].hostname], [['web-01 (apt)'], 'web-01']);
  // The interface with a link takes the cabled port that was there; the other gets the added one.
  equal(Object.values(site.devices[0].ports).filter((x) => /^enp193/.test(x.name)).map((x) => x.name), ['enp193s0f1np1', 'enp193s0f0np0']);
  // The second port of the card is added as 100G QSFP28, like the one typed by hand, not as the 40G it reports.
  equal(site.devices[0].portGroups.map((g) => [g.count, g.speed, g.connector]), [[2, '10G', 'RJ45'], [2, '100G', 'QSFP28']]);
});

test('readLshw names an ARM CPU from its version and takes a fixed speed as rated', () => {
  const report = { id: 'arm-01', class: 'system', children: [{ id: 'core', class: 'bus', product: 'B1', children: [
    { id: 'cpu', class: 'processor', product: 'ARMv8 (X64-30)', vendor: 'Example(R)', version: 'Example(R) Alto(R) Processor', units: 'Hz', size: 3000000000, capacity: 3000000000, configuration: { cores: '64' } },
  ] }, { id: 'power:0', class: 'power', description: 'PS-800', vendor: 'Example Power' }] };
  const f = readLshw(report, config);
  equal([f.cpus, f.psus], [[{ model: 'Example Alto X64-30', speedGHz: 3, cores: 64, count: 1 }], [{ model: 'Example Power PS-800', count: 1 }]]);
});

test('importLshw skips a name shared by two devices', () => {
  const site = { devices: [{ id: 'a', name: 'web-01' }, { id: 'b', name: 'x', hostname: 'web-01' }] };
  const r = importLshw(site, config, [{ name: 'web-01.json', data: SAMPLE }]);
  equal([r.updated.length, r.notes.length, site.devices[0]], [0, 1, { id: 'a', name: 'web-01' }]);
});
