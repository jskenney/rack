// The bundled examples must always load cleanly under the current schema.

import { DEFAULTS, mergeConfig } from '../js/config.js';
import { findIssues, parseSite } from '../js/model/schema.js';
import { assert, equal, test } from './harness.js';

const load = async (name) => (await fetch(`../examples/${name}`)).json();

for (const name of ['site.example.json', 'site.minimal.example.json']) {
  test(`examples: ${name} loads with no issues`, async () => {
    const result = parseSite(await load(name));
    assert(result.ok, result.errors?.join(' '));
    equal(findIssues(result.site, mergeConfig(null).config), []);
  });
}

test('examples: config.example.json matches the built-in defaults', async () => {
  const example = await load('config.example.json');
  equal(example, DEFAULTS);
  equal(mergeConfig(example).warnings, []);
});

test('the example template library loads', async () => {
  const { parseTemplates } = await import('../js/model/library.js');
  const parsed = parseTemplates(await load('templates.example.json'));
  assert(parsed.ok);
  equal(parsed.templates.length, 3);
});
