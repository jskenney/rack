// Startup: load config.json and site.json if present, reconcile them with the
// working copy saved in this browser, then mount the UI.

import { mergeConfig } from './config.js';
import { canSaveToFile, downloadCsv, downloadJson, pickSaveFile, siteText, writeToHandle } from './io/export.js';
import { apiLoad, apiSave, clearSentToLogon, justSentToLogon, logonUrl, looksLikeLayout, noteSentToLogon } from './io/api.js';
import { fetchJson, fetchOptionalJson, readJsonFile } from './io/load.js';
import { findByName, readAddress } from './io/source.js';
import { clearWorking, loadWorking, saveWorking, setWorkingSource } from './io/working.js';
import {
  addDevice, addRack, cablesOf, cancelPlannedMove, canPlanMove, carryOutMove, copyDevices, planMove, duplicateRack, moveDevicesTo, moveGroup, mountZeroU, pasteDevices, placeDevice, removeDevice, templateProto, unrackDevice,
} from './model/edit.js';
import { growEnd, growsPorts,
  addCable, connectorsCompatible, endFromKey, endKey, endLabel, mismatch, pickSocket, portOf,
  breakoutLegs, nextLane, removeCable, setCableEnd, socketChoices, pickEmptyCage,
} from './model/cables.js';
import { newId } from './model/ids.js';
import { GENERICS } from './model/generics.js';
import { deviceFace, deviceHeight, fits, isRacked } from './model/placement.js';
import { emptySite, findIssues, parseSite } from './model/schema.js';
import { parseQuery, searchDevices } from './model/search.js';
import { LABEL_FIELDS, cableLabels, deviceLabels, labelSizes, showLabels } from './ui/labels.js';
import { powerReport, powerReportCsv, rackReport, rackReportCsv, rackTotals } from './model/report.js';
import { showReports } from './ui/report.js';
import { setTransceiver } from './model/ports.js';
import { addressCsv, renderNetworkView } from './ui/network.js';
import { traceCable } from './model/trace.js';
import { createStore } from './store.js';
import { drawCables as drawCableLayer } from './ui/cables.js';
import { ask, confirmAction, formDialog } from './ui/dialog.js';
import { openLayoutDesigner } from './ui/layout.js';
import { showExport, showImport } from './ui/transfer.js';
import { adoptFromLibrary, libraryOnly, looksLikeTemplates, parseTemplates } from './model/library.js';
import { adoptModel, modelTemplate } from './model/models.js';
import { h } from './ui/dom.js';
import { installDrag } from './ui/drag.js';
import { explorerDevices, renderExplorer } from './ui/explorer.js';
import { renderInspector } from './ui/inspector.js';
import { renderInventory } from './ui/inventory.js';
import { deviceBoxInUndrawnRack, fillAllRacks, renderRacks, sortedRacks } from './ui/racks.js';
import { renderFloor } from './ui/floor.js';
import { inventoryRows } from './model/inventory.js';
import { importCables, looksLikeCables } from './model/cable-import.js';
import { importLshw, looksLikeLshw } from './model/lshw.js';
import { importDevices, parseCsv } from './model/import.js';
import { applyBefore, beforeOf, canRestoreBefore, describeChanges, restoreBefore, withHistoryEntry } from './model/history.js';
import { showHistory } from './ui/history.js';
import { moveRack, placeRack, rowList } from './model/rooms.js';
import { carrierOf, locationText } from './model/chassis.js';
import { layerOf } from './model/power.js';
import { downloadText, standaloneSvg } from './io/svg.js';
import { renderSchedule, scheduleCsv } from './ui/schedule.js';

const EXAMPLE_URL = 'examples/site.example.json';

const $ = (id) => document.getElementById(id);
const el = Object.fromEntries(
  [
    'title', 'site-name', 'source', 'save-state', 'racks', 'empty', 'inspector', 'inventory',
    'messages', 'counts', 'issues', 'issues-count', 'issues-list', 'legend', 'zoom-level',
    'file-input', 'drop-hint', 'undo', 'redo', 'add-rack', 'download', 'empty-new', 'search',
    'search-results', 'search-box', 'schedule', 'view-racks', 'view-cables', 'view-explorer',
    'cable-mode', 'layer-mode', 'planned-toggle', 'views', 'explorer', 'toggle-inventory', 'floor', 'view-floor', 'face-mode', 'outputs', 'print-title',
  ].map((id) => [id.replace(/-(\w)/g, (_, c) => c.toUpperCase()), $(id)])
);

let store;
let published = null; // { json, info: {revision, modified} } when the layout to start from was found
let publishedName = 'site.json'; // what that layout is called in messages: site.json, or the ?load= value
let downloadName = 'site.json';
let api = null; // {save, logon} once the server gave us the layout (config.json "api"); null when files are used
let loadedByAddress = false;

const INVENTORY_PREF = 'rack:ui:left-panel-hidden';
let inventoryHidden = false;
let inventoryChosen = false;
try {
  const stored = localStorage.getItem(INVENTORY_PREF);
  inventoryChosen = stored === '1' || stored === '0';
  inventoryHidden = stored === '1';
} catch {
  // Without storage the panel simply starts shown.
}
function toggleInventory() {
  inventoryHidden = !inventoryHidden;
  try {
    localStorage.setItem(INVENTORY_PREF, inventoryHidden ? '1' : '0');
  } catch {
    // The choice then lasts until the page is closed.
  }
  store.refresh();
}
let storageWarned = false;
let scrollToSelection = false; // bring the selected device into view after the next render
let lastMatches = [];
let hoverId = null; // device under the pointer, whose cables are shown
let cablingBanner = null;

let library = []; // templates from templates.json or config.json "api.template_load" (DESIGN.md 2.6)

/** Built-in generic devices, the layout's own templates, then library templates it has no copy of. */
const palette = () => [
  ...GENERICS,
  ...store.state.site.templates.map((t) => ({ label: t.name, proto: templateProto(t), templateId: t.id })),
  ...libraryOnly(store.state.site, library).map((t) => ({ label: t.name, proto: templateProto(t), templateId: t.id, library: true })),
];

function pickResult(id) {
  if (store.state.view === 'explorer') {
    el.search.blur();
    return explore(id);
  }
  scrollToSelection = true;
  store.select({ type: 'device', id });
  el.search.blur();
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const canEdit = () => !store.state.config.readOnly;
const infoOf = (site) => ({ revision: site.revision ?? 0, modified: site.modified ?? null });
const when = (iso) => (iso ? new Date(iso).toLocaleString() : 'unknown date');

// ---- messages ------------------------------------------------------------

function showMessage(text, kind = 'error', { actions = [], timeout = 0 } = {}) {
  const box = h(
    'div',
    { class: `message ${kind}`, role: kind === 'error' ? 'alert' : 'status' },
    h('span', { text }),
    h(
      'span',
      { class: 'message-actions' },
      actions.map((a) => h('button', { type: 'button', text: a.label, onclick: () => { box.remove(); a.run(); } })),
      h('button', { class: 'icon-button', type: 'button', 'aria-label': 'Dismiss', text: '×', onclick: () => box.remove() })
    )
  );
  // Short-lived messages float over the page, so one appearing or going away
  // never moves what is under the pointer (for instance in the middle of a drag).
  if (timeout) {
    let toasts = document.getElementById('toasts');
    if (!toasts) document.body.append((toasts = h('div', { id: 'toasts', class: 'toasts' })));
    toasts.append(box);
    setTimeout(() => box.remove(), timeout);
  } else el.messages.append(box);
  return box;
}

const warn = (text) => {
  grown = [];
  return showMessage(text, 'warning', { timeout: 6000 });
};

// ---- loading and saving --------------------------------------------------

let persistTimer = null;
function persistNow() {
  clearTimeout(persistTimer);
  persistTimer = null;
  const state = store.state;
  if (state.source === null) return clearWorking();
  // A layout opened by address and not edited is not kept: every address has
  // its own working copy, and merely looking at many must not fill the storage.
  if (loadedByAddress && !state.dirty && published && (state.site.revision ?? 0) <= published.info.revision) return clearWorking();
  if (!saveWorking(state) && !storageWarned) {
    storageWarned = true;
    showMessage('This browser could not save your working copy. Save the layout as JSON to keep your changes.', 'warning');
  }
}
const persistSoon = () => {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(persistNow, 300);
};

/** Validate `data` and make it the current layout. Reports why if it cannot be. */
function adoptSite(data, source, options) {
  const result = parseSite(data);
  if (!result.ok) {
    const shown = result.errors.slice(0, 5).join(' ');
    const more = result.errors.length > 5 ? ` (and ${result.errors.length - 5} more)` : '';
    showMessage(`${source} could not be loaded. ${shown}${more}`);
    return false;
  }
  el.messages.replaceChildren();
  const { handle = null, ...rest } = options || {};
  saveHandle = handle; // a file dropped on the page can be saved back to; anything else asks where
  store.setSite(result.site, source, { base: published?.info ?? null, ...rest });
  return true;
}

/** Confirm before throwing away a layout the user has on screen. */
async function okToReplace(incoming) {
  const { site, source, dirty } = store.state;
  if (source === null || (!dirty && site.racks.length + site.devices.length === 0)) return true;
  return confirmAction(
    `Replace the current layout with ${incoming}?`,
    dirty ? 'The current layout has changes that have not been saved to a file. They will be lost.' : '',
    'Replace',
    [`Current: ${source} — ${plural(site.racks.length, 'rack')}, ${plural(site.devices.length, 'device')}`]
  );
}

const isCsv = (file) => /\.(csv|tsv)$/i.test(file.name) || file.type === 'text/csv';

/** Add or update devices from a CSV file, after showing what it would do. */
async function importCableRows(file, rows) {
  const config = store.state.config;
  if (!store.state.site) return showMessage(`${file.name} is a list of cables, and there is no layout to add them to yet.`);
  // A trial run on a copy says what would happen before anything changes.
  const trial = importCables(structuredClone(store.state.site), config, rows);
  if (trial.error) return showMessage(`${file.name}: ${trial.error}`);
  const details = [...trial.notes.slice(0, 12), trial.notes.length > 12 ? `…and ${trial.notes.length - 12} more notes` : null].filter(Boolean);
  if (!trial.created && !trial.updated && !trial.moved) {
    return ask({ title: `Nothing to import from ${file.name}`, text: 'No row could be used as a cable.', details, actions: [{ label: 'Close', value: false }] });
  }
  const ok = await ask({
    title: `Import ${file.name}?`,
    text: `Adds ${plural(trial.created, 'cable')}, updates ${trial.updated} and moves ${trial.moved} to other ports. Empty cells leave what is recorded alone. One undo reverses the whole import.`,
    details,
    actions: [{ label: 'Cancel', value: false }, { label: 'Import', value: true }],
  });
  if (!ok) return;
  store.change((site) => { importCables(site, config, rows); });
  showMessage(`Imported ${file.name}: ${trial.created} added, ${trial.updated} updated, ${trial.moved} moved.`, 'info', { timeout: 6000 });
}

async function importCsvFile(file) {
  if (store.state.config.readOnly) return showMessage('This page is read-only, so nothing can be imported.');
  const rows = parseCsv(await file.text());
  const config = store.state.config;
  if (looksLikeCables(rows[0])) return importCableRows(file, rows);
  // A trial run on a copy says what would happen before anything changes.
  const trial = importDevices(structuredClone(store.state.site || emptySite()), config, rows);
  if (trial.error) return showMessage(`${file.name}: ${trial.error}`);
  if (!trial.created && !trial.updated) return showMessage(`${file.name} has no device rows.`);
  const details = [
    trial.extraColumns.length
      ? `${trial.extraColumns.length === 1 ? 'Column' : 'Columns'} kept as extra fields: ${trial.extraColumns.slice(0, 8).join(', ')}${trial.extraColumns.length > 8 ? '…' : ''}`
      : null,
    trial.racks.length ? `Creates ${plural(trial.racks.length, 'rack')}: ${trial.racks.join(', ')}` : null,
    ...trial.notes.slice(0, 12),
    trial.notes.length > 12 ? `…and ${trial.notes.length - 12} more notes` : null,
  ].filter(Boolean);
  const ok = await ask({
    title: `Import ${file.name}?`,
    text: `Adds ${plural(trial.created, 'device')} and updates ${plural(trial.updated, 'device')}. Empty cells leave what is recorded alone. One undo reverses the whole import.`,
    details,
    actions: [{ label: 'Cancel', value: false }, { label: 'Import', value: true }],
  });
  if (!ok) return;
  store.change((site) => { importDevices(site, config, rows); });
  showMessage(`Imported ${file.name}: ${trial.created} added, ${trial.updated} updated.`, 'info', { timeout: 6000 });
}

/** Add the templates of a templates file to this layout; one with the same id replaces the layout's. */
async function importTemplatesFile(data, name) {
  if (store.state.config.readOnly) return showMessage('This page is read-only, so nothing can be imported.');
  const parsed = parseTemplates(data);
  if (!parsed.ok) return showMessage(`${name} could not be imported. ${parsed.errors.slice(0, 3).join(' ')}`);
  if (!parsed.templates.length) return showMessage(`${name} has no templates.`);
  const have = new Set(store.state.site.templates.map((t) => t.id));
  const replaced = parsed.templates.filter((t) => have.has(t.id));
  const ok = await ask({
    title: `Import ${plural(parsed.templates.length, 'template')} from ${name}?`,
    text: `They are added to this layout's templates.${replaced.length ? ` ${plural(replaced.length, 'template')} already here ${replaced.length === 1 ? 'is' : 'are'} replaced; devices made from ${replaced.length === 1 ? 'it' : 'them'} do not change until you apply the template.` : ''} One undo reverses the import.`,
    details: parsed.templates.slice(0, 12).map((t) => `${t.name}${have.has(t.id) ? ' (replaces the one here)' : ''}`),
    actions: [{ label: 'Cancel', value: false }, { label: 'Import', value: true }],
  });
  if (!ok) return;
  store.change((site) => {
    for (const t of parsed.templates) {
      const at = site.templates.findIndex((x) => x.id === t.id);
      if (at >= 0) site.templates[at] = structuredClone(t);
      else site.templates.push(structuredClone(t));
    }
  });
  showMessage(`Imported ${plural(parsed.templates.length, 'template')} from ${name}. They are under Templates in the left panel.`, 'info', { timeout: 6000 });
}

/** Update devices from `lshw -json` reports, one per machine, after showing what each would do. */
async function importLshwReports(reports) {
  const config = store.state.config;
  if (config.readOnly) return showMessage('This page is read-only, so nothing can be imported.');
  if (!store.state.site) return showMessage('These are lshw reports, and there is no layout with devices to update yet.');
  // A trial run on a copy says what would happen before anything changes.
  const trial = importLshw(structuredClone(store.state.site), config, reports);
  const lines = [...trial.updated.map((u) => `${u.name}: ${u.text}`), ...trial.notes];
  const details = [...lines.slice(0, 14), lines.length > 14 ? `…and ${lines.length - 14} more` : null].filter(Boolean);
  const what = reports.length === 1 ? reports[0].name : plural(reports.length, 'lshw report');
  if (!trial.updated.length) {
    return ask({ title: `Nothing to import from ${what}`, text: 'A report updates the device whose name or hostname is the file\'s name (web-01.json), or else the host name inside the report.', details, actions: [{ label: 'Close', value: false }] });
  }
  const ok = await ask({
    title: `Update ${plural(trial.updated.length, 'device')} from ${what}?`,
    text: 'Make, model, serial, board, BIOS, CPUs, memory, drives, controllers, GPUs, power supplies and network ports (with MAC and IP addresses) are set from what each machine reports. Position, cables, notes and anything a report does not mention stay as they are. One undo reverses the whole import.',
    details,
    actions: [{ label: 'Cancel', value: false }, { label: 'Update', value: true }],
  });
  if (!ok) return;
  store.change((site) => { importLshw(site, config, reports); });
  showMessage(`Updated ${plural(trial.updated.length, 'device')} from ${what}.`, 'info', { timeout: 6000 });
}

/** Several files at once are taken only as lshw reports; anything else is one file at a time. */
async function openFiles(files, handlePromise) {
  const list = [...(files || [])];
  if (list.length <= 1) return openFile(list[0], handlePromise);
  const reports = [];
  for (const file of list) {
    const result = isCsv(file) ? { status: 'error' } : await readJsonFile(file);
    if (result.status !== 'ok' || !looksLikeLshw(result.data)) {
      return showMessage(`Several files at once are read as lshw reports, and ${file.name} is not one. Import other files one at a time.`);
    }
    reports.push({ name: file.name, data: result.data });
  }
  return importLshwReports(reports);
}

async function openFile(file, handlePromise) {
  if (!file) return;
  if (isCsv(file)) return importCsvFile(file);
  const result = await readJsonFile(file);
  if (result.status === 'error') return showMessage(result.error);
  if (looksLikeLshw(result.data)) return importLshwReports([{ name: file.name, data: result.data }]);
  // A templates file (no racks or devices of its own) adds templates; a layout replaces the layout.
  const isLayoutFile = Array.isArray(result.data?.racks) || Array.isArray(result.data?.devices);
  if (!isLayoutFile && looksLikeTemplates(result.data)) return importTemplatesFile(result.data, file.name);
  const handle = (await handlePromise?.catch(() => null)) || null;
  if (await okToReplace(file.name)) adoptSite(result.data, file.name, handle?.kind === 'file' ? { handle } : undefined);
}

async function loadExample() {
  const result = await fetchOptionalJson(EXAMPLE_URL);
  if (result.status !== 'ok') return showMessage(result.error || 'The example layout is not available on this server.');
  if (await okToReplace('the example layout')) adoptSite(result.data, 'Example layout');
}

/**
 * The file this layout is saved to, where the browser can write to files
 * directly (Chromium over HTTPS). Kept for this page visit only.
 */
let saveHandle = null;

/**
 * Save the layout: straight into the file chosen earlier, else into a file
 * the user picks, else (browsers without file access) as a download.
 * `choose` asks for the file again.
 */
async function download(choose = false) {
  const { site } = store.state;
  // With a server behind the page, Save sends the layout there; Shift+click still saves a file.
  if (api && !choose) return saveToServer();
  if (api) choose = false;
  const stamp = saveStamp(site);
  const saved = () => {
    Object.assign(site, stamp);
    store.markSaved();
  };
  if (!canSaveToFile()) {
    downloadJson({ ...site, ...stamp }, downloadName);
    return saved();
  }
  try {
    const handle = (!choose && saveHandle) || (await pickSaveFile(saveHandle?.name || downloadName));
    if (!handle) return; // cancelled: nothing was saved
    await writeToHandle(handle, siteText({ ...site, ...stamp }));
    saveHandle = handle;
    saved();
    showMessage(`Saved to ${handle.name}.`, 'info', { timeout: 4000 });
  } catch (error) {
    saveHandle = null;
    showMessage(`The file could not be written (${error.message}). Use Save JSON again to choose a file.`);
  }
}

/** Go to the logon page. The logon system brings the user back afterwards. */
function goToLogon() {
  const url = logonUrl(api?.logon ?? store.state.config.api.logon, location.href);
  if (!url) return showMessage('No logon address is set in config.json ("api.logon").');
  noteSentToLogon();
  location.assign(url);
}

/**
 * Put the layout back to how it stood before one of its saves (DESIGN.md 5.20).
 * Unsaved changes go first, then that save and every later one. It is one
 * undoable change, and is recorded as a new history entry at the next save.
 */
async function restoreTo(index) {
  const { site, pending } = store.state;
  const entry = site.history?.[index];
  if (!entry || !canRestoreBefore(site, index)) return;
  const later = site.history.length - index;
  const unsaved = describeChanges(site, pending).length;
  const date = new Date(entry.at);
  const when = Number.isNaN(date.getTime()) ? 'that save' : `the save of ${date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`;
  const ok = await confirmAction(
    'Restore the layout?',
    `The layout will be put back to how it was before ${when}.`,
    'Restore',
    [
      later === 1 ? 'That save is undone.' : `That save and the ${later - 1} after it are undone.`,
      unsaved ? `Your ${unsaved} unsaved change${unsaved === 1 ? ' is' : 's are'} discarded too.` : null,
      'Nothing is written until you save, and Undo brings everything back.',
    ].filter(Boolean)
  );
  if (!ok) return;
  let problem = null;
  const done = store.change((draft) => {
    applyBefore(draft, beforeOf(draft, pending));
    restoreBefore(draft, index);
    // What comes out of the history is checked like any file that is opened.
    const check = parseSite(structuredClone(draft));
    if (!check.ok) {
      problem = check.errors[0];
      return false;
    }
  });
  if (done === false || problem) return showMessage(`The layout could not be restored: ${problem ?? 'nothing changed'}`);
  store.select(null);
  showMessage('Restored. Save to keep it, or Undo to go back.', 'info', { timeout: 6000 });
}

// Which fields device labels show: the user's last choice in this browser, else the site's default.
const LABEL_FIELDS_KEY = 'rack:ui:labelFields';
const EXPORT_FIELDS_KEY = 'rack:ui:exportFields';
function labelFields() {
  const known = new Set(LABEL_FIELDS.map((f) => f.id));
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(LABEL_FIELDS_KEY) || 'null');
  } catch {
    // Unreadable: fall back to the site's default.
  }
  const list = Array.isArray(stored) ? stored : store.state.config.labelFields;
  return (Array.isArray(list) ? list : []).filter((id) => known.has(id));
}
// The label stock on offer and the size last printed on in this browser.
const LABEL_SIZE_KEY = 'rack:ui:labelSize';
function labelStock() {
  let size;
  try {
    size = localStorage.getItem(LABEL_SIZE_KEY) || undefined;
  } catch {
    // Not remembered: the first size is used.
  }
  return {
    sizes: labelSizes(store.state.config.labelSizes),
    size,
    onSize: (id) => {
      try {
        localStorage.setItem(LABEL_SIZE_KEY, id);
      } catch {
        // Not remembered.
      }
    },
  };
}
function setLabelFields(list) {
  try {
    localStorage.setItem(LABEL_FIELDS_KEY, JSON.stringify(list));
  } catch {
    // Not remembered; the labels on screen are still right.
  }
}

/** Labels for the devices in view: the search matches, else the racks shown, else everything. */
function labelsForView() {
  const { site, scope } = store.state;
  const matches = el.search.value.trim() ? new Set(lastMatches.map((d) => d.id)) : null;
  let devices = site.devices.filter((d) => d.kind !== 'blank');
  if (matches) devices = devices.filter((d) => matches.has(d.id));
  else if (scope?.racks) devices = devices.filter((d) => scope.racks.includes(carrierOf(site, d)?.rack));
  if (!devices.length) return warn('There are no devices to label.');
  const order = new Map(site.racks.map((r, i) => [r.id, i]));
  const at = (d) => carrierOf(site, d);
  devices.sort((a, b) => (order.get(at(a)?.rack) ?? 1e9) - (order.get(at(b)?.rack) ?? 1e9) || (at(b)?.u ?? 0) - (at(a)?.u ?? 0) || (a.bay ?? 0) - (b.bay ?? 0));
  actions.deviceLabels(devices.map((d) => d.id));
}

function openReports() {
  const { site, config } = store.state;
  const racks = rackReport(site, config);
  const power = powerReport(site);
  const go = (selection) => {
    dialog.close();
    store.set({ view: 'racks', scope: null });
    store.select(selection);
  };
  const dialog = showReports({
    name: site.name || 'Rack layout', racks, totals: rackTotals(racks), power,
    onPickRack: (id) => go({ type: 'rack', id }),
    onPickDevice: (id) => go({ type: 'device', id }),
    onExportRacks: () => exportOne('racks', site, 'Export rack capacity'),
    onExportPower: () => exportOne('power', site, 'Export power sources'),
  });
}

/** What a save adds to the layout: the next revision, the time, and a history entry for what changed. */
function saveStamp(site) {
  const stamp = { revision: (Number.isInteger(site.revision) ? site.revision : 0) + 1, modified: new Date().toISOString() };
  const history = withHistoryEntry(site, store.state.pending, {
    at: stamp.modified, revision: stamp.revision, by: authorName(), limit: store.state.config.historyLimit, rollbackDepth: store.state.config.rollbackDepth,
  });
  if (history.length) stamp.history = history;
  return stamp;
}

const AUTHOR_KEY = 'rack:ui:author';
function authorName() {
  try { return localStorage.getItem(AUTHOR_KEY) || ''; } catch { return ''; }
}
function setAuthorName(name) {
  try { name ? localStorage.setItem(AUTHOR_KEY, name) : localStorage.removeItem(AUTHOR_KEY); } catch { /* not kept */ }
}

let saving = false;

/** Send the layout to the server's save address (config.json "api.save"). */
async function saveToServer() {
  if (saving) return;
  const { site } = store.state;
  const stamp = saveStamp(site);
  const sent = { ...site, ...stamp };
  saving = true;
  el.download.disabled = true;
  const result = await apiSave(api.save, sent);
  saving = false;
  el.download.disabled = false;
  if (result.state === 'saved') {
    Object.assign(site, stamp);
    // What the server now holds is the layout to compare local changes against.
    published = { json: JSON.stringify(sent), info: infoOf(sent) };
    store.state.base = published.info;
    store.markSaved();
    el.messages.replaceChildren(); // earlier "not saved" notices no longer apply
    return showMessage('Saved to the server.', 'info', { timeout: 4000 });
  }
  const keep = { label: 'Save a file', run: () => download(true) };
  if (result.state === 'logon') {
    return showMessage('Not saved: you are no longer logged on. Your changes are kept in this browser; log on, then save again.', 'warning',
      { actions: [{ label: 'Log on', run: goToLogon }, keep] });
  }
  if (result.state === 'conflict') {
    return showMessage('Not saved: the server has a newer copy of this layout than the one you started from. Reload the page to see it; your changes are kept in this browser.', 'warning',
      { actions: [keep] });
  }
  showMessage(`Not saved: ${result.error}. Your changes are kept in this browser.`, 'error', { actions: [keep] });
}

/** Drop the working copy and go back to the published layout, or to empty. */
function discard() {
  clearWorking();
  el.messages.replaceChildren();
  if (published) store.setSite(parseSite(JSON.parse(published.json)).site, publishedName, { base: published.info });
  else store.setSite(emptySite(), null);
}

// What each entry of config.json "buttons" hides when it is false.
const BUTTONS = {
  sidebar: '#toggle-inventory', views: '#views', showCables: '#cable-mode', frontRear: '#face-mode',
  search: '#search-box', filter: '#filter-button', undoRedo: '#undo, #redo', addRack: '#add-rack', zoom: '.app-header .zoom',
  open: '#open-button, #empty-open', save: '#download', create: '#empty-new', example: '#empty-example',
  layer: '#layer-mode', planned: '#planned-toggle', history: '#history', import: '#import-devices', export: '#export-devices',
  templates: '#templates-page', settings: '#settings-page', labels: '#labels', reports: '#reports', print: '#print', issues: '#issues',
};

/** Hide the controls the site switched off. They stay hidden whatever the page state. */
function applyButtons(config) {
  for (const [key, selector] of Object.entries(BUTTONS)) {
    const off = config.buttons?.[key] === false;
    for (const node of document.querySelectorAll(selector)) node.classList.toggle('switched-off', off);
  }
  document.body.classList.toggle('no-templates-link', config.buttons?.templates === false);
}

/** Clear everything and begin with an empty layout (config.json "startOver": false hides it). */
async function startOver() {
  const ok = await confirmAction(
    'Start over with an empty layout?',
    `Everything on screen is cleared, including changes you have not saved.${api ? ' The copy on the server stays as it is until you save.' : published ? ` The published ${publishedName} is not changed, and is shown again when the page is reloaded.` : ''} Save a JSON file first if you may want this layout back.`,
    'Start over'
  );
  if (!ok) return;
  clearWorking();
  el.messages.replaceChildren();
  store.setSite(emptySite(), null);
}

async function confirmDiscard() {
  const ok = await confirmAction(
    'Discard local changes?',
    published ? `The layout will go back to the published ${publishedName}.` : 'The layout will be cleared.',
    'Discard'
  );
  if (ok) discard();
}

/** Decide between the published layout and this browser's working copy (DESIGN.md 2.2). */
async function chooseStartingLayout() {
  const stored = loadWorking();
  const work = stored && parseSite(stored.site).ok ? stored : null;
  const usePublished = () => published && adoptSite(JSON.parse(published.json), publishedName);
  const useWork = () => store.setSite(work.site, work.source || 'Working copy', { dirty: work.dirty, base: work.base ?? null, pending: work.pending ?? null });
  const localActions = [
    { label: api ? 'Save' : 'Save JSON', run: () => download() },
    { label: 'Discard', run: confirmDiscard },
  ];

  if (!work) return usePublished();

  const movedOn =
    published &&
    (work.base?.revision !== published.info.revision || work.base?.modified !== published.info.modified);

  if (work.dirty && movedOn) {
    const choice = await ask({
      title: 'Two versions of this layout',
      text: 'You have local changes, and the published layout has also changed since you started. Nothing is merged automatically.',
      details: [
        `Your local changes — last edited ${when(work.savedAt)}`,
        `Published ${publishedName} — revision ${published.info.revision}, ${when(published.info.modified)}`,
      ],
      actions: [
        { label: 'Use published layout', value: 'published' },
        { label: 'Keep my local changes', value: 'local', primary: true },
      ],
    });
    if (choice === 'published') return usePublished();
    useWork();
    store.state.base = published.info;
    return showMessage('You are working on local changes that differ from the published layout.', 'warning', { actions: localActions });
  }
  if (work.dirty) {
    useWork();
    return showMessage(
      api ? 'You have changes in this browser that are not saved to the server.'
        : published ? 'You have local changes not in the published layout.' : 'You have local changes that have not been saved to a file.',
      'warning',
      { actions: localActions }
    );
  }
  if (!published) return useWork();
  if ((work.site.revision ?? 0) > published.info.revision) {
    useWork();
    return showMessage(
      `This layout (revision ${work.site.revision}) is newer than the published ${publishedName} (revision ${published.info.revision}). Replace it on the server to publish it.`,
      'warning',
      { actions: [{ label: 'Use published layout', run: discard }] }
    );
  }
  usePublished();
}

// ---- cabling -------------------------------------------------------------
//
// state.cabling is { kind, from } while a cable is being made. With a `kind`
// (from the "Add cable" palette) every pair of clicks makes a cable and the
// mode stays on; without one it is a single cable from a chosen port, finished
// through a dialog (DESIGN.md 5.6).

function updateCablingBanner() {
  const { cabling, site } = store.state;
  if (!cabling) {
    cablingBanner?.remove();
    cablingBanner = null;
    return;
  }
  if (!cablingBanner) {
    cablingBanner = showMessage('', 'info', { actions: [{ label: 'Done', run: endCabling }] });
    cablingBanner.querySelector('.icon-button').remove();
  }
  const from = cabling.from && endLabel(site, cabling.from);
  const fan = cabling.kind?.breakout;
  cablingBanner.firstChild.textContent = fan
    ? `Adding a breakout cable (${cabling.kind.label}) — ${from
      ? `from ${from}: click the device for leg ${(cabling.made || 0) + 1} of ${fan.count}`
      : `click the device with the ${[cabling.kind.speed, cabling.kind.connector].filter(Boolean).join(' ') || 'trunk'} port`}. Esc when finished.`
    : cabling.kind
    ? `Adding cables (${cabling.kind.label}) — ${from ? `from ${from}: click the device at the other end` : 'click the first device'}. Esc when finished.`
    : `Connecting ${from} — click the device at the other end.`;
}

function endCabling() {
  if (store.state.cabling) store.set({ cabling: null });
  updateCablingBanner();
}

/** The layout as the layer on screen sees it: network or power ports and cables only. */
const layerSite = (state = store.state) => layerOf(state.site, state.layer);
const inPower = () => store.state.layer === 'power';

/** Switch between the network and power layers. */
function setLayer(layer) {
  if (layer === store.state.layer) return;
  endCabling(); // a cable being drawn belongs to the layer being left
  const { selected } = store.state;
  store.set({ layer, selected: selected?.type === 'cable' ? null : selected });
}

/** Begin one cable at `from`; the next device clicked becomes the other end. */
function startCabling(from) {
  store.set({ cabling: { kind: null, from }, view: 'racks' });
  updateCablingBanner();
}

/** Turn on click-to-click cabling with a kind from the palette, or off with null. */
function drawCables(kind) {
  if (!kind) return endCabling();
  store.set({ cabling: { kind, from: null }, view: 'racks', selected: null });
  updateCablingBanner();
}

/** One click in click-to-click cabling: the first picks an end, the second makes the cable. */
/** growEnd, noting the ports it adds so they can be announced once the change is made. */
let grown = [];
function grow(draft, end, other, kind) {
  const next = growEnd(draft, end, other, kind);
  if (next !== end) grown.push(next);
  return next;
}

/** Say so when making or moving a cable added a port to a device. */
function announcePorts() {
  const { site } = store.state;
  for (const end of grown.splice(0)) {
    const port = portOf(site, end);
    if (port) showMessage(`Added port ${port.name} to ${site.devices.find((d) => d.id === end.device)?.name}.`, 'info', { timeout: 5000 });
  }
}

function drawClick(deviceId) {
  const { config, cabling } = store.state;
  const site = layerSite();
  const { kind, from } = cabling;
  const device = site.devices.find((d) => d.id === deviceId);
  if (!device) return;
  if (from?.device === deviceId) {
    store.set({ cabling: { kind, from: null } }); // clicking the same device again lets go of it
    return updateCablingBanner();
  }
  let picked = pickSocket(site, config, device, kind, from);
  // A device that is not a switch gains a port when none is free (growEnd).
  if (picked.error && growsPorts(device, kind.power)) picked = { end: { device: device.id } };
  // A switch with only empty SFP-style cages left takes the cable through a transceiver.
  if (picked.error && !kind.breakout) picked = pickEmptyCage(site, config, device, kind, from) ?? picked;
  if (kind.breakout) return drawBreakoutClick(device);
  if (picked.error) return warn(picked.error);
  if (!from) {
    store.set({ cabling: { kind, from: picked.end, fromFit: picked.fit } });
    return updateCablingBanner();
  }
  const fits = [[from, cabling.fromFit], [picked.end, picked.fit]].filter(([, connector]) => connector);
  let result;
  store.change((draft) => {
    for (const [end, connector] of fits) setTransceiver(draft.devices.find((d) => d.id === end.device), end.port, connector);
    const a = grow(draft, from, picked.end, kind);
    result = addCable(draft, a, grow(draft, picked.end, a, kind), { type: kind.type, color: kind.color, power: kind.power });
    return !result.error;
  });
  if (result.error) return warn(result.error);
  store.set({ cabling: { kind, from: null } });
  updateCablingBanner();
  announcePorts();
  if (fits.length) {
    showMessage(`Fitted ${fits.length === 1 ? `a ${fits[0][1]} transceiver` : 'transceivers'} in ${fits.map(([end]) => endLabel(store.state.site, end)).join(' and ')}, the next free port. Undo removes it with the cable.`, 'info', { timeout: 6000 });
  }
  const warning = mismatch(store.state.site, config, result.cable);
  if (warning) warn(`Connector mismatch: ${warning}. The cable was added anyway.`);
}

/**
 * Click-to-click for a breakout cable: the first click picks the trunk port,
 * each click after that adds one leg, until every leg is used or Esc.
 */
function drawBreakoutClick(device) {
  const { site, config, cabling } = store.state;
  const { kind, from } = cabling;
  const fan = kind.breakout;
  if (!from) {
    // A breakout of this size that still has legs to spare on this device is carried on with.
    const open = site.cables.find((c) => c.breakout && c.a.device === device.id && c.breakout.of === fan.count
      && breakoutLegs(site, c).length < c.breakout.of);
    if (open) {
      store.set({ cabling: { kind, from: open.a, breakoutId: open.breakout.id, made: breakoutLegs(site, open).length } });
      return updateCablingBanner();
    }
    let picked = pickSocket(site, config, device, kind);
    if (picked.error && growsPorts(device)) picked = { end: { device: device.id } };
    if (picked.error) return warn(picked.error);
    store.set({ cabling: { kind, from: picked.end, breakoutId: newId('bo'), made: 0 } });
    return updateCablingBanner();
  }
  const legKind = { speed: fan.speed, connector: fan.connector };
  let picked = pickSocket(site, config, device, legKind, from);
  if (picked.error && growsPorts(device)) picked = { end: { device: device.id } };
  if (picked.error) return warn(picked.error);
  const made = cabling.made || 0;
  let result;
  store.change((draft) => {
    const trunk = grow(draft, from, picked.end, kind);
    result = addCable(draft, trunk, grow(draft, picked.end, trunk, legKind), {
      type: kind.type, color: kind.color,
      breakout: { id: cabling.breakoutId, lane: nextLane(draft, { id: cabling.breakoutId, of: fan.count }) ?? made + 1, of: fan.count },
    });
    return !result.error;
  });
  if (result.error) return warn(result.error);
  const done = made + 1 >= fan.count;
  // The trunk may have gained its port with the first leg; later legs use that port.
  store.set({ cabling: done ? { kind, from: null } : { ...cabling, from: result.cable.a, made: made + 1 } });
  updateCablingBanner();
  announcePorts();
  if (done) showMessage(`Breakout cable complete: ${fan.count} legs from ${endLabel(store.state.site, result.cable.a)}.`, 'info', { timeout: 5000 });
}

async function finishCabling(targetId) {
  const { config } = store.state;
  const site = layerSite();
  const power = inPower();
  const { from } = store.state.cabling;
  const target = site.devices.find((d) => d.id === targetId);
  if (!target) return;
  const fromPort = portOf(site, from);
  const fits = (c) => !fromPort || connectorsCompatible(config, fromPort.connector, c.connector);
  const choices = socketChoices(site, target).filter(
    (c) => !c.taken && !(target.id === from.device && endKey(c.end) === endKey(from))
  );
  const none = choices.length
    ? 'No specific port'
    : target.portGroups?.length ? 'No free ports — connect to the device' : 'No ports defined — connect to the device';
  const noneLabel = growsPorts(target, power) ? 'Add a new port' : none;
  const blank = { value: '', label: '—' };
  const values = await formDialog({
    title: `Connect ${endLabel(site, from)} to ${target.name}`,
    submitLabel: 'Connect',
    fields: [
      {
        name: 'port', label: `Port on ${target.name}`,
        value: endKey((choices.find(fits) || choices[0])?.end ?? {}),
        options: [{ value: '', label: noneLabel }, ...choices.map((c) => ({ value: endKey(c.end), label: `${c.label}${fits(c) ? '' : '  ⚠ different connector'}` }))],
      },
      { name: 'label', label: 'Label', placeholder: 'Optional' },
      { name: 'type', label: 'Type', options: [blank, ...config.cableTypes.map((x) => ({ value: x, label: x }))] },
      { name: 'color', label: 'Colour', options: [blank, ...config.cableColors.map((x) => ({ value: x, label: x[0].toUpperCase() + x.slice(1) }))] },
      { name: 'length', label: 'Length', placeholder: 'e.g. 2m' },
    ],
  });
  if (!values || !store.state.cabling) return;
  const { port, ...props } = values;
  let result;
  store.change((draft) => {
    const a = grow(draft, from, endFromKey(target.id, port), { power });
    result = addCable(draft, a, grow(draft, endFromKey(target.id, port), a, { power }), { ...props, power });
    return !result.error;
  });
  if (result.error) return warn(result.error);
  endCabling();
  store.select({ type: 'cable', id: result.cable.id });
  announcePorts();
  const warning = mismatch(store.state.site, config, result.cable);
  if (warning) warn(`Connector mismatch: ${warning}. The cable was added anyway.`);
}

/** A click on a device or cable: normally selects it, but completes a cable while cabling. */
function selectOrConnect(selection, event) {
  const { cabling } = store.state;
  if (cabling && selection?.type === 'device') {
    return cabling.kind ? drawClick(selection.id) : finishCabling(selection.id);
  }
  if (cabling?.kind) return; // while adding cables, clicks elsewhere do nothing
  // Ctrl+click adds a device to, or takes it out of, a multi-selection.
  // Shift+click adds everything from the last device selected to this one, when they share a rack.
  if (selection?.type === 'device' && event && (event.ctrlKey || event.metaKey || event.shiftKey) && !cabling) {
    const { selected, multi, site } = store.state;
    const now = new Set(multi.length ? multi : selected?.type === 'device' ? [selected.id] : []);
    const anchor = site.devices.find((d) => d.id === (selected?.type === 'device' ? selected.id : multi.at(-1)));
    const clicked = site.devices.find((d) => d.id === selection.id);
    if (event.shiftKey && anchor && clicked && anchor.id !== clicked.id && isRacked(anchor) && isRacked(clicked) && anchor.rack === clicked.rack) {
      const [low, high] = [Math.min(anchor.u, clicked.u), Math.max(anchor.u, clicked.u)];
      for (const d of site.devices) if (isRacked(d) && d.rack === anchor.rack && d.u >= low && d.u <= high) now.add(d.id);
      now.delete(clicked.id);
      now.add(clicked.id); // last, so the next Shift+click extends from here
    } else if (now.has(selection.id)) now.delete(selection.id);
    else now.add(selection.id);
    return selectMany([...now]);
  }
  store.select(selection);
}

/** Select several devices together (one or none falls back to an ordinary selection). */
function selectMany(ids) {
  if (ids.length < 2) return store.select(ids.length ? { type: 'device', id: ids[0] } : null);
  store.set({ selected: null, multi: ids });
}

// Devices copied (Ctrl+C) or cut (Ctrl+X), and the cables between them. Kept
// in this browser's storage as well, so it survives a reload and can be
// pasted into another layout or tab of this site.
const CLIP_KEY = 'rack:clipboard';
let clipboard = null;

function setClipboard(clip) {
  clipboard = clip;
  try {
    if (clip) localStorage.setItem(CLIP_KEY, JSON.stringify(clip));
    else localStorage.removeItem(CLIP_KEY);
  } catch {
    // Storage is full or unavailable: the copy still works within this page.
  }
}

function getClipboard() {
  try {
    const stored = JSON.parse(localStorage.getItem(CLIP_KEY) || 'null');
    const valid = stored && Array.isArray(stored.devices) && Array.isArray(stored.cables) &&
      stored.devices.every((d) => d && typeof d === 'object' && typeof d.id === 'string' && typeof d.name === 'string') &&
      stored.cables.every((c) => c && typeof c.a?.device === 'string' && typeof c.b?.device === 'string');
    clipboard = valid ? stored : null;
  } catch {
    // Unreadable storage: keep what this page copied.
  }
  return clipboard;
}

/** The ids of the devices cut and waiting to be pasted, if they are in this layout. */
let clipboardRead = false;
function cutIds() {
  if (!clipboardRead) {
    clipboardRead = true;
    getClipboard(); // what was cut before a reload is still waiting
  }
  if (!clipboard?.cut || !store.state.site) return new Set();
  const here = new Map(store.state.site.devices.map((d) => [d.id, d.name]));
  const all = clipboard.devices.every((d) => here.get(d.id) === d.name);
  return all ? new Set(clipboard.devices.map((d) => d.id)) : new Set();
}

function cutSelection(ids) {
  const { site, selected, multi } = store.state;
  const list = ids ?? (multi.length ? multi : selected?.type === 'device' ? [selected.id] : []);
  if (!list.length) return false;
  setClipboard({ ...copyDevices(site, list), cut: true });
  store.refresh();
  showMessage(`Cut ${plural(clipboard.devices.length, 'device')}. Select a rack and press Ctrl+V to move ${clipboard.devices.length === 1 ? 'it' : 'them'} there. Nothing moves until you paste.`, 'info', { timeout: 6000 });
  return true;
}

function copySelection(ids) {
  const { site, selected, multi } = store.state;
  const list = ids ?? (multi.length ? multi : selected?.type === 'device' ? [selected.id] : []);
  if (!list.length) return false;
  setClipboard(copyDevices(site, list));
  store.refresh();
  showMessage(`Copied ${plural(clipboard.devices.length, 'device')}${clipboard.cables.length ? ` and ${plural(clipboard.cables.length, 'cable')}` : ''}. Select a rack and press Ctrl+V to paste there, or just Ctrl+V to paste beside the originals.`, 'info', { timeout: 6000 });
  return true;
}

function pasteClipboard() {
  if (!getClipboard() || !store.state.site) return false;
  const { selected, config, site } = store.state;
  const rackId = selected?.type === 'rack' ? selected.id : null;
  const here = cutIds();
  if (here.size) {
    // Cut from this layout: the devices themselves move, with their cables and every detail.
    const rack = site.racks.find((r) => r.id === rackId);
    if (!rack) {
      showMessage('Select the rack to move the cut devices into (click its name), then press Ctrl+V.', 'info', { timeout: 6000 });
      return true;
    }
    const ids = [...here];
    if (!store.change((draft) => moveDevicesTo(draft, config, ids, rack.id))) {
      warn(`Rack ${rack.name} does not have room for all ${plural(ids.length, 'cut device')}. Nothing was moved.`);
      return true;
    }
    setClipboard(null);
    selectMany(ids.filter((id) => !store.state.site.devices.find((d) => d.id === id)?.chassis));
    showMessage(`Moved ${plural(ids.length, 'device')} to rack ${rack.name}.`, 'info', { timeout: 5000 });
    return true;
  }
  let made = [];
  // Cut from another layout: there is nothing here to move, so they arrive complete, as they were.
  const full = Boolean(clipboard.cut);
  store.change((draft) => { made = pasteDevices(draft, config, clipboard, { rackId, full }); });
  if (full) setClipboard(null);
  const loose = made.filter((d) => !d.rack && !d.chassis).length;
  selectMany(made.filter((d) => !d.chassis).map((d) => d.id));
  showMessage(`Pasted ${plural(made.length, 'device')}${loose ? `; ${loose} did not fit and ${loose === 1 ? 'is' : 'are'} in the unracked list` : ''}.`, 'info', { timeout: 5000 });
  return true;
}

/** Which cables the rack view shows, and which of them are emphasised. */
function cablesInView(state) {
  const { selected } = state;
  const site = layerSite(state);
  const drawing = Boolean(state.cabling?.kind); // every cable is shown while adding cables
  const mode = drawing ? 'all' : state.cableMode;
  const showAllCables = mode === 'all';
  const ids = new Set();
  const strong = new Set();
  const focus = new Set(); // devices to keep undimmed
  const picked = selected?.type === 'cable' && site.cables.find((c) => c.id === selected.id);
  if (picked) {
    for (const segment of traceCable(site, picked)) {
      ids.add(segment.cable.id);
      strong.add(segment.cable.id);
      focus.add(segment.from.device).add(segment.to.device);
    }
  }
  const deviceId = selected?.type === 'device' ? selected.id : null;
  for (const cable of site.cables) {
    const onSelected = cable.a.device === deviceId || cable.b.device === deviceId;
    if (onSelected) {
      focus.add(cable.a.device).add(cable.b.device);
      if (showAllCables) strong.add(cable.id);
    }
    if (showAllCables || onSelected || cable.a.device === hoverId || cable.b.device === hoverId) ids.add(cable.id);
  }
  if (mode === 'hidden') return { cables: [], strong, focus: new Set() };
  return { cables: site.cables.filter((c) => ids.has(c.id)), strong, focus };
}

function redrawCables() {
  const state = store.state;
  if (state.view !== 'racks' || state.source === null) return;
  const { cables, strong } = cablesInView(state);
  drawCableLayer(el.racks, {
    cables, strong, showLabels: state.zoom >= 1, onSelect: selectOrConnect,
    locate: (id) => deviceBoxInUndrawnRack(el.racks, state.site, state.config, id),
  });
}

// ---- cabling explorer ----------------------------------------------------

/** Open the cabling explorer centred on a device (DESIGN.md 5.6.2). */
function explore(id) {
  endCabling();
  store.set({ view: 'explorer', explorer: { focus: id, shown: [] } });
}

const explorerActions = {
  focus: explore,
  select: (selection) => store.select(selection),
  rerender: () => store.refresh(),
  show: (id) => {
    const { explorer } = store.state;
    if (!explorer.shown.includes(id)) store.set({ explorer: { ...explorer, shown: [...explorer.shown, id] } });
  },
  hide: (id) => {
    const { explorer } = store.state;
    store.set({ explorer: { ...explorer, shown: explorer.shown.filter((x) => x !== id) } });
  },
  saveLayout(focusId, positions) {
    store.change((draft) => {
      const key = inPower() ? 'power' : 'explorer'; // each layer keeps its own arrangement
      draft.views ??= {};
      draft.views[key] ??= {};
      draft.views[key][focusId] = positions;
    });
  },
  resetLayout(focusId) {
    store.change((draft) => {
      const key = inPower() ? 'power' : 'explorer';
      if (!draft.views?.[key]?.[focusId]) return false;
      delete draft.views[key][focusId];
    });
  },
  moveEnd(cableId, which, end) {
    let error;
    const ok = store.change((draft) => {
      const cable = draft.cables.find((c) => c.id === cableId);
      error = setCableEnd(draft, cableId, which, cable ? grow(draft, end, which === 'a' ? cable.b : cable.a, { power: inPower() }) : end);
      return !error;
    });
    if (!ok) return warn(error);
    const cable = store.state.site.cables.find((c) => c.id === cableId);
    announcePorts();
    const warning = cable && mismatch(store.state.site, store.state.config, cable);
    if (warning) warn(`Connector mismatch: ${warning}. The cable was moved anyway.`);
  },
  addCable(a, b) {
    let result;
    store.change((draft) => {
      const kind = { power: inPower() };
      const first = grow(draft, a, b, kind);
      result = addCable(draft, first, grow(draft, b, first, kind), kind);
      return !result.error;
    });
    if (result.error) return warn(result.error);
    announcePorts();
    const warning = mismatch(store.state.site, store.state.config, result.cable);
    if (warning) warn(`Connector mismatch: ${warning}. The cable was added anyway.`);
  },
};

// ---- editing actions -----------------------------------------------------

const actions = {
  change: (fn) => store.change(fn),
  async planMove(id) {
    const { site, config } = store.state;
    const device = site.devices.find((d) => d.id === id);
    if (!device || !site.racks.length) return;
    const values = await formDialog({
      title: `Plan a move for ${device.name}`,
      text: 'The device stays where it is. Its destination is drawn as an outline until you carry the move out. Leave the position empty for the first free space.',
      submitLabel: 'Plan move',
      fields: [
        { name: 'rack', label: 'To rack', value: device.planned?.rack ?? device.rack ?? site.racks[0].id, options: site.racks.map((r) => ({ value: r.id, label: r.name })) },
        { name: 'u', label: 'Position (U)', value: device.planned ? String(device.planned.u) : '', placeholder: 'First free space' },
      ],
    });
    if (!values) return;
    const u = values.u === '' ? undefined : Number(values.u);
    if (u !== undefined && !Number.isInteger(u)) return warn('Position must be a whole number.');
    if (!store.change((draft) => planMove(draft, config, id, values.rack, u))) {
      warn(u === undefined ? `That rack has no free space for ${device.name}.` : `${device.name} would not be inside that rack at U${u}.`);
    }
  },
  cancelMove: (id) => store.change((draft) => cancelPlannedMove(draft, id)),
  carryOutMove(id) {
    const device = store.state.site.devices.find((d) => d.id === id);
    if (!store.change((draft) => carryOutMove(draft, store.state.config, id))) {
      warn(`${device?.name ?? 'That device'} cannot move yet: its planned space is still in use.`);
    }
  },
  select: (selection) => store.select(selection),
  /** Open the port layout designer on a device or a template (DESIGN.md 5.24). */
  designLayout(type, id) {
    const find = (site) => (type === 'template' ? site.templates : site.devices)?.find((x) => x.id === id);
    if (!find(store.state.site) || store.state.config.readOnly) return;
    openLayoutDesigner({
      getObj: () => find(store.state.site),
      getSite: () => store.state.site,
      edit: (fn) => store.change((draft) => fn(find(draft), draft)),
      isTemplate: type === 'template',
      config: store.state.config,
      warn,
      undo: () => store.undo(),
    });
  },
  /** A device's make or model was edited: offer the layout of the template for that model (DESIGN.md 4.5.3). */
  async modelChanged(id) {
    const device = store.state.site.devices.find((d) => d.id === id);
    // The layout's own templates first, then the library's.
    const template = device && (modelTemplate(store.state.site, device) ?? modelTemplate({ templates: library }, device));
    if (!template?.portGroups?.length || device.template === template.id) return;
    const count = device.portGroups?.length ?? 0;
    if (count) {
      const ok = await confirmAction(
        `Use the “${template.name}” port layout on ${device.name}?`,
        `Its ${plural(count, 'port block')} will be replaced by the model’s. Blocks with a cable or recorded port details are kept as this device’s own.`,
        'Use model layout');
      if (!ok) return;
    }
    store.change((draft) => {
      const d = draft.devices.find((x) => x.id === id);
      const t = adoptFromLibrary(draft, library, template.id);
      if (!d || !t) return false;
      adoptModel(draft, d, t, { replace: count > 0 });
    });
    if (!count) showMessage(`${device.name} took the port layout of “${template.name}”.`, 'info', { timeout: 5000 });
  },
  startCabling,
  explore,
  refresh: () => store.refresh(),
  warn,
  async deleteDevice(id) {
    const { site } = store.state;
    const device = site.devices.find((d) => d.id === id);
    if (!device) return;
    const cables = cablesOf(site, id);
    const ok = cables.length === 0 || await confirmAction(
      `Delete ${device.name}?`,
      `${plural(cables.length, 'cable')} attached to it will also be deleted.`,
      'Delete',
      cables.map((c) => c.label || 'Unlabelled cable')
    );
    if (ok) store.change((draft) => removeDevice(draft, id));
  },
  addRack(rowId, col) {
    let rack;
    // A new rack joins the row being looked at, or the one asked for.
    const { scope } = store.state;
    const row = typeof rowId === 'string' ? rowId : scope && 'row' in scope ? scope.row : null;
    store.change((draft) => {
      rack = addRack(draft, store.state.config);
      if (row) moveRack(draft, rack.id, row);
      if (row && col) placeRack(draft, rack.id, row, col);
    });
    if (store.state.scope?.rack || store.state.scope?.racks) store.state.scope = null;
    store.select({ type: 'rack', id: rack.id });
  },
  /** Carry on adding legs to a breakout cable that has some to spare. */
  continueBreakout(cableId) {
    const { site, config } = store.state;
    const cable = site.cables.find((c) => c.id === cableId);
    if (!cable?.breakout) return;
    const leg = portOf(site, cable.b) || {};
    const known = config.cableKinds.find((k) => k.breakout?.count === cable.breakout.of);
    const kind = known || { label: `${cable.breakout.of}-way breakout`, type: cable.type, color: cable.color,
      breakout: { count: cable.breakout.of, speed: leg.speed, connector: leg.connector } };
    store.set({ layer: 'network', view: 'racks', selected: null,
      cabling: { kind, from: cable.a, breakoutId: cable.breakout.id, made: breakoutLegs(site, cable).length } });
    updateCablingBanner();
  },
  saveRackSvg(rackId) {
    const rack = store.state.site.racks.find((r) => r.id === rackId);
    const svg = el.racks.querySelector(`svg.rack-svg[data-rack="${CSS.escape(rackId)}"]`);
    if (!rack || !svg) return warn('Open the rack in the rack view to save it as an SVG.');
    svg._fill?.();
    downloadText(standaloneSvg(svg, { title: `Rack ${rack.name}${store.state.face === 'rear' ? ' (rear)' : ''}` }), `rack-${rack.name.replace(/[^\w.-]+/g, '_')}.svg`, 'image/svg+xml');
  },
  copy: (ids) => copySelection(ids),
  cut: (ids) => cutSelection(ids),
  deviceLabels(ids) {
    const { site } = store.state;
    const devices = ids.map((id) => site.devices.find((d) => d.id === id)).filter(Boolean);
    const chosen = labelFields();
    showLabels({
      title: 'Device labels',
      ...labelStock(),
      labels: deviceLabels(site, devices, chosen),
      fields: { all: LABEL_FIELDS, chosen, build: (list) => deviceLabels(site, devices, list), onChange: setLabelFields },
    });
  },
  rackLabels(rackId) {
    const { site } = store.state;
    const inRack = site.devices.filter((d) => carrierOf(site, d)?.rack === rackId && d.kind !== 'blank')
      .sort((a, b) => (carrierOf(site, b).u ?? 0) - (carrierOf(site, a).u ?? 0) || (a.bay ?? 0) - (b.bay ?? 0));
    if (!inRack.length) return warn('That rack has no devices to label.');
    actions.deviceLabels(inRack.map((d) => d.id));
  },
  duplicateRack(rackId) {
    let copy;
    store.change((draft) => { copy = duplicateRack(draft, store.state.config, rackId); });
    if (copy) store.select({ type: 'rack', id: copy.id });
  },
  async deleteDevices(ids) {
    const { site } = store.state;
    const cables = site.cables.filter((c) => ids.includes(c.a.device) || ids.includes(c.b.device));
    const ok = await confirmAction(`Delete ${plural(ids.length, 'device')}?`,
      cables.length ? `${plural(cables.length, 'cable')} attached to them will also be deleted.` : 'This can be undone with Ctrl+Z.', 'Delete');
    if (ok) store.change((draft) => { for (const id of ids) removeDevice(draft, id); });
  },
  addUnracked(proto) {
    let device;
    store.change((draft) => {
      adoptFromLibrary(draft, library, proto.template);
      device = addDevice(draft, proto);
    });
    store.select({ type: 'device', id: device.id });
  },
};

/** Move the selected device with the arrow keys (DESIGN.md 5.3). */
function nudge(key, shift) {
  const { site, config, selected } = store.state;
  const device = selected?.type === 'device' && site.devices.find((d) => d.id === selected.id);
  if (!device || !isRacked(device)) return false;
  const up = config.uNumbering !== 'top-down' ? 1 : -1;
  let rackId = device.rack;
  let u = device.u;
  if (key === 'ArrowUp') u += up;
  else if (key === 'ArrowDown') u -= up;
  else if (shift && (key === 'ArrowLeft' || key === 'ArrowRight')) {
    const racks = sortedRacks(site);
    const next = racks[racks.findIndex((r) => r.id === rackId) + (key === 'ArrowRight' ? 1 : -1)];
    if (!next) return true;
    rackId = next.id;
  } else return false;
  const rack = site.racks.find((r) => r.id === rackId);
  const size = { u, height: deviceHeight(device), face: deviceFace(device), ignoreId: device.id };
  if (fits(site, config, rack, size)) store.change((draft) => placeDevice(draft, config, device.id, rackId, u));
  return true;
}

// ---- rendering -----------------------------------------------------------

let frame = 0;
const scheduleRender = () => {
  frame ||= requestAnimationFrame(() => {
    frame = 0;
    render(store.state);
  });
};

function render(state) {
  const { site, config, selected, zoom, source, dirty, query } = state;
  const hasLayout = source !== null;
  const editable = !config.readOnly;
  const inRacks = state.view === 'racks';
  const inFloor = state.view === 'floor';
  // A scope that no longer matches anything, or that hides what is selected, is dropped.
  state.scope = usableScope(state);
  const inExplorer = state.view === 'explorer';
  const view = cablesInView(state);
  const power = state.layer === 'power';
  const shown = layerSite(state); // what the cabling views draw: one layer's ports and cables

  // Rebuilding the panels drops keyboard focus; put it back where it was.
  const active = document.activeElement;
  const focusField = el.inspector.contains(active) ? active.name : null;
  const focusDevice = active?.closest?.('svg.device')?.dataset.device;

  document.body.classList.toggle('read-only', !editable);
  document.title = site.name ? `${site.name} — ${config.title}` : config.title;
  el.title.textContent = config.title;
  el.siteName.hidden = !hasLayout;
  el.siteName.readOnly = !editable;
  if (document.activeElement !== el.siteName) el.siteName.value = site.name || '';
  // A layout started from nothing has no source worth showing.
  const sourceShown = source && (source === 'New layout' ? config.showNewLayoutLabel : config.showSource) ? source : '';
  el.source.textContent = sourceShown;
  el.siteName.title = sourceShown && source !== 'New layout' ? `Layout name (loaded from ${source})` : 'Layout name';
  el.saveState.hidden = !hasLayout;
  el.saveState.textContent = dirty
    ? (api ? 'Changes not saved to the server' : 'Unsaved local changes')
    : source === publishedName && published ? (api ? 'Saved on the server' : 'Published layout') : 'No unsaved changes';
  el.saveState.classList.toggle('dirty', dirty);
  el.undo.disabled = !state.canUndo;
  el.redo.disabled = !state.canRedo;
  el.download.disabled = !hasLayout;
  el.download.textContent = api ? 'Save' : 'Save JSON';
  el.download.title = api
    ? 'Save this layout to the server (Shift+click to save a JSON file instead)'
    : saveHandle
      ? `Save to ${saveHandle.name} (Shift+click to choose another file)`
      : 'Save this layout as a JSON file';
  // With a layout on screen the button is put away to keep the bar short; a
  // file dropped on the page still opens, and the empty page has its own button.
  $('open-button').hidden = hasLayout;
  el.empty.hidden = hasLayout;
  el.racks.hidden = !hasLayout || !inRacks;
  el.schedule.hidden = !hasLayout || state.view !== 'cables';
  el.explorer.hidden = !hasLayout || !inExplorer;
  el.views.hidden = !hasLayout;
  el.viewRacks.setAttribute('aria-pressed', String(inRacks));
  el.viewFloor.setAttribute('aria-pressed', String(inFloor));
  el.floor.hidden = !hasLayout || !inFloor;
  el.outputs.hidden = !hasLayout;
  $('import-devices').hidden = Boolean(state.config.readOnly);
  $('start-over').hidden = Boolean(state.config.readOnly) || state.config.startOver === false;
  // Heading for the printed page, which has none of the controls.
  el.printTitle.textContent = [site.name || config.title, inRacks && state.face === 'rear' ? 'rear view' : '', new Date().toLocaleDateString()].filter(Boolean).join(' — ');
  // Front and rear only differ once something is half depth.
  el.faceMode.hidden = !hasLayout || !inRacks || !site.devices.some((d) => isRacked(d) && deviceFace(d) !== 'full');
  if (el.faceMode.hidden) state.face = 'front';
  for (const button of el.faceMode.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.face === state.face));
  el.viewCables.setAttribute('aria-pressed', String(state.view === 'cables'));
  el.viewExplorer.setAttribute('aria-pressed', String(inExplorer));
  el.cableMode.hidden = !hasLayout || !inRacks || shown.cables.length === 0;
  el.layerMode.hidden = !hasLayout || inFloor;
  for (const button of el.layerMode.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.layer === state.layer));
  document.body.classList.toggle('power-layer', power);
  // Planned devices are drawn as outlines; they can be put away to see what is installed today.
  const planned = site.devices.filter((d) => d.status === 'planned' || d.planned).length;
  el.plannedToggle.hidden = !hasLayout || !inRacks || planned === 0;
  el.plannedToggle.textContent = state.hidePlanned ? `Show ${planned} planned` : `Hide ${planned} planned`;
  el.plannedToggle.title = 'Planned devices and planned moves are drawn as outlines. Hide them to see only what is installed, where it is now.';
  el.plannedToggle.setAttribute('aria-pressed', String(!state.hidePlanned));
  document.body.classList.toggle('hide-planned', state.hidePlanned && planned > 0);
  for (const button of el.cableMode.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === state.cableMode));
  }
  document.body.classList.toggle('cabling', Boolean(state.cabling));
  updateCablingBanner();
  el.zoomLevel.textContent = `${Math.round(zoom * 100)}%`;

  el.searchBox.hidden = !hasLayout;
  lastMatches = query.trim() ? searchDevices(site, config, query) : [];
  const searching = query.trim() !== '';
  el.searchResults.replaceChildren(
    ...(searching && lastMatches.length === 0 ? [h('li', { class: 'no-results', text: 'No devices match.' })] : []),
    ...(lastMatches.length > 1 ? [h('li', null, h('button', { type: 'button', class: 'select-all', text: `Select all ${lastMatches.length} matches`, title: 'Select them together, to edit, copy, label or delete as a group', onclick: () => { const ids = lastMatches.map((d) => d.id); el.search.blur(); store.set({ view: 'racks', scope: null }); selectMany(ids); } }))] : []),
    ...lastMatches.slice(0, 50).map((d) => {
      const where = locationText(site, d);
      return h('li', null, h('button', { type: 'button', onclick: () => pickResult(d.id) },
        h('strong', { text: d.name }), h('span', { text: [where, d.role].filter(Boolean).join(' · ') })));
    }),
    ...(lastMatches.length > 50 ? [h('li', { class: 'no-results', text: `…and ${lastMatches.length - 50} more. Keep typing to narrow it down.` })] : [])
  );
  el.searchResults.hidden = !searching || !inRacks; // in the cables view the search filters the table

  renderRacks(el.racks, {
    site: shown, config, zoom, editable,
    face: state.face, scope: state.scope,
    onScope: (scope) => store.set({ scope }),
    onChoose: () => store.set({ view: 'floor', picked: state.scope?.racks ? [...state.scope.racks] : state.picked }),
    onFilled: () => store.state.view === 'racks' && redrawCables(),
    // A search dims what does not match; otherwise a selection with cables
    // dims everything it is not connected to.
    matchIds: searching
      ? new Set(lastMatches.map((d) => d.id))
      : view.focus.size > 1 && state.cableMode === 'selected' && !state.cabling ? view.focus : null,
    selectedId: selected?.type === 'device' ? selected.id : null,
    multiIds: new Set(state.multi),
    cutIds: cutIds(),
    selectedRackId: selected?.type === 'rack' ? selected.id : null,
    onSelect: selectOrConnect,
    cablingFromId: state.cabling?.from?.device ?? null,
  });
  if (hasLayout && site.racks.length === 0) {
    el.racks.append(h('p', { class: 'hint no-racks', text: editable ? 'No racks yet. Choose “Add rack” to create one.' : 'This layout has no racks.' }));
  }
  if (hasLayout && inRacks) redrawCables();
  if (hasLayout && inFloor) {
    state.picked = state.picked.filter((id) => site.racks.some((r) => r.id === id));
    renderFloor(el.floor, {
      site, config, selected, editable, picked: state.picked,
      actions: {
        change: store.change,
        // Opening a row or rack is a fresh start: an earlier selection elsewhere must not undo it.
        open: (scope) => store.set({ view: 'racks', scope, selected: null }),
        addRack: actions.addRack,
        pick: (ids) => store.set({ picked: ids }),
        warn,
        rerender: store.refresh,
      },
    });
  }
  if (hasLayout && state.view === 'cables') {
    renderNetworkView(el.schedule, {
      site: shown, config, power, query, editable, tab: state.netTab, path: state.path,
      actions: {
        change: store.change, warn, select: store.select,
        setTab: (netTab) => store.set({ netTab }),
        setPath: (path) => store.set({ path: { from: path.from || '', to: path.to || '' } }),
        showDevice: (id) => { store.set({ view: 'racks', scope: null }); store.select({ type: 'device', id }); },
        exportAddresses: () => exportOne('addresses', shown, 'Export addresses'),
      },
      schedule: {
      site: shown, config, selected, query,
      onSelect: store.select,
      onExport: () => exportOne('cables', shown, power ? 'Export power cables' : 'Export cables', power
        ? { filename: 'power-cables.csv', text: 'One row per power cable shown.' }
        : { text: 'One row per network cable shown. Import reads this file back in.' }),
      onLabels: (ids) => showLabels({ title: 'Cable labels', ...labelStock(), labels: cableLabels(shown, ids.map((id) => shown.cables.find((c) => c.id === id)).filter(Boolean)) }),
      rerender: store.refresh,
      },
    });
  }
  renderInspector(el.inspector, { site, config, selected, multi: state.multi, editable, actions });
  renderInventory(el.inventory, {
    site, config, selected, palette: palette(),
    editable: editable && hasLayout && inRacks,
    onSelect: selectOrConnect,
    cableKinds: power ? config.powerCableKinds : config.cableKinds,
    activeKind: state.cabling?.kind ?? null,
    onCable: drawCables,
    onAdd: actions.addUnracked,
  });

  if (!inRacks) el.inventory.hidden = true; // the other views use the full width
  // The left panel can be put away to give the racks the full width. The
  // choice belongs to this browser, not to the layout.
  el.toggleInventory.hidden = el.inventory.hidden;
  if (inventoryHidden) el.inventory.hidden = true;
  const toggleLabel = inventoryHidden ? 'Show the left panel' : 'Hide the left panel';
  el.toggleInventory.title = toggleLabel;
  el.toggleInventory.setAttribute('aria-label', toggleLabel);
  el.toggleInventory.setAttribute('aria-expanded', String(!inventoryHidden));

  // Drawn last: the cable lines are positioned from the finished layout, and
  // the side panels above change how wide the canvas is.
  if (hasLayout && inExplorer) {
    // Devices brought on screen stay there even if their last cable to the focus is moved away.
    const { explorer } = state;
    explorer.shown = explorerDevices(shown, explorer).slice(1).map((d) => d.id);
    renderExplorer(el.explorer, { site: shown, config, explorer, selected, editable, power, actions: explorerActions });
  }

  el.counts.textContent = hasLayout
    ? [plural(site.racks.length, 'rack'), plural(site.devices.length, 'device'), plural(site.cables.length, 'cable')].join(' · ')
    : '';

  const issues = hasLayout ? findIssues(site, config) : [];
  el.issues.hidden = issues.length === 0;
  el.issuesCount.textContent = plural(issues.length, 'issue');
  el.issuesList.replaceChildren(...issues.map((issue) => {
    const target = issue.device ? { type: 'device', id: issue.device } : issue.cable ? { type: 'cable', id: issue.cable } : issue.rack ? { type: 'rack', id: issue.rack } : null;
    return h('li', null, target
      ? h('button', { type: 'button', class: 'link', text: issue.message, title: 'Show it', onclick: () => showIssue(target) })
      : issue.message);
  }));

  const usedKinds = new Set(site.devices.map((d) => d.kind || 'other'));
  el.legend.replaceChildren(
    ...config.kinds
      .filter((k) => usedKinds.has(k.id))
      .map((k) => h('span', { class: 'legend-item' }, h('span', { class: 'swatch', style: `background:${k.color}` }), k.label))
  );

  if (scrollToSelection) {
    scrollToSelection = false;
    const target = selected && el.racks.querySelector(
      selected.type === 'rack' ? `svg.rack-svg[data-rack="${CSS.escape(selected.id)}"]` : `svg.device[data-device="${CSS.escape(selected.id)}"]`);
    target?.scrollIntoView({ block: 'center', inline: 'center' });
  }
  if (focusField && !el.inspector.contains(document.activeElement)) {
    el.inspector.querySelector(`[name="${CSS.escape(focusField)}"]`)?.focus();
  }
  else if (focusDevice) el.racks.querySelector(`svg.device[data-device="${focusDevice}"]`)?.focus();
}

/** The rack-view scope, or null when it matches nothing or would hide the selection. */
function usableScope({ site, scope, selected }) {
  if (!scope) return null;
  const known = new Set(rowList(site).map((e) => e.row.id));
  if (scope.racks) {
    // A chosen set keeps whichever of its racks still exist.
    const left = scope.racks.filter((id) => site.racks.some((r) => r.id === id));
    if (!left.length) return null;
    if (left.length !== scope.racks.length) scope = { racks: left };
  } else if (scope.rack ? !site.racks.some((r) => r.id === scope.rack) : scope.row !== null && !known.has(scope.row)) return null;
  const inScope = (rack) => (scope.racks ? scope.racks.includes(rack.id) : scope.rack ? rack.id === scope.rack : (known.has(rack.row) ? rack.row : null) === scope.row);
  const rackOf = selected?.type === 'rack'
    ? site.racks.find((r) => r.id === selected.id)
    : selected?.type === 'device' ? site.racks.find((r) => r.id === carrierOf(site, site.devices.find((d) => d.id === selected.id))?.rack) : null;
  return rackOf && !inScope(rackOf) ? null : scope;
}

/** Go to whatever an entry in the Issues list is about. */
function showIssue(target) {
  el.issues.open = false;
  endCabling();
  scrollToSelection = true;
  const device = target.type === 'device' && store.state.site.devices.find((d) => d.id === target.id);
  // Show the face a half-depth device is on.
  store.set({ view: 'racks', ...(device && deviceFace(device) === 'rear' && { face: 'rear' }), ...(device && deviceFace(device) === 'front' && { face: 'front' }) });
  store.select(target);
}

function printPage() {
  fillAllRacks(el.racks);
  window.print();
}

// ---- wiring --------------------------------------------------------------

/** The CSV exports, each with its rows worked out when it is first shown. */
function exportSets(site, config) {
  return [
    { id: 'devices', label: 'Devices', filename: 'devices.csv', rows: () => inventoryRows(site, config),
      text: 'One row per device: where it is, its identity, hardware, ports and addresses. Import reads this file back in.' },
    { id: 'cables', label: 'Cables', filename: 'cables.csv', rows: () => scheduleCsv(site, config),
      text: 'One row per cable, network and power: both ends, label, type, colour and length. Import reads this file back in.' },
    { id: 'addresses', label: 'Addresses', filename: 'addresses.csv', rows: () => addressCsv(site),
      text: 'One row per port that records an IP address, with its network, VLAN and MAC.' },
    { id: 'racks', label: 'Rack capacity', filename: 'rack-capacity.csv', rows: () => rackReportCsv(rackReport(site, config)),
      text: 'One row per rack: units used and free, power draw and headroom, heat and weight.' },
    { id: 'power', label: 'Power sources', filename: 'power-capacity.csv', rows: () => powerReportCsv(powerReport(site)),
      text: 'One row per PDU and UPS: outlets used, load, capacity and headroom.' },
  ];
}

/** The Export dialog: every set, or the ones named. The fields ticked are remembered per set. */
function openExport(sets, title) {
  let chosen = {};
  try { chosen = JSON.parse(localStorage.getItem(EXPORT_FIELDS_KEY) ?? '{}') || {}; } catch { /* start with every field */ }
  showExport({
    sets, title, chosen,
    onChoice: (id, fields) => {
      chosen[id] = fields;
      try { localStorage.setItem(EXPORT_FIELDS_KEY, JSON.stringify(chosen)); } catch { /* not remembered */ }
    },
    onDownload: (rows, filename) => downloadCsv(rows, filename),
  });
}

/** One export, for the Export buttons inside a view; `over` replaces parts of the set. */
function exportOne(id, site, title, over = {}) {
  const set = exportSets(site, store.state.config).find((s) => s.id === id);
  openExport([{ ...set, ...over }], title);
}

function wireControls() {
  $('open-button').addEventListener('click', () => el.fileInput.click());
  $('empty-open').addEventListener('click', () => el.fileInput.click());
  $('empty-example').addEventListener('click', loadExample);
  el.emptyNew.addEventListener('click', actions.addRack);
  el.addRack.addEventListener('click', actions.addRack);
  el.undo.addEventListener('click', store.undo);
  el.toggleInventory.addEventListener('click', toggleInventory);
  el.redo.addEventListener('click', store.redo);
  el.download.addEventListener('click', (e) => download(e.shiftKey));
  el.fileInput.addEventListener('change', () => {
    openFile(el.fileInput.files[0]);
    el.fileInput.value = '';
  });
  el.siteName.addEventListener('change', () => {
    const name = el.siteName.value.trim();
    store.change((draft) => { draft.name = name; });
  });
  $('zoom-in').addEventListener('click', () => store.setZoom(store.state.zoom + 0.1));
  $('zoom-out').addEventListener('click', () => store.setZoom(store.state.zoom - 0.1));
  el.racks.addEventListener('click', () => store.state.cabling?.kind || store.select(null));
  el.viewRacks.addEventListener('click', () => store.set({ view: 'racks' }));
  el.viewFloor.addEventListener('click', () => {
    endCabling();
    store.set({ view: 'floor' });
  });
  el.faceMode.addEventListener('click', (e) => {
    const face = e.target.closest('button')?.dataset.face;
    if (face) store.set({ face });
  });
  $('export-devices').addEventListener('click', () => openExport(exportSets(store.state.site, store.state.config)));
  $('templates-page').addEventListener('click', () => {
    persistNow(); // unsaved changes are kept in this browser and are here on return
    location.assign('template.html');
  });
  $('settings-page').addEventListener('click', () => {
    persistNow();
    location.assign('config.html');
  });
  $('print').addEventListener('click', printPage);
  $('labels').addEventListener('click', labelsForView);
  $('reports').addEventListener('click', openReports);
  $('start-over').addEventListener('click', startOver);
  $('history').addEventListener('click', () => {
    const { site, pending, config } = store.state;
    showHistory({
      history: Array.isArray(site.history) ? site.history : [],
      pending: describeChanges(site, pending),
      author: authorName(),
      editable: !config.readOnly,
      saveLabel: api ? 'Save' : 'Save JSON',
      onAuthor: setAuthorName,
      canRestore: (index) => canRestoreBefore(site, index),
      onRestore: restoreTo,
      onPick: (id) => {
        const type = site.devices.some((d) => d.id === id) ? 'device' : site.racks.some((r) => r.id === id) ? 'rack' : site.cables.some((c) => c.id === id) ? 'cable' : null;
        if (!type) return showMessage('That item is no longer in the layout.', 'info', { timeout: 4000 });
        if (type !== 'cable') store.set({ view: 'racks', scope: null });
        store.select({ type, id });
      },
    });
  });
  $('import-devices').addEventListener('click', () => showImport({
    accept: '.csv,text/csv,.json,application/json',
    onFile: (file, handle, files) => openFiles(files || [file], handle),
    kinds: [
      { title: 'Devices — a CSV file', text: 'Adds devices, or updates those with the same serial or name. Only Name or Serial is required; any column Export writes for devices is read, plus IP, IPMI IP, MAC, CPU, RAM, Storage and others. Columns it does not know are kept as extra fields.' },
      { title: 'Cables — a CSV file', text: 'Needs From and To columns naming devices already in the layout; From port, To port, Label, Type, Colour, Length and Notes are read when present. A row for a cable that is already there updates it, so the Cables export can be edited and read back.' },
      { title: 'Hardware — lshw reports', text: 'The output of “sudo lshw -json” from a server, saved in a file named after the device’s name or hostname (web-01.json). Fills in make, model, serial, CPUs, memory, drives and network ports with their MAC and IP addresses. Several reports can be chosen or dropped together.' },
      { title: 'Templates — a JSON file', text: 'A templates.json from the template designer. Its templates are added to this layout’s templates; one already here is replaced.' },
      { title: 'A whole layout — a JSON file', text: 'A layout saved from this page. It replaces the layout on screen, after asking if you have unsaved changes.' },
    ],
  }));
  window.addEventListener('beforeprint', () => fillAllRacks(el.racks));
  el.viewCables.addEventListener('click', () => {
    endCabling();
    store.set({ view: 'cables' });
  });
  el.viewExplorer.addEventListener('click', () => {
    endCabling();
    const { selected, explorer, site } = store.state;
    // Start from the selected device, or carry on with the last one explored.
    if (selected?.type === 'device') return explore(selected.id);
    store.set({ view: 'explorer', explorer: site.devices.some((d) => d.id === explorer.focus) ? explorer : { focus: null, shown: [] } });
  });
  el.plannedToggle.addEventListener('click', () => store.set({ hidePlanned: !store.state.hidePlanned }));
  el.layerMode.addEventListener('click', (e) => {
    const layer = e.target.closest('button')?.dataset.layer;
    if (layer) setLayer(layer);
  });
  el.cableMode.addEventListener('click', (e) => {
    const mode = e.target.closest('button')?.dataset.mode;
    if (mode) store.set({ cableMode: mode });
  });
  el.racks.addEventListener('dblclick', (e) => {
    const id = e.target.closest?.('svg.device')?.dataset.device;
    if (id && !store.state.cabling) explore(id);
  });
  window.addEventListener('resize', () => store.state.view !== 'cables' && store.refresh());
  // Hovering a device shows its cables without selecting it.
  const hover = (id) => {
    if (id === hoverId || document.body.classList.contains('is-dragging')) return;
    hoverId = id;
    redrawCables();
  };
  el.racks.addEventListener('pointerover', (e) => hover(e.target.closest?.('svg.device')?.dataset.device ?? null));
  el.racks.addEventListener('pointerleave', () => hover(null));
  el.search.addEventListener('input', () => store.setQuery(el.search.value));
  $('filter-button').addEventListener('click', async () => {
    const { site, config } = store.state;
    const uniq = (list) => [...new Set(list.filter(Boolean).map(String))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const opts = (first, list) => [{ value: '', label: first }, ...list.map((v) => (Array.isArray(v) ? { value: v[0], label: v[1] } : { value: v, label: v }))];
    const current = Object.fromEntries(parseQuery(el.search.value).filters.map((f) => [f.key, f.value]));
    const values = await formDialog({
      title: 'Filter devices',
      text: 'Devices that do not match are dimmed, and the matches are listed under the search box. Filters can also be typed, for example status:failed tag:prod.',
      submitLabel: 'Filter',
      fields: [
        { name: 'kind', label: 'Kind', value: current.kind, options: opts('Any', config.kinds.map((k) => [k.id, k.label])) },
        { name: 'status', label: 'Status', value: current.status, options: opts('Any', [...config.statuses.map((x) => [x.id, x.label]), ['none', 'None recorded']]) },
        { name: 'rack', label: 'Rack', value: current.rack, options: opts('Any', [...uniq(site.racks.map((r) => r.name)).map((n) => [n.toLowerCase(), n]), ['none', 'Unracked']]) },
        { name: 'owner', label: 'Owner', value: current.owner, options: opts('Any', uniq(site.devices.map((d) => d.owner)).map((n) => [n.toLowerCase(), n])) },
        { name: 'tag', label: 'Tag', value: current.tag, options: opts('Any', uniq(site.devices.flatMap((d) => d.tags || [])).map((n) => [n.toLowerCase(), n])) },
        { name: 'warranty', label: 'Warranty', value: current.warranty, options: opts('Any', [['expired', 'Ended'], ['soon', `Ends within ${config.warrantyWarnDays || 60} days`], ['365', 'Ends within a year'], ['ok', 'Still covered'], ['none', 'No date recorded']]) },
        { name: 'no', label: 'Missing', value: current.no, options: opts('—', [['serial', 'Serial number'], ['ip', 'IP address'], ['model', 'Model'], ['owner', 'Owner'], ['cables', 'Any cable'], ['power', 'Power draw'], ['weight', 'Weight']]) },
      ],
    });
    if (!values) return;
    const quote = (v) => (/\s/.test(v) ? `"${v}"` : v);
    const words = parseQuery(el.search.value).words;
    el.search.value = [...words, ...Object.entries(values).filter(([, v]) => v).map(([k, v]) => `${k}:${quote(v)}`)].join(' ');
    store.set({ view: store.state.view === 'cables' ? 'racks' : store.state.view });
    store.setQuery(el.search.value);
    el.search.focus();
  });
  el.search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && lastMatches.length) pickResult(lastMatches[0].id);
    if (e.key === 'Escape') {
      el.search.value = '';
      store.setQuery('');
      el.search.blur();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) return;
    const typing = e.target.closest?.('input, textarea, select');
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !typing && canEdit() && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      return e.shiftKey ? store.redo() : store.undo();
    }
    if (mod && !typing && canEdit() && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      return store.redo();
    }
    if (mod && !typing && canEdit() && e.key.toLowerCase() === 'c' && !String(getSelection()) && copySelection()) return e.preventDefault();
    if (mod && !typing && canEdit() && e.key.toLowerCase() === 'x' && !String(getSelection()) && cutSelection()) return e.preventDefault();
    if (mod && !typing && canEdit() && e.key.toLowerCase() === 'v' && pasteClipboard()) return e.preventDefault();
    if (mod && !typing && e.key.toLowerCase() === 'a' && store.state.view === 'racks' && store.state.selected?.type === 'rack') {
      e.preventDefault();
      const rackId = store.state.selected.id;
      return selectMany(store.state.site.devices.filter((d) => d.rack === rackId).map((d) => d.id));
    }
    if (typing || mod) return;
    if (e.key === '/') {
      e.preventDefault();
      return el.search.focus();
    }
    if (e.key === 'Escape') {
      const { cabling } = store.state;
      if (!cabling) return store.select(null);
      if (!cabling.kind || !cabling.from) return endCabling();
      store.set({ cabling: { kind: cabling.kind, from: null } }); // first Esc lets go of the pending end
      return updateCablingBanner();
    }
    if (!canEdit()) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && store.state.selected?.type === 'cable') {
      e.preventDefault();
      const { id } = store.state.selected;
      return store.change((draft) => removeCable(draft, id));
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && store.state.multi.length > 1) {
      e.preventDefault();
      return actions.deleteDevices([...store.state.multi]);
    }
    if (store.state.view === 'racks' && e.key.startsWith('Arrow') && nudge(e.key, e.shiftKey)) return e.preventDefault();
    if ((e.key === 'Delete' || e.key === 'Backspace') && store.state.selected?.type === 'device') {
      e.preventDefault();
      actions.deleteDevice(store.state.selected.id);
    }
  });

  installDrag({
    getState: () => store.state,
    canEdit: () => canEdit() && store.state.source !== null && !store.state.cabling,
    getPalette: palette,
    groupOf: (id) => (store.state.multi.length > 1 && store.state.multi.includes(id) ? [...store.state.multi] : null),
    place: (id, rackId, u, { plan = false, group = null } = {}) => {
      if (group) {
        // One of several selected devices was dragged: they all move by the same amount.
        if (!store.change((draft) => moveGroup(draft, store.state.config, group, id, rackId, u))) warn('The selected devices do not all fit there.');
        return;
      }
      // Alt+drag records where the device is going and leaves it where it is.
      const device = store.state.site.devices.find((d) => d.id === id);
      if (plan && canPlanMove(device)) {
        store.change((draft) => planMove(draft, store.state.config, id, rackId, u));
        showMessage(`Planned: ${device.name} will move here. It stays where it is until you carry the move out.`, 'info', { timeout: 5000 });
      } else {
        store.change((draft) => placeDevice(draft, store.state.config, id, rackId, u));
      }
      store.select({ type: 'device', id });
    },
    create: (proto, rackId, u) => {
      let device;
      const ok = store.change((draft) => {
        adoptFromLibrary(draft, library, proto.template);
        device = addDevice(draft, proto);
        // A zero-U device goes on the side of the rack it is dropped on, wherever in it.
        if (proto.mount) return mountZeroU(draft, device.id, rackId, proto.mount);
        return placeDevice(draft, store.state.config, device.id, rackId, u);
      });
      if (ok) store.select({ type: 'device', id: device.id });
    },
    resize: (id, u, height) => {
      const { config } = store.state;
      store.change((draft) => placeDevice(draft, config, id, draft.devices.find((d) => d.id === id).rack, u, height));
    },
    unrack: (id) => store.change((draft) => unrackDevice(draft, id)),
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
    // The handle must be asked for during the drop itself; it lets Save write back to that file.
    const item = [...(e.dataTransfer.items || [])].find((i) => i.kind === 'file');
    openFiles(e.dataTransfer.files, item?.getAsFileSystemHandle?.());
  });

  window.addEventListener('pagehide', () => persistTimer && persistNow());
  // Another tab copied, cut or pasted: follow it, so cut marks here stay true.
  window.addEventListener('storage', (e) => {
    if (e.key !== CLIP_KEY) return;
    getClipboard();
    store.refresh();
  });
}

/**
 * Fetch the layout named by ?load=. A failure is reported and never falls
 * back to the page's own site.json, so a broken link cannot quietly show a
 * different layout.
 */
async function loadFromAddress({ load, loadGiven }) {
  if (!load) return { status: 'error', error: `"${loadGiven}" in ?load= is not an address this page can load.` };
  let result = await fetchJson(load.url);
  let tried = load.url;
  if (result.status !== 'ok' && result.notJson && load.fallback) {
    // No trailing slash, and not JSON: it may be a directory holding a site.json.
    const inside = await fetchJson(load.fallback);
    if (inside.status === 'ok') result = inside;
    else tried = `${load.url} (or ${load.fallback})`;
  }
  if (result.status === 'ok') return result;
  return { status: 'error', error: `Could not load ${tried}: ${result.error}.` };
}

/** Apply ?view=, ?device= and ?rack= once the layout is in place. */
function openFromAddress({ view, device, rack, racks, room }) {
  const { site } = store.state;
  // ?room= narrows to one room: all of its racks, or those of them named.
  const foundRoom = room ? findByName(site.rooms || [], room) : null;
  if (room && !foundRoom) warn(`No room is named "${room}".`);
  const rowIds = new Set((foundRoom?.rows || []).map((r) => r.id));
  const pool = foundRoom ? site.racks.filter((r) => rowIds.has(r.row)) : site.racks;
  if (racks.length || foundRoom) {
    const missing = (name) => warn(`No rack is named "${name}"${foundRoom ? ` in ${foundRoom.name}` : ''}.`);
    const found = racks.length ? racks.map((name) => findByName(pool, name) || (missing(name), null)).filter(Boolean) : pool;
    if (found.length) store.set({ scope: { racks: found.map((r) => r.id) }, picked: found.map((r) => r.id) });
    else if (foundRoom && !racks.length) warn(`${foundRoom.name} has no racks.`);
  }
  const foundDevice = device ? findByName(site.devices, device) : null;
  const foundRack = rack ? findByName(site.racks, rack) : null;
  if (device && !foundDevice) warn(`No device is named "${device}".`);
  if (rack && !foundRack) warn(`No rack is named "${rack}".`);
  if (view === 'explorer' && foundDevice) return explore(foundDevice.id);
  if (view) store.set({ view });
  if (view && view !== 'racks') return;
  if (foundDevice || foundRack) {
    scrollToSelection = true;
    store.select(foundDevice ? { type: 'device', id: foundDevice.id } : { type: 'rack', id: foundRack.id });
  }
}

async function start() {
  const address = readAddress(location.href);
  if (address.load) {
    publishedName = address.load.label;
    downloadName = address.load.filename;
    setWorkingSource(address.load.url);
    loadedByAddress = true;
  }
  const [configResult, siteResult, templatesResult] = await Promise.all([
    fetchOptionalJson('config.json'),
    address.loadGiven !== null ? loadFromAddress(address) : fetchOptionalJson('site.json'),
    fetchOptionalJson('templates.json'),
  ]);

  const { config, warnings } = mergeConfig(configResult.status === 'ok' ? configResult.data : null);
  if (address.readOnly) config.readOnly = true;

  // A server to load from and save to (config.json "api"). A ?load= link takes priority.
  let siteFound = siteResult;
  let apiWarning = null;
  if (config.api.load && address.loadGiven === null) {
    const answer = await apiLoad(config.api.load, (data) => looksLikeLayout(data) && parseSite(data).ok);
    if (answer.state === 'layout') {
      clearSentToLogon();
      siteFound = { status: 'ok', data: answer.data };
      publishedName = 'the server';
      setWorkingSource(new URL(config.api.load, location.href).href);
      loadedByAddress = true;
      if (config.api.save && !config.readOnly) api = { save: config.api.save, logon: config.api.logon };
    } else if (answer.state === 'logon') {
      const url = logonUrl(config.api.logon, location.href);
      if (url && !justSentToLogon()) {
        noteSentToLogon();
        location.replace(url);
        return; // leaving the page
      }
      apiWarning = url
        ? 'You were sent to log on, but the server still does not provide the layout. Working without the server for now.'
        : 'The server wants you to log on, but no logon address is set in config.json ("api.logon"). Working without the server for now.';
    } else apiWarning = answer.warning ?? null;
  }
  if (config.theme === 'light' || config.theme === 'dark') document.documentElement.dataset.theme = config.theme;
  applyButtons(config);
  // The site's starting state applies until the visitor uses the ☰ button,
  // and never when that button is hidden: the panel could not be reopened.
  if (config.sidebarClosed && !inventoryChosen && config.buttons.sidebar !== false) inventoryHidden = true;

  // The template library: the server's when it gives one, else templates.json beside the page.
  let templatesFound = templatesResult;
  if (config.api.template_load) {
    const answer = await apiLoad(config.api.template_load, looksLikeTemplates);
    if (answer.state === 'layout') templatesFound = { status: 'ok', data: answer.data };
  }
  let libraryError = templatesFound.status === 'error' ? templatesFound.error : null;
  if (templatesFound.status === 'ok') {
    const parsed = parseTemplates(templatesFound.data);
    if (parsed.ok) library = parsed.templates;
    else libraryError = `The template library could not be used. ${parsed.errors.slice(0, 3).join(' ')}`;
  }

  store = createStore(config, { persist: persistSoon });
  store.subscribe(scheduleRender);
  wireControls();

  if (configResult.status === 'error') showMessage(`${configResult.error} Built-in defaults are in use.`);
  warnings.forEach((w) => showMessage(w, 'warning'));

  if (apiWarning) {
    showMessage(apiWarning, 'warning', logonUrl(config.api.logon, location.href) ? { actions: [{ label: 'Log on', run: goToLogon }] } : {});
  }
  if (libraryError) showMessage(libraryError, 'warning');
  if (siteFound.status === 'error') showMessage(siteFound.error);
  if (siteFound.status === 'ok') {
    const json = JSON.stringify(siteFound.data);
    const parsed = parseSite(siteFound.data);
    if (parsed.ok) published = { json, info: infoOf(parsed.site) };
    else showMessage(`${publishedName} could not be loaded. ${parsed.errors.slice(0, 5).join(' ')}`);
  }

  await chooseStartingLayout();
  openFromAddress(address);
  render(store.state);
}

start();
