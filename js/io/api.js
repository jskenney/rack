// Loading from and saving to a server (DESIGN.md 2.5). config.json may name
// three addresses: `api.load` returns the layout, `api.save` takes it back
// by POST, and `api.logon` is where to send someone who is not logged on.
// This page never handles the logging on itself.

/**
 * Whether parsed JSON is a rack layout and not some other reply, such as
 * `{"error": "not logged on"}`. A layout says so by having `racks` or
 * `devices` lists, or a `schema` number; an empty new layout is `{"racks": []}`.
 */
export function looksLikeLayout(data) {
  return Boolean(data) && typeof data === 'object' && !Array.isArray(data)
    && (Array.isArray(data.racks) || Array.isArray(data.devices) || 'schema' in data || 'schemaVersion' in data);
}

const request = (url, options) => fetch(url, { cache: 'no-store', credentials: 'include', ...options });

/**
 * Ask the server for the layout.
 * - a rack layout: use it ("layout")
 * - 401 or 403, or valid JSON that is not a rack layout: the user must log on ("logon")
 * - anything else (unreachable, not found, not JSON, a server error): the
 *   feature is off and the page works without it ("off"), with a `warning`
 *   where the server was reached but failed
 * @param {(data: any) => boolean} isLayout
 * @returns {Promise<{state: 'layout', data: any} | {state: 'logon'} | {state: 'off', warning?: string}>}
 */
export async function apiLoad(url, isLayout) {
  let response;
  try {
    response = await request(url);
  } catch {
    return { state: 'off' };
  }
  if (response.status === 401 || response.status === 403) return { state: 'logon' };
  if (response.status >= 500) return { state: 'off', warning: `The server could not provide the layout (it answered ${response.status}). Saving to the server is off for now.` };
  if (!response.ok) return { state: 'off' };
  let data;
  try {
    data = JSON.parse(await response.text());
  } catch {
    return { state: 'off' };
  }
  return isLayout(data) ? { state: 'layout', data } : { state: 'logon' };
}

/**
 * Send the layout to the server.
 * @returns {Promise<{state: 'saved'} | {state: 'logon'} | {state: 'conflict'} | {state: 'error', error: string}>}
 */
export async function apiSave(url, site) {
  let response;
  try {
    response = await request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(site),
    });
  } catch {
    return { state: 'error', error: 'the server could not be reached' };
  }
  if (response.ok) return { state: 'saved' };
  if (response.status === 401 || response.status === 403) return { state: 'logon' };
  if (response.status === 409) return { state: 'conflict' };
  return { state: 'error', error: `the server answered ${response.status}${response.statusText ? ` ${response.statusText}` : ''}` };
}

/**
 * The logon address as a full URL, or null if it is missing or is not a
 * web address (so a config file cannot make the page run a script URL).
 */
export function logonUrl(logon, pageUrl) {
  if (typeof logon !== 'string' || !logon.trim()) return null;
  try {
    const url = new URL(logon.trim(), pageUrl);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

const SENT_KEY = 'rack:sent-to-logon';
const LOOP_WINDOW_MS = 60_000;

/**
 * True if this tab was sent to log on a moment ago and has come back still
 * not logged on; going again would loop for ever.
 */
export function justSentToLogon(now = Date.now(), storage = sessionStorage) {
  const at = Number(storage.getItem(SENT_KEY));
  return Number.isFinite(at) && at > 0 && now - at < LOOP_WINDOW_MS;
}

export function noteSentToLogon(now = Date.now(), storage = sessionStorage) {
  storage.setItem(SENT_KEY, String(now));
}

export function clearSentToLogon(storage = sessionStorage) {
  storage.removeItem(SENT_KEY);
}
