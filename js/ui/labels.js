// Printable labels for cables and devices (DESIGN.md 5.17).

import { locationText } from '../model/chassis.js';
import { portOf } from '../model/cables.js';
import { expandPorts } from '../model/ports.js';
import { h } from './dom.js';

/** Two labels per cable, one for each end: what this end is, and where the cable goes. */
export function cableLabels(site, cables) {
  const name = (end) => {
    const device = site.devices.find((d) => d.id === end.device);
    const port = portOf(site, end);
    return `${device?.name ?? '?'}${port ? ` · ${port.name}` : ''}`;
  };
  return cables.flatMap((cable) => [
    { title: cable.labelA || cable.label || '', lines: [name(cable.a), `→ ${name(cable.b)}`] },
    { title: cable.labelB || cable.label || '', lines: [name(cable.b), `→ ${name(cable.a)}`] },
  ]);
}

const bare = (ip) => String(ip ?? '').split('/')[0].trim();
const SPECIAL = ['ipmi', 'mgmt', 'console', 'power'];
const ipmiPort = (d) => {
  const ports = expandPorts(d);
  return ports.find((p) => p.role === 'ipmi' && (p.ip || p.mac)) ?? ports.find((p) => p.role === 'ipmi') ?? ports.find((p) => p.role === 'mgmt');
};
const mainPort = (d) => {
  const ports = expandPorts(d).filter((p) => !SPECIAL.includes(p.role));
  return ports.find((p) => p.ip) ?? ports[0];
};

/**
 * What a device label can show. Each field gives the text for one device, or
 * nothing when the device does not record it (the line is then left out).
 */
export const LABEL_FIELDS = [
  { id: 'name', label: 'Name', text: (d) => d.name },
  { id: 'hostname', label: 'Hostname', text: (d) => (d.hostname ? [d.hostname, d.domain].filter(Boolean).join('.') : ''), prefix: '' },
  { id: 'location', label: 'Rack and position', text: (d, site) => locationText(site, d) },
  { id: 'ip', label: 'IP address', text: (d) => bare(mainPort(d)?.ip), prefix: 'IP ' },
  { id: 'ipmi', label: 'IPMI address', text: (d) => bare(ipmiPort(d)?.ip), prefix: 'IPMI ' },
  { id: 'serial', label: 'Serial number', text: (d) => d.serial, prefix: 'S/N ' },
  { id: 'assetTag', label: 'Asset tag', text: (d) => d.assetTag, prefix: 'Tag ' },
  { id: 'trackingNumber', label: 'Tracking number', text: (d) => d.trackingNumber, prefix: 'Trk ' },
  { id: 'model', label: 'Make and model', text: (d) => [d.manufacturer, d.model].filter(Boolean).join(' ') },
  { id: 'mac', label: 'MAC address', text: (d) => mainPort(d)?.mac, prefix: 'MAC ' },
  { id: 'ipmiMac', label: 'IPMI MAC address', text: (d) => ipmiPort(d)?.mac, prefix: 'IPMI MAC ' },
  { id: 'role', label: 'Role', text: (d) => d.role },
  { id: 'owner', label: 'Owner', text: (d) => d.owner, prefix: 'Owner ' },
];
export const DEFAULT_LABEL_FIELDS = ['name', 'location', 'serial', 'assetTag'];

/**
 * One label per device with the chosen fields, in the order of LABEL_FIELDS.
 * The first field a device has is the label's heading; a hostname equal to
 * the name is not repeated.
 */
export function deviceLabels(site, devices, fields = DEFAULT_LABEL_FIELDS) {
  const chosen = LABEL_FIELDS.filter((f) => fields.includes(f.id));
  return devices.map((d) => {
    const lines = [];
    const seen = new Set();
    for (const field of chosen) {
      const value = String(field.text(d, site) ?? '').trim();
      if (!value || seen.has(value.toLowerCase())) continue;
      seen.add(value.toLowerCase());
      lines.push(lines.length ? `${field.prefix ?? ''}${value}` : value);
    }
    return { title: lines[0] ?? '', lines: lines.slice(1) };
  });
}

// Label stock for a label printer: one label per page, the page exactly the
// size of the label. Sites can add their own in config.json ("labelSizes").
export const LABEL_SIZES = [
  { id: '2.25x1.25in', label: '2.25 × 1.25 in', width: '2.25in', height: '1.25in' },
  { id: '3x1in', label: '3 × 1 in', width: '3in', height: '1in' },
  { id: '38x13mm', label: '38 × 13 mm', width: '38mm', height: '13mm' },
  { id: '50x25mm', label: '50 × 25 mm', width: '50mm', height: '25mm' },
  { id: '70x36mm', label: '70 × 36 mm', width: '70mm', height: '36mm' },
];

const LENGTH = /^(\d+(?:\.\d+)?)(in|mm)$/;
const points = (length) => {
  const m = LENGTH.exec(length);
  return m ? Number(m[1]) * (m[2] === 'in' ? 72 : 72 / 25.4) : 0;
};

/** The built-in sizes plus the site's own, keeping only entries with usable measurements. */
export function labelSizes(extra = []) {
  const own = (Array.isArray(extra) ? extra : [])
    .filter((x) => x && LENGTH.test(x.width) && LENGTH.test(x.height))
    .map((x) => ({ id: `${x.width}x${x.height}`, label: String(x.label || `${x.width} × ${x.height}`).slice(0, 40), width: x.width, height: x.height }));
  const seen = new Set();
  return [...own, ...LABEL_SIZES].filter((x) => !seen.has(x.id) && seen.add(x.id));
}

/**
 * The largest type, in points, at which a label's lines fit its stock: every
 * line within the height, and the longest line within the width. Never below
 * 5pt; a line still too long at that size is cut short with an ellipsis.
 */
export function fitFontSize(label, size) {
  const PAD = 4; // points of margin on each side
  const lines = (label.title ? 1.15 : 0) + label.lines.length; // the heading is set a little larger
  const longest = Math.max(label.title.length * 1.2, ...label.lines.map((l) => l.length), 1);
  const byHeight = (points(size.height) - PAD * 2) / (Math.max(lines, 1) * 1.15);
  const byWidth = (points(size.width) - PAD * 2) / (longest * 0.56);
  return Math.max(5, Math.min(14, Math.floor(Math.min(byHeight, byWidth) * 2) / 2));
}

/**
 * Show the labels and offer to print them, one label per page of the chosen
 * stock, for a label printer. Only the labels are printed.
 * With `fields` ({all, chosen, build, onChange}) the dialog offers a tick box
 * per field and rebuilds the labels as they are ticked.
 * @param {{title: string, labels: object[], sizes?: object[], size?: string,
 *          onSize?: (id: string) => void, fields?: object}} options
 */
export function showLabels({ title, labels, sizes = LABEL_SIZES, size = sizes[0].id, onSize, fields = null }) {
  let stock = sizes.find((x) => x.id === size) ?? sizes[0];
  let current = labels;
  const sheet = h('div', { class: 'label-sheet' });
  const redraw = () => {
    sheet.style.setProperty('--label-w', stock.width);
    sheet.style.setProperty('--label-h', stock.height);
    sheet.replaceChildren(...current.map((label) => h('div', { class: 'label', style: `font-size:${fitFontSize(label, stock)}pt` },
      label.title ? h('strong', { text: label.title }) : null,
      label.lines.map((line) => h('span', { text: line })))));
  };
  redraw();
  let chosen = fields ? [...fields.chosen] : [];
  const picker = fields
    ? h('fieldset', { class: 'label-fields' }, h('legend', { text: 'Show on each label' }),
        fields.all.map((f) => h('label', null,
          h('input', { type: 'checkbox', checked: chosen.includes(f.id), onchange: (e) => {
            chosen = e.target.checked ? [...chosen, f.id] : chosen.filter((id) => id !== f.id);
            current = fields.build(chosen);
            redraw();
            fields.onChange?.(chosen);
          } }),
          h('span', { text: f.label }))),
        h('p', { class: 'hint', text: 'A line is left out on a device that does not record it. The first line is the heading. The type shrinks to fit the label.' }))
    : null;
  const cleanUp = () => {
    document.body.classList.remove('printing-labels');
    document.getElementById('label-print')?.remove();
    document.getElementById('label-page')?.remove();
  };
  const print = () => {
    cleanUp();
    // The sheet is copied outside the dialog so the print styles can show it alone,
    // and the page is set to the label's own size so each label is one page.
    const copy = sheet.cloneNode(true);
    copy.id = 'label-print';
    const page = document.createElement('style');
    page.id = 'label-page';
    page.textContent = `@page { size: ${stock.width} ${stock.height}; margin: 0; }`;
    document.head.append(page);
    document.body.append(copy);
    document.body.classList.add('printing-labels');
    window.addEventListener('afterprint', cleanUp, { once: true });
    window.print();
  };
  const dialog = h(
    'dialog',
    { class: 'dialog label-dialog' },
    h('h2', { text: title }),
    h('p', { class: 'hint', text: `${labels.length} label${labels.length === 1 ? '' : 's'}, one per page, sized for a label printer. In the print window choose the label printer, the same paper size, no margins and 100% scale.` }),
    h('label', { class: 'form-row' }, h('span', { text: 'Label size' }),
      h('select', { name: 'label-size', onchange: (e) => {
        stock = sizes.find((x) => x.id === e.target.value) ?? stock;
        redraw();
        onSize?.(stock.id);
      } }, sizes.map((x) => h('option', { value: x.id, text: x.label, selected: x.id === stock.id })))),
    picker,
    h('div', { class: 'label-preview' }, sheet),
    h('div', { class: 'dialog-actions' },
      h('button', { type: 'button', text: 'Close', onclick: () => dialog.close() }),
      h('button', { type: 'button', class: 'primary', text: 'Print', disabled: labels.length === 0, onclick: print }))
  );
  dialog.addEventListener('close', () => { cleanUp(); dialog.remove(); });
  document.body.append(dialog);
  dialog.showModal();
}
