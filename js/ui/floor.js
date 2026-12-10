// Floor view (DESIGN.md 5.7): each room as a grid of rack spaces, with every
// rack a compact tile standing in one space. Tiles are dragged from space to
// space and snap to the grid; rows and racks open in the rack view.

import { carrierOf } from '../model/chassis.js';
import { deviceHeight, rackHeight } from '../model/placement.js';
import {
  addRoom, DEFAULT_ROOM, insertRow, moveRack, placeRack, rackGroups, removeRoom, removeRow, resizeRoom, roomCols,
} from '../model/rooms.js';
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

function tile(site, config, rack, selected, picked = false) {
  const d = rackDigest(site, config, rack);
  const summary = `${d.used} of ${d.units}U used, ${d.devices} device${d.devices === 1 ? '' : 's'}${d.alerts ? `, ${d.alerts} with an alert` : ''}`;
  return h(
    'button',
    { type: 'button', class: `floor-tile${selected ? ' selected' : ''}${picked ? ' picked' : ''}${FACES.includes(rack.facing) ? ` faces-${rack.facing}` : ''}`, 'data-rack': rack.id, title: `Rack ${rack.name}: ${summary}. Click to open it.`, 'aria-label': `Rack ${rack.name}, ${summary}${picked ? ', chosen' : ''}` },
    h('span', { class: 'floor-pick', title: picked ? 'Chosen: click to leave it out' : 'Choose this rack, to view several together', text: picked ? '✓' : '' }),
    h('strong', { text: rack.name }),
    h('span', { class: 'floor-fill' }, h('span', { style: `height:${Math.round((d.used / d.units) * 100)}%` })),
    h('span', { class: 'floor-meta', text: `${d.used}/${d.units}U` }),
    d.alerts ? h('span', { class: 'floor-alert', style: `background:${d.color}`, text: d.alerts }) : null
  );
}

const FACES = ['up', 'down', 'left', 'right'];
const AISLES = { cold: 'Cold aisle', hot: 'Hot aisle', walkway: 'Walkway' };

/** Name a row and say what kind of aisle it is, if it is one. */
async function editRow(row, apply) {
  const values = await formDialog({
    title: `Row ${row.name}`,
    fields: [
      { name: 'name', label: 'Name', value: row.name },
      { name: 'aisle', label: 'Used as', value: row.aisle ?? '', options: [{ value: '', label: 'A row of racks' }, ...Object.entries(AISLES).map(([value, label]) => ({ value, label }))] },
    ],
  });
  if (values?.name) apply(values);
}

async function rename(title, value, apply) {
  const values = await formDialog({ title, fields: [{ name: 'name', label: 'Name', value }] });
  if (values?.name) apply(values.name);
}

function togglePick(rackId) {
  const { picked, actions } = current;
  actions.pick(picked.includes(rackId) ? picked.filter((id) => id !== rackId) : [...picked, rackId]);
}

function installDrag(container) {
  /** What is under the pointer: a space in a room, or the strip of racks that are in no room. */
  const target = (e) => {
    const under = document.elementFromPoint(e.clientX, e.clientY);
    const cell = under?.closest?.('.floor-cell');
    if (cell && container.contains(cell)) {
      const holder = cell.querySelector('.floor-tile');
      return { cell, row: cell.dataset.row, col: Number(cell.dataset.col), ok: !holder || holder === dragging.el };
    }
    const loose = under?.closest?.('.floor-line');
    return loose && container.contains(loose) ? { cell: loose, row: null, ok: true } : null;
  };
  const mark = (at) => {
    container.querySelectorAll('.drop-ok, .drop-bad').forEach((n) => n.classList.remove('drop-ok', 'drop-bad'));
    at?.cell.classList.add(at.ok ? 'drop-ok' : 'drop-bad');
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
    // The tile follows the pointer; what it would snap to is marked beneath it.
    dragging.el.style.transform = `translate(${e.clientX - dragging.x}px, ${e.clientY - dragging.y}px)`;
    dragging.at = target(e);
    mark(dragging.at);
  };
  const finish = (commit) => {
    const done = dragging;
    dragging = null;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    mark(null);
    document.body.classList.remove('is-dragging');
    if (!done) return;
    done.el.classList.remove('moving');
    done.el.style.transform = '';
    if (!done.started) return commit && (done.pick ? togglePick(done.rackId) : current.actions.open({ rack: done.rackId }));
    const at = commit && done.at;
    if (!at || !at.ok) return;
    if (at.row === null) return current.actions.change((draft) => moveRack(draft, done.rackId, null));
    current.actions.change((draft) => !placeRack(draft, done.rackId, at.row, at.col));
  };
  const onUp = () => finish(true);
  const onCancel = () => finish(false);
  container.addEventListener('pointerdown', (e) => {
    const el = e.target.closest?.('.floor-tile');
    if (!el || e.button !== 0 || dragging) return;
    // The tick box in the corner, or Ctrl/Shift with a click anywhere on the tile, chooses the rack.
    const pick = Boolean(e.target.closest('.floor-pick')) || e.ctrlKey || e.metaKey || e.shiftKey;
    dragging = { el, rackId: el.dataset.rack, x: e.clientX, y: e.clientY, started: false, pick };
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
    if (!el || (current.editable && e.detail !== 0)) return;
    if (e.target.closest('.floor-pick') || e.ctrlKey || e.metaKey || e.shiftKey) togglePick(el.dataset.rack);
    else current.actions.open({ rack: el.dataset.rack });
  });
}

/**
 * @param {{site: object, config: object, selected: object|null, editable: boolean,
 *          actions: {change: Function, warn: Function, open: (scope: object|null) => void,
 *                    addRack: (rowId: string|null, col?: number) => void}}} ctx
 */
export function renderFloor(container, ctx) {
  const { site, config, selected, editable, actions, picked = [] } = ctx;
  if (!container._wired) {
    container._wired = true;
    installDrag(container);
  }
  const chosen = new Set(picked);
  container.classList.toggle('picking', picked.length > 0); // once one is ticked, every tick box shows
  current = ctx;
  const groups = rackGroups(site);
  const small = (text, onclick, title) => h('button', { type: 'button', class: 'small', text, title, 'aria-label': title, onclick });
  const isSelected = (rack) => selected?.type === 'rack' && selected.id === rack.id;
  const findRow = (draft, id) => draft.rooms.flatMap((r) => r.rows || []).find((r) => r.id === id);

  const rooms = (site.rooms || []).map((room) => {
    const mine = groups.filter((g) => g.room?.id === room.id);
    const racks = mine.reduce((n, g) => n + g.racks.length, 0);
    const cols = roomCols(site, room, groups);
    const resize = (nextCols, nextLines) => {
      let error;
      const ok = actions.change((draft) => {
        error = resizeRoom(draft, room.id, nextCols, nextLines);
        return !error;
      });
      if (!ok) {
        actions.warn(error);
        actions.rerender();
      }
    };
    const size = (name, value, label, apply) =>
      h('input', {
        type: 'number', name, min: 1, max: 200, step: 1, value, title: label, 'aria-label': label, class: 'floor-size',
        onchange: (e) => apply(Number(e.target.value)),
      });

    const line = (group) => {
      const at = new Map([...group.cells].map(([rack, col]) => [col, rack]));
      return [
        h('div', { class: 'floor-row-label' },
          AISLES[group.row.aisle] ? h('span', { class: `aisle-tag aisle-${group.row.aisle}`, text: AISLES[group.row.aisle] }) : null,
          h('button', { type: 'button', class: 'link floor-row-name', text: group.row.name, title: `Row ${group.row.name}: open it in the rack view`, onclick: () => actions.open({ row: group.row.id }) }),
          editable ? h('span', { class: 'floor-row-tools' },
            small('✎', () => editRow(group.row, ({ name, aisle }) => actions.change((draft) => { const row = findRow(draft, group.row.id); row.name = name; if (aisle) row.aisle = aisle; else delete row.aisle; })), `Rename row ${group.row.name}, or mark it as an aisle`),
            small('+', () => actions.change((draft) => { insertRow(draft, room.id, group.row.id); }), `Add an empty row after row ${group.row.name}`),
            group.racks.length === 0 ? small('×', () => actions.change((draft) => removeRow(draft, group.row.id)), `Remove empty row ${group.row.name}`) : null) : null),
        ...Array.from({ length: cols }, (_, i) => {
          const rack = at.get(i + 1);
          return h('div', { class: `floor-cell${rack ? '' : ' vacant'}${AISLES[group.row.aisle] ? ` aisle-${group.row.aisle}` : ''}`, title: !rack && AISLES[group.row.aisle] ? AISLES[group.row.aisle] : null, 'data-row': group.row.id, 'data-col': i + 1 },
            rack
              ? tile(site, config, rack, isSelected(rack), chosen.has(rack.id))
              : editable ? h('button', { type: 'button', class: 'floor-add', text: '+', title: `Add a rack here (row ${group.row.name}, space ${i + 1})`, 'aria-label': `Add a rack in row ${group.row.name}, space ${i + 1}`, onclick: () => actions.addRack(group.row.id, i + 1) }) : null);
        }),
      ];
    };

    return h('section', { class: 'floor-room' },
      h('header', null,
        h('h2', { text: room.name }),
        h('span', { class: 'hint', text: `${racks} rack${racks === 1 ? '' : 's'}` }),
        h('span', { class: 'spacer' }),
        editable
          ? h('span', { class: 'floor-sizer' },
            h('span', { class: 'hint', text: 'Size' }),
            size(`room-cols-${room.id}`, cols, `${room.name}: rack spaces across`, (v) => resize(v, mine.length)),
            h('span', { class: 'hint', text: '×' }),
            size(`room-lines-${room.id}`, mine.length, `${room.name}: rows deep`, (v) => resize(cols, v)))
          : h('span', { class: 'hint', text: `${cols} × ${mine.length} spaces` }),
        editable ? small('Rename', () => rename(`Rename ${room.name}`, room.name, (name) => actions.change((draft) => { draft.rooms.find((r) => r.id === room.id).name = name; }))) : null,
        editable ? small('Delete room', async () => {
          const ok = await confirmAction(`Delete ${room.name}?`, racks ? `Its ${racks} rack${racks === 1 ? ' is' : 's are'} kept and become unassigned.` : 'It has no racks.', 'Delete room');
          if (ok) actions.change((draft) => removeRoom(draft, room.id));
        }) : null),
      h('div', { class: 'floor-scroll' },
        h('div', { class: 'floor-grid', style: `grid-template-columns:max-content repeat(${cols}, var(--floor-cell-w))` },
          h('span'),
          ...Array.from({ length: cols }, (_, i) => h('span', { class: 'floor-col-head', text: i + 1 })),
          ...mine.flatMap(line))));
  });

  const loose = groups.find((g) => !g.row) || { racks: [] };
  // The first room takes in the racks that are waiting, along its first row,
  // so there is something on the grid to move about straight away.
  const addFirstOrNextRoom = () => actions.change((draft) => {
    const first = (draft.rooms || []).length === 0;
    const waiting = first ? loose.racks.map((r) => r.id) : [];
    const room = addRoom(draft, 'Room', { ...DEFAULT_ROOM, cols: Math.max(DEFAULT_ROOM.cols, waiting.length + 2) });
    waiting.forEach((id, i) => placeRack(draft, id, room.rows[0].id, i + 1));
  });
  const looseBlock = loose.racks.length || !rooms.length || editable
    ? h('section', { class: 'floor-room loose' },
      h('header', null,
        h('h2', { text: rooms.length ? 'Not in a room' : 'Racks' }),
        h('span', { class: 'hint', text: `${loose.racks.length} rack${loose.racks.length === 1 ? '' : 's'}` }),
        h('button', { type: 'button', class: 'link', text: 'Open', title: 'Open these racks in the rack view', hidden: loose.racks.length === 0, onclick: () => actions.open({ row: null }) }),
        h('span', { class: 'spacer' }),
        editable ? small('Add rack', () => actions.addRack(null)) : null),
      h('div', { class: 'floor-line', 'data-row': '' },
        loose.racks.map((rack) => tile(site, config, rack, isSelected(rack), chosen.has(rack.id))),
        loose.racks.length === 0 ? h('span', { class: 'hint floor-none', text: rooms.length ? 'Drag a rack here to take it out of its room.' : 'No racks yet.' }) : null),
      editable && !rooms.length && loose.racks.length
        ? h('p', { class: 'floor-start' },
          h('button', { type: 'button', class: 'primary', text: 'Lay these out in a room', onclick: addFirstOrNextRoom }),
          h('span', { class: 'hint', text: 'A room is a grid of rack spaces. Racks can then be dragged to any row and space.' }))
        : null)
    : '';

  container.replaceChildren(
    h('div', { class: 'floor-bar' },
      h('h2', { text: 'Floor' }),
      h('span', { class: 'hint', text: editable
        ? 'Each room is a grid of rack spaces; an empty space is floor to walk on. Drag a rack to any free space. Click a rack or a row name to open it; tick racks to open several together.'
        : 'Click a rack or a row name to open it; tick racks to open several together.' }),
      h('span', { class: 'spacer' }),
      picked.length ? h('button', { type: 'button', class: 'primary', text: `Show ${picked.length} chosen rack${picked.length === 1 ? '' : 's'}`, title: 'Open just the ticked racks in the rack view', onclick: () => actions.open({ racks: [...picked] }) }) : null,
      picked.length ? small('Clear', () => actions.pick([]), 'Untick every rack') : null,
      small('Show all racks', () => actions.open(null), 'Open every rack in the rack view'),
      editable ? h('button', { type: 'button', text: 'Add room', onclick: addFirstOrNextRoom }) : null),
    // Racks waiting for a place come first, so they are in reach of the rooms below.
    looseBlock,
    ...rooms
  );
}
