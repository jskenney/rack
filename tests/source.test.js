import { findByName, readAddress, resolveLoad } from '../js/io/source.js';
import { equal, test } from './harness.js';

const page = 'https://host.example/tools/rack/index.html?x=1';
const at = (value) => {
  const r = resolveLoad(value, page);
  return r && [r.url, r.fallback, r.filename];
};

test('load: a file name is looked up beside the page', () => {
  equal(at('file.json'), ['https://host.example/tools/rack/file.json', null, 'file.json']);
  equal(at('path/to/file.json'), ['https://host.example/tools/rack/path/to/file.json', null, 'file.json']);
  equal(at('/path/to/file.JSON'), ['https://host.example/path/to/file.JSON', null, 'file.JSON']);
});

test('load: a directory means the site.json inside it', () => {
  equal(at('path/to/dir/'), ['https://host.example/tools/rack/path/to/dir/site.json', null, 'site.json']);
  equal(at('/path/to/dir'), ['https://host.example/path/to/dir', 'https://host.example/path/to/dir/site.json', 'site.json']);
});

test('load: a full address on any host is used as it is', () => {
  equal(at('https://my.company.com/api/a/b/c'), ['https://my.company.com/api/a/b/c', 'https://my.company.com/api/a/b/c/site.json', 'site.json']);
  equal(at('http://other.example:8080/x/layout.json?rev=3'), ['http://other.example:8080/x/layout.json?rev=3', null, 'layout.json']);
  equal(at('https://my.company.com/api/c?id=7')[1], 'https://my.company.com/api/c/site.json?id=7');
});

test('load: nothing usable gives nothing', () => {
  equal([at(''), at('   '), at('javascript:alert(1)'), at('data:application/json,{}')], [null, null, null, null]);
});

test('address: options are read from the query', () => {
  const a = readAddress('https://h.example/r/?load=a.json&readonly=1&view=Explorer&device=web-01&rack=A1');
  equal([a.load.url, a.readOnly, a.view, a.device, a.rack], ['https://h.example/r/a.json', true, 'explorer', 'web-01', 'A1']);
  const b = readAddress('https://h.example/r/renamed.html?readonly=0&view=nonsense');
  equal([b.load, b.loadGiven, b.readOnly, b.view], [null, null, false, null]);
  equal(readAddress('https://h.example/r/?readonly').readOnly, true);
});

test('address: devices and racks are found by name, hostname or id', () => {
  const list = [{ id: 'd1', name: 'Web-01' }, { id: 'd2', name: 'db', hostname: 'db01.example' }];
  equal([findByName(list, 'web-01')?.id, findByName(list, 'DB01.example')?.id, findByName(list, 'd2')?.id, findByName(list, 'nope')], ['d1', 'd2', 'd2', null]);
});

test('address: ?racks= names several racks to show together', () => {
  equal(readAddress('https://h/app/?racks=107,%20114,,A1').racks, ['107', '114', 'A1']);
  equal(readAddress('https://h/app/').racks, []);
});

test('address: ?room= and a list in ?rack= choose racks to show', () => {
  const a = readAddress('https://h/app/?room=a&rack=114,108,107');
  equal([a.room, a.racks, a.rack], ['a', ['114', '108', '107'], null]);
  const b = readAddress('https://h/app/?room=Hall&rack=114');
  equal([b.racks, b.rack], [['114'], null], 'with a room, one rack is still a set');
  const c = readAddress('https://h/app/?rack=114');
  equal([c.racks, c.rack, c.room], [[], '114', null], 'one rack alone is selected among the rest');
  equal(readAddress('https://h/app/?room=Hall').racks, []);
});
