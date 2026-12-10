// Cable schedule: every cable in the layout as a sortable table
// (DESIGN.md 5.6), exportable as CSV for labelling and purchasing.

import { estimateLength, floorPositions } from '../model/distance.js';
import { endLabel, mismatch, portOf } from '../model/cables.js';
import { describeTrace, traceCable } from '../model/trace.js';
import { h } from './dom.js';

const COLUMNS = [
  ['label', 'Label'], ['aDevice', 'From'], ['aPort', 'Port'], ['bDevice', 'To'], ['bPort', 'Port'],
  ['run', 'Full run'], ['type', 'Type'], ['breakout', 'Breakout'], ['color', 'Colour'], ['length', 'Length'], ['estimate', 'Est. (m)'], ['notes', 'Notes'],
];

let sort = { key: 'aDevice', dir: 1 };

/** One plain row per cable, also used for the CSV export. */
export function cableRows(site, config) {
  const deviceName = (id) => site.devices.find((d) => d.id === id)?.name || '(missing device)';
  const portName = (end) => {
    const port = portOf(site, end);
    return port ? `${port.name}${end.side === 'rear' ? ' (rear)' : ''}` : '';
  };
  const positions = floorPositions(site);
  return site.cables.map((cable) => ({
    id: cable.id,
    label: cable.label || '',
    aDevice: deviceName(cable.a.device),
    aPort: portName(cable.a),
    bDevice: deviceName(cable.b.device),
    bPort: portName(cable.b),
    run: traceCable(site, cable).length > 1 ? describeTrace(site, cable) : '',
    type: cable.type || '',
    color: cable.color || '',
    length: cable.length || '',
    estimate: estimateLength(site, config, cable, positions) ?? '',
    notes: cable.notes || '',
    breakout: cable.breakout ? `Leg ${cable.breakout.lane} of ${cable.breakout.of}` : '',
    warning: mismatch(site, config, cable),
    labelA: cable.labelA || '',
    labelB: cable.labelB || '',
    endA: endLabel(site, cable.a),
    endB: endLabel(site, cable.b),
  }));
}

export function scheduleCsv(site, config) {
  return [
    ['Label', 'From', 'From port', 'Label at from', 'To', 'To port', 'Label at to', 'Full run', 'Type', 'Breakout', 'Colour', 'Length', 'Estimated length (m)', 'Notes'],
    ...cableRows(site, config).map((r) => [
      r.label, r.aDevice, r.aPort, r.labelA, r.bDevice, r.bPort, r.labelB, r.run, r.type, r.breakout, r.color, r.length, r.estimate, r.notes,
    ]),
  ];
}

/**
 * @param {{site: object, config: object, selected: object|null, query: string,
 *          onSelect: (selection: object) => void, onExport: () => void, rerender: () => void}} ctx
 */
export function renderSchedule(container, { site, config, selected, query, onSelect, onExport, onLabels, rerender }) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const compare = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;
  const rows = cableRows(site, config)
    .filter((row) => {
      const text = Object.values(row).join('\n').toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .sort((x, y) => compare(x[sort.key], y[sort.key]) * sort.dir || compare(x.aPort, y.aPort));

  const heading = ([key, label]) =>
    h('th', { 'aria-sort': sort.key === key ? (sort.dir > 0 ? 'ascending' : 'descending') : null },
      h('button', {
        type: 'button', text: `${label}${sort.key === key ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}`,
        onclick: () => {
          sort = { key, dir: sort.key === key ? -sort.dir : 1 };
          rerender();
        },
      }));

  const total = site.cables.length;
  container.replaceChildren(
    h(
      'div',
      { class: 'schedule-bar' },
      h('h2', { text: 'Cable schedule' }),
      h('span', { class: 'hint', text: words.length ? `${rows.length} of ${total} cables match the search` : `${total} cable${total === 1 ? '' : 's'}` }),
      h('span', { class: 'spacer' }),
      h('button', { type: 'button', text: 'Print labels', disabled: rows.length === 0, title: 'Two labels for each cable listed, one per end', onclick: () => onLabels(rows.map((r) => r.id)) }),
      h('button', { type: 'button', text: 'Export CSV', disabled: total === 0, onclick: onExport })
    ),
    total === 0
      ? h('p', { class: 'hint no-racks', text: 'No cables yet. In the rack view, select a device and choose “Connect to…” under Connections.' })
      : h(
          'table',
          { class: 'schedule' },
          h('thead', null, h('tr', null, COLUMNS.map(heading))),
          h('tbody', null, rows.map((row) =>
            h('tr', {
              class: selected?.type === 'cable' && selected.id === row.id ? 'selected' : '',
              tabindex: 0,
              onclick: () => onSelect({ type: 'cable', id: row.id }),
              onkeydown: (e) => e.key === 'Enter' && onSelect({ type: 'cable', id: row.id }),
            }, COLUMNS.map(([key]) =>
              h('td', null, key === 'label' && row.warning ? h('span', { class: 'warn-mark', title: row.warning, text: '⚠ ' }) : null, row[key]))))
          )
        )
  );
}
