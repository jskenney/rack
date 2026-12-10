// Fetching optional JSON files and reading files the user opens or drops.

/**
 * Fetch a JSON file that may legitimately not exist.
 * @returns {Promise<{status: 'ok', data: any} | {status: 'missing'} | {status: 'error', error: string}>}
 */
export async function fetchOptionalJson(url) {
  let response;
  try {
    response = await fetch(url, { cache: 'no-cache' });
  } catch {
    return { status: 'missing' };
  }
  if (!response.ok) return { status: 'missing' };
  const text = await response.text();
  // Some hosts answer every unknown path with an HTML page and a 200.
  if (text.trimStart().startsWith('<')) return { status: 'missing' };
  try {
    return { status: 'ok', data: JSON.parse(text) };
  } catch (e) {
    return { status: 'error', error: `${url} is not valid JSON: ${e.message}` };
  }
}

/**
 * Fetch a layout that was asked for by address, so its absence is an error.
 * @returns {Promise<{status: 'ok', data: any} | {status: 'error', error: string, notJson?: boolean}>}
 */
export async function fetchJson(url) {
  let response;
  try {
    response = await fetch(url, { cache: 'no-cache' });
  } catch {
    return { status: 'error', error: 'the address could not be reached, or it does not allow this page to read it' };
  }
  if (!response.ok) return { status: 'error', error: `the server answered ${response.status}${response.statusText ? ` ${response.statusText}` : ''}`, notJson: true };
  try {
    return { status: 'ok', data: JSON.parse(await response.text()) };
  } catch {
    return { status: 'error', error: 'what came back is not JSON', notJson: true };
  }
}

/** @returns {Promise<{status: 'ok', data: any} | {status: 'error', error: string}>} */
export async function readJsonFile(file) {
  try {
    return { status: 'ok', data: JSON.parse(await file.text()) };
  } catch (e) {
    return { status: 'error', error: `${file.name} is not valid JSON: ${e.message}` };
  }
}
