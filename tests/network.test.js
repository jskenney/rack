import { addressGroups, findPath, lagsOf, networkIssues, parseCidr, parseIp, vlanGroups, vlanSet } from '../js/model/network.js';
import { equal, test } from './harness.js';

const dev = (id, n, ports, kind = 'server') => ({ id, name: id, kind, portGroups: [{ id: 'g', count: n, speed: '10G', connector: 'RJ45' }], ports });
const site = () => ({
  racks: [], rooms: [], templates: [],
  networks: [{ id: 'n1', name: 'Servers', cidr: '10.0.0.0/29', vlan: '10' }],
  devices: [
    dev('a', 2, { 'g:1': { ip: '10.0.0.2', vlan: '10', lag: 'bond0' }, 'g:2': { ip: '192.168.5.9/24', lag: 'bond0' } }),
    dev('b', 2, { 'g:1': { ip: '10.0.0.1', vlan: '20' }, 'g:2': { ip: 'fe80::1' } }),
    dev('sw', 4, { 'g:1': { vlan: '10,30-31' } }, 'switch'),
    dev('pp', 2, undefined, 'patch-panel'),
    dev('far', 1),
    dev('island', 1),
  ],
  cables: [
    { id: 'c1', a: { device: 'a', port: 'g:1' }, b: { device: 'sw', port: 'g:1' } },
    { id: 'c2', a: { device: 'b', port: 'g:1' }, b: { device: 'sw', port: 'g:1' } },
    { id: 'c3', a: { device: 'sw', port: 'g:2' }, b: { device: 'pp', port: 'g:1' } },
    { id: 'c4', a: { device: 'pp', port: 'g:1', side: 'rear' }, b: { device: 'far', port: 'g:1' } },
    { id: 'c5', a: { device: 'pp', port: 'g:2' }, b: { device: 'island', port: 'g:1' } },
    { id: 'p1', power: true, a: { device: 'a' }, b: { device: 'island' } },
  ],
});

test('network: addresses and VLAN lists are parsed', () => {
  equal([parseIp('10.0.0.5/24').n, parseIp('300.1.1.1'), parseIp('fe80::1'), parseCidr('10.0.0.77/24').base === parseIp('10.0.0.0').n], [167772165, null, null, true]);
  equal([...vlanSet('10, 20-22 trunk')], [10, 20, 21, 22]);
});

test('network: addresses group by named network, then by their own subnet, with free space', () => {
  const groups = addressGroups(site());
  equal(groups.map((g) => [g.name, g.rows.map((r) => r.ip)]), [
    ['Servers', ['10.0.0.1', '10.0.0.2']], ['192.168.5.0/24', ['192.168.5.9/24']], ['No network recorded', ['fe80::1']],
  ]);
  equal([groups[0].size, groups[0].used, groups[0].nextFree], [6, 2, '10.0.0.3']);
});

test('network: VLANs list their ports; a mismatch across a cable and odd bonds are reported', () => {
  const s = site();
  equal(vlanGroups(s).map((g) => [g.vlan, g.names, g.ports.map((p) => p.deviceName)]), [[10, ['Servers'], ['a', 'sw']], [20, [], ['b']], [30, [], ['sw']], [31, [], ['sw']]]);
  equal(lagsOf(s, s.devices[0]).map((l) => [l.name, l.ports.length, l.peers]), [['bond0', 2, ['sw']]]);
  equal(networkIssues(s).map((i) => i.cable ?? i.device), ['c2']);
  s.devices[0].portGroups.push({ id: 'h', count: 1, speed: '1G' });
  s.devices[0].ports['h:1'] = { lag: 'bond0' };
  equal(networkIssues(s).map((i) => i.message)[1], 'a: bond bond0 mixes port speeds (10G, 1G).');
});

test('network: the path between two devices passes straight through patch panels', () => {
  const s = site();
  equal(findPath(s, 'a', 'far').map((x) => x.cable.id), ['c1', 'c3', 'c4']);
  equal(findPath(s, 'a', 'b').map((x) => x.cable.id), ['c1', 'c2']);
  equal([findPath(s, 'a', 'island'), findPath(s, 'a', 'a')], [null, []]); // not via port 2 of the panel, nor a power cable
  equal(findPath(s, 'pp', 'island').map((x) => x.cable.id), ['c5']);
});
