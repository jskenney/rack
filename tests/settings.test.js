import { DEFAULTS } from '../js/config.js';
import { changedKeys, fullSettings, parseGroups, parseList, settingsFile, settingsWarnings, slug } from '../js/model/settings.js';
import { equal, test } from './harness.js';

test('settings: the file holds only what differs from the defaults, and unknown keys', () => {
  equal(settingsFile(fullSettings(null)), {});
  const values = fullSettings({ title: 'Lab', mine: { a: 1 }, readOnly: false });
  values.api.save = '/api/save';
  values.speeds = [...DEFAULTS.speeds, '800G'];
  equal(settingsFile(values), { title: 'Lab', speeds: [...DEFAULTS.speeds, '800G'], api: { ...DEFAULTS.api, save: '/api/save' }, mine: { a: 1 } });
  equal(changedKeys(values, ['title', 'theme', 'speeds']), ['title', 'speeds']);
  // reading the file back gives the same settings
  equal(fullSettings(settingsFile(values)), values);
});

test('settings: list and id helpers', () => {
  equal([parseList(' RJ45, SFP+ ,,RJ45\nLC'), parseGroups('RJ45\nSFP, SFP+\n\n'), slug('  Patch Panel (rear) ')], [['RJ45', 'SFP+', 'LC'], [['RJ45'], ['SFP', 'SFP+']], 'patch-panel-rear']);
});

test('settings: warnings name what would not work', () => {
  equal(settingsWarnings(fullSettings(null)), []);
  const values = fullSettings(null);
  values.kinds = [{ id: 'server', label: 'Server' }, { id: 'server', label: 'Again' }, { id: '', label: 'x' }];
  values.api.logon = 'javascript:alert(1)';
  values.links = [{ label: 'Bad', url: 'ftp://x/{ip}' }, { label: 'Good', url: 'https://x/{ip}' }];
  values.labelSizes = [{ label: 'odd', width: '3', height: '1in' }];
  values.historyLimit = -1;
  const w = settingsWarnings(values);
  equal(w.map((x) => x.slice(0, 22)), ['Every kind needs an id', 'Two kinds share the id', 'These kinds have built', 'The log-on address mus', 'The link "Bad" is neve', 'The label size "odd" n', '"historyLimit" must be']);
});
