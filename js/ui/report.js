// The Reports dialog (DESIGN.md 5.22): capacity, usage, power headroom and weight.

import { formatWatts } from '../model/power.js';
import { h } from './dom.js';

const blank = '—';
const watts = (w) => (w == null ? blank : formatWatts(Math.abs(w)).replace(/^/, w < 0 ? '−' : ''));
const kg = (v) => (v == null ? blank : `${v < 0 ? '−' : ''}${Math.abs(v)} kg`);
const percent = (v) => (v == null ? blank : `${v}%`);
// How full something is, as a word for the row's colour: over its limit, nearly full, or fine.
const level = (v) => (v == null ? '' : v > 100 ? 'over' : v >= 80 ? 'high' : '');

function bar(value) {
  if (value == null) return h('span', { class: 'report-none', text: blank });
  return h('span', { class: `report-bar ${level(value)}`, title: `${value}% used` },
    h('span', { class: 'report-bar-fill', style: `width:${Math.min(value, 100)}%` }),
    h('span', { class: 'report-bar-text', text: `${value}%` }));
}

function table(columns, rows, { foot, onPick } = {}) {
  const cell = (tag, row, col, first) => h(tag, { class: col.num ? 'num' : null },
    first && onPick && row.id
      ? h('button', { type: 'button', class: 'link', text: col.get(row), onclick: () => onPick(row.id) })
      : col.node ? col.node(row) : h('span', { text: String(col.get(row) ?? blank) }));
  return h('table', { class: 'report-table' },
    h('thead', null, h('tr', null, columns.map((c) => h('th', { class: c.num ? 'num' : null, text: c.label, title: c.title })))),
    h('tbody', null, rows.map((row) => h('tr', null, columns.map((c, i) => cell('td', row, c, i === 0))))),
    foot ? h('tfoot', null, h('tr', null, columns.map((c) => cell('td', foot, c, false)))) : null);
}

/**
 * @param {{name: string, racks: object[], totals: object, power: object[], onPickRack: Function,
 *          onPickDevice: Function, onExportRacks: Function, onExportPower: Function}} options
 */
export function showReports({ name, racks, totals, power, onPickRack, onPickDevice, onExportRacks, onExportPower }) {
  const rackColumns = [
    { label: 'Rack', get: (r) => r.rack },
    { label: 'Row', get: (r) => [r.room, r.row].filter(Boolean).join(' · ') || blank },
    { label: 'Used', num: true, get: (r) => `${r.usedU} of ${r.units}U` },
    { label: 'Free', num: true, get: (r) => `${r.freeU}U` },
    { label: 'Largest gap', num: true, title: 'The tallest device that still fits in one piece', get: (r) => `${r.largestFreeU}U` },
    { label: 'Space', node: (r) => bar(r.usedPct) },
    { label: 'Devices', num: true, get: (r) => r.devices },
    { label: 'Power draw', num: true, title: 'The recorded draw of everything in the rack', get: (r) => (r.powerW ? watts(r.powerW) : blank) },
    { label: 'Power capacity', num: true, title: 'The capacity recorded on the rack\'s PDUs (or UPS)', get: (r) => watts(r.powerCapacityW) },
    { label: 'Power headroom', num: true, node: (r) => h('span', { class: r.powerHeadroomW < 0 ? 'report-over' : null, text: watts(r.powerHeadroomW) }) },
    { label: 'Power', node: (r) => bar(r.powerPct) },
    { label: 'Heat', num: true, get: (r) => (r.btu ? `${r.btu.toLocaleString()} BTU/h` : blank) },
    { label: 'Weight', num: true, get: (r) => (r.weightKg ? kg(r.weightKg) : blank) },
    { label: 'Weight limit', num: true, get: (r) => kg(r.weightLimitKg) },
    { label: 'Weight headroom', num: true, node: (r) => h('span', { class: r.weightHeadroomKg < 0 ? 'report-over' : null, text: kg(r.weightHeadroomKg) }) },
  ];
  const powerColumns = [
    { label: 'Power source', get: (r) => r.name },
    { label: 'Rack', get: (r) => r.rack || blank },
    { label: 'Feed', get: (r) => r.feed || blank },
    { label: 'Fed from', get: (r) => r.fedFrom || blank },
    { label: 'Outlets', num: true, get: (r) => (r.outlets ? `${r.outletsUsed} of ${r.outlets}` : r.outletsUsed || blank) },
    { label: 'Load', num: true, get: (r) => watts(r.loadW) },
    { label: 'Capacity', num: true, get: (r) => watts(r.capacityW) },
    { label: 'Headroom', num: true, node: (r) => h('span', { class: r.headroomW < 0 ? 'report-over' : null, text: watts(r.headroomW) }) },
    { label: 'Used', node: (r) => bar(r.pct) },
    { label: 'No draw recorded', num: true, title: 'Devices plugged in whose power draw is not recorded, so the load is at least this much', get: (r) => r.unknown || blank },
  ];
  const noDraw = totals.devicesWithoutDraw;
  const body = h('div', { class: 'report' },
    h('h3', { text: 'Racks: space, power and weight' }),
    racks.length ? table(rackColumns, racks, { foot: racks.length > 1 ? { ...totals, room: '', row: '', weightLimitKg: null, weightHeadroomKg: null } : null, onPick: onPickRack })
      : h('p', { class: 'hint', text: 'There are no racks yet.' }),
    h('p', { class: 'hint', text: [
      'Power and weight count only what is recorded on each device.',
      noDraw ? `${noDraw} device${noDraw === 1 ? ' has' : 's have'} no power draw recorded, so real draw is higher.` : null,
      'A rack\'s capacity is what is recorded on its PDUs; a dash means nothing is recorded.',
    ].filter(Boolean).join(' ') }),
    h('h3', { text: 'Power sources: load and headroom' }),
    power.length ? table(powerColumns, power, { onPick: onPickDevice })
      : h('p', { class: 'hint', text: 'No PDU or UPS is recorded. Add one and cable devices to it on the Power layer to see its load here.' }));
  const cleanUp = () => {
    document.body.classList.remove('printing-report');
    document.getElementById('report-print')?.remove();
  };
  const print = () => {
    cleanUp();
    const copy = h('div', { id: 'report-print' }, h('h2', { text: `${name} — capacity report` }),
      h('p', { text: new Date().toLocaleDateString(undefined, { dateStyle: 'long' }) }), body.cloneNode(true));
    document.body.append(copy);
    document.body.classList.add('printing-report');
    window.addEventListener('afterprint', cleanUp, { once: true });
    window.print();
  };
  const dialog = h('dialog', { class: 'dialog report-dialog' },
    h('h2', { text: 'Reports' }),
    body,
    h('div', { class: 'dialog-actions' },
      h('button', { type: 'button', text: 'Racks CSV', disabled: !racks.length, onclick: onExportRacks }),
      h('button', { type: 'button', text: 'Power CSV', disabled: !power.length, onclick: onExportPower }),
      h('button', { type: 'button', text: 'Print', onclick: print }),
      h('button', { type: 'button', class: 'primary', text: 'Close', onclick: () => dialog.close() })));
  dialog.addEventListener('close', () => { cleanUp(); dialog.remove(); });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
