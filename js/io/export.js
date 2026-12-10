// Writing the layout out as a file.

function download(text, filename, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Offer `site` to the user as a JSON download. */
export function downloadJson(site, filename = 'site.json') {
  download(siteText(site), filename, 'application/json');
}

export const siteText = (site) => JSON.stringify(site, null, 2) + '\n';

/** Whether this browser can write straight to a file the user picks. */
export const canSaveToFile = () => typeof window.showSaveFilePicker === 'function';

/**
 * Ask where to save. @returns a file handle, or null if the user cancelled.
 */
export async function pickSaveFile(suggestedName) {
  try {
    return await window.showSaveFilePicker({
      suggestedName,
      types: [{ description: 'Rack layout', accept: { 'application/json': ['.json'] } }],
    });
  } catch (error) {
    if (error.name === 'AbortError') return null;
    throw error;
  }
}

/** Write text to a file handle, asking the browser for permission if needed. */
export async function writeToHandle(handle, text) {
  if (handle.requestPermission && (await handle.requestPermission({ mode: 'readwrite' })) !== 'granted') {
    throw new Error('Permission to write to that file was not given.');
  }
  const writable = await handle.createWritable();
  await writable.write(text);
  await writable.close();
}

/** Rows of cells as RFC 4180 CSV text. */
export function toCsv(rows) {
  const cell = (value) => {
    const text = value == null ? '' : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function downloadCsv(rows, filename) {
  download(toCsv(rows), filename, 'text/csv');
}
