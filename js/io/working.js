// The working copy: the layout as last edited in this browser, kept in
// localStorage so closing the tab loses nothing (DESIGN.md 2.2).

const KEY = `rack:working:${location.pathname}`;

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
export function saveWorking({ site, source, dirty, base }) {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({ site, source, dirty, base, savedAt: new Date().toISOString() })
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
