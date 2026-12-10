// In-memory application state: the layout, selection, undo history and
// whether there are changes that have not been downloaded.

import { emptyPending, trackChanges } from './model/history.js';
import { emptySite } from './model/schema.js';

const HISTORY_LIMIT = 100;

/**
 * @param {object} config
 * @param {{persist?: (state: object) => void}} [options] `persist` is called
 *   after every change to the layout so the working copy can be saved.
 */
export function createStore(config, { persist = () => {} } = {}) {
  const listeners = new Set();
  const undoStack = [];
  const redoStack = [];
  const state = {
    config,
    site: emptySite(),
    source: null, // human-readable origin of the layout, or null when empty
    base: null, // {revision, modified} of the published layout this derives from
    dirty: false, // changes not yet downloaded
    pending: emptyPending(), // first values of everything edited since the last save, for the change history
    selected: null, // { type: 'device' | 'rack' | 'template', id }
    netTab: 'cables', // which list the Cables view shows: 'cables' | 'addresses' | 'vlans' | 'path'
    path: { from: '', to: '' }, // the two devices the Path tab joins
    multi: [], // ids of devices selected together, for bulk edits (two or more)
    query: '', // search text
    view: 'racks', // 'floor' | 'racks' | 'cables' | 'explorer'
    face: 'front', // which face of the racks is shown: 'front' | 'rear'
    scope: null, // limit the rack view to {row: id|null}, {rack: id} or {racks: [ids]}; null shows every rack
    hidePlanned: false, // leave devices with the status Planned out of the rack view
    picked: [], // racks ticked in the Floor view, to open together
    layer: 'network', // which cabling is shown and edited: 'network' | 'power'
    cableMode: 'selected', // which cables the rack view draws: 'all' | 'selected' | 'hidden'
    explorer: { focus: null, shown: [] }, // device the cabling explorer is centred on, and extras brought on screen
    cabling: null, // the end a new cable starts from, while its other end is being chosen
    zoom: 1,
    canUndo: false,
    canRedo: false,
  };

  const notify = () => {
    state.canUndo = undoStack.length > 0;
    state.canRedo = redoStack.length > 0;
    listeners.forEach((fn) => fn(state));
  };

  const dropStaleSelection = () => {
    state.multi = state.multi.filter((id) => state.site.devices.some((d) => d.id === id));
    const sel = state.selected;
    if (!sel) return;
    const list =
      { rack: state.site.racks, template: state.site.templates, cable: state.site.cables }[sel.type] ||
      state.site.devices;
    if (!list.some((item) => item.id === sel.id)) state.selected = null;
  };

  const step = (from, to) => {
    if (!from.length) return;
    to.push(state.site);
    state.site = from.pop();
    trackChanges(state.pending, to[to.length - 1], state.site);
    state.dirty = true;
    dropStaleSelection();
    notify();
    persist(state);
  };

  return {
    state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /** Replace the whole layout. Clears undo history. */
    setSite(site, source, { dirty = false, base = null, pending = null } = {}) {
      state.pending = pending || emptyPending();
      state.site = site;
      state.source = source;
      state.base = base;
      state.dirty = dirty;
      state.selected = null;
      state.multi = [];
      state.cabling = null;
      undoStack.length = 0;
      redoStack.length = 0;
      notify();
      persist(state);
    },
    /**
     * Apply `fn(site)` as one undoable step. If `fn` returns false the layout
     * is left untouched and no step is recorded.
     */
    change(fn) {
      const before = structuredClone(state.site);
      if (fn(state.site) === false) {
        state.site = before;
        notify();
        return false;
      }
      trackChanges(state.pending, before, state.site);
      undoStack.push(before);
      if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
      redoStack.length = 0;
      state.dirty = true;
      if (state.source === null) state.source = 'New layout';
      dropStaleSelection();
      notify();
      persist(state);
      return true;
    },
    undo: () => step(undoStack, redoStack),
    redo: () => step(redoStack, undoStack),
    /** Record that the current layout has been written to a file. */
    markSaved() {
      state.dirty = false;
      state.pending = emptyPending();
      notify();
      persist(state);
    },
    select(selection) {
      state.selected = selection;
      state.multi = [];
      notify();
    },
    /** Change view-only state (anything that is not part of the layout). */
    set(patch) {
      Object.assign(state, patch);
      notify();
    },
    setQuery(query) {
      state.query = query;
      notify();
    },
    setZoom(zoom) {
      state.zoom = Math.min(2, Math.max(0.5, Math.round(zoom * 10) / 10));
      notify();
    },
    refresh: notify,
  };
}
