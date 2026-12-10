// Floor view (DESIGN.md 5.7): rooms, their rows, and each rack as a compact
// tile. Rows and racks open in the rack view; tiles can be dragged to reorder
// them or move them between rows.

import { carrierOf } from '../model/chassis.js';
import { deviceHeight, rackHeight } from '../model/placement.js';
import { addRoom, addRow, moveRack, rackGroups, removeRoom, removeRow } from '../model/rooms.js';
import { confirmAction, formDialog } from './dialog.js';
import { h } from './dom.js';

const THRESHOLD = 4;
let current = null;
let dragging = null;

/** How full a rack is and the most serious alert among its devices. */
export function rackDigest(site, config, rack) {
  const units = rackHeight(rack, config);
  const levels = Object.keys(config.severities);
  let used = 0;
  let devices = 0;
  let alerts = 0;
  let worst = -1;
  for (const d of site.devices) {
    const carrier = carrierOf(site, d);
    if (!carrier || carrier.rack !== rack.id) continue;
    devices++;
    if (carrier === d) used += deviceHeight(d);
    if (d.alert?.text) {
      alerts++;
      worst = Math.max(worst, levels.indexOf(d.alert.severity), 0);
    }
  }
  return { units, used: Math.min(used, units), devices, alerts, color: worst >= 0 ? config.severities[levels[worst]] : null };
}

function tile(site, config, rack, selected) {
  const d = rackDigest(site, config, rack);
  const summary = `${d.used} of ${d.units}U used, ${d.devices} device${d.devices === 1 ? '' : 's'}${d.alerts ? `, ${d.alerts} with an alert` : ''}`;
  return h(
    'button',
    { type: 'button', class: `floor-tile${selected ? ' selected' : ''}`, 'data-rack': rack.id, title: `Rack ${rack.name}: ${summary}. Click to open it.`, 'aria-label': `Rack ${rack.name}, ${summary}` },
    h('strong', { text: rack.name }),
    h('span', { class: 'floor-fill' }, h('span', { style: `height:${Math.round((d.used / d.units) * 100)}%` })),
    h('span', { class: 'floor-meta', text: `${d.used}/${d.units}U` }),
    d.alerts ? h('span', { class: 'floor-alert', style: `background:${d.color}`, text: d.alerts }) : null
  );
}

async function rename(title, value, apply) {
  const values = await formDialog({ title, fields: [{ name: 'name', label: 'Name', value }] });
  if (values?.name) apply(values.name);
}

function installDrag(container) {
  const marker = h('span', { class: 'floor-marker' });
  const target = (e) => {
    const line = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.floor-line');
    if (!line || !container.contains(line)) return null;
    const tiles = [...line.querySelectorAll('.floor-tile')];
    let index = tiles.findIndex((t) => {
      const r = t.getBoundingClientRect();
      return e.clientY < r.bottom && e.clientX < r.left + r.width / 2 || e.clientY < r.top;
    });
    if (index < 0) index = tiles.length;
    return { line, index, before: tiles[index] || null };
  };
  const onMove = (e) => {
    if (!dragging) return;
    if (!dragging.started) {
      if (Math.hypot(e.clientX - dragging.x, e.clientY - dragging.y) < THRESHOLD) return;
      dragging.started = true;
      dragging.el.classList.add('moving');
      document.body.classList.add('is-dragging');
    }
    e.preventDefault();
    const at = target(e);
    dragging.at = at;
    if (at) at.line.insertBefore(marker, at.before);
    else marker.remove();
  };
  const finish = (commit) => {
    const done = dragging;
    dragging = null;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    marker.remove();
    document.body.classList.remove('is-dragging');
    if (!done) return;
    done.el.classList.remove('moving');
    if (!done.started) return commit && current.actions.open({ rack: done.rackId });
    if (commit && done.at) {
      const rowId = done.at.line.dataset.row || null;
      const { index } = done.at;
      current.actions.change((draft) => moveRack(draft, done.rackId, rowId, index));
    }
  };
  const onUp = () => finish(true);
  const onCancel = () => finish(false);
  container.addEventListener('pointerdown', (e) => {
    const el = e.target.closest?.('.floor-tile');
    if (!el || e.button !== 0 || dragging) return;
    dragging = { el, rackId: el.dataset.rack, x: e.clientX, y: e.clientY, started: false };
    if (!current.editable) {
      // Nothing can be moved; a click still opens the rack.
      dragging = null;
      return;
    }
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  });
  // Keyboard and read-only use: a plain click opens the rack.
  container.addEventListener('click', (e) => {
    const el = e.target.closest?.('.floor-tile');
    if (el && (!current.editable || e.detail === 0)) current.actions.open({ rack: el.dataset.rack });
  });
}

/**
 * @param {{site: object, config: object, selected: object|null, editable: boolean,
 *          actions: {change: Function, open: (scope: object|null) => void, addRack: (rowId: string|null) => void}}} ctx
 */
export function renderFloor(container, ctx) {
  const { site, config, selected, editable, actions } = ctx;
  if (!container._wired) {
    container._wired = true;
    installDrag(container);
  }
  current = ctx;
  const groups = rackGroups(site);
  const small = (text, onclick, title) => h('button', { type: 'button', class: 'small', text, title, onclick });
  const line = (group) =>
    h('div', { class: 'floor-line', 'data-row': group.row?.id ?? '' },
      group.racks.map((rack) => tile(site, config, rack, selected?.type === 'rack' && selected.id === rack.id)),
      group.racks.length === 0 ? h('span', { class: 'hint floor-none', text: editable ? 'No racks in this row. Drag one here, or add a rack.' : 'No racks in this row.' }) : null);
  const rowBlock = (group) =>
    h('div', { class: 'floor-row' },
      h('div', { class: 'floor-row-head' },
        group.row
          ? h('button', { type: 'button', class: 'link floor-row-name', text: `Row ${group.row.name}`, title: 'Open this row in the rack view', onclick: () => actions.open({ row: group.row.id }) })
          : h('button', { type: 'button', class: 'link floor-row-name', text: 'Unassigned racks', title: 'Open these racks in the rack view', onclick: () => actions.open({ row: null }) }),
        h('span', { class: 'hint', text: `${group.racks.length} rack${group.racks.length === 1 ? '' : 's'}` }),
        editable ? small('Add rack', () => actions.addRack(group.row?.id ?? null)) : null,
        editable && group.row ? small('Rename', () => rename(`Rename row ${group.row.name}`, group.row.name, (name) =>
          actions.change((draft) => { draft.rooms.flatMap((r) => r.rows || []).find((r) => r.id === group.row.id).name = name; }))) : null,
        editable && group.row ? small('Delete row', async () => {
          const ok = group.racks.length === 0 || await confirmAction(`Delete row ${group.row.name}?`, 'Its racks are kept and become unassigned.', 'Delete row');
          if (ok) actions.change((draft) => removeRow(draft, group.row.id));
        }) : null),
      line(group));

  const rooms = (site.rooms || []).map((room) => {
    const mine = groups.filter((g) => g.room?.id === room.id);
    const racks = mine.reduce((n, g) => n + g.racks.length, 0);
    return h('section', { class: 'floor-room' },
      h('header', null,
        h('h2', { text: room.name }),
        h('span', { class: 'hint', text: `${mine.length} row${mine.length === 1 ? '' : 's'} · ${racks} rack${racks === 1 ? '' : 's'}` }),
        h('span', { class: 'spacer' }),
        editable ? small('Add row', () => actions.change((draft) => { addRow(draft, room.id, String.fromCharCode(65 + Math.min(mine.length, 25))); })) : null,
        editable ? small('Rename', () => rename(`Rename ${room.name}`, room.name, (name) => actions.change((draft) => { draft.rooms.find((r) => r.id === room.id).name = name; }))) : null,
        editable ? small('Delete room', async () => {
          const ok = await confirmAction(`Delete ${room.name}?`, racks ? `Its ${racks} rack${racks === 1 ? ' is' : 's are'} kept and become unassigned.` : 'It has no racks.', 'Delete room');
          if (ok) actions.change((draft) => removeRoom(draft, room.id));
        }) : null),
      mine.length ? mine.map(rowBlock) : h('p', { class: 'hint', text: editable ? 'No rows yet. Choose “Add row”.' : 'No rows.' }));
  });
  const loose = groups.find((g) => !g.row);

  container.replaceChildren(
    h('div', { class: 'floor-bar' },
      h('h2', { text: 'Floor' }),
      h('span', { class: 'hint', text: editable
        ? 'Click a rack or a row to open it. Drag a rack to reorder it or move it to another row.'
        : 'Click a rack or a row to open it.' }),
      h('span', { class: 'spacer' }),
      small('Show all racks', () => actions.open(null), 'Open every rack in the rack view'),
      editable ? h('button', { type: 'button', text: 'Add room', onclick: () => actions.change((draft) => { addRow(draft, addRoom(draft).id, 'A'); }) }) : null),
    ...rooms,
    loose && (loose.racks.length || !rooms.length)
      ? h('section', { class: 'floor-room loose' }, rooms.length ? h('header', null, h('h2', { text: 'Not in a room' })) : null, rowBlock(loose))
      : ''
  );
}
