import { mergeConfig } from '../js/config.js';
import { addCable, growEnd, growsPorts, pickSocket } from '../js/model/cables.js';
import { expandPorts } from '../js/model/ports.js';
import { feedsOf, formatWatts, layerOf, loadOf, powerIssues, rackWatts, rackWeight } from '../js/model/power.js';
import { findIssues, parseSite } from '../js/model/schema.js';
import { assert, equal, test } from './harness.js';

const config = mergeConfig(null).config;
const build = () =>
  parseSite({
    racks: [{ id: 'r1', name: 'A1' }],
    devices: [
      { id: 'pa', name: 'PDU-A', kind: 'pdu', rack: 'r1', u: 1, feed: 'A', capacityW: 500, portGroups: [{ id: 'o', count: 4, connector: 'C13', role: 'power' }] },
      { id: 'pb', name: 'PDU-B', kind: 'pdu', rack: 'r1', u: 2, feed: 'B', portGroups: [{ id: 'o', count: 4, connector: 'C13', role: 'power' }] },
      {
        id: 'srv', name: 'web-01', kind: 'server', rack: 'r1', u: 5, powerW: 400,
        portGroups: [{ id: 'n', count: 2, speed: '10G', connector: 'RJ45' }, { id: 'psu', count: 2, connector: 'C14', role: 'power' }, { id: 'm', count: 1, speed: '1G', connector: 'RJ45', role: 'ipmi' }],
      },
      { id: 'sw', name: 'sw-01', kind: 'switch', rack: 'r1', u: 7, powerW: 150, portGroups: [{ id: 'n', count: 8, speed: '10G', connector: 'RJ45' }] },
    ],
  }).site;

test('power ports are numbered apart from network ports', () => {
  const srv = build().devices.find((d) => d.id === 'srv');
  equal(expandPorts(srv).map((p) => `${p.role}:${p.name}`), ['data:1', 'data:2', 'power:1', 'power:2', 'ipmi:3']);
});

test('each layer shows only its own ports and cables', () => {
  const s = build();
  addCable(s, { device: 'srv', port: 'n:1' }, { device: 'sw', port: 'n:1' });
  const cable = addCable(s, { device: 'srv', port: 'psu:1' }, { device: 'pa', port: 'o:1' }).cable;
  equal(cable.power, true, 'a cable in a power port is a power cable');
  const net = layerOf(s, 'network');
  const pow = layerOf(s, 'power');
  equal([net.cables.length, pow.cables.length], [1, 1]);
  const names = (site, id) => expandPorts(site.devices.find((d) => d.id === id)).map((p) => p.name);
  equal([names(net, 'srv'), names(pow, 'srv'), names(pow, 'sw')], [['1', '2', '3'], ['1', '2'], []]);
  equal(net.devices.find((d) => d.id === 'sw'), s.devices.find((d) => d.id === 'sw'), 'devices with nothing to hide are not copied');
  // Network cabling never lands on a power port, and the other way round.
  equal(pickSocket(net, config, net.devices.find((d) => d.id === 'srv'), {}).end.port, 'n:2');
  equal(pickSocket(pow, config, pow.devices.find((d) => d.id === 'srv'), { power: true }).end.port, 'psu:2');
});

test('power cabling adds inlets to devices but not outlets to a PDU', () => {
  const s = build();
  const sw = s.devices.find((d) => d.id === 'sw');
  assert(growsPorts(sw, true) && !growsPorts(sw, false), 'a switch gains power inlets, not network ports');
  assert(!growsPorts(s.devices.find((d) => d.id === 'pa'), true), 'a PDU has the outlets it was given');
  const end = growEnd(s, { device: 'sw' }, { device: 'pa', port: 'o:2' }, { power: true });
  const added = expandPorts(sw).find((p) => p.id === end.port);
  equal([added.role, added.name, sw.portGroups.length], ['power', '1', 2]);
  const again = growEnd(s, { device: 'sw' }, null, { power: true });
  equal([sw.portGroups.length, sw.portGroups[1].count, again.port], [2, 2, `${sw.portGroups[1].id}:2`], 'inlets share one group');
  equal(addCable(s, end, { device: 'pa', port: 'o:2' }, { power: true }).cable.power, true);
});

test('loads, rack totals and power issues', () => {
  const s = build();
  const plug = (dev, port, pdu, outlet) => addCable(s, { device: dev, port }, { device: pdu, port: `o:${outlet}` });
  plug('srv', 'psu:1', 'pa', 1);
  plug('srv', 'psu:2', 'pb', 1);
  const pa = s.devices.find((d) => d.id === 'pa');
  const srv = s.devices.find((d) => d.id === 'srv');
  equal(feedsOf(s, srv).map((f) => f.name), ['PDU-A', 'PDU-B']);
  equal(loadOf(s, pa).watts, 200, 'a device on two PDUs is shared between them');
  equal([rackWatts(s, 'r1'), formatWatts(550), formatWatts(3200), formatWatts(2000)], [550, '550 W', '3.2 kW', '2 kW']);
  equal(powerIssues(s), []);

  addCable(s, { device: 'sw' }, { device: 'pa', port: 'o:3' }, { power: true });
  equal(loadOf(s, pa), { watts: 350, devices: [srv, s.devices.find((d) => d.id === 'sw')], unknown: 0 });
  srv.powerW = 900;
  assert(findIssues(s, config).some((i) => /PDU-A carries 600 W, more than its capacity of 500 W/.test(i.message)), 'overload is reported');

  s.devices.find((d) => d.id === 'pb').feed = 'A';
  assert(powerIssues(s).some((i) => /web-01 has all 2 of its power cables on feed A/.test(i.message)), 'no redundancy is reported');
});

test('power: a PDU plugged into a UPS passes its load upstream', () => {
  const pc = (a, b) => ({ id: a + b, power: true, a: { device: a }, b: { device: b } });
  const s = {
    racks: [{ id: 'r', name: 'R', maxWeightKg: 50 }],
    devices: [
      { id: 'ups', name: 'UPS', kind: 'ups', rack: 'r', u: 1, capacityW: 500, weightKg: 40 },
      { id: 'p1', name: 'PDU 1', kind: 'pdu', rack: 'r', mount: 'left' },
      { id: 'p2', name: 'PDU 2', kind: 'pdu', rack: 'r', mount: 'right', weightKg: 5 },
      { id: 'a', name: 'a', rack: 'r', u: 5, powerW: 300, weightKg: 12.5 },
      { id: 'b', name: 'b', rack: 'r', u: 6, powerW: 200 },
    ],
    cables: [pc('a', 'p1'), pc('a', 'p2'), pc('b', 'p1'), pc('p1', 'ups'), pc('ups', 'p2')],
  };
  equal(loadOf(s, s.devices[1]).watts, 350);
  equal(loadOf(s, s.devices[2]).watts, 150);
  equal([loadOf(s, s.devices[0]).watts, loadOf(s, s.devices[0]).devices.map((d) => d.id)], [500, ['p1', 'p2']]);
  equal(feedsOf(s, s.devices[1]).map((d) => d.id), ['ups']);
  equal(rackWeight(s, 'r'), 57.5);
  s.devices[3].powerW = 400;
  equal(powerIssues(s).map((i) => i.message), [
    'UPS carries 600 W, more than its capacity of 500 W.',
    'Rack R holds 57.5 kg, more than its limit of 50 kg.',
  ]);
});
