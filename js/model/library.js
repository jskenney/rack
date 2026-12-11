// The template library (DESIGN.md 2.6): templates that exist apart from any
// layout, in templates.json beside the page or behind `api.template_load`.
// A library template is offered in the palette; it is copied into a layout
// the first time a device is made from it there.

import { emptySite, parseSite } from './schema.js';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Whether parsed JSON is a template library: a list, or an object with a `templates` list. */
export const looksLikeTemplates = (data) => Array.isArray(data) || (isObject(data) && Array.isArray(data.templates));

const slug = (text) => String(text).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'template';

/**
 * Read a template library. Entries without an id get one from their name, so
 * the same file gives the same ids every time it is loaded.
 * @returns {{ok: true, templates: object[]} | {ok: false, errors: string[]}}
 */
export function parseTemplates(data) {
  if (!looksLikeTemplates(data)) return { ok: false, errors: ['A template file holds {"templates": [...]}.'] };
  const list = Array.isArray(data) ? data : data.templates;
  const used = new Set();
  const named = [];
  for (const entry of list) {
    if (!isObject(entry)) return { ok: false, errors: ['Every template must be an object.'] };
    const template = structuredClone(entry);
    let id = typeof template.id === 'string' && template.id ? template.id : `lib-${slug(template.name ?? '')}`;
    for (let n = 2; used.has(id); n++) id = `${id.replace(/-\d+$/, '')}-${n}`;
    used.add(id);
    named.push({ ...template, id });
  }
  const parsed = parseSite({ ...emptySite(), templates: named });
  return parsed.ok ? { ok: true, templates: parsed.site.templates } : { ok: false, errors: parsed.errors };
}

/** What is written to templates.json or sent to `api.template_save`. */
export const templatesFile = (templates) => ({ schema: 1, templates });

/**
 * Make sure a layout holds the library template with this id, copying it in
 * if it does not. Returns the layout's template, or undefined.
 */
export function adoptFromLibrary(site, library, id) {
  if (!id) return undefined;
  const mine = (site.templates || []).find((t) => t.id === id);
  if (mine) return mine;
  const theirs = (library || []).find((t) => t.id === id);
  if (!theirs) return undefined;
  const copy = structuredClone(theirs);
  (site.templates ??= []).push(copy);
  return copy;
}

/** Library templates the layout does not already hold a copy of. */
export const libraryOnly = (site, library) => (library || []).filter((t) => !(site.templates || []).some((x) => x.id === t.id));
