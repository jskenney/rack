import { mergeConfig } from '../js/config.js';
import { hostOfFile, importLshw, looksLikeLshw, readLshw } from '../js/model/lshw.js';
import { expandPorts } from '../js/model/ports.js';
import { SAMPLE } from './lshw-sample.js';
import { equal, test } from './harness.js';

const config = mergeConfig(null).config;
const layout = () => ({
  rooms: [], racks: [{ id: 'r', name: 'R1', height: 42 }], templates: [], cables: [],
  devices: [
    { id: 'a', name: 'Web one', hostname: 'web-01', domain: 'example.net', rack: 'r', u: 10, notes: 'keep me',
      storage: [{ type: 'nvme-u2', model: 'Example Storage EXAMPLE NV1920', bay: '7' }],
      portGroups: [{ id: 'i', count: 1, speed: '1G', connector: 'RJ45', role: 'ipmi' }, { id: 'g', count: 2, speed: '10G', connector: 'RJ45' }],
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
  equal([f.manufacturer, f.model, f.serial, f.bios], ['Example Systems', 'ES-1100 (To be filled by O.E.M.)', 'ESX1100A0042', '2.4 (03/14/2025)']);
  equal(f.board, { manufacturer: 'Example Boards', model: 'X12-EX', serial: 'BRD0042' });
  equal(f.cpus, [{ model: 'Example Gold 6330', speedGHz: 2, cores: 28, count: 2 }]);
  equal(f.memory, [{ type: 'DDR4', sizeGB: 32, speedMHz: 2933, count: 4 }]);
  equal(f.storage.map((d) => [d.count, d.size, d.type ?? '', d.model]), [[2, '960GB', 'ssd', 'EXAMPLE SSD 960'], [1, '1.92TB', '', 'Example Storage EXAMPLE NV1920']]);
  equal(f.controllers, [{ type: 'SATA', model: 'Example Corp. C620 SATA Controller [AHCI mode]' }]);
  equal(f.cards, [{ type: 'GPU', model: 'Example Graphics EX 4000 Compute' }]);
  equal(f.psus, [{ model: 'Example Power PWS-800', watts: 800, count: 2 }]);
  equal(f.nics.map((n) => [n.name, n.mac, n.ip, n.speed, n.connector]), [['eno1', '02:00:5e:10:00:0c', '10.10.0.12', '10G', 'RJ45'], ['eno2', '02:00:5e:10:00:0d', '', '10G', 'RJ45']]);
});

test('importLshw updates the device named by the file and leaves the rest alone', () => {
  const site = layout();
  const r = importLshw(site, config, [{ name: 'web-01.example.net.json', data: SAMPLE }, { name: 'db-09.json', data: SAMPLE }, { name: 'x.json', data: { racks: [] } }]);
  const d = site.devices[0];
  equal([r.updated.map((u) => u.name), r.notes.length], [['Web one'], 2]);
  equal([d.name, d.rack, d.u, d.notes, d.serial, d.model], ['Web one', 'r', 10, 'keep me', 'ESX1100A0042', 'ES-1100 (To be filled by O.E.M.)']);
  equal([d.motherboard, d.firmware], [{ model: 'Example Boards X12-EX', serial: 'BRD0042' }, [{ component: 'BIOS', version: '2.4 (03/14/2025)' }]]);
  // The MAC already recorded on port 2 claims eno1; eno2 takes the free port; nothing is added.
  equal(d.portGroups.map((g) => g.count), [1, 2]);
  equal(d.ports, { 'i:1': { ip: '10.9.0.21' }, 'g:2': { mac: '02:00:5e:10:00:0c', vlan: '10', ip: '10.10.0.12', name: 'eno1' }, 'g:1': { mac: '02:00:5e:10:00:0d', name: 'eno2' } });
  // The NVMe drive keeps the bay type and bay recorded before.
  equal(d.storage[1], { size: '1.92TB', model: 'Example Storage EXAMPLE NV1920', serial: 'N1', count: 1, type: 'nvme-u2', bay: '7' });
  equal(site.devices[1], { id: 'b', name: 'web-02' });
});

test('importLshw adds ports to a device that has none, and falls back to the host name in the report', () => {
  const site = { devices: [{ id: 'a', name: 'WEB-01' }] };
  const r = importLshw(site, config, [{ name: 'report.json', data: [SAMPLE] }]);
  equal(r.updated.length, 1);
  equal(expandPorts(site.devices[0]).map((p) => [p.name, p.speed, p.connector, p.mac]), [['eno1', '10G', 'RJ45', '02:00:5e:10:00:0c'], ['eno2', '10G', 'RJ45', '02:00:5e:10:00:0d']]);
  // A second run changes nothing more.
  const before = JSON.stringify(site);
  importLshw(site, config, [{ name: 'report.json', data: SAMPLE }]);
  equal(JSON.stringify(site), before);
});

test('importLshw skips a name shared by two devices', () => {
  const site = { devices: [{ id: 'a', name: 'web-01' }, { id: 'b', name: 'x', hostname: 'web-01' }] };
  const r = importLshw(site, config, [{ name: 'web-01.json', data: SAMPLE }]);
  equal([r.updated.length, r.notes.length, site.devices[0]], [0, 1, { id: 'a', name: 'web-01' }]);
});
