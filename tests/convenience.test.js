import { mergeConfig } from '../js/config.js';
import { copyDevices, duplicateRack, pasteDevices } from '../js/model/edit.js';
import { findIssues } from '../js/model/schema.js';
import { parseQuery, searchDevices, warrantyState } from '../js/model/search.js';
import { equal, test } from './harness.js';

const config = mergeConfig(null).config;
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const site = () => ({
  rooms: [], templates: [],
  racks: [{ id: 'r1', name: 'A1' }, { id: 'r2', name: 'A2' }],
  devices: [
    { id: 'a', name: 'web-1', kind: 'server', rack: 'r1', u: 10, height: 2, status: 'failed', owner: 'Ops Team', tags: ['prod'], serial: 'S1', warrantyEnds: day(-5) },
    { id: 'b', name: 'sw-1', kind: 'switch', rack: 'r1', u: 40, tags: ['prod', 'core'], warrantyEnds: day(20) },
    { id: 'c', name: 'spare-1', kind: 'server', warrantyEnds: day(400) },
    { id: 'p', name: 'pdu', kind: 'pdu', rack: 'r1', mount: 'left' },
  ],
  cables: [{ id: 'c1', a: { device: 'a' }, b: { device: 'b' }, label: 'L1' }, { id: 'c2', a: { device: 'a' }, b: { device: 'c' } }],
});
const names = (s, q) => searchDevices(s, config, q).map((d) => d.name);

test('filters: key:value narrows the search and combines with words', () => {
  const s = site();
  equal(parseQuery('web status:failed owner:"ops team" nope:x'), { words: ['web', 'nope:x'], filters: [{ key: 'status', value: 'failed' }, { key: 'owner', value: 'ops team' }] });
  equal(names(s, 'kind:server'), ['web-1', 'spare-1']);
  equal(names(s, 'kind:server status:failed'), ['web-1']);
  equal(names(s, 'tag:prod sw'), ['sw-1']);
  equal(names(s, 'rack:a1 no:serial'), ['sw-1', 'pdu']);
  equal(names(s, 'rack:none'), ['spare-1']);
  equal([names(s, 'warranty:expired'), names(s, 'warranty:soon'), names(s, 'warranty:500'), names(s, 'warranty:none')], [['web-1'], ['sw-1'], ['sw-1', 'spare-1'], ['pdu']]);
});

test('warranty: ended and ending-soon devices are listed as issues', () => {
  const s = site();
  equal(warrantyState(s.devices[1]).state, 'soon');
  equal(findIssues(s, config).filter((i) => i.notice).map((i) => i.device), ['a', 'b']);
  equal(findIssues(s, { ...config, warrantyWarnDays: 0 }).filter((i) => i.notice), []);
});

test('copy and paste: devices and the cables between them, without serials', () => {
  const s = site();
  const made = pasteDevices(s, config, copyDevices(s, ['a', 'b']), { rackId: 'r2' });
  equal(made.map((d) => [d.name, d.rack, d.u, d.serial]), [['web-1 copy', 'r2', 41, undefined], ['sw-1 copy', 'r2', 40, undefined]]);
  equal([s.cables.length, s.cables[2].a.device === made[0].id, s.cables[2].b.device === made[1].id, s.cables[2].label], [3, true, true, 'L1']);
});

test('duplicate rack: same positions, zero-U included, new names kept', () => {
  const s = site();
  const copy = duplicateRack(s, config, 'r1');
  const inCopy = s.devices.filter((d) => d.rack === copy.id);
  equal([copy.name, inCopy.map((d) => [d.name, d.u, d.mount])], ['A1 copy', [['web-1', 10, undefined], ['sw-1', 40, undefined], ['pdu', undefined, 'left']]]);
  equal(s.cables.length, 3);
});
