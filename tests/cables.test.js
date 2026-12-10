import { mergeConfig } from '../js/config.js';
import { toCsv } from '../js/io/export.js';
import {
  addCable, breakoutLegs, cableAt, cablesAt, growEnd, growsPorts, connectorsCompatible, nextLane, removeBreakout, endFromKey, endKey, endLabel, mismatch, removeCable,
  neighbours, pickSocket, setCableEnd, socketChoices,
} from '../js/model/cables.js';
import { removeDevice } from '../js/model/edit.js';
import { findIssues, parseSite } from '../js/model/schema.js';
import { describeTrace, farEndFrom, traceCable } from '../js/model/trace.js';
import { arrange } from '../js/ui/explorer.js';
import { assert, equal, test } from './harness.js';

const config = mergeConfig(null).config;
const site = () =>
  parseSite({
    racks: [{ id: 'r1', name: 'A1' }],
    devices: [
      { id: 'srv', name: 'web-01', kind: 'server', portGroups: [{ id: 'g', count: 2, speed: '10G', connector: 'RJ45' }] },
      { id: 'sw', name: 'sw-01', kind: 'switch', portGroups: [{ id: 'g', count: 4, speed: '10G', connector: 'RJ45' }, { id: 's', count: 2, speed: '25G', connector: 'SFP28' }] },
      { id: 'p1', name: 'PP1', kind: 'patch-panel', portGroups: [{ id: 'g', count: 24, connector: 'RJ45' }] },
      { id: 'p2', name: 'PP2', kind: 'patch-panel', portGroups: [{ id: 'g', count: 24, connector: 'RJ45' }] },
      { id: 'bare', name: 'old-box' },
    ],
  }).site;
const end = (device, port, side) => ({ device, ...(port && { port }), ...(side && { side }) });

test('cables: only the two devices are required', () => {
  const s = site();
  const { cable } = addCable(s, end('bare'), end('sw'), { label: 'L1', type: '' });
  equal([cable.a, cable.b, cable.label, 'type' in cable], [{ device: 'bare' }, { device: 'sw' }, 'L1', false]);
  assert(addCable(s, end('bare'), end('sw')).cable, 'port-less ends never clash');
  equal(addCable(s, end('bare'), end('bare')).error, 'A cable needs two different ends.');
  equal(addCable(s, end('bare'), end('nope')).error, 'Both ends need a device.');
});

test('cables: a port holds one cable', () => {
  const s = site();
  assert(addCable(s, end('srv', 'g:1'), end('sw', 'g:1')).cable);
  equal(addCable(s, end('srv', 'g:1'), end('sw', 'g:2')).error, 'web-01 · 1 already has a cable.');
  equal(addCable(s, end('srv', 'g:2'), end('srv', 'g:2')).error, 'A cable needs two different ends.');
  assert(addCable(s, end('srv', 'g:2'), end('sw', 'g:2')).cable);
  removeCable(s, s.cables[0].id);
  equal(cableAt(s, end('srv', 'g:1')), null);
});

test('cables: a patch-panel port takes one cable on each side', () => {
  const s = site();
  assert(addCable(s, end('srv', 'g:1'), end('p1', 'g:5')).cable, 'front is the default side');
  assert(addCable(s, end('p1', 'g:5', 'rear'), end('p2', 'g:5', 'rear')).cable);
  equal(addCable(s, end('sw', 'g:1'), end('p1', 'g:5', 'front')).error, 'PP1 · 5 (front) already has a cable.');
  equal(s.cables[0].b, { device: 'p1', port: 'g:5' }, 'front is stored by omission');
  equal(addCable(s, end('srv', 'g:2', 'rear'), end('sw', 'g:2')).cable.a, { device: 'srv', port: 'g:2' }, 'side is dropped off non-panels');
});

test('cables: moving an end checks the new socket', () => {
  const s = site();
  const first = addCable(s, end('srv', 'g:1'), end('sw', 'g:1')).cable;
  addCable(s, end('srv', 'g:2'), end('sw', 'g:2'));
  equal(setCableEnd(s, first.id, 'b', end('sw', 'g:2')), 'sw-01 · 2 already has a cable.');
  equal(setCableEnd(s, first.id, 'b', end('sw', 'g:1')), null, 'its own socket is free to it');
  equal(setCableEnd(s, first.id, 'b', end('sw', 'g:3')), null);
  equal(first.b.port, 'g:3');
});

test('cables: connector compatibility is a warning', () => {
  assert(connectorsCompatible(config, 'SFP+', 'SFP28'));
  assert(connectorsCompatible(config, 'RJ45', undefined));
  assert(!connectorsCompatible(config, 'RJ45', 'SFP28'));
  assert(!connectorsCompatible(config, 'Odd', 'RJ45'));
  const s = site();
  const { cable } = addCable(s, end('srv', 'g:1'), end('sw', 's:1'));
  equal(mismatch(s, config, cable), 'RJ45 is cabled to SFP28');
  equal(findIssues(s, config).length, 1, 'reported as an issue, still loads');
  equal(mismatch(s, config, addCable(s, end('bare'), end('sw', 's:2')).cable), null);
});

test('cables: socket choices mark what is taken and round-trip through select values', () => {
  const s = site();
  const { cable } = addCable(s, end('srv', 'g:1'), end('p1', 'g:1', 'rear'));
  const panel = socketChoices(s, s.devices[2]);
  equal(panel.length, 48);
  equal(panel.filter((c) => c.taken).map((c) => c.label), ['1 rear — RJ45']);
  equal(socketChoices(s, s.devices[2], cable.id).filter((c) => c.taken), []);
  equal(socketChoices(s, s.devices[0])[1].label, '2 — 10G RJ45');
  for (const e of [end('p1', 'g:3', 'rear'), end('p1', 'g:3'), end('srv')]) equal(endFromKey(e.device, endKey(e)), e);
});

test('cables: a cable kind picks the first free matching port at each end', () => {
  const s = site();
  const [srv, sw, p1, , bare] = s.devices;
  const rj = { label: '10Gb RJ45', speed: '10G', connector: 'RJ45' };
  equal(pickSocket(s, config, srv, rj).end, { device: 'srv', port: 'g:1' });
  addCable(s, end('srv', 'g:1'), end('sw', 'g:1'));
  equal(pickSocket(s, config, srv, rj).end, { device: 'srv', port: 'g:2' }, 'skips the cabled port');
  equal(pickSocket(s, config, sw, { speed: '25G', connector: 'SFP28' }).end.port, 's:1', 'finds the right group');
  equal(pickSocket(s, config, sw, { speed: '10G', connector: 'SFP+' }).end.port, 's:1', 'falls back to a connector that mates');
  equal(pickSocket(s, config, sw, { speed: '1G', connector: 'RJ45' }).end.port, 'g:2', 'falls back to the connector at another speed');
  equal(pickSocket(s, config, srv, { speed: '100G', connector: 'QSFP28', label: 'x' }).error, 'web-01 has no free 100G QSFP28 port.');
  equal(pickSocket(s, config, bare, rj).end, { device: 'bare' }, 'no ports defined: device level');
  const bmc = { id: 'x', name: 'node', portGroups: [{ id: 'm', count: 1, speed: '1G', connector: 'RJ45', role: 'ipmi' }] };
  s.devices.push(bmc);
  equal(pickSocket(s, config, bmc, rj).error, 'node has no free 10G RJ45 port.', 'a data cable never lands on IPMI by fallback');
  equal(pickSocket(s, config, bmc, { speed: '1G', connector: 'RJ45' }).end.port, 'm:1', 'an exact match may use it');
  equal(pickSocket(s, config, p1, rj).end, { device: 'p1', port: 'g:1' }, 'panel ports have no speed and still match');
  equal(pickSocket(s, config, p1, rj, { device: 'p1', port: 'g:1' }).end, { device: 'p1', port: 'g:1', side: 'rear' }, 'the pending end is not offered again');
  equal(pickSocket(s, config, sw, { label: 'Other cable' }).end.port, 'g:2', 'no connector: any free port');
});

test('cables: neighbours are direct only, in port order, panels included', () => {
  const s = site();
  addCable(s, end('sw', 'g:3'), end('srv', 'g:1'));
  addCable(s, end('sw', 'g:1'), end('p1', 'g:5'));
  addCable(s, end('p1', 'g:5', 'rear'), end('p2', 'g:5', 'rear'));
  addCable(s, end('sw'), end('bare'));
  addCable(s, end('sw', 's:1'), end('srv', 'g:2'));
  equal(neighbours(s, 'sw').map((d) => d.name), ['PP1', 'web-01', 'old-box'], 'PP2 is beyond the panel, so not shown');
  equal(neighbours(s, 'p1').map((d) => d.name).sort(), ['PP2', 'sw-01'], 'a panel sees both of its sides');
  equal(neighbours(s, 'p2').map((d) => d.name), ['PP1']);
  equal(neighbours(s, 'nope'), []);
});

test('trace: follows a run through any number of panels, from any segment', () => {
  const s = site();
  const c1 = addCable(s, end('srv', 'g:1'), end('p1', 'g:12')).cable;
  const c2 = addCable(s, end('p2', 'g:7', 'rear'), end('p1', 'g:12', 'rear')).cable; // stored "backwards"
  const c3 = addCable(s, end('p2', 'g:7', 'front'), end('sw', 'g:4')).cable;
  const text = 'web-01 · 1 → PP1 · 12 (front) → PP2 · 7 (rear) → sw-01 · 4';
  equal(describeTrace(s, c1), text);
  equal(traceCable(s, c2).map((x) => x.cable.id), [c3.id, c2.id, c1.id], 'oriented from the stored a-end outwards');
  equal(describeTrace(s, c2), 'sw-01 · 4 → PP2 · 7 (front) → PP1 · 12 (rear) → web-01 · 1');
  equal(traceCable(s, c3).map((x) => x.cable.id).sort(), [c1.id, c2.id, c3.id].sort());
  equal(endLabel(s, farEndFrom(s, c1, 'srv')), 'sw-01 · 4');
  equal(endLabel(s, farEndFrom(s, c3, 'sw')), 'web-01 · 1');
});

test('trace: stops at an unpatched panel port and survives a loop', () => {
  const s = site();
  const c1 = addCable(s, end('srv', 'g:1'), end('p1', 'g:1')).cable;
  equal(traceCable(s, c1).length, 1);
  addCable(s, end('p1', 'g:2', 'rear'), end('p2', 'g:2', 'rear'));
  const loop = addCable(s, end('p1', 'g:2', 'front'), end('p2', 'g:2', 'front')).cable;
  equal(traceCable(s, loop).length, 2);
});

test('issues: cables on missing ports and doubled sockets are reported', () => {
  const s = site();
  s.cables.push(
    { id: 'x', a: { device: 'srv', port: 'g:9' }, b: { device: 'sw' } },
    { id: 'y', a: { device: 'srv', port: 'g:1' }, b: { device: 'sw' } },
    { id: 'z', a: { device: 'srv', port: 'g:1' }, b: { device: 'bare' }, label: 'Z' }
  );
  const messages = findIssues(s, config).map((i) => i.message);
  equal(messages.length, 3);
  assert(messages[0].includes('no longer has'));
  assert(messages[1].includes('more than one cable'));
});

test('export: CSV quotes only what needs it', () => {
  equal(toCsv([['a', 'b,c', 'say "hi"'], [1, null, 'x\ny']]), 'a,"b,c","say ""hi"""\r\n1,,"x\ny"\r\n');
});

test('explorer: unsaved cards are placed without overlapping, saved ones stay put', () => {
  const cards = [
    { id: 'f', width: 300, height: 100 },
    { id: 'a', width: 300, height: 80 },
    { id: 'b', width: 300, height: 120 },
    { id: 'c', width: 300, height: 80 },
  ];
  const auto = arrange(cards, {}, 800);
  equal(auto.f, { x: 24, y: 24 });
  assert(auto.a.y >= 124 && auto.a.y === auto.b.y, 'first row sits below the focus');
  assert(auto.b.x >= auto.a.x + 300, 'cards in a row do not overlap');
  assert(auto.c.y >= auto.b.y + 120, 'a full row wraps below its tallest card');
  const kept = arrange(cards, { a: { x: 500, y: 400 } }, 800);
  equal(kept.a, { x: 500, y: 400 });
  assert(kept.b.y >= 480, 'new cards go below everything already placed');
});

test('explorer: removing a device forgets its saved positions', () => {
  const s = site();
  s.views = { explorer: { sw: { sw: { x: 1, y: 2 }, srv: { x: 3, y: 4 } }, srv: { srv: { x: 0, y: 0 } } } };
  removeDevice(s, 'srv');
  equal(s.views.explorer, { sw: { sw: { x: 1, y: 2 } } });
});

test('ports: a device that is not a switch gains a port when cabled without one', () => {
  const s = site();
  const bare = s.devices.find((d) => d.id === 'bare');
  const sw = s.devices.find((d) => d.id === 'sw');
  equal([growsPorts(bare), growsPorts(sw), growsPorts(s.devices.find((d) => d.id === 'p1'))], [true, false, false]);
  const first = growEnd(s, end('bare'), end('sw', 'g:1'));
  equal(bare.portGroups.map((g) => [g.count, g.speed, g.connector]), [[1, '10G', 'RJ45']], 'copies the port at the other end');
  assert(addCable(s, first, end('sw', 'g:1')).cable);
  const second = growEnd(s, end('bare'), end('sw', 'g:2'));
  equal([bare.portGroups.length, bare.portGroups[0].count, second.port], [1, 2, `${bare.portGroups[0].id}:2`], 'the same kind joins the group');
  growEnd(s, end('bare'), end('sw'), { speed: '25G', connector: 'SFP28' });
  equal(bare.portGroups.map((g) => g.count), [2, 1], 'the cable being drawn decides a different kind');
  equal(growEnd(s, end('sw'), first), { device: 'sw' }, 'a switch is left alone');
  equal(growEnd(s, end('srv', 'g:1'), first), { device: 'srv', port: 'g:1' }, 'a chosen port is kept');
  const srv = s.devices.find((d) => d.id === 'srv');
  equal([growEnd(s, end('srv'), end('bare')).port, srv.portGroups[0].count], ['g:3', 3], 'unknown kind still adds a port');
});

test('a breakout cable fans one trunk port out to several legs', () => {
  const s = parseSite({
    devices: [
      { id: 'core', name: 'core', kind: 'switch', portGroups: [{ id: 'q', count: 2, speed: '100G', connector: 'QSFP28' }] },
      { id: 'a', name: 'a', kind: 'server', portGroups: [{ id: 'p', count: 2, speed: '25G', connector: 'SFP28' }] },
      { id: 'b', name: 'b', kind: 'server', portGroups: [{ id: 'p', count: 1, speed: '25G', connector: 'SFP28' }] },
    ],
  }).site;
  const trunk = { device: 'core', port: 'q:1' };
  const bo = (lane) => ({ breakout: { id: 'bo1', lane, of: 3 } });
  const one = addCable(s, trunk, { device: 'a', port: 'p:1' }, bo(1)).cable;
  const two = addCable(s, trunk, { device: 'a', port: 'p:2' }, bo(2)).cable;
  assert(one && two, 'legs share the trunk port');
  equal(breakoutLegs(s, two).map((c) => c.breakout.lane), [1, 2]);
  equal(nextLane(s, one.breakout), 3);
  assert(addCable(s, trunk, { device: 'b', port: 'p:1' }).error, 'an ordinary cable cannot use the trunk port');
  assert(addCable(s, trunk, { device: 'a', port: 'p:1' }, bo(3)).error, 'a leg cannot use a port that is taken');
  assert(addCable(s, { device: 'core', port: 'q:2' }, { device: 'b', port: 'p:1' }, bo(3)).error, 'every leg starts at the trunk');
  const three = addCable(s, trunk, { device: 'b', port: 'p:1' }, bo(3)).cable;
  assert(three, 'third leg');
  assert(addCable(s, trunk, { device: 'b' }, bo(4)).error, 'no more legs than the cable has');
  equal(mismatch(s, config, one), null, 'QSFP28 to SFP28 is what a breakout is for');
  equal(findIssues(s, config).filter((i) => i.cable), [], 'sharing the trunk is not reported');
  equal(cablesAt(s, trunk).length, 3);

  equal(setCableEnd(s, two.id, 'a', { device: 'core', port: 'q:2' }), null, 'moving the trunk');
  equal(s.cables.map((c) => c.a.port), ['q:2', 'q:2', 'q:2'], 'moves every leg');
  equal(cableAt(s, trunk), null, 'and frees the old port');
  equal(setCableEnd(s, three.id, 'b', { device: 'b' }), null, 'a leg end moves by itself');
  equal(s.cables.map((c) => c.b.device), ['a', 'a', 'b']);

  removeCable(s, one.id);
  equal([s.cables.length, nextLane(s, two.breakout)], [2, 1], 'a removed leg frees its lane');
  removeBreakout(s, two);
  equal(s.cables.length, 0, 'the whole breakout can be removed');
});
