// The template designer page (DESIGN.md 5.25): builds the template library
// that templates.json, or the server behind `api.template_load`, provides to
// every layout. It uses the same template form and port layout designer as
// the main page, on a layout that holds nothing but templates.

import { kindOf, mergeConfig } from './config.js';
import { apiLoad, apiSave, clearSentToLogon, justSentToLogon, logonUrl, noteSentToLogon } from './io/api.js';
import { downloadJson } from './io/export.js';
import { fetchOptionalJson, readJsonFile } from './io/load.js';
import { GENERICS } from './model/generics.js';
import { newId } from './model/ids.js';
import { looksLikeTemplates, parseTemplates, templatesFile } from './model/library.js';
import { deviceHeight } from './model/placement.js';
import { describePortGroups, layoutBlocks, layoutExtent } from './model/ports.js';
import { emptySite } from './model/schema.js';
import { createStore } from './store.js';
import { confirmAction } from './ui/dialog.js';
import { h } from './ui/dom.js';
import { renderInspector } from './ui/inspector.js';
import { openLayoutDesigner, plate, plateFaces } from './ui/layout.js';

const $ = (id) => document.getElementById(id);
const WORK_KEY = 'rack:templates:work';
let store = null;
let api = null; // {save, logon} once the server gave us the library
let fromName = ''; // where the library on screen came from

function showMessage(text, kind = 'error', { actions = [], timeout = 0 } = {}) {
  const box = h('div', { class: `message ${kind}`, role: kind === 'error' ? 'alert' : 'status' },
    h('span', { text }),
    h('span', { class: 'message-actions' },
      actions.map((a) => h('button', { type: 'button', text: a.label, onclick: () => { box.remove(); a.run(); } })),
      h('button', { class: 'icon-button', type: 'button', 'aria-label': 'Dismiss', text: '×', onclick: () => box.remove() })));
  $('messages').append(box);
  if (timeout) setTimeout(() => box.remove(), timeout);
  return box;
}
const warn = (text) => showMessage(text, 'warning', { timeout: 6000 });

const siteOf = (templates) => ({ ...emptySite(), templates });

// ---- keeping unsaved work across a reload ----
function persist(state) {
  try {
    if (state.dirty) localStorage.setItem(WORK_KEY, JSON.stringify({ templates: state.site.templates, from: fromName }));
    else localStorage.removeItem(WORK_KEY);
  } catch { /* storage full or off: the page still works */ }
}
function loadWork() {
  try {
    const work = JSON.parse(localStorage.getItem(WORK_KEY) ?? 'null');
    const parsed = work && parseTemplates(work.templates);
    return parsed?.ok ? { templates: parsed.templates, from: typeof work.from === 'string' ? work.from : '' } : null;
  } catch {
    return null;
  }
}

// Network ports sit on the back of most equipment, so blocks added on this
// page start on the rear. Power ports and patch panels (which have both
// sides) are left alone, as is any block that already says its side.
function rearByDefault(template, known) {
  if (template.kind === 'patch-panel') return;
  for (const group of template.portGroups || []) {
    if (!known.has(group.id) && !group.face && group.role !== 'power') group.face = 'rear';
  }
}
/** A change from the template form: blocks it adds start on the rear. */
function changeWithRear(fn) {
  return store.change((draft) => {
    const known = new Set(draft.templates.flatMap((t) => (t.portGroups || []).map((g) => g.id)));
    const result = fn(draft);
    if (result !== false) for (const t of draft.templates) rearByDefault(t, known);
    return result;
  });
}

// ---- actions shared with the template form ----
const actions = {
  library: true, // the form shows what suits a library: no devices to apply to
  change: (fn) => changeWithRear(fn),
  select: (selection) => store.select(selection),
  refresh: () => store.set({}),
  warn,
  designLayout(type, id) {
    const find = (site) => site.templates.find((t) => t.id === id);
    if (!find(store.state.site)) return;
    openLayoutDesigner({
      getObj: () => find(store.state.site),
      getSite: () => store.state.site,
      edit: (fn) => store.change((draft) => fn(find(draft), draft)),
      defaultFace: 'rear',
      isTemplate: true,
      config: store.state.config,
      warn,
      undo: () => store.undo(),
    });
  },
  duplicateTemplate(id) {
    let copy;
    store.change((draft) => {
      const from = draft.templates.find((t) => t.id === id);
      if (!from) return false;
      copy = { ...structuredClone(from), id: newId('t'), name: `${from.name} copy` };
      // New block ids, so devices made from the copy are not taken for the original's.
      for (const group of copy.portGroups || []) group.id = newId('g');
      draft.templates.splice(draft.templates.indexOf(from) + 1, 0, copy);
    });
    if (copy) store.select({ type: 'template', id: copy.id });
  },
};

function addTemplate(proto, label) {
  let made;
  store.change((draft) => {
    made = { ...structuredClone(proto), id: newId('t'), name: `New ${label}` };
    for (const group of made.portGroups || []) group.id = newId('g');
    rearByDefault(made, new Set());
    draft.templates.push(made);
  });
  store.select({ type: 'template', id: made.id });
}

// ---- drawing ----
function renderList(state) {
  const { site, config, selected } = state;
  const starters = GENERICS.filter((g) => g.proto.kind !== 'blank');
  $('list').replaceChildren(
    h('h2', { text: `Templates${site.templates.length ? ` (${site.templates.length})` : ''}` }),
    site.templates.length
      ? h('ul', { class: 'plain-list' }, site.templates.map((t) =>
        h('li', null, h('button', {
          type: 'button', class: `chip${selected?.id === t.id ? ' selected' : ''}`, title: [t.manufacturer, t.model].filter(Boolean).join(' ') || null,
          onclick: () => store.select({ type: 'template', id: t.id }),
        }, h('span', { class: 'swatch', style: `background:${kindOf(config, t).color}` }), h('span', { class: 'chip-label', text: t.name })))))
      : h('p', { class: 'hint', text: 'None yet. Start one below.' }),
    h('h2', { text: 'New template' }),
    h('p', { class: 'hint', text: 'Start from the nearest kind, then set its model, hardware and ports.' }),
    h('ul', { class: 'plain-list' }, starters.map((g) =>
      h('li', null, h('button', { type: 'button', class: 'chip', onclick: () => addTemplate(g.proto, g.label) },
        h('span', { class: 'swatch', style: `background:${kindOf(config, g.proto).color}` }), h('span', { class: 'chip-label', text: g.label }))))));
}

function renderPreview(state) {
  const { site, config, selected } = state;
  const template = selected && site.templates.find((t) => t.id === selected.id);
  if (!template) {
    return $('preview').replaceChildren(h('div', { class: 'empty' },
      h('h2', { text: site.templates.length ? 'Select a template' : 'No templates yet' }),
      h('p', { text: 'A template describes one model of switch, server, patch panel or other device: its size, hardware and where its ports sit. Layouts offer every template in the library, and a device given a template’s model takes its port layout.' }),
      h('div', { class: 'empty-actions' }, h('button', { type: 'button', text: 'Open JSON', onclick: () => $('file-input').click() }))));
  }
  const ports = template.portGroups || [];
  // As large as shows the whole faceplate in the room there is, within reason.
  const cols = Math.max(1, ...plateFaces(template).map((face) => layoutExtent(layoutBlocks(template, face ?? undefined)).cols));
  const room = Math.min(1100, $('preview').clientWidth - 48) - 60;
  const cell = Math.max(16, Math.min(30, Math.floor(room / cols)));
  $('preview').replaceChildren(
    h('div', { class: 'tpl-card' },
      h('h2', { text: template.name }),
      h('p', { class: 'hint', text: [kindOf(config, template).label, `${deviceHeight(template)}U`, [template.manufacturer, template.model].filter(Boolean).join(' ')].filter(Boolean).join(' · ') }),
      ports.length
        ? [
            h('p', { class: 'summary', text: describePortGroups(template) }),
            plateFaces(template).map((face) => [
              face ? h('div', { class: 'ld-face', text: face === 'front' ? 'Front' : 'Rear' }) : null,
              h('div', { class: 'ld-scroll tpl-plate' }, plate(template, face, { cell })),
            ]),
          ]
        : h('p', { class: 'hint', text: 'No ports yet. Add them under Ports on the right (for example “24 x 10G SFP+, 2 x 100G QSFP28, 1 x 1G RJ45 (IPMI)”), then place them.' }),
      h('div', { class: 'form-actions' },
        h('button', { type: 'button', class: 'primary', text: 'Design layout…', onclick: () => actions.designLayout('template', template.id) }))));
}

function render() {
  const state = store.state;
  renderList(state);
  renderPreview(state);
  renderInspector($('inspector'), { site: state.site, config: state.config, selected: state.selected, editable: true, actions });
  $('undo').disabled = !state.canUndo;
  $('redo').disabled = !state.canRedo;
  $('source').textContent = fromName;
  $('save').textContent = api ? 'Save' : 'Save JSON';
  $('save').title = api ? 'Save the templates on the server. Shift+click saves a templates.json file instead.' : 'Save a templates.json file to put beside the page';
  const badge = $('save-state');
  badge.hidden = false;
  badge.textContent = state.dirty ? (api ? 'Changes not saved to the server' : 'Unsaved changes') : 'No unsaved changes';
  badge.classList.toggle('dirty', state.dirty);
  $('counts').textContent = `${state.site.templates.length} template${state.site.templates.length === 1 ? '' : 's'}`;
}

// ---- loading and saving ----
function goToLogon() {
  const url = logonUrl(api?.logon ?? store.state.config.api.logon, location.href);
  if (!url) return showMessage('No logon address is set in config.json ("api.logon").');
  noteSentToLogon();
  location.assign(url);
}

async function save(download) {
  const file = templatesFile(store.state.site.templates);
  if (!api || download) {
    downloadJson(file, 'templates.json');
    if (!api) store.markSaved();
    return;
  }
  const result = await apiSave(api.save, file);
  if (result.state === 'saved') {
    store.markSaved();
    return showMessage('Saved on the server.', 'info', { timeout: 4000 });
  }
  const keep = { label: 'Save a JSON file', run: () => save(true) };
  if (result.state === 'logon') {
    return showMessage('Not saved: you are no longer logged on. Your changes are kept in this browser.', 'error', { actions: [{ label: 'Log on', run: goToLogon }, keep] });
  }
  if (result.state === 'conflict') return showMessage('Not saved: the server has a newer copy of the templates. Your changes are kept in this browser.', 'error', { actions: [keep] });
  showMessage(`Not saved: ${result.error}. Your changes are kept in this browser.`, 'error', { actions: [keep] });
}

async function openFile(file) {
  const result = await readJsonFile(file);
  if (result.status !== 'ok') return showMessage(result.error);
  const parsed = parseTemplates(result.data);
  if (!parsed.ok) return showMessage(`${file.name} holds no templates. ${parsed.errors.slice(0, 3).join(' ')}`);
  const have = store.state.site.templates;
  if (!have.length) {
    fromName = file.name;
    return store.setSite(siteOf(parsed.templates), file.name, { dirty: Boolean(api) });
  }
  // With templates on screen, the file's are added; one with the same id replaces it.
  const ok = await confirmAction(`Add the ${parsed.templates.length} template${parsed.templates.length === 1 ? '' : 's'} from ${file.name}?`,
    'They are added to the ones here. A template with the same id as one here replaces it.', 'Add');
  if (!ok) return;
  store.change((draft) => {
    for (const t of parsed.templates) {
      const at = draft.templates.findIndex((x) => x.id === t.id);
      if (at >= 0) draft.templates[at] = t;
      else draft.templates.push(t);
    }
  });
}

function wire() {
  $('open').addEventListener('click', () => $('file-input').click());
  $('file-input').addEventListener('change', (e) => {
    const [file] = e.target.files;
    e.target.value = '';
    if (file) openFile(file);
  });
  $('save').addEventListener('click', (e) => save(e.shiftKey));
  $('rack-layout').addEventListener('click', () => location.assign('./'));
  $('undo').addEventListener('click', () => store.undo());
  $('redo').addEventListener('click', () => store.redo());
  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.target.closest('input, textarea, select') || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    if (e.shiftKey) store.redo();
    else store.undo();
  });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    const [file] = e.dataTransfer?.files ?? [];
    if (file) openFile(file);
  });
}

async function start() {
  const [configResult, fileResult] = await Promise.all([fetchOptionalJson('config.json'), fetchOptionalJson('templates.json')]);
  const { config, warnings } = mergeConfig(configResult.status === 'ok' ? configResult.data : null);
  if (config.theme === 'light' || config.theme === 'dark') document.documentElement.dataset.theme = config.theme;

  let found = fileResult.status === 'ok' ? { data: fileResult.data, from: 'templates.json' } : null;
  let notice = fileResult.status === 'error' ? fileResult.error : null;
  if (config.api.template_load) {
    const answer = await apiLoad(config.api.template_load, looksLikeTemplates);
    if (answer.state === 'layout') {
      clearSentToLogon();
      found = { data: answer.data, from: 'the server' };
      if (config.api.template_save) api = { save: config.api.template_save, logon: config.api.logon };
    } else if (answer.state === 'logon') {
      const url = logonUrl(config.api.logon, location.href);
      if (url && !justSentToLogon()) {
        noteSentToLogon();
        location.replace(url);
        return; // leaving the page
      }
      notice = url
        ? 'You were sent to log on, but the server still does not provide the templates. Working with files for now.'
        : 'The server wants you to log on, but no logon address is set in config.json ("api.logon"). Working with files for now.';
    } else if (answer.warning) notice = 'The server could not provide the templates. Working with files for now.';
  }

  store = createStore(config, { persist });
  store.subscribe(() => requestAnimationFrame(render));
  wire();
  warnings.forEach((w) => showMessage(w, 'warning'));
  if (notice) showMessage(notice, 'warning');

  let templates = [];
  if (found) {
    const parsed = parseTemplates(found.data);
    if (parsed.ok) {
      templates = parsed.templates;
      fromName = found.from;
    } else showMessage(`${found.from} could not be used. ${parsed.errors.slice(0, 3).join(' ')}`);
  }
  const work = loadWork();
  if (work) {
    const published = templates;
    const publishedFrom = fromName;
    fromName = work.from;
    store.setSite(siteOf(work.templates), work.from || 'Working copy', { dirty: true });
    showMessage('These are your unsaved template changes from this browser.', 'info', {
      actions: [{ label: 'Discard them', run: () => { fromName = publishedFrom; store.setSite(siteOf(published), publishedFrom || null); } }],
    });
  } else store.setSite(siteOf(templates), fromName || null);
  if (store.state.site.templates.length) store.select({ type: 'template', id: store.state.site.templates[0].id });
  render();
}

start();
