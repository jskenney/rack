import { DEFAULTS, mergeConfig } from '../js/config.js';
import { devicesOverlap, fits } from '../js/model/placement.js';
import { describePortGroups, expandPorts } from '../js/model/ports.js';
import { findIssues, parseSite } from '../js/model/schema.js';
import { hardwareSummary } from '../js/model/summary.js';
import { assert, equal, test } from './harness.js';

const config = mergeConfig(null).config;
const site = () =>
  parseSite({
    racks: [{ id: 'r1', name: 'A1' }],
    devices: [
      { id: 'd1', name: 'two-u', rack: 'r1', u: 10, height: 2 },
      { id: 'd2', name: 'rear', rack: 'r1', u: 20, face: 'rear' },
    ],
  }).site;

test('config: defaults when nothing is supplied', () => {
  equal(config.defaultRackHeight, 42);
  equal(config.uNumbering, 'bottom-up');
});

test('config: lists replace, wrong types are ignored with a warning', () => {
  const { config: c, warnings } = mergeConfig({ speeds: ['1G'], defaultRackHeight: 'tall', extra: 1 });
  equal(c.speeds, ['1G']);
  equal(c.defaultRackHeight, 42);
  equal(c.extra, 1);
  equal(warnings.length, 1);
  equal(DEFAULTS.speeds.length > 1, true, 'defaults must not be mutated');
});

test('ports: groups expand with names, roles and overrides', () => {
  const ports = expandPorts({
    portGroups: [
      { id: 'g1', count: 1, speed: '1G', connector: 'RJ45', role: 'ipmi' },
      { id: 'g2', count: 2, speed: '25G', connector: 'SFP28', prefix: 'sfp', start: 5 },
    ],
    ports: { 'g2:2': { name: 'uplink', vlan: '110' } },
  });
  equal(ports.map((p) => p.id), ['g1:1', 'g2:1', 'g2:2']);
  equal(ports.map((p) => p.name), ['1', 'sfp5', 'uplink']);
  const plain = { portGroups: [{ id: 'a', count: 2 }, { id: 'b', count: 2 }, { id: 'c', count: 1, prefix: 'mgmt' }, { id: 'd', count: 1 }] };
  equal(expandPorts(plain).map((p) => p.name), ['1', '2', '3', '4', 'mgmt1', '5'], 'numbered straight through');
  equal(ports[0].role, 'ipmi');
  equal(ports[1].role, 'data');
  equal(ports[2].vlan, '110');
});

test('ports: description', () => {
  equal(
    describePortGroups({
      portGroups: [
        { id: 'a', count: 1, speed: '1G', connector: 'RJ45', role: 'ipmi' },
        { id: 'b', count: 2, speed: '10G', connector: 'RJ45' },
      ],
    }),
    '1 × 1G RJ45 (IPMI), 2 × 10G RJ45'
  );
});

test('placement: fit respects rack bounds and occupied units', () => {
  const s = site();
  const rack = s.racks[0];
  assert(fits(s, config, rack, { u: 12 }), 'free unit');
  assert(!fits(s, config, rack, { u: 11 }), 'occupied by the 2U device');
  assert(!fits(s, config, rack, { u: 9, height: 2 }), 'would overlap from below');
  assert(fits(s, config, rack, { u: 10, height: 2, ignoreId: 'd1' }), 'a device does not block itself');
  assert(!fits(s, config, rack, { u: 42, height: 2 }), 'runs off the top');
  assert(!fits(s, config, rack, { u: 0 }), 'below U1');
});

test('placement: half-depth devices share a unit only on opposite faces', () => {
  const s = site();
  const rack = s.racks[0];
  assert(fits(s, config, rack, { u: 20, face: 'front' }));
  assert(!fits(s, config, rack, { u: 20, face: 'rear' }));
  assert(!fits(s, config, rack, { u: 20 }), 'full depth needs both faces');
  assert(!devicesOverlap({ rack: 'r1', u: 1 }, { rack: 'r2', u: 1 }), 'different racks never overlap');
});

test('schema: a minimal layout loads and gains empty collections', () => {
  const result = parseSite({ racks: [{ id: 'r', name: 'A' }] });
  assert(result.ok);
  equal(result.site.devices, []);
  equal(result.site.schema, 1);
});

test('schema: unknown properties are preserved', () => {
  const result = parseSite({ future: { x: 1 }, racks: [{ id: 'r', name: 'A', colour: 'red' }] });
  equal(result.site.future, { x: 1 });
  equal(result.site.racks[0].colour, 'red');
});

test('schema: structural problems are rejected with reasons', () => {
  assert(!parseSite([]).ok);
  assert(!parseSite({ schema: 99 }).ok);
  assert(!parseSite({ racks: {} }).ok);
  assert(!parseSite({ racks: [{ name: 'no id' }] }).ok);
  assert(!parseSite({ racks: [{ id: 'r' }] }).ok, 'rack without a name');
  assert(!parseSite({ devices: [{ id: 'a', name: 'x' }, { id: 'a', name: 'y' }] }).ok, 'duplicate id');
  assert(!parseSite({ cables: [{ id: 'c', a: { device: 'x' } }] }).ok, 'cable with one end');
});

test('issues: overlap, out of range and dangling references are reported, not fatal', () => {
  const result = parseSite({
    racks: [{ id: 'r1', name: 'A1', height: 10 }],
    devices: [
      { id: 'a', name: 'a', rack: 'r1', u: 3, height: 2 },
      { id: 'b', name: 'b', rack: 'r1', u: 4 },
      { id: 'c', name: 'c', rack: 'r1', u: 10, height: 2 },
      { id: 'd', name: 'd', rack: 'gone', u: 1 },
      { id: 'e', name: 'e' },
    ],
    cables: [{ id: 'k', a: { device: 'a' }, b: { device: 'nope' } }],
  });
  assert(result.ok);
  const messages = findIssues(result.site, config).map((i) => i.message);
  equal(messages.length, 4);
  assert(messages.some((m) => m.includes('overlap')));
  assert(messages.some((m) => m.includes('outside rack')));
  assert(messages.some((m) => m.includes('rack that does not exist')));
  assert(messages.some((m) => m.includes('cable')));
});

test('summary: built from whatever is present', () => {
  equal(hardwareSummary({}), '');
  equal(hardwareSummary({ cpus: [{ cores: 16 }] }), '16 cores');
  equal(
    hardwareSummary({
      cpus: [{ model: 'Xeon Gold 6338', count: 2, cores: 32 }],
      memory: [{ count: 16, sizeGB: 32 }],
      storage: [{ type: 'nvme-u2', count: 4, size: '3.84TB' }],
    }),
    '2 × Xeon Gold 6338 (64 cores) · 512GB · 4 × 3.84TB NVMe U.2'
  );
});
