// Drag and drop with Pointer Events, so mouse, touch and pen share one path
// (DESIGN.md 5.3). Nothing in the layout changes until the pointer is released
// over a position where the device fits.

import { deviceFace, deviceHeight, fits, isRacked, isZeroU } from '../model/placement.js';
import { groupTargets } from '../model/edit.js';
import { BAY, GUTTER, PAD, RAIL, U, rowOfU, uOfRow } from './racks.js';
import { h, s } from './dom.js';

const THRESHOLD = 4; // pixels of movement before a press becomes a drag
const SOURCES = '[data-resize],[data-device],[data-drag-device],[data-drag-generic]';

/**
 * @param {{
 *   getState: () => object,
 *   canEdit: () => boolean,
 *   getPalette: () => {label: string, proto: object}[],
 *   place: (deviceId: string, rackId: string, u: number) => void,
 *   create: (proto: object, rackId: string, u: number) => void,
 *   resize: (deviceId: string, u: number, height: number) => void,
 *   unrack: (deviceId: string) => void,
 * }} options
 */
export function installDrag({ getState, canEdit, getPalette, place, create, resize, unrack, groupOf = () => null }) {
  let drag = null;

  const rackSvgs = () => [...document.querySelectorAll('svg.rack-svg')];
  const scaleOf = (svg) => svg.getBoundingClientRect().height / svg.viewBox.baseVal.height;

  function begin(e, source) {
    const { site, config, zoom } = getState();
    const base = { startX: e.clientX, startY: e.clientY, started: false, source, target: null };

    if (source.dataset.resize) {
      const device = site.devices.find((d) => d.id === source.dataset.resize);
      return device && { ...base, mode: 'resize', device, face: deviceFace(device) };
    }
    if (source.dataset.dragGeneric != null) {
      const proto = getPalette()[Number(source.dataset.dragGeneric)]?.proto;
      if (!proto) return null;
      const height = deviceHeight(proto);
      return {
        ...base, mode: 'move', proto, name: proto.name, height, face: deviceFace(proto),
        grabX: (BAY * zoom) / 2, grabY: (height * U) / 2,
      };
    }
    let device = site.devices.find((d) => d.id === (source.dataset.device || source.dataset.dragDevice));
    if (!device || isZeroU(device)) return null; // a zero-U device is moved from its details
    // Dragging a node inside a rack moves the chassis it sits in.
    if (source.dataset.device && device.chassis) {
      device = site.devices.find((d) => d.id === device.chassis);
      source = source.parentNode.closest('svg.device');
      if (!device || !source) return null;
      base.source = source;
    }
    const height = deviceHeight(device);
    const rect = source.getBoundingClientRect();
    const inRack = Boolean(source.dataset.device);
    // Dragging one of several selected devices moves them all together.
    const group = inRack && isRacked(device) ? groupOf(device.id) : null;
    return {
      ...base, mode: 'move', device, group, name: group ? `${device.name} +${group.length - 1}` : device.name, height, face: deviceFace(device),
      // Where on the device it was grabbed: X in screen pixels, Y in rack units.
      grabX: inRack ? e.clientX - rect.left : (BAY * zoom) / 2,
      grabY: inRack ? (e.clientY - rect.top) / (rect.height / (height * U)) : (height * U) / 2,
    };
  }

  function start() {
    const { zoom } = getState();
    drag.started = true;
    document.body.classList.add('is-dragging');
    drag.source.classList.add('dragging');
    if (drag.mode === 'move') {
      drag.ghost = h('div', { class: 'drag-ghost', text: drag.name });
      drag.ghost.style.width = `${BAY * zoom}px`;
      drag.ghost.style.height = `${drag.height * U * zoom}px`;
      document.body.append(drag.ghost);
    }
  }

  function showTarget(target) {
    drag.highlight?.remove();
    drag.highlight = null;
    drag.target = target;
    if (!target) return;
    const units = Number(target.svg.dataset.units);
    const row = Math.min(Math.max(target.row, 0), Math.max(units - target.height, 0));
    drag.highlight = s('rect', {
      x: GUTTER + RAIL, y: PAD + row * U, width: BAY, height: Math.min(target.height, units) * U,
      rx: 2, class: `drop-target ${target.ok ? 'ok' : 'bad'}`,
    });
    target.svg.append(drag.highlight);
  }

  function findMoveTarget(e) {
    const { site, config } = getState();
    const bottomUp = config.uNumbering !== 'top-down';
    for (const svg of rackSvgs()) {
      const rect = svg.getBoundingClientRect();
      const scale = scaleOf(svg);
      if (e.clientX < rect.left || e.clientX > rect.right) continue;
      if (e.clientY < rect.top - U * scale || e.clientY > rect.bottom + U * scale) continue;
      const units = Number(svg.dataset.units);
      const row = Math.round(((e.clientY - rect.top) / scale - drag.grabY - PAD) / U);
      const u = uOfRow(row, drag.height, units, bottomUp);
      const rack = site.racks.find((r) => r.id === svg.dataset.rack);
      const ok = Boolean(rack) && (drag.group && !e.altKey
        ? Boolean(groupTargets(site, config, drag.group, drag.device.id, rack.id, u))
        : fits(site, config, rack, { u, height: drag.height, face: drag.face, ignoreId: drag.device?.id }));
      return { svg, rackId: svg.dataset.rack, row, u, height: drag.height, ok };
    }
    return null;
  }

  function findResizeTarget(e) {
    const { site, config } = getState();
    const bottomUp = config.uNumbering !== 'top-down';
    const device = drag.device;
    const svg = rackSvgs().find((el) => el.dataset.rack === device.rack);
    const rack = site.racks.find((r) => r.id === device.rack);
    if (!svg || !rack) return null;
    const rect = svg.getBoundingClientRect();
    const units = Number(svg.dataset.units);
    const top = rowOfU(device.u, deviceHeight(device), units, bottomUp);
    const pointerRow = Math.floor(((e.clientY - rect.top) / scaleOf(svg) - PAD) / U);
    const height = Math.min(Math.max(pointerRow - top + 1, 1), units - top);
    const u = uOfRow(top, height, units, bottomUp);
    const ok = fits(site, config, rack, { u, height, face: drag.face, ignoreId: device.id });
    return { svg, rackId: rack.id, row: top, u, height, ok };
  }

  function onMove(e) {
    if (!drag) return;
    if (!drag.started) {
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < THRESHOLD) return;
      start();
    }
    e.preventDefault();
    if (drag.mode === 'resize') return showTarget(findResizeTarget(e));
    const { zoom } = getState();
    drag.ghost.style.transform =
      `translate(${e.clientX - drag.grabX}px, ${e.clientY - drag.grabY * zoom}px)`;
    showTarget(findMoveTarget(e));
  }

  function finish(e, commit) {
    if (!drag) return;
    const done = drag;
    drag = null;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKey, true);
    if (!done.started) return;

    done.ghost?.remove();
    done.highlight?.remove();
    done.source.classList.remove('dragging');
    document.body.classList.remove('is-dragging');
    // The press that ended a drag must not also count as a click.
    // (No click follows when the pointer was released over a different element,
    // so the guard is withdrawn straight afterwards.)
    const swallow = (ev) => ev.stopPropagation();
    window.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
    if (!commit) return;

    const target = done.target;
    if (done.mode === 'resize') {
      if (target?.ok && target.height !== deviceHeight(done.device)) resize(done.device.id, target.u, target.height);
    } else if (target) {
      if (!target.ok) return;
      if (done.device) place(done.device.id, target.rackId, target.u, { plan: e.altKey, group: e.altKey ? null : done.group });
      else create(done.proto, target.rackId, target.u);
    } else if (done.device && isRacked(done.device)) {
      const under = document.elementFromPoint(e.clientX, e.clientY);
      if (under?.closest('#inventory')) unrack(done.device.id);
    }
  }

  const onUp = (e) => finish(e, true);
  const onCancel = (e) => finish(e, false);
  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    finish(e, false);
  };

  document.addEventListener('pointerdown', (e) => {
    if (drag || e.button !== 0 || !canEdit()) return;
    const source = e.target.closest?.(SOURCES);
    if (!source) return;
    drag = begin(e, source);
    if (!drag) return;
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
  });
}
