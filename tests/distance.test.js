import { mergeConfig } from '../js/config.js';
import { estimateLength } from '../js/model/distance.js';
import { equal, test } from './harness.js';

const config = mergeConfig(null).config;
const site = () => ({
  rooms: [{ id: 'm', name: 'Room', cols: 6, rows: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }] }],
  racks: [{ id: 'r1', name: '1', row: 'A', col: 1 }, { id: 'r2', name: '2', row: 'A', col: 4 }, { id: 'r3', name: '3', row: 'B', col: 4 }, { id: 'r4', name: '4' }],
  devices: [
    { id: 'a', name: 'a', rack: 'r1', u: 40 }, { id: 'b', name: 'b', rack: 'r1', u: 10 }, { id: 'c', name: 'c', rack: 'r2', u: 40 },
    { id: 'd', name: 'd', rack: 'r3', u: 1 }, { id: 'e', name: 'e', rack: 'r4', u: 1 }, { id: 'f', name: 'f' },
  ],
  cables: [], templates: [],
});
const len = (x, y) => estimateLength(site(), config, { a: { device: x }, b: { device: y } });

test('cable length estimate: same rack, along a row, across rows, and unknown', () => {
  equal(len('a', 'b'), 2.5); // 30U = 1.33 m, + 0.6 + 0.5 slack
  equal(len('a', 'c'), 3.5); // 2 x 0.11 up, 3 spaces = 1.8, + 0.6 + 0.5
  equal(len('c', 'd'), 4.5); // 0.11 + 1.84 down, one row = 1.2, + 0.6 + 0.5
  equal([len('a', 'e'), len('a', 'f')], [null, null]);
});
