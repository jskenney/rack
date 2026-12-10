import { mergeConfig } from '../js/config.js';
import { cancelPlannedMove, carryOutAllMoves, carryOutMove, planMove, plannedBlockers, removeRack } from '../js/model/edit.js';
import {
  applyBefore, beforeOf, canRestoreBefore, describeChanges, emptyPending, restoreBefore, trackChanges, withHistoryEntry,
} from '../js/model/history.js';
import { findIssues } from '../js/model/schema.js';
import { assert as ok, equal, test } from './harness.js';

const config = mergeConfig(null).config;
const site = () => ({
  name: 'T', rooms: [], templates: [], cables: [],
  racks: [{ id: 'r1', name: 'A' }, { id: 'r2', name: 'B' }],
  devices: [
    { id: 'd1', name: 'one', rack: 'r1', u: 10, height: 2 },
    { id: 'd2', name: 'two', rack: 'r1', u: 20 },
    { id: 'd3', name: 'three' },
  ],
});
const dev = (s, id) => s.devices.find((d) => d.id === id);

test('a planned move leaves the device where it is until it is carried out', () => {
  const s = site();
  ok(planMove(s, config, 'd1', 'r2', 5));
  equal([dev(s, 'd1').rack, dev(s, 'd1').u], ['r1', 10]);
  equal(dev(s, 'd1').planned, { rack: 'r2', u: 5 });
  ok(carryOutMove(s, config, 'd1'));
  equal([dev(s, 'd1').rack, dev(s, 'd1').u, dev(s, 'd1').planned], ['r2', 5, undefined]);
});

test('a plan may point at an occupied space, but cannot be carried out until it is free', () => {
  const s = site();
  ok(planMove(s, config, 'd2', 'r1', 10));
  equal(plannedBlockers(s, dev(s, 'd2')).map((d) => d.id), ['d1']);
  ok(!carryOutMove(s, config, 'd2'));
  equal(dev(s, 'd2').u, 20);
  ok(findIssues(s, config).some((i) => /no move planned/.test(i.message)));
  ok(planMove(s, config, 'd1', 'r2', 1));
  ok(!findIssues(s, config).some((i) => /no move planned/.test(i.message)));
  equal(carryOutAllMoves(s, config), 2); // d1 leaves first, then d2 takes its place
  equal([dev(s, 'd1').rack, dev(s, 'd2').u], ['r2', 10]);
});

test('planning: outside the rack is refused, the current place cancels, and a removed rack drops the plan', () => {
  const s = site();
  ok(!planMove(s, config, 'd1', 'r2', 42)); // 2U at U42 of a 42U rack
  ok(planMove(s, config, 'd3', 'r2')); // unracked device, first free space
  ok(Number.isInteger(dev(s, 'd3').planned.u));
  ok(planMove(s, config, 'd1', 'r2', 5));
  ok(planMove(s, config, 'd1', 'r1', 10));
  equal(dev(s, 'd1').planned, undefined);
  ok(planMove(s, config, 'd1', 'r2', 5));
  ok(cancelPlannedMove(s, 'd1'));
  ok(planMove(s, config, 'd1', 'r2', 5));
  removeRack(s, 'r2');
  equal(dev(s, 'd1').planned, undefined);
});

test('two plans for the same space are reported, and history words name the plan', () => {
  const s = site();
  const before = structuredClone(s);
  planMove(s, config, 'd1', 'r2', 5);
  planMove(s, config, 'd2', 'r2', 6);
  ok(findIssues(s, config).some((i) => /both planned/.test(i.message)));
  const pending = trackChanges(emptyPending(), before, s);
  ok(describeChanges(s, pending).some((c) => c.text === 'one: move to rack B U5 planned'));
  const saved = structuredClone(s);
  carryOutMove(s, config, 'd1');
  const text = describeChanges(s, trackChanges(emptyPending(), saved, s))[0].text;
  equal(text, 'one: moved from rack A U10 to rack B U5');
});

// One save: apply `edit`, then stamp the entry as the app does.
function save(s, revision, edit, options = {}) {
  const before = structuredClone(s);
  edit(s);
  const pending = trackChanges(emptyPending(), before, s);
  s.history = withHistoryEntry(s, pending, { at: `2026-01-0${revision}T00:00:00Z`, revision, ...options });
  s.revision = revision;
}

test('every history entry has a place for a name', () => {
  const s = site();
  save(s, 1, (x) => { x.devices[0].u = 12; });
  equal(s.history[0].by, '');
  save(s, 2, (x) => { x.devices[0].u = 14; }, { by: 'Pat' });
  equal(s.history[1].by, 'Pat');
});

test('restoring to before a save undoes it and every later one', () => {
  const s = site();
  const original = structuredClone(s);
  save(s, 1, (x) => { x.devices[0].u = 12; x.name = 'Renamed'; });
  const afterFirst = structuredClone({ ...s, history: undefined, revision: undefined });
  save(s, 2, (x) => {
    x.devices = x.devices.filter((d) => d.id !== 'd2');
    x.devices.push({ id: 'd9', name: 'new', rack: 'r2', u: 3 });
    x.cables.push({ id: 'c1', a: { device: 'd1' }, b: { device: 'd9' } });
  });
  ok(canRestoreBefore(s, 1));
  const copy = structuredClone(s);
  ok(restoreBefore(copy, 1));
  equal(copy.devices.map((d) => d.id).sort(), ['d1', 'd2', 'd3']);
  equal(copy.cables, afterFirst.cables);
  equal(dev(copy, 'd1').u, 12);
  equal(copy.history.length, 2); // the record of what happened is kept
  ok(restoreBefore(s, 0));
  equal(s.name, 'T');
  equal(s.devices.map((d) => [d.id, d.u]).sort(), original.devices.map((d) => [d.id, d.u]).sort());
});

test('only the newest saves stay restorable, and unsaved changes can be put back', () => {
  const s = site();
  for (let i = 1; i <= 4; i++) save(s, i, (x) => { x.devices[0].u = 10 + i; }, { rollbackDepth: 2 });
  equal(s.history.map((e) => 'before' in e), [false, false, true, true]);
  ok(!canRestoreBefore(s, 1));
  ok(canRestoreBefore(s, 2));
  ok(!canRestoreBefore(s, 9));
  const saved = structuredClone(s);
  s.devices[1].u = 30;
  s.devices.push({ id: 'dx', name: 'x' });
  const pending = trackChanges(emptyPending(), saved, s);
  applyBefore(s, beforeOf(s, pending));
  equal(s.devices, saved.devices);
  save(s, 5, (x) => { x.devices[0].u = 2; }, { rollbackDepth: 0 });
  ok(s.history.every((e) => !('before' in e)));
});
