import { mergeConfig } from '../js/config.js';
import { importCables, looksLikeCables } from '../js/model/cable-import.js';
import { addCable } from '../js/model/cables.js';
import { parseCsv } from '../js/model/import.js';
import { scheduleCsv } from '../js/ui/schedule.js';
import { toCsv } from '../js/io/export.js';
import { equal, test } from './harness.js';

const config = mergeConfig(null).config;
const layout = () => ({
  rooms: [], racks: [], templates: [], cables: [],
  devices: [
    { id: 'sw', name: 'sw-1', kind: 'switch', portGroups: [{ id: 'g', count: 8, speed: '10G', connector: 'RJ45' }, { id: 'q', count: 1, speed: '100G', connector: 'QSFP28', prefix: 'q' }] },
    { id: 'a', name: 'web-1', hostname: 'web1.example', portGroups: [{ id: 'g', count: 2, speed: '10G', connector: 'RJ45' }, { id: 'p', count: 1, role: 'power', connector: 'C14' }] },
    { id: 'b', name: 'web-2' },
    { id: 'pp', name: 'pp-1', kind: 'patch-panel', portGroups: [{ id: 'g', count: 4, connector: 'RJ45' }] },
    { id: 'pdu', name: 'pdu-1', kind: 'pdu', portGroups: [{ id: 'o', count: 4, role: 'power', connector: 'C13' }] },
  ],
});
const run = (site, text) => importCables(site, config, parseCsv(text));

test('looksLikeCables tells a cable list from a device list', () => {
  equal([looksLikeCables(['Label', 'From', 'To']), looksLikeCables(['Name', 'From', 'To']), looksLikeCables(['Name', 'Rack'])], [true, false, false]);
});

test('importCables adds cables by device and port name, with details', () => {
  const site = layout();
  const r = run(site, 'Label,From,From port,To,To port,Type,Colour,Length,Notes\nC1,web-1,1,sw-1,3,cat6a,Green,2m,hello\n,WEB1.example,2,pp-1,2 (rear),,,,\n,web-2,,sw-1,,,,,\n');
  equal([r.created, r.updated, r.moved, r.notes], [3, 0, 0, []]);
  const [c1, c2, c3] = site.cables;
  equal([c1.a, c1.b, c1.label, c1.type, c1.color, c1.length, c1.notes], [{ device: 'a', port: 'g:1' }, { device: 'sw', port: 'g:3' }, 'C1', 'Cat6a', 'green', '2m', 'hello']);
  equal([c2.b, c3.a, c3.b], [{ device: 'pp', port: 'g:2', side: 'rear' }, { device: 'b' }, { device: 'sw' }]);
});

test('importCables reports rows it cannot use and changes nothing for them', () => {
  const site = layout();
  addCable(site, { device: 'a', port: 'g:1' }, { device: 'sw', port: 'g:1' });
  const r = run(site, 'From,From port,To,To port,Colour\nnobody,,sw-1,,\nweb-1,9,sw-1,2,\nweb-2,,sw-1,1,\nweb-1,,,,\nweb-2,,sw-1,5,mauve\n');
  equal([r.created, site.cables.length, r.notes.length], [1, 2, 5]);
  equal(r.notes.map((n) => n.replace(/^Line \d+: /, '').slice(0, 24)), ['skipped, no device is na', 'skipped, web-1 has no po', 'skipped: sw-1 · 1 alread', 'skipped, it needs both a', 'colour "mauve" is not on']);
  equal(run(layout(), 'Name,Rack\nx,1\n').error.includes('"From" and "To"'), true);
});

test('importCables updates a cable with the same ends, either way round, and keeps empty cells', () => {
  const site = layout();
  const { cable } = addCable(site, { device: 'a', port: 'g:1' }, { device: 'sw', port: 'g:1' }, { label: 'old', type: 'Cat6', labelA: 'at web' });
  const r = run(site, 'Label,From,From port,Label at from,To,To port,Type\nnew,sw-1,1,at switch,web-1,1,\n');
  equal([r.created, r.updated, site.cables.length], [0, 1, 1]);
  equal([cable.label, cable.type, cable.labelA, cable.labelB, cable.a.device], ['new', 'Cat6', 'at web', 'at switch', 'a']);
});

test('importCables moves a cable known by a unique label', () => {
  const site = layout();
  const { cable } = addCable(site, { device: 'a', port: 'g:1' }, { device: 'sw', port: 'g:1' }, { label: 'C7' });
  addCable(site, { device: 'a', port: 'g:2' }, { device: 'sw', port: 'g:2' });
  let r = run(site, 'Label,From,From port,To,To port\nC7,web-1,1,sw-1,6\n');
  equal([r.moved, r.created, cable.b, site.cables.length], [1, 0, { device: 'sw', port: 'g:6' }, 2]);
  r = run(site, 'Label,From,From port,To,To port\nC7,web-1,1,sw-1,2\n');
  equal([r.moved, cable.b.port, r.notes.length], [0, 'g:6', 1]);
});

test('importCables reads power cables and breakout legs', () => {
  const site = layout();
  const r = run(site, 'From,From port,To,To port,Breakout\nweb-1,1,pdu-1,1,\nsw-1,q1,web-1,1,Leg 1 of 4\nsw-1,q1,web-1,2,Leg 2 of 4\nsw-1,q1,web-2,,Leg 2 of 4\n');
  equal([r.created, r.notes.length], [3, 1]);
  const [power, l1, l2] = site.cables;
  equal([power.power, power.a.port, power.b.port], [true, 'p:1', 'o:1']);
  equal([l1.breakout.id === l2.breakout.id, l1.breakout.lane, l2.breakout.lane, l2.breakout.of, l1.a.port], [true, 1, 2, 4, 'q:1']);
});

test('an exported cable list imports back as updates only', () => {
  const site = layout();
  run(site, 'Label,From,From port,To,To port,Breakout\nC1,web-1,1,sw-1,3,\n,web-1,2,pp-1,1 (rear),\n,web-2,,sw-1,,\n,web-1,1,pdu-1,2,\n,sw-1,q1,web-2,,Leg 1 of 2\n');
  const before = JSON.stringify(site.cables);
  const r = importCables(site, config, parseCsv(toCsv(scheduleCsv(site, config))));
  equal([r.created, r.moved, r.updated, r.notes, JSON.stringify(site.cables) === before], [0, 0, 5, [], true]);
});
