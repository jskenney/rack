// The settings designer page (DESIGN.md 5.28): builds the config.json that
// overrides this program's defaults. Every setting is shown with its current
// value; the file that is saved holds only what differs from the defaults.

import { DEFAULTS, mergeConfig } from './config.js';
import { downloadJson } from './io/export.js';
import { fetchOptionalJson, readJsonFile } from './io/load.js';
import { BUILT_IN_KINDS, changedKeys, fullSettings, parseGroups, parseList, settingsFile, settingsWarnings, slug } from './model/settings.js';
import { confirmAction } from './ui/dialog.js';
import { h } from './ui/dom.js';
import { LABEL_FIELDS } from './ui/labels.js';

const $ = (id) => document.getElementById(id);
const WORK_KEY = 'rack:config:work';
let values = fullSettings(null); // every setting, defaults included
let fromName = ''; // where the settings on screen came from
let dirty = false; // changed since they were opened or saved
let current = 'general';

function showMessage(text, kind = 'error', { timeout = 0 } = {}) {
  const box = h('div', { class: `message ${kind}`, role: kind === 'error' ? 'alert' : 'status' },
    h('span', { text }),
    h('span', { class: 'message-actions' },
      h('button', { class: 'icon-button', type: 'button', 'aria-label': 'Dismiss', text: '×', onclick: () => box.remove() })));
  $('messages').append(box);
  if (timeout) setTimeout(() => box.remove(), timeout);
}

// ---- keeping unsaved work across a reload ----
function persist() {
  try {
    if (dirty) localStorage.setItem(WORK_KEY, JSON.stringify({ config: settingsFile(values), from: fromName }));
    else localStorage.removeItem(WORK_KEY);
  } catch { /* storage full or off: the page still works */ }
}
function loadWork() {
  try {
    const work = JSON.parse(localStorage.getItem(WORK_KEY) ?? 'null');
    return work && work.config && typeof work.config === 'object' && !Array.isArray(work.config)
      ? { config: work.config, from: typeof work.from === 'string' ? work.from : '' }
      : null;
  } catch {
    return null;
  }
}

/** A value changed: keep it, and show the file it makes. `redraw` also rebuilds the form. */
function changed(redraw = false) {
  dirty = true;
  persist();
  if (redraw) renderForm();
  renderSide();
}

// ---- form controls ----
const row = (label, control, hint) =>
  h('label', { class: 'cfg-row' }, h('span', { class: 'cfg-label', text: label }), control, hint ? h('span', { class: 'hint', text: hint }) : null);

function textInput(get, set, { placeholder = '', name } = {}) {
  const input = h('input', { type: 'text', value: get() ?? '', placeholder, name, autocomplete: 'off', spellcheck: false });
  input.addEventListener('input', () => { set(input.value); changed(); });
  return input;
}
function numberInput(get, set, { min = 0, step = 1, name } = {}) {
  const input = h('input', { type: 'number', value: String(get() ?? ''), min, step, name });
  input.addEventListener('input', () => {
    const n = Number(input.value);
    if (input.value !== '' && Number.isFinite(n)) { set(n); changed(); }
  });
  return input;
}
function checkbox(get, set, name) {
  const input = h('input', { type: 'checkbox', checked: Boolean(get()), name });
  input.addEventListener('change', () => { set(input.checked); changed(); });
  return input;
}
function select(get, set, options, name) {
  const value = get() ?? '';
  const all = options.some((o) => o.value === value) ? options : [...options, { value, label: `${value} (not in the list)` }];
  const input = h('select', { name }, all.map((o) => h('option', { value: o.value, text: o.label, selected: o.value === value })));
  input.addEventListener('change', () => { set(input.value); changed(); });
  return input;
}
function colorInput(get, set, name) {
  const value = get();
  const input = h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(value || '') ? value : '#888888', name });
  input.addEventListener('input', () => { set(input.value); changed(); });
  return input;
}
/** A list of words, typed with commas between them. */
function listInput(key, name) {
  const input = h('input', { type: 'text', value: (values[key] || []).join(', '), name: name || key, autocomplete: 'off', spellcheck: false });
  input.addEventListener('change', () => { values[key] = parseList(input.value); input.value = values[key].join(', '); changed(); });
  return input;
}
const choices = (list, none = '—') => [{ value: '', label: none }, ...list.map((x) => ({ value: x, label: x }))];

// A column reads and writes one cell of an item; an empty cell removes the key.
const field = (key) => ({
  get: (item) => item[key],
  set: (item, v) => { if (v === '' || v == null) delete item[key]; else item[key] = v; },
});

/**
 * A list of objects as a table, one row each, with add, remove and reorder.
 * @param {string} key the setting
 * @param {{label: string, type?: string, options?: () => object[], get?: Function, set?: Function, key?: string, placeholder?: string}[]} cols
 * @param {() => object} blank a new row
 */
function table(key, cols, blank, addLabel = 'Add') {
  const list = values[key];
  const move = (i, by) => { const [x] = list.splice(i, 1); list.splice(i + by, 0, x); changed(true); };
  const cell = (item, col, i) => {
    const { get, set } = col.key ? field(col.key) : col;
    const g = () => get(item);
    const s = (v) => set(item, v);
    const name = `${key}:${i}:${col.key || col.label}`;
    if (col.type === 'color') return colorInput(g, s, name);
    if (col.type === 'number') return numberInput(g, (v) => s(v), { min: col.min ?? 0, name });
    if (col.options) return select(g, s, col.options(), name);
    return textInput(g, s, { placeholder: col.placeholder, name });
  };
  // One cell can change another (a name fills in the id): show what is recorded.
  const sync = (e, item, all) => {
    [...e.currentTarget.cells].forEach((td, c) => {
      const input = td.querySelector('input[type=text]');
      if (!input || (!all && input === e.target)) return;
      const { get } = cols[c].key ? field(cols[c].key) : cols[c];
      input.value = get(item) ?? '';
    });
  };
  return h('div', { class: 'cfg-table-wrap' },
    h('table', { class: 'cfg-table', 'data-key': key },
      h('thead', null, h('tr', null, cols.map((c) => h('th', { text: c.label })), h('th', { 'aria-label': 'Order and remove' }))),
      h('tbody', null, list.map((item, i) => h('tr', { oninput: (e) => sync(e, item, false), onchange: (e) => sync(e, item, true) },
        cols.map((col) => h('td', null, cell(item, col, i))),
        h('td', { class: 'cfg-row-actions' },
          h('button', { type: 'button', class: 'small', text: '↑', title: 'Move up', 'aria-label': 'Move up', disabled: i === 0, onclick: () => move(i, -1) }),
          h('button', { type: 'button', class: 'small', text: '↓', title: 'Move down', 'aria-label': 'Move down', disabled: i === list.length - 1, onclick: () => move(i, 1) }),
          h('button', { type: 'button', class: 'small', text: '×', title: 'Remove', 'aria-label': 'Remove', onclick: () => { list.splice(i, 1); changed(true); } })))))),
    h('button', { type: 'button', class: 'small', text: addLabel, 'data-add': key, onclick: () => { list.push(blank()); changed(true); } }));
}

// An id is filled in from the label the first time the label is typed.
const idColumn = {
  label: 'Id', placeholder: 'from the name',
  get: (item) => item.id,
  set: (item, v) => { item.id = slug(v); },
};
const labelColumn = {
  label: 'Name',
  get: (item) => item.label,
  set: (item, v) => { if (!item.id || item.id === slug(item.label)) item.id = slug(v); item.label = v; },
};

const SHAPES = ['none', 'circle', 'ring', 'square', 'triangle', 'diamond'].map((x) => ({ value: x, label: x }));
const kindColumns = () => [
  { label: 'Name', key: 'label' },
  { label: 'Speed', key: 'speed', options: () => choices(values.speeds, 'any') },
  { label: 'Connector', key: 'connector', options: () => choices(values.connectors, 'any') },
  { label: 'Cable type', key: 'type', options: () => choices(values.cableTypes) },
  { label: 'Colour', key: 'color', options: () => choices(values.cableColors) },
];
// A breakout cable fans one plug out into several: its three cells live under `breakout`.
const breakoutColumn = (label, key, options, type) => ({
  label, type, options, min: 2,
  get: (item) => item.breakout?.[key],
  set: (item, v) => {
    const b = { ...(item.breakout || {}) };
    if (v === '' || v == null) delete b[key]; else b[key] = v;
    if (key === 'count' && !(v >= 2)) delete item.breakout;
    else if (Object.keys(b).length) item.breakout = b;
    else delete item.breakout;
  },
});

// The buttons of the layout page, as config.json "buttons" names them ("startOver" is its own setting).
const BUTTON_GROUPS = [
  ['Top bar', [['sidebar', 'Show or hide the left panel (☰)'], ['views', 'Floor / Racks / Cables / Explorer'], ['showCables', 'Show cables: All / Selected / None'], ['frontRear', 'Front / Rear'],
    ['search', 'Search box'], ['filter', 'Filter button'], ['undoRedo', 'Undo and Redo'], ['addRack', 'Add rack'], ['zoom', 'Zoom'], ['open', 'Open JSON'], ['save', 'Save JSON']]],
  ['Empty page', [['create', 'Create a rack'], ['example', 'Load the example']]],
  ['Bottom bar', [['layer', 'Cabling: Network / Power'], ['planned', 'Hide planned'], ['startOver', 'Start over'], ['history', 'History'], ['import', 'Import'], ['export', 'Export'],
    ['templates', 'Templates'], ['settings', 'Settings'], ['labels', 'Labels'], ['reports', 'Reports'], ['print', 'Print'], ['issues', 'Issues list']]],
];
function setButtons(on) {
  for (const key of Object.keys(values.buttons)) values.buttons[key] = on;
  values.startOver = on;
  changed(true);
}

/** The sections: which settings each holds, and its form. */
const SECTIONS = [
  {
    id: 'general', label: 'General', keys: ['title', 'readOnly', 'theme', 'defaultRackHeight', 'uNumbering', 'showNewLayoutLabel', 'showSource', 'sidebarClosed'],
    body: () => [
      row('Title', textInput(() => values.title, (v) => { values.title = v; }, { name: 'title' }), 'Shown in the browser tab.'),
      row('Read-only', checkbox(() => values.readOnly, (v) => { values.readOnly = v; }, 'readOnly'), 'Visitors can look, search and export, but not change anything.'),
      row('"New layout" label', checkbox(() => values.showNewLayoutLabel, (v) => { values.showNewLayoutLabel = v; }, 'showNewLayoutLabel'), 'Show "New layout" beside the name of a layout started from nothing.'),
      row('Where the layout came from', checkbox(() => values.showSource, (v) => { values.showSource = v; }, 'showSource'), 'Show the file name, site.json or the address the layout was loaded from beside its name.'),
      row('Left panel', checkbox(() => values.sidebarClosed, (v) => { values.sidebarClosed = v; }, 'sidebarClosed'), 'Start with the left panel closed; the ☰ button opens it. Once a visitor has used that button, their own choice is remembered instead.'),
      row('Theme', select(() => values.theme, (v) => { values.theme = v; }, [{ value: 'auto', label: 'Follow the browser' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }], 'theme')),
      row('New rack height (U)', numberInput(() => values.defaultRackHeight, (v) => { values.defaultRackHeight = Math.round(v); }, { min: 1, name: 'defaultRackHeight' })),
      row('U numbering', select(() => values.uNumbering, (v) => { values.uNumbering = v; }, [{ value: 'bottom-up', label: 'U1 at the bottom' }, { value: 'top-down', label: 'U1 at the top' }], 'uNumbering')),
    ],
  },
  {
    id: 'buttons', label: 'Buttons', keys: ['buttons', 'startOver'],
    body: () => [
      h('p', { class: 'hint', text: 'Untick a button to hide it on the layout page. This tidies the page; it does not stop anyone: keyboard shortcuts and dropping a file still work. Use Read-only (under General) to stop changes.' }),
      ...BUTTON_GROUPS.flatMap(([title, items]) => [
        h('h3', { text: title }),
        h('div', { class: 'cfg-checks' }, items.map(([key, label]) => {
          const get = () => (key === 'startOver' ? values.startOver : values.buttons[key]);
          const box = checkbox(get, (v) => { if (key === 'startOver') values.startOver = v; else values.buttons[key] = v; }, `button:${key}`);
          return h('label', null, box, h('span', { text: label }));
        })),
      ]),
      h('div', { class: 'cfg-bulk' },
        h('button', { type: 'button', class: 'small', text: 'Show all', onclick: () => setButtons(true) }),
        h('button', { type: 'button', class: 'small', text: 'Hide all', onclick: () => setButtons(false) })),
    ],
  },
  {
    id: 'kinds', label: 'Device kinds', keys: ['kinds'],
    body: () => [
      h('p', { class: 'hint', text: `What a device can be, and its colour in the rack. Layouts record the id, so change a name freely but keep ids that are in use. The ids ${BUILT_IN_KINDS.join(', ')} have built-in behaviour.` }),
      table('kinds', [labelColumn, idColumn, { label: 'Colour', key: 'color', type: 'color' }], () => ({ id: '', label: '', color: '#6b7280' }), 'Add kind'),
    ],
  },
  {
    id: 'statuses', label: 'Statuses', keys: ['statuses', 'severities', 'warrantyWarnDays'],
    body: () => [
      h('p', { class: 'hint', text: 'A device\'s status is drawn as a small marker; the shape tells statuses apart without relying on colour. Layouts record the id.' }),
      table('statuses', [labelColumn, idColumn, { label: 'Colour', key: 'color', type: 'color' }, { label: 'Marker', key: 'shape', options: () => SHAPES }], () => ({ id: '', label: '', color: '#8a8f98', shape: 'circle' }), 'Add status'),
      h('h3', { text: 'Alert colours' }),
      ...['info', 'warning', 'critical'].map((s) => row(s[0].toUpperCase() + s.slice(1), colorInput(() => values.severities[s], (v) => { values.severities[s] = v; }, `severity:${s}`))),
      h('h3', { text: 'Warranty' }),
      row('Warn this many days before a warranty ends', numberInput(() => values.warrantyWarnDays, (v) => { values.warrantyWarnDays = Math.round(v); }, { name: 'warrantyWarnDays' }), '0 never warns.'),
    ],
  },
  {
    id: 'ports', label: 'Ports', keys: ['connectors', 'connectorCompatibility', 'speeds', 'powerConnectors'],
    body: () => {
      const groups = h('textarea', { rows: Math.max(4, values.connectorCompatibility.length + 1), name: 'connectorCompatibility', spellcheck: false },
        values.connectorCompatibility.map((g) => g.join(', ')).join('\n'));
      groups.addEventListener('change', () => { values.connectorCompatibility = parseGroups(groups.value); changed(); });
      return [
        h('p', { class: 'hint', text: 'Lists are typed with commas between the entries.' }),
        row('Connectors', listInput('connectors')),
        row('Speeds', listInput('speeds')),
        row('Power connectors', listInput('powerConnectors')),
        row('Connectors that fit one another', groups, 'One group per line. A cable between two connectors that share no group is flagged as a mismatch.'),
      ];
    },
  },
  {
    id: 'cables', label: 'Cables', keys: ['cableTypes', 'cableColors', 'cableKinds', 'powerCableKinds', 'measure'],
    body: () => [
      row('Cable types', listInput('cableTypes')),
      row('Cable colours', listInput('cableColors'), 'Colour names (blue, red, green, yellow, orange, purple, black, white, grey) or any CSS colour.'),
      h('h3', { text: 'Cables offered under "Add cable"' }),
      h('p', { class: 'hint', text: 'Speed and connector decide which free port a cable takes at each end; type and colour are recorded on it. For a breakout cable, give the number of legs and what each leg is.' }),
      table('cableKinds', [...kindColumns(),
        breakoutColumn('Breakout legs', 'count', null, 'number'),
        breakoutColumn('Leg speed', 'speed', () => choices(values.speeds)),
        breakoutColumn('Leg connector', 'connector', () => choices(values.connectors)),
      ], () => ({ label: '' }), 'Add cable'),
      h('h3', { text: 'Power cables offered on the Power layer' }),
      table('powerCableKinds', [{ label: 'Name', key: 'label' }, { label: 'Cable type', key: 'type' }, { label: 'Colour', key: 'color', options: () => choices(values.cableColors) }], () => ({ label: '', power: true }), 'Add power cable'),
      h('h3', { text: 'Estimating cable lengths' }),
      row('Width of one rack space (m)', numberInput(() => values.measure.rackWidthM, (v) => { values.measure.rackWidthM = v; }, { step: 0.1, name: 'measure:rackWidthM' })),
      row('Distance between rows (m)', numberInput(() => values.measure.rowPitchM, (v) => { values.measure.rowPitchM = v; }, { step: 0.1, name: 'measure:rowPitchM' })),
      row('Slack added (m)', numberInput(() => values.measure.slackM, (v) => { values.measure.slackM = v; }, { step: 0.1, name: 'measure:slackM' })),
    ],
  },
  {
    id: 'devices', label: 'Device details', keys: ['customFields', 'links'],
    body: () => [
      row('Extra fields offered on every device', listInput('customFields'), 'Names such as Cost centre, Ticket. Typed with commas between them.'),
      h('h3', { text: 'Links shown on a device' }),
      h('p', { class: 'hint', text: 'An address may use {ipmi}, {ip}, {hostname}, {fqdn}, {name}, {serial} and {assetTag}. A link appears only on devices that record what it uses, and must start with https://, http:// or ssh://.' }),
      table('links', [{ label: 'Label', key: 'label' }, { label: 'Address', key: 'url', placeholder: 'https://monitor.example/host/{hostname}' }], () => ({ label: '', url: '' }), 'Add link'),
    ],
  },
  {
    id: 'labels', label: 'Labels', keys: ['labelFields', 'labelSizes'],
    body: () => [
      h('p', { class: 'hint', text: 'What a device label shows until someone ticks otherwise in the label dialog.' }),
      h('div', { class: 'cfg-checks' }, LABEL_FIELDS.map((f) => {
        const box = h('input', { type: 'checkbox', name: `labelField:${f.id}`, checked: values.labelFields.includes(f.id) });
        box.addEventListener('change', () => {
          const on = new Set(values.labelFields);
          if (box.checked) on.add(f.id); else on.delete(f.id);
          values.labelFields = LABEL_FIELDS.map((x) => x.id).filter((id) => on.has(id));
          changed();
        });
        return h('label', null, box, h('span', { text: f.label }));
      })),
      h('h3', { text: 'Extra label sizes' }),
      h('p', { class: 'hint', text: 'Listed before the built-in sizes. Width and height in inches or millimetres, such as 4in or 100mm.' }),
      table('labelSizes', [{ label: 'Name', key: 'label', placeholder: '4 × 2 in' }, { label: 'Width', key: 'width', placeholder: '4in' }, { label: 'Height', key: 'height', placeholder: '2in' }], () => ({ label: '', width: '', height: '' }), 'Add size'),
    ],
  },
  {
    id: 'history', label: 'History', keys: ['historyLimit', 'rollbackDepth'],
    body: () => [
      row('Saves kept in the change history', numberInput(() => values.historyLimit, (v) => { values.historyLimit = Math.round(v); }, { name: 'historyLimit' }), '0 turns the history off.'),
      row('Newest saves that can be restored', numberInput(() => values.rollbackDepth, (v) => { values.rollbackDepth = Math.round(v); }, { name: 'rollbackDepth' }), 'Each one stores what it replaced, so a larger number makes the layout file bigger. 0 turns restoring off.'),
    ],
  },
  {
    id: 'server', label: 'Server', keys: ['api'],
    body: () => [
      h('p', { class: 'hint', text: 'Addresses for keeping the layout and the template library on a server. Leave them empty to work with files only. This program does not log anyone on: it sends people to the log-on address and the server brings them back.' }),
      ...[['load', 'Load the layout', '/api/rack/load'], ['save', 'Save the layout', '/api/rack/save'], ['template_load', 'Load templates', '/api/template/load'], ['template_save', 'Save templates', '/api/template/save'], ['logon', 'Log on', '/login']]
        .map(([key, label, placeholder]) => row(label, textInput(() => values.api[key], (v) => { values.api[key] = v.trim(); }, { placeholder, name: `api:${key}` }))),
      h('p', { class: 'alert cfg-note', text: 'Addresses only. Anyone who can open the page can read config.json, so never put a password, key or token here.' }),
    ],
  },
];

function renderForm() {
  const section = SECTIONS.find((s) => s.id === current) || SECTIONS[0];
  const differs = changedKeys(values, section.keys).length > 0;
  $('form').replaceChildren(h('div', { class: 'tpl-card cfg-card' },
    h('div', { class: 'cfg-head' },
      h('h2', { text: section.label }),
      h('button', {
        type: 'button', class: 'small', text: 'Reset this section', disabled: !differs, title: 'Put these settings back to their built-in defaults',
        onclick: () => { for (const key of section.keys) values[key] = structuredClone(DEFAULTS[key]); changed(true); },
      })),
    ...section.body()));
}

/** The section list, the file the settings make, and anything worth a warning. */
function renderSide() {
  $('list').replaceChildren(
    h('h2', { text: 'Settings' }),
    h('ul', { class: 'plain-list cfg-sections' }, SECTIONS.map((s) => {
      const n = changedKeys(values, s.keys).length;
      return h('li', null, h('button', {
        type: 'button', class: s.id === current ? 'selected' : '', 'aria-current': s.id === current ? 'true' : null, 'data-section': s.id,
        onclick: () => { current = s.id; renderForm(); renderSide(); },
      }, h('span', { text: s.label }), n ? h('span', { class: 'cfg-dot', title: 'Differs from the defaults', text: '●' }) : null));
    })));
  const file = settingsFile(values);
  const count = Object.keys(file).length;
  const warnings = settingsWarnings(values);
  $('output').replaceChildren(
    h('h2', { text: 'config.json' }),
    h('p', { class: 'hint', text: count ? 'Only what differs from the defaults is written.' : 'Nothing differs from the defaults, so no config.json is needed.' }),
    warnings.length ? h('ul', { class: 'cfg-warnings' }, warnings.map((w) => h('li', { text: w }))) : null,
    h('pre', { class: 'cfg-json', text: JSON.stringify(file, null, 2) }));
  $('counts').textContent = `${count} setting${count === 1 ? '' : 's'} changed from the defaults`;
  $('source').textContent = fromName ? `from ${fromName}` : '';
  $('save-state').hidden = !dirty;
  $('save-state').textContent = 'Unsaved changes';
  $('reset-all').disabled = count === 0;
  // Reset this section follows the values without rebuilding the form under the cursor.
  const section = SECTIONS.find((s) => s.id === current);
  const reset = $('form').querySelector('.cfg-head button');
  if (reset && section) reset.disabled = changedKeys(values, section.keys).length === 0;
}

function show(config, from, isDirty) {
  const merged = mergeConfig(config);
  values = merged.config;
  // What the file got wrong is said once; the value shown is the default.
  for (const w of merged.warnings) showMessage(w.replace(/^config\.json: /, `${from || 'config.json'}: `), 'warning');
  fromName = from;
  dirty = isDirty;
  persist();
  renderForm();
  renderSide();
}

async function openFile(file) {
  const result = await readJsonFile(file);
  if (result.status !== 'ok') return showMessage(result.error);
  if (!result.data || typeof result.data !== 'object' || Array.isArray(result.data)) return showMessage(`${file.name} is not a config.json: it must hold a JSON object.`);
  if (Array.isArray(result.data.racks) || Array.isArray(result.data.devices) || Array.isArray(result.data.templates)) return showMessage(`${file.name} looks like a layout or a templates file, not a config.json.`);
  if (dirty && !(await confirmAction(`Replace the settings on screen with ${file.name}?`, 'Your unsaved changes here are lost.', 'Replace'))) return;
  show(result.data, file.name, false);
}

function wire() {
  $('open').addEventListener('click', () => $('file-input').click());
  $('file-input').addEventListener('change', (e) => {
    const [file] = e.target.files;
    e.target.value = '';
    if (file) openFile(file);
  });
  $('save').addEventListener('click', () => {
    downloadJson(settingsFile(values), 'config.json');
    dirty = false;
    persist();
    renderSide();
  });
  $('reset-all').addEventListener('click', async () => {
    if (!(await confirmAction('Reset every setting?', 'Every setting goes back to its built-in default.', 'Reset all'))) return;
    values = fullSettings(null);
    changed(true);
  });
  $('rack-layout').addEventListener('click', () => location.assign('./'));
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    const [file] = e.dataTransfer?.files ?? [];
    if (file) openFile(file);
  });
}

async function start() {
  wire();
  const work = loadWork();
  if (work) return show(work.config, work.from, true);
  // The config.json already beside the page, if there is one, is the starting point.
  const found = await fetchOptionalJson('config.json');
  if (found.status === 'error') showMessage(found.error);
  const usable = found.status === 'ok' && found.data && typeof found.data === 'object' && !Array.isArray(found.data);
  show(usable ? found.data : null, usable ? 'config.json on this site' : '', false);
}

start();
