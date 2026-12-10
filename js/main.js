// Startup: load config.json and site.json if present, then mount the UI.

import { mergeConfig } from './config.js';
import { fetchOptionalJson, readJsonFile } from './io/load.js';
import { isRacked } from './model/placement.js';
import { findIssues, parseSite } from './model/schema.js';
import { createStore } from './store.js';
import { h } from './ui/dom.js';
import { renderInspector } from './ui/inspector.js';
import { renderRacks } from './ui/racks.js';

const EXAMPLE_URL = 'examples/site.example.json';

const $ = (id) => document.getElementById(id);
const el = {
  title: $('title'),
  source: $('source'),
  racks: $('racks'),
  empty: $('empty'),
  inspector: $('inspector'),
  unracked: $('unracked'),
  unrackedList: $('unracked-list'),
  messages: $('messages'),
  counts: $('counts'),
  issues: $('issues'),
  issuesCount: $('issues-count'),
  issuesList: $('issues-list'),
  legend: $('legend'),
  zoomLevel: $('zoom-level'),
  fileInput: $('file-input'),
  dropHint: $('drop-hint'),
};

let store;

function showMessage(text, kind = 'error') {
  const box = h(
    'div',
    { class: `message ${kind}`, role: kind === 'error' ? 'alert' : 'status' },
    h('span', { text }),
    h('button', { class: 'icon-button', type: 'button', 'aria-label': 'Dismiss', text: '×', onclick: () => box.remove() })
  );
  el.messages.append(box);
}

/** Validate `data` and make it the current layout. Reports why if it cannot be. */
function adoptSite(data, source) {
  const result = parseSite(data);
  if (!result.ok) {
    const shown = result.errors.slice(0, 5).join(' ');
    const more = result.errors.length > 5 ? ` (and ${result.errors.length - 5} more)` : '';
    showMessage(`${source} could not be loaded. ${shown}${more}`);
    return false;
  }
  el.messages.replaceChildren();
  store.setSite(result.site, source);
  return true;
}

async function openFile(file) {
  if (!file) return;
  const result = await readJsonFile(file);
  if (result.status === 'error') return showMessage(result.error);
  adoptSite(result.data, file.name);
}

async function loadExample() {
  const result = await fetchOptionalJson(EXAMPLE_URL);
  if (result.status === 'ok') adoptSite(result.data, 'Example layout');
  else showMessage(result.error || 'The example layout is not available on this server.');
}

function render(state) {
  const { site, config, selected, zoom, source } = state;
  const hasLayout = source !== null;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  document.title = site.name ? `${site.name} — ${config.title}` : config.title;
  el.title.textContent = site.name || config.title;
  el.source.textContent = source || '';
  el.empty.hidden = hasLayout;
  el.racks.hidden = !hasLayout;
  el.zoomLevel.textContent = `${Math.round(zoom * 100)}%`;

  renderRacks(el.racks, {
    site,
    config,
    zoom,
    selectedId: selected?.type === 'device' ? selected.id : null,
    onSelect: store.select,
  });
  renderInspector(el.inspector, { site, config, selected, onClose: () => store.select(null) });

  const unracked = site.devices.filter((d) => !isRacked(d));
  el.unracked.hidden = unracked.length === 0;
  el.unrackedList.replaceChildren(
    ...unracked.map((d) =>
      h(
        'li',
        null,
        h('button', {
          type: 'button',
          class: selected?.id === d.id ? 'selected' : '',
          text: d.name,
          onclick: () => store.select({ type: 'device', id: d.id }),
        })
      )
    )
  );

  el.counts.textContent = hasLayout
    ? [plural(site.racks.length, 'rack'), plural(site.devices.length, 'device'), plural(site.cables.length, 'cable')].join(' · ')
    : '';

  const issues = hasLayout ? findIssues(site, config) : [];
  el.issues.hidden = issues.length === 0;
  el.issuesCount.textContent = plural(issues.length, 'issue');
  el.issuesList.replaceChildren(...issues.map((issue) => h('li', { text: issue.message })));

  const usedKinds = new Set(site.devices.map((d) => d.kind || 'other'));
  el.legend.replaceChildren(
    ...config.kinds
      .filter((k) => usedKinds.has(k.id))
      .map((k) => h('span', { class: 'legend-item' }, h('span', { class: 'swatch', style: `background:${k.color}` }), k.label))
  );
}

function wireControls() {
  $('open-button').addEventListener('click', () => el.fileInput.click());
  $('empty-open').addEventListener('click', () => el.fileInput.click());
  $('empty-example').addEventListener('click', loadExample);
  el.fileInput.addEventListener('change', () => {
    openFile(el.fileInput.files[0]);
    el.fileInput.value = '';
  });
  $('zoom-in').addEventListener('click', () => store.setZoom(store.state.zoom + 0.1));
  $('zoom-out').addEventListener('click', () => store.setZoom(store.state.zoom - 0.1));
  el.racks.addEventListener('click', () => store.select(null));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') store.select(null);
  });

  // Dropping a JSON file anywhere on the page opens it.
  let depth = 0;
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    depth++;
    el.dropHint.hidden = false;
  });
  window.addEventListener('dragleave', (e) => {
    if (!hasFiles(e)) return;
    depth = Math.max(0, depth - 1);
    if (depth === 0) el.dropHint.hidden = true;
  });
  window.addEventListener('dragover', (e) => {
    if (hasFiles(e)) e.preventDefault();
  });
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    el.dropHint.hidden = true;
    openFile(e.dataTransfer.files[0]);
  });
}

async function start() {
  const [configResult, siteResult] = await Promise.all([
    fetchOptionalJson('config.json'),
    fetchOptionalJson('site.json'),
  ]);

  const { config, warnings } = mergeConfig(configResult.status === 'ok' ? configResult.data : null);
  if (config.theme === 'light' || config.theme === 'dark') document.documentElement.dataset.theme = config.theme;

  store = createStore(config);
  store.subscribe(render);
  wireControls();

  if (configResult.status === 'error') showMessage(`${configResult.error} Built-in defaults are in use.`);
  warnings.forEach((w) => showMessage(w, 'warning'));

  if (siteResult.status === 'error') showMessage(siteResult.error);
  if (siteResult.status !== 'ok' || !adoptSite(siteResult.data, 'site.json')) render(store.state);
}

start();
