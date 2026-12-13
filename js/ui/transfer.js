// The Import and Export dialogs (DESIGN.md 5.26).

import { h } from './dom.js';

/**
 * Say what can be imported and take one file, chosen or dropped on the dialog.
 * @param {{kinds: {title: string, text: string}[], accept: string, onFile: (file: File, handle?: Promise<any>) => void}} o
 */
export function showImport({ kinds, accept, onFile }) {
  const take = (files, handle) => {
    const list = [...(files || [])];
    if (!list.length) return;
    dialog.close();
    onFile(list[0], handle, list);
  };
  const input = h('input', { type: 'file', accept, multiple: true, hidden: true });
  input.addEventListener('change', () => take(input.files));
  const zone = h('div', { class: 'drop-zone', role: 'button', tabindex: 0, 'aria-label': 'Choose a file to import, or drop one here' },
    h('strong', { text: 'Drop a file here' }),
    h('span', { class: 'hint', text: 'or' }),
    h('button', { type: 'button', class: 'primary', text: 'Import…', onclick: (e) => { e.stopPropagation(); input.click(); } }));
  zone.addEventListener('click', () => input.click());
  zone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
  const dialog = h('dialog', { class: 'dialog transfer-dialog' },
    h('h2', { text: 'Import' }),
    h('p', { text: 'One file at a time, except lshw reports. What happens depends on what the file is; nothing changes until you confirm.' }),
    h('dl', { class: 'transfer-kinds' }, kinds.map((k) => [h('dt', { text: k.title }), h('dd', { text: k.text })])),
    zone, input,
    h('div', { class: 'dialog-actions' }, h('button', { type: 'button', text: 'Close', onclick: () => dialog.close() })));
  // A file dropped anywhere on the dialog is taken here, and goes no further.
  const over = (e) => {
    if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    zone.classList.add('over');
  };
  dialog.addEventListener('dragenter', over);
  dialog.addEventListener('dragover', over);
  dialog.addEventListener('dragleave', (e) => { if (!dialog.contains(e.relatedTarget)) zone.classList.remove('over'); });
  dialog.addEventListener('drop', (e) => {
    if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    zone.classList.remove('over');
    const item = [...(e.dataTransfer.items || [])].find((i) => i.kind === 'file');
    take(e.dataTransfer.files, item?.getAsFileSystemHandle?.());
  });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

/** Keep only the chosen columns of rows whose first row is the header. */
export function pickColumns(rows, fields) {
  const keep = rows[0].map((name, i) => (fields.includes(name) ? i : -1)).filter((i) => i >= 0);
  return rows.map((row) => keep.map((i) => row[i]));
}

/**
 * Choose what to export as CSV, and which of its fields.
 * @param {object} o
 * @param {{id: string, label: string, text: string, filename: string, rows: () => any[][]}[]} o.sets
 *   each set's rows start with the header
 * @param {Record<string, string[]>} o.chosen fields ticked last time, by set id
 * @param {(setId: string, fields: string[]) => void} o.onChoice
 * @param {(rows: any[][], filename: string) => void} o.onDownload
 * @param {string} [o.title] with a single set, the set chooser is left out
 */
export function showExport({ sets, chosen = {}, onChoice, onDownload, title = 'Export' }) {
  let current = sets[0];
  const data = new Map(); // set id → rows, worked out when first shown
  const rowsOf = (set) => {
    if (!data.has(set.id)) data.set(set.id, set.rows());
    return data.get(set.id);
  };
  const picked = new Map(); // set id → Set of field names
  const fieldsOf = (set) => {
    if (!picked.has(set.id)) {
      const all = rowsOf(set)[0];
      const before = (chosen[set.id] || []).filter((f) => all.includes(f));
      picked.set(set.id, new Set(before.length ? before : all));
    }
    return picked.get(set.id);
  };
  const body = h('div');
  const download = h('button', { type: 'button', class: 'primary' });
  const dialog = h('dialog', { class: 'dialog transfer-dialog export-dialog' },
    h('h2', { text: title }),
    h('p', { text: sets.length > 1 ? 'Choose what to save as a CSV file for a spreadsheet, then the fields you want in it.' : `${sets[0].text} Tick the fields you want in the CSV file.` }),
    body,
    h('div', { class: 'dialog-actions' }, h('button', { type: 'button', text: 'Close', onclick: () => dialog.close() }), download));

  function render() {
    const rows = rowsOf(current);
    const all = rows[0];
    const fields = fieldsOf(current);
    const count = rows.length - 1;
    const update = () => {
      download.disabled = fields.size === 0 || count === 0;
      download.textContent = count === 0 ? 'Nothing to export' : `Download CSV (${count} row${count === 1 ? '' : 's'}, ${fields.size} field${fields.size === 1 ? '' : 's'})`;
      onChoice?.(current.id, all.filter((f) => fields.has(f)));
    };
    const boxes = all.map((name) => {
      const box = h('input', { type: 'checkbox', name: `field:${name}`, checked: fields.has(name) });
      box.addEventListener('change', () => { if (box.checked) fields.add(name); else fields.delete(name); update(); });
      return h('label', null, box, h('span', { text: name }));
    });
    const setAll = (on) => {
      fields.clear();
      if (on) all.forEach((f) => fields.add(f));
      render();
    };
    body.replaceChildren(...[
      sets.length < 2 ? null : h('div', { class: 'export-sets', role: 'radiogroup', 'aria-label': 'What to export' }, sets.map((set) => {
        const radio = h('input', { type: 'radio', name: 'export-set', value: set.id, checked: set === current });
        radio.addEventListener('change', () => { current = set; render(); });
        return h('label', { class: `export-set${set === current ? ' selected' : ''}` }, radio,
          h('span', null, h('strong', { text: set.label }), h('span', { class: 'hint', text: set.text })));
      })),
      h('p', { class: 'check-all' },
        h('strong', { text: 'Fields' }),
        h('button', { type: 'button', class: 'small', text: 'All', onclick: () => setAll(true) }),
        h('button', { type: 'button', class: 'small', text: 'None', onclick: () => setAll(false) })),
      h('div', { class: 'export-fields' }, boxes)].filter(Boolean));
    update();
  }
  download.addEventListener('click', () => {
    const fields = fieldsOf(current);
    onDownload(pickColumns(rowsOf(current), [...fields]), current.filename);
  });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  render();
  dialog.showModal();
  return dialog;
}
