// The port layout designer (DESIGN.md 5.24) and the faceplate picture drawn
// from the same layout. Port blocks sit on a grid of cells, one port a cell;
// a block is dragged to where it is on the real device.

import { cableAt } from '../model/cables.js';
import { portGroupBlockers } from '../model/edit.js';
import { newId } from '../model/ids.js';
import { mergeModelPorts, modelBlocks } from '../model/models.js';
import {
  arrangementChoices, arrangementOf, canPlaceGroup, clearLayout, setArrangement, setGroupCount, connectorText, describePortGroups, expandPorts, freeSpot, groupOrder, groupRows, isPlaced,
  layoutBlocks, layoutExtent, parsePortShorthand, pinLayout, placeGroup, PORT_ROLES, SINGLE_PORT_ROLES, splitGroup,
} from '../model/ports.js';
import { h } from './dom.js';

export const roleName = (r) => (r === 'ipmi' ? 'IPMI' : r === 'mgmt' ? 'Management' : r[0].toUpperCase() + r.slice(1));

/** The sides to draw: front and rear once any block is on one side only, else one picture. */
export const plateFaces = (device) => ((device.portGroups || []).some((g) => g.face) ? ['front', 'rear'] : [null]);

/**
 * One side of a device as its ports sit on it.
 * @param {object} opts `cell` px per port, `site` to mark cabled ports, `cols`/`rows` minimum size,
 *   `own` (Map of group id → came from the model), `selected` {group, port}
 */
export function plate(device, face, { cell = 17, site = null, cols = 0, rows = 0, own = null, selected = null } = {}) {
  const blocks = layoutBlocks(device, face ?? undefined);
  const extent = layoutExtent(blocks);
  const width = Math.max(extent.cols, cols);
  const height = Math.max(extent.rows, rows);
  return h('div', { class: 'lp', style: `--cell:${cell}px;width:${width * cell}px;height:${height * cell}px`, 'data-face': face ?? '' },
    blocks.map(({ group, grid, x, y, w }) =>
      h('div', {
        class: `lp-block${selected?.group === group.id ? ' selected' : ''}${own && own.get(group.id) === false ? ' own' : ''}`,
        style: `left:${x * cell}px;top:${y * cell}px;grid-template-columns:repeat(${w}, ${cell}px)`,
        'data-group': group.id, 'data-x': x, 'data-y': y,
        title: group.label || null,
      },
      grid.flat().map((port) => {
        if (!port) return h('span', { class: 'fp-gap' });
        const cabled = site && cableAt(site, { device: device.id, port: port.id });
        const special = port.role !== 'data';
        return h('span', {
          class: `fp-port${cabled ? ' cabled' : ''}${special ? ` role-${port.role}` : ''}${port.xcvr ? ' xcvr' : ''}${selected?.port === port.id ? ' selected' : ''}`,
          'data-port': port.id,
          title: `${group.label ? `${group.label} — ` : ''}${port.name}${special ? ` — ${roleName(port.role)}` : ''}${[port.speed, port.connector].some(Boolean) ? ` — ${[port.speed, connectorText(port)].filter(Boolean).join(' ')}` : ''}${cabled ? ' — cabled' : ''}`,
          text: port.name.length <= 3 ? port.name : '',
        });
      }))));
}

const sideName = (face) => (face === 'front' ? 'Front' : face === 'rear' ? 'Rear' : 'Both sides');

/**
 * Open the designer on a device or a template.
 * @param {object} o
 * @param {() => object|undefined} o.getObj the device or template as it is now
 * @param {() => object} o.getSite
 * @param {(fn: (obj: object, site: object) => any) => boolean} o.edit one undoable change
 * @param {boolean} o.isTemplate
 * @param {object} o.config
 * @param {(text: string) => void} o.warn
 * @param {() => void} o.undo
 */
export function openLayoutDesigner({ getObj, getSite, edit, isTemplate, config, warn, undo, defaultFace = null }) {
  let addAs = 'row'; // how the next added block is arranged
  const CELL = 26;
  let selected = { group: null, port: null };
  const body = h('div', { class: 'ld-body' });
  const dialog = h('dialog', { class: 'dialog layout-dialog' }, body);
  let status = '';
  const message = (text) => {
    status = text;
    const line = body.querySelector('.ld-message');
    if (line) line.textContent = text;
    else warn(text);
  };

  /** After a block changes size or side, move it if it now covers another. */
  const settle = (obj, id) => {
    const group = obj.portGroups.find((g) => g.id === id);
    if (!group || !isPlaced(group) || canPlaceGroup(obj, id, group.x, group.y)) return;
    const spot = freeSpot(obj, group);
    if (spot) Object.assign(group, spot);
    else { delete group.x; delete group.y; }
  };
  const setGroup = (id, fn) => edit((obj) => {
    const group = obj.portGroups.find((g) => g.id === id);
    if (!group) return false;
    pinLayout(obj);
    fn(group, obj);
    settle(obj, id);
  });
  const setKey = (id, key) => (value) => setGroup(id, (g) => {
    if (value === '' || value == null) delete g[key];
    else g[key] = value;
  });

  // ---- controls ----
  const field = (label, control) => h('label', { class: 'ld-field' }, h('span', { text: label }), control);
  const text = (name, value, onChange, attrs = {}) => {
    const input = h('input', { type: 'text', name, autocomplete: 'off', value: value ?? '', ...attrs });
    input.addEventListener('change', () => { onChange(input.value.trim()); render(); });
    return input;
  };
  const number = (name, value, onChange, attrs = {}) => {
    const input = h('input', { type: 'number', name, min: 1, value: value ?? '', ...attrs });
    input.addEventListener('change', () => { onChange(input.value === '' ? null : Number(input.value)); render(); });
    return input;
  };
  const pick = (name, value, options, onChange, attrs = {}) => {
    const input = h('select', { name, ...attrs }, options.map(([v, label]) => h('option', { value: v, text: label, selected: String(v) === String(value ?? '') })));
    input.addEventListener('change', () => { onChange(input.value); render(); });
    return input;
  };

  function blockPanel(obj, site, group, fromModel) {
    const id = group.id;
    const blockers = (count) => (isTemplate ? [] : portGroupBlockers(site, obj, id, count));
    const refuse = (reasons) => message(`Cannot remove those ports: ${reasons.slice(0, 3).join(', ')}${reasons.length > 3 ? ` and ${reasons.length - 3} more` : ''}.`);
    const splitAt = h('input', { type: 'number', name: 'ld-split', min: 1, max: group.count - 1, value: Math.floor(group.count / 2) || 1, 'aria-label': 'Split after port number' });
    return h('div', { class: 'ld-panel' },
      h('h3', { text: 'Block' }),
      h('p', { class: 'hint', text: `${describePortGroups({ portGroups: [group] })}${isTemplate ? '' : fromModel == null ? '' : fromModel ? ' · from the model' : ' · this device only'}` }),
      field('Label', text('ld-label', group.label, setKey(id, 'label'), { placeholder: 'e.g. PCIe slot 2' })),
      field('Ports', number('ld-count', group.count, (count) => {
        if (!Number.isInteger(count) || count < 1) return message('A block needs at least one port.');
        const reasons = count < group.count ? blockers(count) : [];
        if (reasons.length) return refuse(reasons);
        setGroup(id, (g) => { setGroupCount(g, count); });
      })),
      field('Speed', pick('ld-speed', group.speed, [['', '—'], ...config.speeds.map((x) => [x, x])], setKey(id, 'speed'))),
      field('Connector', pick('ld-connector', group.connector, [['', '—'], ...(group.role === 'power' ? config.powerConnectors : config.connectors).map((x) => [x, x])], setKey(id, 'connector'))),
      field('Role', pick('ld-role', group.role || 'data', PORT_ROLES.map((r) => [r, roleName(r)]), (role) => setKey(id, 'role')(role === 'data' ? null : role))),
      field('Arrangement', pick('ld-rows', arrangementOf(group), arrangementChoices(group), (v) => setGroup(id, (g) => { setArrangement(g, v); }))),
      field('Numbering', pick('ld-order', groupOrder(group), [['down', 'Down (1 above 2)'], ['across', 'Across (1, 2, 3 along the top)']],
        (v) => setKey(id, 'order')(v === 'across' ? v : null), { disabled: ['row', 'column'].includes(arrangementOf(group)) })),
      field('Side', pick('ld-face', group.face || '', [['', 'Both sides'], ['front', 'Front'], ['rear', 'Rear']], setKey(id, 'face'))),
      field('Name prefix', text('ld-prefix', group.prefix, setKey(id, 'prefix'), { placeholder: 'e.g. eth' })),
      field('First number', number('ld-start', group.start, (n) => setKey(id, 'start')(Number.isInteger(n) ? n : null), { min: 0, placeholder: 'Automatic' })),
      h('div', { class: 'ld-actions' },
        group.count > 1 ? h('span', { class: 'ld-split' },
          h('button', { type: 'button', class: 'small', text: 'Split after port', onclick: () => {
            const at = Number(splitAt.value);
            let made = null;
            edit((o, s) => { made = splitGroup(isTemplate ? null : s, o, id, at); return made ? undefined : false; });
            if (!made) message(`Give a port from 1 to ${group.count - 1} to split after.`);
            render();
          } }), splitAt) : null,
        h('button', { type: 'button', class: 'small danger', text: 'Remove block', onclick: () => {
          const reasons = blockers(0);
          if (reasons.length) return refuse(reasons);
          edit((o) => {
            pinLayout(o);
            o.portGroups = o.portGroups.filter((g) => g.id !== id);
            if (!o.portGroups.length) delete o.portGroups;
          });
          selected = { group: null, port: null };
          render();
        } })));
  }

  function portPanel(obj, port) {
    const setPort = (key) => (value) => edit((o) => {
      o.ports ??= {};
      o.ports[port.id] ??= {};
      if (value === '' || value == null) delete o.ports[port.id][key];
      else o.ports[port.id][key] = value;
      if (!Object.keys(o.ports[port.id]).length) delete o.ports[port.id];
      if (!Object.keys(o.ports).length) delete o.ports;
    });
    const group = obj.portGroups.find((g) => g.id === port.group);
    const own = obj.ports?.[port.id] || {};
    return h('div', { class: 'ld-panel' },
      h('h3', { text: `Port ${port.name}` }),
      field('Name', text('ld-port-name', own.name, setPort('name'), { placeholder: port.name })),
      group.role === 'power' ? null : field('Role', pick('ld-port-role', port.role, SINGLE_PORT_ROLES.map((r) => [r, roleName(r)]),
        (role) => setPort('role')(role === (group.role || 'data') ? null : role))),
      h('p', { class: 'hint', text: 'Mark the IPMI or management port here so it stands out wherever this device is drawn.' }));
  }

  // ---- dragging a block ----
  function startDrag(e, canvas) {
    const block = e.target.closest('.lp-block');
    if (!block || e.button !== 0) return;
    const id = block.dataset.group;
    const portId = e.target.closest('[data-port]')?.dataset.port ?? null;
    const from = { x: Number(block.dataset.x), y: Number(block.dataset.y) };
    let to = { ...from };
    let moved = false;
    const twins = () => body.querySelectorAll(`.lp-block[data-group="${CSS.escape(id)}"]`);
    const onMove = (ev) => {
      const nx = Math.max(0, from.x + Math.round((ev.clientX - e.clientX) / CELL));
      const ny = Math.max(0, from.y + Math.round((ev.clientY - e.clientY) / CELL));
      if (nx === to.x && ny === to.y) return;
      moved = true;
      to = { x: nx, y: ny };
      const ok = (nx === from.x && ny === from.y) || canPlaceGroup(getObj(), id, nx, ny);
      for (const el of twins()) {
        el.style.left = `${nx * CELL}px`;
        el.style.top = `${ny * CELL}px`;
        el.classList.add('dragging');
        el.classList.toggle('bad', !ok);
      }
    };
    const done = (ev) => {
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', done);
      canvas.removeEventListener('pointercancel', done);
      if (ev.type === 'pointerup' && moved && (to.x !== from.x || to.y !== from.y)) {
        if (!edit((o) => placeGroup(o, id, to.x, to.y))) message('Another block is in the way there.');
        selected = { group: id, port: null };
      } else if (!moved) {
        selected = { group: id, port: isTemplate ? null : portId };
      }
      render();
    };
    canvas.setPointerCapture?.(e.pointerId);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', done);
    canvas.addEventListener('pointercancel', done);
    e.preventDefault();
  }

  function nudge(e) {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step || !selected.group || e.target.closest('input, select, textarea')) return;
    const obj = getObj();
    const face = e.currentTarget.dataset.face || undefined;
    const block = layoutBlocks(obj, face).find((b) => b.group.id === selected.group);
    if (!block) return;
    e.preventDefault();
    const [x, y] = [block.x + step[0], block.y + step[1]];
    if (x < 0 || y < 0) return;
    if (!edit((o) => placeGroup(o, selected.group, x, y))) message('Another block is in the way there.');
    render();
    body.querySelector(`.ld-canvas[data-face="${face ?? ''}"]`)?.focus();
  }

  function render() {
    const obj = getObj();
    if (!obj) return dialog.close();
    const site = getSite();
    const groups = obj.portGroups || [];
    const own = isTemplate ? null : modelBlocks(site, obj);
    const template = isTemplate ? null : site.templates?.find((t) => t.id === obj.template);
    const group = groups.find((g) => g.id === selected.group);
    const port = group && selected.port ? expandPorts(obj).find((p) => p.id === selected.port) : null;
    const said = status;
    status = '';
    const wide = Math.max(30, ...plateFaces(obj).map((f) => layoutExtent(layoutBlocks(obj, f ?? undefined)).cols + 6));
    const tall = (f) => Math.max(4, layoutExtent(layoutBlocks(obj, f ?? undefined)).rows + 2);

    const shorthand = h('input', { type: 'text', name: 'ld-add', autocomplete: 'off', placeholder: 'e.g. 2 x 25G SFP28', 'aria-label': 'Ports to add as a block' });
    const addShape = h('select', { name: 'ld-add-shape', 'aria-label': 'How the new block is arranged' },
      [['row', 'Horizontal line'], ['column', 'Vertical line'], ['square', 'Square block']].map(([v, label]) => h('option', { value: v, text: label, selected: v === addAs })));
    addShape.addEventListener('change', () => { addAs = addShape.value; });
    const add = () => {
      const { groups: parsed, errors } = parsePortShorthand(shorthand.value.trim() || '1 x RJ45', config);
      if (errors.length) return message(errors.join(' '));
      let last = null;
      edit((o) => {
        o.portGroups ??= [];
        pinLayout(o);
        for (const g of parsed) {
          const made = { id: newId('g'), ...g };
          setArrangement(made, addShape.value);
          if (defaultFace && made.role !== 'power') made.face = defaultFace;
          Object.assign(made, freeSpot(o, made) ?? {});
          o.portGroups.push(made);
          last = made.id;
        }
      });
      selected = { group: last, port: null };
      render();
    };
    shorthand.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });

    body.replaceChildren(
      h('h2', { text: `Port layout — ${obj.name || 'Unnamed'}${isTemplate ? ' (model)' : ''}` }),
      h('p', { class: 'hint', text: isTemplate
        ? 'Drag each block to where it sits on the device. This is the default layout for devices of this model; apply the template to push changes to devices already made. To mark the IPMI port, split it into a block of its own and set its role.'
        : `Drag each block to where it sits on the device. Click a port to name it or mark it as IPMI.${template ? ` Model: ${template.name}. Blocks with a dashed edge belong to this device only and are kept when the model is applied.` : ''}` }),
      h('div', { class: 'ld-main' },
        h('div', { class: 'ld-canvases' },
          groups.length ? null : h('p', { class: 'hint', text: 'No ports yet. Add a block below.' }),
          plateFaces(obj).map((face) => {
            const canvas = h('div', { class: 'ld-canvas', tabindex: 0, 'data-face': face ?? '', 'aria-label': `${face ? sideName(face) : 'Port'} layout. Arrow keys move the selected block.` },
              plate(obj, face, { cell: CELL, site: isTemplate ? null : site, cols: wide, rows: tall(face), own, selected }));
            canvas.addEventListener('pointerdown', (e) => {
              if (e.target.closest('.lp-block')) return startDrag(e, canvas);
              selected = { group: null, port: null };
              render();
            });
            canvas.addEventListener('keydown', nudge);
            return [face ? h('div', { class: 'ld-face', text: sideName(face) }) : null, h('div', { class: 'ld-scroll' }, canvas)];
          }),
          h('div', { class: 'ld-add' }, shorthand, addShape, h('button', { type: 'button', class: 'small', text: 'Add block', onclick: add }))),
        h('div', { class: 'ld-side' },
          port ? portPanel(obj, port) : null,
          group ? blockPanel(obj, site, group, own?.size && template ? own.get(group.id) : null) : h('p', { class: 'hint', text: 'Select a block to change it.' }))),
      h('p', { class: 'ld-message', role: 'status', text: said }),
      h('div', { class: 'dialog-actions' },
        h('button', { type: 'button', text: 'Undo', onclick: () => { undo(); render(); } }),
        h('button', { type: 'button', text: 'Tidy up', title: 'Forget the positions and line the blocks up left to right', disabled: !groups.some(isPlaced),
          onclick: () => { edit((o) => clearLayout(o)); render(); } }),
        template?.portGroups?.length ? h('button', { type: 'button', text: 'Update from model', title: `Bring this device’s model blocks in line with “${template.name}”, keeping its own blocks`,
          onclick: () => {
            let result;
            edit((o, s) => { result = mergeModelPorts(s, o, s.templates.find((t) => t.id === template.id)); });
            message(result.kept.length ? result.kept.join(' ') : `${result.added + result.updated ? `${result.added} added, ${result.updated} updated` : 'Already matches the model'}.`);
            render();
          } }) : null,
        h('button', { type: 'button', class: 'primary', text: 'Done', onclick: () => dialog.close() })));
  }

  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  render();
  status = '';
  dialog.showModal();
}
