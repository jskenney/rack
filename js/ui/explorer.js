// Cabling explorer (DESIGN.md 5.6.2): one device and everything cabled to it,
// drawn with individual ports, where cable ends can be dragged between ports
// and the devices themselves can be arranged on the screen.
//
// Written against "sockets on devices and links between them", so a power
// explorer can reuse this with outlets and power cables.

import { kindOf } from '../config.js';
import {
  breakoutLegs, cableAt, cableProblem, endFromKey, endKey, endLabel, growsPorts, isPassThrough, neighbours, sameSocket, portOf,
} from '../model/cables.js';
import { isChassis, locationText, nodesOf } from '../model/chassis.js';
import { deviceHeight, isRacked } from '../model/placement.js';
import { describePortGroups, expandPorts, layoutBlocks, layoutExtent } from '../model/ports.js';
import { searchDevices } from '../model/search.js';
import { traceCable } from '../model/trace.js';
import { cableColor } from './cables.js';
import { h, s } from './dom.js';

const THRESHOLD = 4;
const ROLE_NAMES = { ipmi: 'IPMI', mgmt: 'Management', console: 'Console', uplink: 'Uplink' };
const MARGIN = 24; // space around the arrangement
let dragging = null;
let current = null; // the context of the latest render, for event handlers wired once

const where = (site, device) => locationText(site, device);

/** Devices on screen: the focus, what it is cabled to, and anything added by hand. */
export function explorerDevices(site, explorer) {
  const focus = site.devices.find((d) => d.id === explorer.focus);
  if (!focus) return [];
  // A chassis is explored together with its nodes and everything they are cabled to.
  const nodes = isChassis(focus) ? nodesOf(site, focus.id) : [];
  const list = [...new Set([focus, ...nodes, ...neighbours(site, focus.id), ...nodes.flatMap((n) => neighbours(site, n.id))])];
  // Anything brought on screen by hand, or shown earlier, stays until dismissed.
  for (const id of explorer.shown || []) {
    const device = site.devices.find((d) => d.id === id);
    if (device && !list.includes(device)) list.push(device);
  }
  return list;
}

/** Saved card positions for the arrangement centred on `focusId`. */
export const savedLayout = (site, focusId) => site.views?.explorer?.[focusId] || {};

/**
 * Place cards that have no saved position: the focus at the top left, the
 * rest flowing in rows beneath everything already placed.
 * @param {{id: string, width: number, height: number}[]} cards focus first
 * @returns {Record<string, {x: number, y: number}>}
 */
export function arrange(cards, saved, width) {
  const out = {};
  let floor = 0;
  for (const card of cards) {
    if (!saved[card.id]) continue;
    out[card.id] = { x: saved[card.id].x, y: saved[card.id].y };
    floor = Math.max(floor, saved[card.id].y + card.height);
  }
  const [focus, ...rest] = cards;
  if (focus && !out[focus.id]) {
    out[focus.id] = { x: MARGIN, y: MARGIN };
    floor = Math.max(floor, MARGIN + focus.height);
  }
  let x = MARGIN;
  let y = floor + 70;
  let rowHeight = 0;
  for (const card of rest) {
    if (out[card.id]) continue;
    if (x > MARGIN && x + card.width > width - MARGIN) {
      x = MARGIN;
      y += rowHeight + 60;
      rowHeight = 0;
    }
    out[card.id] = { x, y };
    x += card.width + 36;
    rowHeight = Math.max(rowHeight, card.height);
  }
  return out;
}

function socketButton(site, device, end, label, { onScreen, lit, power }, extraClass = '') {
  const cable = cableAt(site, end);
  let state = 'free';
  let title = !end.port && growsPorts(device, power) ? `Drop a cable here to add a port to ${device.name}` : `${endLabel(site, end)} — free`;
  if (cable) {
    const other = sameSocket(site, cable.a, end) ? cable.b : cable.a;
    state = onScreen.has(other.device) ? 'taken' : 'elsewhere';
    title = `${endLabel(site, end)} → ${endLabel(site, other)}${state === 'elsewhere' ? ' (click to bring it on screen)' : ''}`;
  }
  const key = endKey(end);
  const role = /role-(\w+)/.exec(extraClass)?.[1];
  if (role) title = `${ROLE_NAMES[role] || role} port. ${title}`;
  const port = end.port ? portOf(site, end) : null;
  if (port?.xcvr) {
    title = `${port.cage} with ${port.xcvr} transceiver. ${title}`;
    extraClass += ' xcvr';
  }
  return h('button', {
    type: 'button', title, text: label, 'data-owner': device.id, 'data-key': key,
    class: `x-socket ${state} ${extraClass}${lit.has(`${device.id}|${key}`) ? ' lit' : ''}`,
  });
}

function card(site, config, device, view) {
  const { isFocus, connected, actions, editable } = view;
  const ports = expandPorts(device);
  const panel = isPassThrough(device);
  // Ports sit exactly as in the device's designed layout (DESIGN.md 5.24):
  // every block at its place on the grid, one socket a cell.
  const CW = 38; // socket plus gap
  const CH = 38;
  const TOP = 14; // room for a block's label above the top row
  const plateOf = (face, side, only) => {
    const blocks = layoutBlocks(device, face ?? undefined).filter((b) => !only || only(b.group));
    if (!blocks.length) return null;
    const extent = layoutExtent(blocks);
    return h('div', { class: 'x-ports' },
      side || face ? h('span', { class: 'x-side', text: side || face }) : null,
      h('div', { class: 'x-plate', style: `width:${extent.cols * CW - 4}px;height:${TOP + extent.rows * CH - 12}px` },
        blocks.map(({ group, grid, x, y, w }) => [
          group.label ? h('span', { class: 'x-block-label', text: group.label, title: group.label, style: `left:${x * CW}px;top:${y * CH}px;max-width:${w * CW - 4}px` }) : null,
          h('div', {
            class: 'x-grid', title: describePortGroups({ portGroups: [group] }),
            style: `left:${x * CW}px;top:${TOP + y * CH}px;grid-template-columns:repeat(${w}, 34px)`,
          }, grid.flat().map((port) => (port
            ? socketButton(site, device, { device: device.id, port: port.id, ...(side === 'rear' && { side }) }, port.name, view, port.role !== 'data' && port.role !== 'power' ? `mgmt role-${port.role}` : '')
            : h('span', { class: 'x-gap' })))),
        ])));
  };
  const sided = (device.portGroups || []).some((g) => g.face);
  const groups = [
    ports.length ? h('div', { class: 'x-group-label', text: describePortGroups(device) }) : null,
    // A patch panel has every port on both sides; a block on both sides of
    // another device is drawn once, with the front.
    panel ? [plateOf(null, 'front'), plateOf(null, 'rear')]
      : sided ? [plateOf('front'), plateOf('rear', null, (g) => g.face === 'rear')]
        : plateOf(null),
  ];

  const roles = [...new Set(ports.map((p) => p.role).filter((r) => r !== 'data' && r !== 'power'))];

  return h(
    'section',
    { class: `x-card${isFocus ? ' focus' : ''}`, 'data-card': device.id },
    h('header', { title: editable ? 'Drag to move this device on the screen' : null },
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
    roles.length ? h('div', { class: 'x-legend' }, roles.map((r) => h('span', null, h('i', { class: `x-key role-${r}` }), ROLE_NAMES[r] || r))) : null,
    h('div', { class: 'x-group' },
      h('div', { class: 'x-ports' },
        socketButton(site, device, { device: device.id }, growsPorts(device, view.power) ? (view.power ? '+ New inlet' : '+ New port') : ports.length ? 'No specific port' : 'Device (no ports defined)', view, `device-level${growsPorts(device) ? ' grows' : ''}`)))
  );
}

const socketEl = (canvas, end) =>
  canvas.querySelector(`.x-socket[data-owner="${CSS.escape(end.device)}"][data-key="${CSS.escape(endKey(end))}"]`);

/**
 * Where the two ends of a cable attach and which way each leaves its port.
 * A cable leaves through the edge of the port that faces the other end (down
 * if the other end is lower, otherwise up), so it crosses the rows of ports
 * instead of running along them, and neighbouring cables stay side by side.
 */
function attach(canvas, origin, cable, nthA, nthB) {
  const ea = socketEl(canvas, cable.a);
  const eb = socketEl(canvas, cable.b);
  if (!ea || !eb) return null;
  const ra = ea.getBoundingClientRect();
  const rb = eb.getBoundingClientRect();
  const point = (el, r, end, nth, dir, towardX) => {
    const at = {
      // Cables without a port share one socket and are spread along it.
      x: r.left - origin.left + (end.port ? r.width / 2 : Math.min(12 + nth * 14, r.width - 8)),
      y: (dir > 0 ? r.bottom : r.top) - origin.top,
      dir,
    };
    // Other ports of the same device that lie straight ahead: step sideways
    // into the gap between two columns of ports and run along it until past
    // them, so the cable does not cross a port (DESIGN.md 5.6.2).
    if (end.port) {
      const mid = r.left + r.width / 2;
      let past = null;
      for (const other of el.closest('.x-card')?.querySelectorAll('.x-plate .x-socket') ?? []) {
        if (other === el) continue;
        const o = other.getBoundingClientRect();
        if (o.left > mid || o.right < mid) continue;
        if (dir > 0 ? o.top < r.bottom : o.bottom > r.top) continue;
        const edge = dir > 0 ? o.bottom : o.top;
        past = past === null ? edge : dir > 0 ? Math.max(past, edge) : Math.min(past, edge);
      }
      if (past !== null) {
        // Just inside its own side of the gap, so a neighbour stepping the other way runs beside it.
        const gx = (towardX >= mid ? r.right + 0.75 : r.left - 0.75) - origin.left;
        at.via = [{ x: at.x, y: at.y + dir * 6 }, { x: gx, y: at.y + dir * 6 }];
        at.free = { x: gx, y: past - origin.top + dir * 5 };
      }
    }
    return at;
  };
  const aBelow = ra.top > rb.top + 4;
  const bBelow = rb.top > ra.top + 4;
  return [
    point(ea, ra, cable.a, nthA, bBelow ? 1 : -1, rb.left + rb.width / 2),
    point(eb, rb, cable.b, nthB, aBelow ? 1 : -1, ra.left + ra.width / 2),
  ];
}

function curve(a, b) {
  // Each end may first run clear of its own device's ports (`via`, then `free`).
  const fa = a.free || a;
  const fb = b.free || b;
  const line = (points) => points.map((p) => `L${p.x} ${p.y}`).join(' ');
  const reach = Math.max(28, Math.min(Math.hypot(fb.x - fa.x, fb.y - fa.y) * 0.45, 170));
  return `M${a.x} ${a.y} ${a.free ? `${line(a.via)} L${fa.x} ${fa.y} ` : ''}`
    + `C${fa.x} ${fa.y + a.dir * reach} ${fb.x} ${fb.y + b.dir * reach} ${fb.x} ${fb.y}`
    + (b.free ? ` ${line([...b.via].reverse())} L${b.x} ${b.y}` : '');
}

function drawLinks(canvas, { site, cables, litCables }) {
  canvas.querySelector(':scope > svg.x-links')?.remove();
  const origin = canvas.getBoundingClientRect();
  const layer = s('svg', { class: `x-links${litCables.size ? ' has-lit' : ''}`, width: canvas.scrollWidth, height: canvas.scrollHeight });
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
    const ends = attach(canvas, origin, cable, nthAt(cable.a), nthAt(cable.b));
    if (!ends) continue;
    const [a, b] = ends;
    const d = curve(a, b);
    const color = cableColor(cable);
    const lit = litCables.has(cable.id);
    const line = s(
      'g',
      { class: `cable${lit ? ' strong' : ''}`, 'data-cable': cable.id },
      s('path', { d, class: 'cable-halo' }),
      s('path', { d, class: 'cable-line', stroke: color }),
      cable.label ? s('text', { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 5, class: 'cable-label', text: cable.label }) : null
    );
    const handle = (which, at) =>
      s('circle', {
        cx: at.x, cy: at.y, r: 6, fill: color, class: `x-handle${lit ? ' lit' : ''}`, 'data-cable': cable.id, 'data-which': which,
        onpointerenter: () => line.classList.add('strong'),
        onpointerleave: () => lit || line.classList.remove('strong'),
      }, s('title', { text: `${cable.label ? `${cable.label}: ` : ''}${endLabel(site, cable.a)} → ${endLabel(site, cable.b)}` }));
    layer.append(line);
    handles.append(handle('a', a), handle('b', b));
  }
  layer.append(handles);
  canvas.append(layer);
}

/** Positions of every card as currently shown, for saving. */
function readPositions(canvas) {
  const out = {};
  for (const el of canvas.querySelectorAll('.x-card')) {
    out[el.dataset.card] = { x: Math.round(el.offsetLeft), y: Math.round(el.offsetTop) };
  }
  return out;
}

function fitCanvas(canvas) {
  let right = 0;
  let bottom = 0;
  for (const el of canvas.querySelectorAll('.x-card')) {
    right = Math.max(right, el.offsetLeft + el.offsetWidth);
    bottom = Math.max(bottom, el.offsetTop + el.offsetHeight);
  }
  canvas.style.minWidth = `${right + MARGIN}px`;
  canvas.style.minHeight = `${bottom + MARGIN * 2}px`;
}

/**
 * Pointer handling, wired once: drag a device by its header to move it, drag
 * a cable end to another port, or drag a free port to another to add a cable.
 */
function installDrag(canvas) {
  const socketAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.x-socket') || null;
  const endOf = (el) => endFromKey(el.dataset.owner, el.dataset.key);
  const clearMarks = () => canvas.querySelectorAll('.drop-ok, .drop-bad').forEach((el) => el.classList.remove('drop-ok', 'drop-bad'));

  function onMove(e) {
    if (!dragging) return;
    if (!dragging.started) {
      if (Math.hypot(e.clientX - dragging.x, e.clientY - dragging.y) < THRESHOLD) return;
      dragging.started = true;
      document.body.classList.add('is-dragging');
      if (dragging.card) dragging.card.classList.add('moving');
      else {
        dragging.line = s('line', { class: 'x-rubber' });
        canvas.querySelector('svg.x-links').append(dragging.line);
      }
    }
    e.preventDefault();
    if (dragging.card) {
      dragging.card.style.left = `${Math.max(0, dragging.left + e.clientX - dragging.x)}px`;
      dragging.card.style.top = `${Math.max(0, dragging.top + e.clientY - dragging.y)}px`;
      fitCanvas(canvas);
      return drawLinks(canvas, current.links);
    }
    const origin = canvas.getBoundingClientRect();
    const from = socketEl(canvas, dragging.fixed)?.getBoundingClientRect();
    if (from) {
      const at = { x1: from.left + from.width / 2 - origin.left, y1: from.top + from.height / 2 - origin.top, x2: e.clientX - origin.left, y2: e.clientY - origin.top };
      for (const [k, v] of Object.entries(at)) dragging.line.setAttribute(k, v);
    }
    clearMarks();
    const target = socketAt(e);
    dragging.target = null;
    if (!target) return;
    const end = endOf(target);
    const ok = !cableProblem(current.site, end, dragging.fixed, dragging.cableId);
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
    done.card?.classList.remove('moving');
    clearMarks();
    document.body.classList.remove('is-dragging');
    const { actions } = current;
    if (!done.started) return commit && done.click?.();
    if (done.card) return commit ? actions.saveLayout(current.focusId, readPositions(canvas)) : actions.rerender();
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

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || dragging) return;
    const { site, editable, actions, onScreen } = current;
    const handle = e.target.closest?.('.x-handle');
    const socket = e.target.closest?.('.x-socket');
    const header = e.target.closest?.('.x-card > header');
    const base = { x: e.clientX, y: e.clientY, started: false };

    if (header && !e.target.closest('button')) {
      if (!editable) return;
      const el = header.parentElement;
      dragging = { ...base, card: el, left: el.offsetLeft, top: el.offsetTop };
    } else if (handle || socket) {
      // Pressing a cabled port is the same as pressing the dot on it.
      const socketEnd = !handle && socket ? endOf(socket) : null;
      const socketCable = socketEnd?.port ? cableAt(site, socketEnd) : null;
      const otherEnd = socketCable && (sameSocket(site, socketCable.a, socketEnd) ? socketCable.b : socketCable.a);
      const grabbed = handle
        ? { cable: site.cables.find((c) => c.id === handle.dataset.cable), which: handle.dataset.which }
        : socketCable && onScreen.has(otherEnd.device)
          ? { cable: socketCable, which: sameSocket(site, socketCable.a, socketEnd) ? 'a' : 'b' }
          : null;
      if (grabbed) {
        const { cable, which } = grabbed;
        if (!cable) return;
        dragging = {
          ...base, cableId: cable.id, which, moving: cable[which], fixed: which === 'a' ? cable.b : cable.a,
          click: () => actions.select({ type: 'cable', id: cable.id }),
        };
      } else if (socketCable) {
        // Cabled to something off screen: a click brings that device on and shows the cable.
        dragging = { ...base, noDrag: true, click: () => {
          actions.show(otherEnd.device);
          actions.select({ type: 'cable', id: socketCable.id });
        } };
      } else {
        dragging = { ...base, fixed: socketEnd, click: () => actions.select(null) };
      }
      if (!editable || dragging.noDrag) {
        const click = dragging.click;
        dragging = null;
        if (click) window.addEventListener('pointerup', () => click(), { once: true });
        return;
      }
    } else {
      if (e.target === canvas) actions.select(null); // a click on empty space clears the highlight
      return;
    }
    e.preventDefault();
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  });
}

/** Build the parts that persist between renders, so typing in the search box is never interrupted. */
function skeleton(container) {
  if (container._parts) return container._parts;
  const parts = {
    hint: h('span', { class: 'hint' }),
    reset: h('button', { type: 'button', class: 'small', text: 'Reset arrangement', title: 'Put the devices back where they are placed automatically', onclick: () => current.actions.resetLayout(current.focusId) }),
    finder: h('input', { type: 'search', class: 'x-finder', autocomplete: 'off', oninput: () => updateResults(parts) }),
    results: h('div', { class: 'x-results-box' }),
    canvas: h('div', { class: 'x-canvas' }),
  };
  parts.finder.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') parts.results.querySelector('button')?.click();
  });
  container.replaceChildren(
    h('div', { class: 'x-bar' }, h('h2', { text: 'Cabling explorer' }), parts.hint, h('span', { class: 'spacer' }), parts.reset,
      h('div', { class: 'x-find' }, parts.finder, parts.results)),
    parts.canvas
  );
  installDrag(parts.canvas);
  container._parts = parts;
  return parts;
}

function updateResults(parts) {
  const { site, config, onScreen, focusId, actions } = current;
  const text = parts.finder.value.trim();
  const matches = text ? searchDevices(site, config, text).filter((d) => !onScreen.has(d.id)).slice(0, 8) : [];
  const pick = (id) => {
    parts.finder.value = '';
    parts.results.replaceChildren();
    (focusId ? actions.show : actions.focus)(id);
  };
  parts.results.replaceChildren(
    matches.length
      ? h('ul', { class: 'x-results' }, matches.map((d) =>
          h('li', null, h('button', { type: 'button', onclick: () => pick(d.id) },
            h('strong', { text: d.name }), h('span', { text: ` ${where(site, d)}` })))))
      : text ? h('p', { class: 'hint x-none', text: 'No other devices match.' }) : ''
  );
}

/**
 * @param {{site: object, config: object, explorer: {focus: string|null, shown: string[]},
 *          selected: object|null, editable: boolean,
 *          actions: {focus, show, hide, select, moveEnd, addCable, saveLayout, resetLayout, rerender}}} ctx
 */
export function renderExplorer(container, ctx) {
  const { site, config, explorer, selected, actions, editable, power = false } = ctx;
  const parts = skeleton(container);
  const { canvas } = parts;
  container.querySelector('.x-bar h2').textContent = power ? 'Power explorer' : 'Cabling explorer';
  const devices = explorerDevices(site, explorer);
  const focus = devices[0];
  const onScreen = new Set(devices.map((d) => d.id));
  const saved = focus ? savedLayout(site, focus.id) : {};

  // The selected cable's whole run is highlighted, with the ports it uses.
  const picked = selected?.type === 'cable' && site.cables.find((c) => c.id === selected.id);
  const litCables = new Set();
  const lit = new Set();
  // Every leg of a breakout lights up with the one that was picked.
  for (const leg of picked ? (picked.breakout ? breakoutLegs(site, picked) : [picked]) : []) {
    for (const segment of traceCable(site, leg)) {
      litCables.add(segment.cable.id);
      for (const end of [segment.from, segment.to]) lit.add(`${end.device}|${endKey(end)}`);
    }
  }

  const cables = site.cables.filter((c) => onScreen.has(c.a.device) && onScreen.has(c.b.device));
  current = { site, config, actions, editable, onScreen, focusId: focus?.id ?? null, links: { site, cables, litCables } };

  parts.finder.placeholder = focus ? 'Add another device to the screen…' : 'Find a device to explore…';
  parts.finder.setAttribute('aria-label', parts.finder.placeholder);
  parts.reset.hidden = !editable || Object.keys(saved).length === 0;
  updateResults(parts);

  if (!focus) {
    parts.hint.textContent = '';
    canvas.removeAttribute('style');
    canvas.replaceChildren(h('p', { class: 'hint x-empty', text: power
      ? 'Choose a device or PDU to see everything it shares power cables with, outlet by outlet. Search above, or double-click a device in the rack view.'
      : 'Choose a device to see everything it is cabled to, port by port. Search above, or double-click a device in the rack view.' }));
    return;
  }
  parts.hint.textContent = editable
    ? 'Drag a device by its title to arrange the screen. Drag a cable end (the dot) to another port to move it, or from a free port to add a cable. Click a port or dot to highlight its cable.'
    : 'Click a port or cable end to highlight its cable.';

  const connected = new Set(neighbours(site, focus.id).map((d) => d.id));
  const cards = devices.map((device) =>
    card(site, config, device, { isFocus: device === focus, connected: connected.has(device.id), onScreen, lit, actions, editable, power }));
  canvas.replaceChildren(
    ...cards,
    devices.length === 1 ? h('p', { class: 'hint x-empty x-below', text: `${focus.name} has no cables yet. Add another device to the screen, then drag from one port to another.` }) : ''
  );

  const places = arrange(
    cards.map((el) => ({ id: el.dataset.card, width: el.offsetWidth, height: el.offsetHeight })),
    saved,
    Math.max(container.clientWidth - MARGIN * 2, 700)
  );
  for (const el of cards) {
    el.style.left = `${places[el.dataset.card].x}px`;
    el.style.top = `${places[el.dataset.card].y}px`;
  }
  const note = canvas.querySelector('.x-below');
  if (note) note.style.top = `${places[focus.id].y + cards[0].offsetHeight + 20}px`;
  fitCanvas(canvas);
  drawLinks(canvas, current.links);
}
