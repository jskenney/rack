import { mergeConfig } from '../js/config.js';
import { powerReport, rackReport, rackReportCsv, rackTotals } from '../js/model/report.js';
import { LABEL_SIZES, deviceLabels, fitFontSize, labelSizes } from '../js/ui/labels.js';
import { equal, test } from './harness.js';

const config = mergeConfig(null).config;
const site = () => ({
  rooms: [], templates: [],
  racks: [{ id: 'r1', name: 'A', height: 10, maxWeightKg: 100 }, { id: 'r2', name: 'B', height: 10 }],
  devices: [
    { id: 's1', name: 'web-1', rack: 'r1', u: 1, height: 2, powerW: 400, weightKg: 30, serial: 'SN1', assetTag: 'T1', hostname: 'web-1', domain: 'example.net',
      portGroups: [{ id: 'g', count: 2, speed: '10G', connector: 'RJ45' }, { id: 'i', count: 1, speed: '1G', connector: 'RJ45', role: 'ipmi' }],
      ports: { 'g:2': { ip: '10.0.0.5/24' }, 'i:1': { ip: '10.9.0.5' } } },
    { id: 's2', name: 'web-2', rack: 'r1', u: 6, powerW: 300, weightKg: 80 },
    { id: 's3', name: 'db-1', rack: 'r1', u: 9 },
    { id: 'p1', name: 'pdu-a', kind: 'pdu', rack: 'r1', mount: 'left', capacityW: 600, feed: 'A', portGroups: [{ id: 'o', count: 8, role: 'power' }] },
    { id: 'u1', name: 'ups', kind: 'ups', rack: 'r1', u: 10, capacityW: 3000 },
  ],
  cables: [
    { id: 'c1', power: true, a: { device: 's1' }, b: { device: 'p1' } },
    { id: 'c2', power: true, a: { device: 's2' }, b: { device: 'p1' } },
    { id: 'c3', power: true, a: { device: 's3' }, b: { device: 'p1' } },
    { id: 'c4', power: true, a: { device: 'p1' }, b: { device: 'u1' } },
  ],
});

test('rack report: space, the largest gap, power headroom and weight', () => {
  const [a, b] = rackReport(site(), config);
  equal([a.usedU, a.freeU, a.largestFreeU, a.usedPct, a.devices], [5, 5, 3, 50, 5]);
  // The PDU is fed by the UPS in the same rack, so only the UPS counts as the rack's capacity.
  equal([a.powerW, a.powerCapacityW, a.powerHeadroomW, a.powerPct, a.devicesWithoutDraw], [700, 3000, 2300, 23, 1]);
  equal([a.weightKg, a.weightLimitKg, a.weightHeadroomKg, a.weightPct], [110, 100, -10, 110]);
  equal([b.usedU, b.largestFreeU, b.powerCapacityW, b.powerHeadroomW, b.weightLimitKg], [0, 10, null, null, null]);
  const totals = rackTotals([a, b]);
  equal([totals.units, totals.usedU, totals.usedPct, totals.powerW], [20, 5, 25, 700]);
  equal(rackReportCsv([a, b]).length, 3);
});

test('power report: each source carries what is plugged in, passed upstream', () => {
  const rows = powerReport(site());
  const pdu = rows.find((r) => r.name === 'pdu-a');
  const ups = rows.find((r) => r.name === 'ups');
  equal([pdu.loadW, pdu.capacityW, pdu.headroomW, pdu.pct, pdu.unknown, pdu.outlets, pdu.fedFrom], [700, 600, -100, 117, 1, 8, 'ups']);
  equal([ups.loadW, ups.headroomW, ups.pct], [700, 2300, 23]);
});

test('device labels show the fields chosen, skipping what a device lacks', () => {
  const s = site();
  const [web1, web2] = s.devices;
  equal(deviceLabels(s, [web1], ['hostname', 'ip', 'ipmi', 'serial', 'assetTag']), [
    { title: 'web-1.example.net', lines: ['IP 10.0.0.5', 'IPMI 10.9.0.5', 'S/N SN1', 'Tag T1'] },
  ]);
  equal(deviceLabels(s, [web2], ['name', 'hostname', 'ip', 'ipmi', 'serial']), [{ title: 'web-2', lines: [] }]);
  equal(deviceLabels(s, [web1]), [{ title: 'web-1', lines: ['Rack A · U1–2', 'S/N SN1', 'Tag T1'] }]);
});

test('label stock: site sizes are added when usable, and type shrinks to fit', () => {
  const sizes = labelSizes([{ label: 'Big', width: '4in', height: '2in' }, { width: '4cm', height: '2in' }, { width: '3in', height: '1in' }]);
  equal(sizes.slice(0, 3).map((x) => x.id), ['4inx2in', '3inx1in', '2.25x1.25in']);
  const [wide, tall] = [LABEL_SIZES[1], LABEL_SIZES[0]]; // 3 × 1 in, 2.25 × 1.25 in
  const five = { title: 'gitlab', lines: ['IP 10.1.2.3', 'IPMI 10.9.2.3', 'S/N SN-GIT2', 'Tag A-0042'] };
  const one = { title: 'gitlab', lines: [] };
  equal(fitFontSize(one, tall), 14);
  equal(fitFontSize(five, tall) > fitFontSize(five, wide), true); // the shorter label needs smaller type
  equal(fitFontSize(five, wide) * 5.15 * 1.15 <= 72 - 8, true); // and its lines fit one inch
  equal(fitFontSize({ title: '', lines: ['x'.repeat(200)] }, wide), 5);
});
