import { mergeConfig } from '../js/config.js';
import { clearSentToLogon, justSentToLogon, logonUrl, looksLikeLayout, noteSentToLogon } from '../js/io/api.js';
import { assert, equal, test } from './harness.js';

test('api: a reply is a rack layout only if it says so', () => {
  equal([{ racks: [] }, { devices: [], name: 'x' }, { schema: 1 }].map(looksLikeLayout), [true, true, true]);
  equal([{}, { error: 'not logged on' }, { racks: 'no' }, [], null, 'text', 3].map(looksLikeLayout), [false, false, false, false, false, false, false]);
});

test('api: the logon address must be a web address', () => {
  equal(logonUrl('/login', 'https://h.example/rack/'), 'https://h.example/login');
  equal(logonUrl('https://sso.example/in?app=rack', 'https://h.example/rack/'), 'https://sso.example/in?app=rack');
  equal([logonUrl('javascript:alert(1)', 'https://h/'), logonUrl('', 'https://h/'), logonUrl(null, 'https://h/')], [null, null, null]);
});

test('api: one trip to the logon page, not a loop', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  assert(!justSentToLogon(1000, storage), 'nothing sent yet');
  noteSentToLogon(1000, storage);
  assert(justSentToLogon(20_000, storage), 'back within a minute: do not go again');
  assert(!justSentToLogon(200_000, storage), 'much later it may try again');
  clearSentToLogon(storage);
  assert(!justSentToLogon(1500, storage), 'cleared once the layout loads');
});

test('api: config addresses are tidied', () => {
  equal(mergeConfig(null).config.api, { load: '', save: '', template_load: '', template_save: '', logon: '' });
  const merged = mergeConfig({ api: { load: ' /api/load ', save: 7 } });
  equal(merged.config.api, { load: '/api/load', save: '', template_load: '', template_save: '', logon: '' });
  assert(merged.warnings.some((w) => /"api"/.test(w)), 'a non-text address is reported');
});
