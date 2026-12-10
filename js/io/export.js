// Writing the layout out as a file.

/** Offer `site` to the user as a JSON download. */
export function downloadJson(site, filename = 'site.json') {
  const blob = new Blob([JSON.stringify(site, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
