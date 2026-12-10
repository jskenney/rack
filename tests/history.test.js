import { describeChanges, emptyPending, historyFor, trackChanges, withHistoryEntry } from '../js/model/history.js';
import { equal, test } from './harness.js';

const base = () => ({
  name: 'Lab', rooms: [], templates: [],
  racks: [{ id: 'r1', name: 'A1' }, { id: 'r2', name: 'A2' }],
  devices: [{ id: 'd1', name: 'web-1', rack: 'r1', u: 5, status: 'active' }, { id: 'd2', name: 'sw-1', rack: 'r1', u: 40 }],
  cables: [{ id: 'c1', a: { device: 'd1' }, b: { device: 'd2' } }],
});
const edit = (site, pending, fn) => { const before = structuredClone(site); fn(site); trackChanges(pending, before, site); };
const texts = (site, pending) => describeChanges(site, pending).map((c) => c.text);

test('history: moves, edits, additions and removals are described', () => {
  const s = base(); const p = emptyPending();
  edit(s, p, (x) => { Object.assign(x.devices[0], { rack: 'r2', u: 9, status: 'spare', cpus: [{}] }); });
  edit(s, p, (x) => { x.devices.push({ id: 'd3', name: 'new-1' }); x.cables = []; x.racks[1].name = 'B1'; });
  equal(texts(s, p), [
    'Rack B1: renamed from “A2”',
    'web-1: moved from rack A1 U5 to rack B1 U9; status “active” → “spare”; CPUs changed',
    'new-1 added (unracked)',
    'Cable web-1 ↔ sw-1 removed',
  ]);
});

test('history: an edit that is undone, or made and then removed, leaves no trace', () => {
  const s = base(); const p = emptyPending();
  edit(s, p, (x) => { x.devices[0].u = 7; });
  edit(s, p, (x) => { x.devices[0].u = 5; });
  edit(s, p, (x) => { x.devices.push({ id: 'd9', name: 'temp' }); });
  edit(s, p, (x) => { x.devices.pop(); });
  equal(texts(s, p), []);
  equal(withHistoryEntry(s, p, { at: 't', revision: 2 }), []);
});

test('history: an entry is added on save, capped, and found per device', () => {
  const s = base(); const p = emptyPending();
  edit(s, p, (x) => { x.devices[1].u = 41; x.cables[0].label = 'L1'; });
  s.history = [{ at: 'old', revision: 1, changes: [{ text: 'x', ids: [] }] }];
  const h = withHistoryEntry(s, p, { at: 'now', by: 'kim', revision: 2, limit: 1 });
  equal([h.length, h[0].by, h[0].revision, h[0].changes.map((c) => c.text)],
    [1, 'kim', 2, ['sw-1: moved from rack A1 U40 to rack A1 U41', 'Cable “L1” web-1 ↔ sw-1: details changed']]);
  s.history = h;
  equal(historyFor(s, 'd1').map((x) => x.text), ['Cable “L1” web-1 ↔ sw-1: details changed']);
  equal(withHistoryEntry(s, p, { limit: 0 }), h);
});
