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
  download(JSON.stringify(site, null, 2) + '\n', filename, 'application/json');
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
