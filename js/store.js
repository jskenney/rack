// In-memory application state with change notification.

import { emptySite } from './model/schema.js';

export function createStore(config) {
  const listeners = new Set();
  const state = {
    config,
    site: emptySite(),
    source: null, // human-readable origin of the layout, or null when empty
    selected: null, // { type: 'device' | 'rack', id }
    zoom: 1,
  };

  const notify = () => listeners.forEach((fn) => fn(state));

  return {
    state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    setSite(site, source) {
      state.site = site;
      state.source = source;
      state.selected = null;
      notify();
    },
    select(selection) {
      state.selected = selection;
      notify();
    },
    setZoom(zoom) {
      state.zoom = Math.min(2, Math.max(0.5, zoom));
      notify();
    },
  };
}
