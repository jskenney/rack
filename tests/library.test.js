import { mergeConfig } from '../js/config.js';
import { templateProto, addDevice } from '../js/model/edit.js';
import { adoptFromLibrary, libraryOnly, looksLikeTemplates, parseTemplates, templatesFile } from '../js/model/library.js';
import { emptySite } from '../js/model/schema.js';
import { pickColumns } from '../js/ui/transfer.js';
import { assert, equal, test } from './harness.js';

test('a template library is a list or {templates}, and entries get stable ids', () => {
  assert(looksLikeTemplates([]) && looksLikeTemplates({ templates: [] }));
  assert(!looksLikeTemplates({ error: 'not logged on' }) && !looksLikeTemplates(null));
  const a = parseTemplates({ templates: [{ name: 'Big Switch' }, { name: 'Big switch' }, { id: 'x', name: 'Server' }] });
  assert(a.ok);
  equal(a.templates.map((t) => t.id), ['lib-big-switch', 'lib-big-switch-2', 'x']);
  equal(parseTemplates([{ name: 'Big Switch' }]).templates[0].id, 'lib-big-switch');
  assert(!parseTemplates({ templates: ['nope'] }).ok);
  assert(!parseTemplates({ racks: [] }).ok);
  equal(templatesFile(a.templates).templates.length, 3);
});

test('a library template is copied into the layout when first used, once', () => {
  const library = parseTemplates([{ id: 't1', name: 'Switch', kind: 'switch', model: 'S1', portGroups: [{ id: 'g', count: 4, connector: 'RJ45' }] }]).templates;
  const site = emptySite();
  equal(libraryOnly(site, library).length, 1);
  adoptFromLibrary(site, library, templateProto(library[0]).template);
  const device = addDevice(site, templateProto(library[0]));
  equal([site.templates.length, device.template, device.portGroups[0].id], [1, 't1', 'g']);
  site.templates[0].name = 'Mine';
  equal(adoptFromLibrary(site, library, 't1').name, 'Mine'); // the layout's copy wins
  equal([site.templates.length, libraryOnly(site, library).length], [1, 0]);
  equal(adoptFromLibrary(site, library, 'nope'), undefined);
});

test('config: template addresses and the start-over switch', () => {
  const { config } = mergeConfig({ api: { load: '/l', template_load: ' /t ', template_save: '/ts' }, startOver: false });
  equal(config.api, { load: '/l', save: '', template_load: '/t', template_save: '/ts', logon: '' });
  equal([config.startOver, mergeConfig(null).config.startOver], [false, true]);
});

test('export keeps only the chosen fields, in the file\'s own order', () => {
  const rows = [['Name', 'Rack', 'U'], ['a', '107', 3], ['b', '108', 9]];
  equal(pickColumns(rows, ['U', 'Name']), [['Name', 'U'], ['a', 3], ['b', 9]]);
  equal(pickColumns(rows, []), [[], [], []]);
});
