// The working copy: the layout as last edited in this browser, kept in
// localStorage so closing the tab loses nothing (DESIGN.md 2.2).

// There is one working copy per source: the page's own site.json, and one for
// each address opened with ?load=, so edits to one never show up in another.
const PAGE_KEY = `rack:working:${location.pathname}`;
let KEY = PAGE_KEY;

/** Keep the working copy for a layout loaded from `url` (null: the page's own). */
export function setWorkingSource(url) {
  KEY = url ? `${PAGE_KEY}?load=${url}` : PAGE_KEY;
}

/** @returns {{site: object, source: string, dirty: boolean, base: object|null, savedAt: string} | null} */
export function loadWorking() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY));
    return parsed && typeof parsed === 'object' && parsed.site ? parsed : null;
  } catch {
    return null;
  }
}

/** @returns {boolean} false when the browser refused to store it */
export function saveWorking({ site, source, dirty, base, pending }) {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ site, source, dirty, base, pending, savedAt: new Date().toISOString() })
    );
    return true;
  } catch {
    return false;
  }
}

export function clearWorking() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}
