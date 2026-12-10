// Cabling explorer (DESIGN.md 5.6.2): one device and everything cabled to it,
// drawn with individual ports, where cable ends can be dragged between ports.
//
// Written against "sockets on devices and links between them": the sockets a
// device offers and the links to draw are supplied by the caller, so a power
// explorer can reuse this with outlets and power cables.

import { kindOf } from '../config.js';
import {
  cableAt, cableProblem, endFromKey, endKey, endLabel, isPassThrough, neighbours, sameSocket,
} from '../model/cables.js';
import { deviceHeight, isRacked } from '../model/placement.js';
import { describePortGroups, expandPorts } from '../model/ports.js';
import { searchDevices } from '../model/search.js';
import { cableColor } from './cables.js';
import { h, s } from './dom.js';

const THRESHOLD = 4;
let finder = ''; // text in the "add a device" box
let dragging = null;
let current = null; // the context of the latest render, for event handlers wired once

const where = (site, device) => {
  const rack = site.racks.find((r) => r.id === device.rack);
  if (!rack || !isRacked(device)) return 'Unracked';
  const top = device.u + deviceHeight(device) - 1;
  return `Rack ${rack.name} · U${device.u}${top > device.u ? `–${top}` : ''}`;
};

/** Devices on screen: the focus, what it is cabled to, and anything added by hand. */
export function explorerDevices(site, explorer) {
  const focus = site.devices.find((d) => d.id === explorer.focus);
  if (!focus) return [];
  const list = [focus, ...neighbours(site, focus.id)];
  // Anything brought on screen by hand, or shown earlier, stays until dismissed.
  for (const id of explorer.shown || []) {
    const device = site.devices.find((d) => d.id === id);
    if (device && !list.includes(device)) list.push(device);
  }
  return list;
}

function socketButton(site, device, end, label, onScreen, extraClass = '') {
  const cable = cableAt(site, end);
  let state = 'free';
  let title = `${endLabel(site, end)} — free`;
  if (cable) {
    const other = sameSocket(site, cable.a, end) ? cable.b : cable.a;
    state = onScreen.has(other.device) ? 'taken' : 'elsewhere';
    title = `${endLabel(site, end)} → ${endLabel(site, other)}${state === 'elsewhere' ? ' (click to bring it on screen)' : ''}`;
  }
  return h('button', {
    type: 'button', class: `x-socket ${state} ${extraClass}`, title, text: label,
    'data-owner': device.id, 'data-key': endKey(end),
  });
}

function card(site, config, device, { isFocus, connected, onScreen, actions }) {
  const ports = expandPorts(device);
  const panel = isPassThrough(device);
  const groups = (device.portGroups || []).map((group) => {
    const mine = ports.filter((p) => p.group === group.id);
    const rowOf = (side) =>
      h('div', { class: 'x-ports' },
        side ? h('span', { class: 'x-side', text: side }) : null,
        mine.map((port) => socketButton(
          site, device, { device: device.id, port: port.id, ...(side === 'rear' && { side }) }, port.name, onScreen,
          port.role !== 'data' ? 'mgmt' : '')));
    return h('div', { class: 'x-group' },
      h('div', { class: 'x-group-label', text: describePortGroups({ portGroups: [group] }) }),
      panel ? [rowOf('front'), rowOf('rear')] : rowOf(null));
  });

  return h(
    'section',
    { class: `x-card${isFocus ? ' focus' : ''}`, 'data-card': device.id },
    h('header', null,
      h('span', { class: 'swatch', style: `background:${kindOf(config, device).color}` }),
      isFocus
        ? h('h3', { text: device.name })
        : h('button', { type: 'button', class: 'link x-name', text: device.name, title: 'Explore from this device', onclick: () => actions.focus(device.id) }),
      h('span', { class: 'hint', text: [where(site, device), device.role].filter(Boolean).join(' · ') }),
      h('span', { class: 'spacer' }),
      h('button', { type: 'button', class: 'small', text: 'Details', onclick: () => actions.select({ type: 'device', id: device.id }) }),
      !isFocus && !connected
        ? h('button', { type: 'button', class: 'icon-button small', text: '×', 'aria-label': `Take ${device.name} off the screen`, title: 'Take off the screen', onclick: () => actions.hide(device.id) })
        : null),
    groups,
    h('div', { class: 'x-group' },
      h('div', { class: 'x-ports' },
        socketButton(site, device, { device: device.id }, ports.length ? 'No specific port' : 'Device (no ports defined)', onScreen, 'device-level')))
  );
}

/**
 * Where a cable end attaches: the top edge of its port, so the dot and line
 * leave the port's label readable. Cables without a port share one socket and
 * are spread along it.
 */
function anchor(container, origin, end, nth) {
  const el = container.querySelector(`.x-socket[data-owner="${CSS.escape(end.device)}"][data-key="${CSS.escape(endKey(end))}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (end.port) return { x: r.left - origin.left + r.width / 2, y: r.top - origin.top };
  return { x: r.left - origin.left + Math.min(12 + nth * 14, r.width - 8), y: r.top - origin.top + r.height / 2 };
}

function curve(a, b) {
  const dx = Math.abs(b.x - a.x);
  if (dx < 120) {
    // Both ends in the same column: loop out to the side.
    const out = 40 + Math.abs(b.y - a.y) * 0.15;
    return `M${a.x} ${a.y} C${a.x + out} ${a.y} ${b.x + out} ${b.y} ${b.x} ${b.y}`;
  }
  const mid = (b.x - a.x) / 2;
  return `M${a.x} ${a.y} C${a.x + mid} ${a.y} ${b.x - mid} ${b.y} ${b.x} ${b.y}`;
}

function drawLinks(container, site, cables, selected, actions) {
  container.querySelector(':scope > svg.x-links')?.remove();
  const origin = container.getBoundingClientRect();
  const layer = s('svg', { class: 'x-links', width: container.scrollWidth, height: container.scrollHeight });
  // Lines are only drawn; the round handles at each end are what you grab or
  // click, and sit above everything so no line can cover a handle or a port.
  const handles = s('g', { class: 'x-handles' });
  const deviceLevelCount = new Map();
  const nthAt = (end) => {
    if (end.port) return 0;
    const n = deviceLevelCount.get(end.device) || 0;
    deviceLevelCount.set(end.device, n + 1);
    return n;
  };
  for (const cable of cables) {
    const a = anchor(container, origin, cable.a, nthAt(cable.a));
    const b = anchor(container, origin, cable.b, nthAt(cable.b));
    if (!a || !b) continue;
    const [from, to] = a.x <= b.x ? [a, b] : [b, a];
    const d = curve(from, to);
    const color = cableColor(cable);
    const picked = selected?.type === 'cable' && selected.id === cable.id;
    const line = s(
      'g',
      { class: `cable${picked ? ' strong' : ''}`, 'data-cable': cable.id },
      s('path', { d, class: 'cable-halo' }),
      s('path', { d, class: 'cable-line', stroke: color }),
      cable.label ? s('text', { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 5, class: 'cable-label', text: cable.label }) : null
    );
    const handle = (which, at) =>
      s('circle', {
        cx: at.x, cy: at.y, r: 6, fill: color, class: 'x-handle', 'data-cable': cable.id, 'data-which': which,
        onpointerenter: () => line.classList.add('strong'),
        onpointerleave: () => picked || line.classList.remove('strong'),
      }, s('title', { text: `${cable.label ? `${cable.label}: ` : ''}${endLabel(site, cable.a)} → ${endLabel(site, cable.b)}` }));
    layer.append(line);
    handles.append(handle('a', a), handle('b', b));
  }
  layer.append(handles);
  container.append(layer);
  return layer;
}

/** Pointer handling: drag a cable end to another socket, or a free socket to another to add a cable. */
function installDrag(container, getContext) {
  if (container.dataset.wired) return;
  container.dataset.wired = 'true';

  const socketAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.x-socket') || null;
  const endOf = (el) => endFromKey(el.dataset.owner, el.dataset.key);
  const clearMarks = () => container.querySelectorAll('.drop-ok, .drop-bad').forEach((el) => el.classList.remove('drop-ok', 'drop-bad'));

  function onMove(e) {
    if (!dragging) return;
    if (!dragging.started) {
      if (Math.hypot(e.clientX - dragging.x, e.clientY - dragging.y) < THRESHOLD) return;
      dragging.started = true;
      document.body.classList.add('is-dragging');
      dragging.line = s('line', { class: 'x-rubber' });
      container.querySelector('svg.x-links').append(dragging.line);
    }
    e.preventDefault();
    const origin = container.getBoundingClientRect();
    const { site } = getContext();
    const fixed = anchor(container, origin, dragging.fixed, 0);
    if (fixed) {
      for (const [k, v] of Object.entries({ x1: fixed.x, y1: fixed.y, x2: e.clientX - origin.left, y2: e.clientY - origin.top })) {
        dragging.line.setAttribute(k, v);
      }
    }
    clearMarks();
    const target = socketAt(e);
    dragging.target = null;
    if (!target) return;
    const end = endOf(target);
    const ok = !cableProblem(site, end, dragging.fixed, dragging.cableId);
    target.classList.add(ok ? 'drop-ok' : 'drop-bad');
    if (ok) dragging.target = end;
  }

  function finish(e, commit) {
    const done = dragging;
    dragging = null;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    if (!done) return;
    done.line?.remove();
    clearMarks();
    document.body.classList.remove('is-dragging');
    const { actions } = getContext();
    if (!done.started) return commit && done.click?.();
    if (!commit || !done.target) return;
    if (done.cableId) {
      const unchanged = done.target.device === done.moving.device && endKey(done.target) === endKey(done.moving);
      if (!unchanged) actions.moveEnd(done.cableId, done.which, done.target);
    } else {
      actions.addCable(done.fixed, done.target);
    }
  }
  const onUp = (e) => finish(e, true);
  const onCancel = (e) => finish(e, false);

  container.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || dragging) return;
    const { site, editable, actions } = getContext();
    const handle = e.target.closest?.('.x-handle');
    const socket = e.target.closest?.('.x-socket');
    const base = { x: e.clientX, y: e.clientY, started: false };
    // Pressing a cabled port is the same as pressing the dot on it.
    const socketEnd = !handle && socket ? endOf(socket) : null;
    const socketCable = socketEnd?.port ? cableAt(site, socketEnd) : null;
    const otherEnd = socketCable && (sameSocket(site, socketCable.a, socketEnd) ? socketCable.b : socketCable.a);
    const grabbed = handle
      ? { cable: site.cables.find((c) => c.id === handle.dataset.cable), which: handle.dataset.which }
      : socketCable && current.onScreen.has(otherEnd.device)
        ? { cable: socketCable, which: sameSocket(site, socketCable.a, socketEnd) ? 'a' : 'b' }
        : null;
    if (grabbed) {
      const { cable, which } = grabbed;
      if (!cable) return;
      dragging = {
        ...base, cableId: cable.id, which, moving: cable[which], fixed: which === 'a' ? cable.b : cable.a,
        click: () => actions.select({ type: 'cable', id: cable.id }),
      };
    } else if (socket) {
      if (socketCable) {
        // Cabled to something off screen: a click brings that device on.
        dragging = { ...base, fixed: socketEnd, click: () => actions.show(otherEnd.device), noDrag: true };
      } else {
        dragging = { ...base, fixed: socketEnd };
      }
    } else return;
    if (!editable || dragging.noDrag) {
      const click = dragging.click;
      dragging = null;
      if (!click) return;
      // Treat as a plain click on release.
      window.addEventListener('pointerup', () => click(), { once: true });
      return;
    }
    e.preventDefault();
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  });
}

/**
 * @param {{site: object, config: object, explorer: {focus: string|null, shown: string[]},
 *          selected: object|null, editable: boolean,
 *          actions: {focus, show, hide, select, moveEnd, addCable, rerender}}} ctx
 */
export function renderExplorer(container, ctx) {
  const { site, config, explorer, selected, actions } = ctx;
  current = ctx;
  installDrag(container, () => current);
  const devices = explorerDevices(site, explorer);
  const focus = devices[0];
  const onScreen = new Set(devices.map((d) => d.id));
  current.onScreen = onScreen;

  const matches = finder.trim() ? searchDevices(site, config, finder).filter((d) => !onScreen.has(d.id)).slice(0, 8) : [];
  const box = h('input', {
    type: 'search', class: 'x-finder', value: finder, autocomplete: 'off',
    placeholder: focus ? 'Add another device to the screen…' : 'Find a device to explore…',
    'aria-label': focus ? 'Add another device to the screen' : 'Find a device to explore',
    oninput: (e) => {
      finder = e.target.value;
      actions.rerender();
    },
  });
  const pick = (id) => {
    finder = '';
    (focus ? actions.show : actions.focus)(id);
  };
  const results = matches.length
    ? h('ul', { class: 'x-results' }, matches.map((d) =>
        h('li', null, h('button', { type: 'button', onclick: () => pick(d.id) },
          h('strong', { text: d.name }), h('span', { text: ` ${where(site, d)}` })))))
    : finder.trim() ? h('p', { class: 'hint', text: 'No other devices match.' }) : null;

  const hadFocus = document.activeElement?.classList?.contains('x-finder');
  if (!focus) {
    container.replaceChildren(
      h('div', { class: 'x-bar' }, h('h2', { text: 'Cabling explorer' })),
      h('p', { class: 'hint', text: 'Choose a device to see everything it is cabled to, port by port. You can also double-click a device in the rack view.' }),
      h('div', { class: 'x-find' }, box, results)
    );
    if (hadFocus) box.focus();
    return;
  }

  const connected = new Set(neighbours(site, focus.id).map((d) => d.id));
  const cardOf = (device) => card(site, config, device, { isFocus: device === focus, connected: connected.has(device.id), onScreen, actions });
  const others = devices.slice(1);
  const cables = site.cables.filter((c) => onScreen.has(c.a.device) && onScreen.has(c.b.device));

  container.replaceChildren(
    h('div', { class: 'x-bar' },
      h('h2', { text: 'Cabling explorer' }),
      h('span', { class: 'hint', text: ctx.editable
        ? 'Drag a cable end (the dot) to another port to move it. Drag from a free port to another to add a cable. Click a dot to edit or delete its cable.'
        : 'Click a cable end or a device for its details.' }),
      h('span', { class: 'spacer' }),
      h('div', { class: 'x-find' }, box, results)),
    h('div', { class: 'x-columns' },
      h('div', { class: 'x-column' }, cardOf(focus)),
      h('div', { class: 'x-column' },
        others.length ? others.map(cardOf) : h('p', { class: 'hint', text: `${focus.name} has no cables yet. Add another device to the screen, then drag from one port to another.` })))
  );
  drawLinks(container, site, cables, selected, actions);
  if (hadFocus) box.focus();
}
