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

const SIZES = { small: 'Small (38 × 13 mm)', medium: 'Medium (50 × 25 mm)', large: 'Large (70 × 36 mm)' };

/**
 * Show the labels and offer to print them. Only the labels are printed.
 * With `fields` ({all, chosen, build, onChange}) the dialog offers a tick box
 * per field and rebuilds the labels as they are ticked.
 */
export function showLabels({ title, labels, size = 'medium', fields = null }) {
  const draw = (list) => list.map((label) => h('div', { class: 'label' },
    label.title ? h('strong', { text: label.title }) : null,
    label.lines.map((line) => h('span', { text: line }))));
  const sheet = h('div', { class: `label-sheet size-${size}` }, draw(labels));
  let chosen = fields ? [...fields.chosen] : [];
  const picker = fields
    ? h('fieldset', { class: 'label-fields' }, h('legend', { text: 'Show on each label' }),
        fields.all.map((f) => h('label', null,
          h('input', { type: 'checkbox', checked: chosen.includes(f.id), onchange: (e) => {
            chosen = e.target.checked ? [...chosen, f.id] : chosen.filter((id) => id !== f.id);
            sheet.replaceChildren(...draw(fields.build(chosen)));
            fields.onChange?.(chosen);
          } }),
          h('span', { text: f.label }))),
        h('p', { class: 'hint', text: 'A line is left out on a device that does not record it. The first line is the heading.' }))
    : null;
  const cleanUp = () => {
    document.body.classList.remove('printing-labels');
    document.getElementById('label-print')?.remove();
  };
  const print = () => {
    cleanUp();
    // The sheet is copied outside the dialog so the print styles can show it alone.
    const copy = sheet.cloneNode(true);
    copy.id = 'label-print';
    document.body.append(copy);
    document.body.classList.add('printing-labels');
    window.addEventListener('afterprint', cleanUp, { once: true });
    window.print();
  };
  const dialog = h(
    'dialog',
    { class: 'dialog label-dialog' },
    h('h2', { text: title }),
    h('p', { class: 'hint', text: `${labels.length} label${labels.length === 1 ? '' : 's'}. In the print window, choose your label paper or printer and turn off headers and footers.` }),
    h('label', { class: 'form-row' }, h('span', { text: 'Label size' }),
      h('select', { onchange: (e) => { sheet.className = `label-sheet size-${e.target.value}`; } },
        Object.entries(SIZES).map(([value, text]) => h('option', { value, text, selected: value === size })))),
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
