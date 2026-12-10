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

/** @returns {Promise<{status: 'ok', data: any} | {status: 'error', error: string}>} */
export async function readJsonFile(file) {
  try {
    return { status: 'ok', data: JSON.parse(await file.text()) };
  } catch (e) {
    return { status: 'error', error: `${file.name} is not valid JSON: ${e.message}` };
  }
}
