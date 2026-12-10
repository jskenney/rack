// Printable labels for cables and devices (DESIGN.md 5.17).

import { locationText } from '../model/chassis.js';
import { portOf } from '../model/cables.js';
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

/** One label per device: its name, where it is, and whatever identifies the unit. */
export function deviceLabels(site, devices) {
  return devices.map((d) => ({
    title: d.name,
    lines: [
      locationText(site, d),
      [d.serial && `S/N ${d.serial}`, d.assetTag && `Tag ${d.assetTag}`].filter(Boolean).join(' · '),
      d.hostname && d.hostname !== d.name ? [d.hostname, d.domain].filter(Boolean).join('.') : '',
    ].filter(Boolean),
  }));
}

const SIZES = { small: 'Small (38 × 13 mm)', medium: 'Medium (50 × 25 mm)', large: 'Large (70 × 36 mm)' };

/** Show the labels and offer to print them. Only the labels are printed. */
export function showLabels({ title, labels, size = 'medium' }) {
  const sheet = h('div', { class: `label-sheet size-${size}` },
    labels.map((label) => h('div', { class: 'label' },
      label.title ? h('strong', { text: label.title }) : null,
      label.lines.map((line) => h('span', { text: line })))));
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
    h('div', { class: 'label-preview' }, sheet),
    h('div', { class: 'dialog-actions' },
      h('button', { type: 'button', text: 'Close', onclick: () => dialog.close() }),
      h('button', { type: 'button', class: 'primary', text: 'Print', disabled: labels.length === 0, onclick: print }))
  );
  dialog.addEventListener('close', () => { cleanUp(); dialog.remove(); });
  document.body.append(dialog);
  dialog.showModal();
}
