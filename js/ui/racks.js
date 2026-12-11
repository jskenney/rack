// Rack elevations drawn as SVG (DESIGN.md 5.2).

import { kindOf, statusOf } from '../config.js';
import { deviceFace, deviceHeight, isRacked, isZeroU, rackHeight } from '../model/placement.js';
import { bayCols, bayRows, carrierOf, isChassis } from '../model/chassis.js';
import { layoutBlocks, layoutExtent } from '../model/ports.js';
import { btuPerHour, formatWatts, rackWatts, rackWeight } from '../model/power.js';
import { rackGroups, sortedRacks } from '../model/rooms.js';
import { h, s } from './dom.js';

export const U = 20; // height of one rack unit
export const GUTTER = 28; // U numbers
export const RAIL = 8; // mounting rail on each side
export const BAY = 300; // usable device width
export const PAD = 6; // above and below the U space
const RACK_WIDTH = GUTTER + RAIL + BAY + RAIL + 4;
const STRIP = 18; // a zero-U device fixed beside the rack

export { sortedRacks };

// Rows count from the top of the rack downwards, whichever way units are
// numbered. A device of height `h` whose lowest unit is `u` starts at this row.
export const rowOfU = (u, h, units, bottomUp) => (bottomUp ? units - (u + h - 1) : u - 1);
export const uOfRow = (row, h, units, bottomUp) => (bottomUp ? units - row - h + 1 : row + 1);

function statusMarker(status, cx, cy) {
  const r = 4.5;
  const common = { class: 'status-marker', fill: status.color, stroke: status.color };
  switch (status.shape) {
    case 'none':
      return null;
    case 'ring':
      return s('circle', { ...common, cx, cy, r: r - 1, fill: 'none', 'stroke-width': 2 });
    case 'square':
      return s('rect', { ...common, x: cx - r, y: cy - r, width: r * 2, height: r * 2 });
    case 'triangle':
      return s('path', { ...common, d: `M${cx} ${cy - r - 0.5}L${cx + r + 0.5} ${cy + r}H${cx - r - 0.5}Z` });
    case 'diamond':
      return s('path', { ...common, d: `M${cx} ${cy - r - 1}L${cx + r + 1} ${cy}L${cx} ${cy + r + 1}L${cx - r - 1} ${cy}Z` });
    default:
      return s('circle', { ...common, cx, cy, r });
  }
}

// Above this zoom a device shows its individual ports (DESIGN.md 5.2).
export const PORTS_FROM_ZOOM = 1.35;
const CELL = 7; // one port and its gap

/** The device's ports as small squares, right-aligned: filled when cabled, coloured by role. */
function drawPorts(device, height, { face, cabled, right }) {
  const maxRows = Math.max(1, Math.floor((height - 4) / CELL));
  const side = face === 'rear' ? 'rear' : 'front';
  const laid = layoutBlocks(device, side);
  const extent = layoutExtent(laid);
  // The designed layout, as it is, when it fits the device's height and the room beside its name.
  if (laid.length && extent.rows <= maxRows && extent.cols * CELL <= right - 74) {
    const width = extent.cols * CELL;
    const top = Math.max(2, (Math.min(height, Math.max(extent.rows * CELL + 3, U)) - extent.rows * CELL) / 2);
    const group = s('g', { class: 'device-ports' }, s('rect', { x: right - width - 4, y: 1.5, width: width + 4, height: height - 3, class: 'device-body-fill' }));
    for (const block of laid) {
      block.grid.forEach((row, r) => row.forEach((port, c) => {
        if (!port) return;
        const special = port.role !== 'data' && port.role !== 'power';
        group.append(s('rect', {
          x: right - width + (block.x + c) * CELL, y: top + (block.y + r) * CELL, width: CELL - 2, height: CELL - 2, rx: 1,
          class: `port${cabled.has(`${device.id}|${port.id}`) ? ' cabled' : ''}${special ? ` role-${port.role}` : ''}`,
        }, s('title', { text: `${block.group.label ? `${block.group.label}: ` : ''}${port.name}${special ? ` (${port.role === 'ipmi' ? 'IPMI' : port.role})` : ''}` })));
      }));
    }
    return group;
  }
  const blocks = laid.map(({ grid }) => {
    if (grid.length <= maxRows) return grid;
    // Too many rows for this device's height: keep the numbering, use the rows there are.
    const ports = grid[0].flatMap((_, c) => grid.map((row) => row[c])).filter(Boolean);
    const cols = Math.ceil(ports.length / maxRows);
    return Array.from({ length: maxRows }, (_, r) => Array.from({ length: cols }, (_, c) => ports[c * maxRows + r] ?? null));
  });
  if (!blocks.length) return null;
  const width = blocks.reduce((n, grid) => n + grid[0].length * CELL + 4, 0);
  if (width > right - 70) return null; // no room beside the name
  const rows = Math.max(...blocks.map((grid) => grid.length));
  const top = Math.max(2, (Math.min(height, Math.max(rows * CELL + 3, U)) - rows * CELL) / 2);
  const group = s('g', { class: 'device-ports' }, s('rect', { x: right - width - 4, y: 1.5, width: width + 4, height: height - 3, class: 'device-body-fill' }));
  let x = right - width;
  for (const grid of blocks) {
    grid.forEach((row, r) => row.forEach((port, c) => {
      if (!port) return;
      const special = port.role !== 'data' && port.role !== 'power';
      group.append(s('rect', {
        x: x + c * CELL, y: top + r * CELL, width: CELL - 2, height: CELL - 2, rx: 1,
        class: `port${cabled.has(`${device.id}|${port.id}`) ? ' cabled' : ''}${special ? ` role-${port.role}` : ''}`,
      }, s('title', { text: `${port.name}${special ? ` (${port.role === 'ipmi' ? 'IPMI' : port.role})` : ''}` })));
    }));
    x += grid[0].length * CELL + 4;
  }
  return group;
}

const NAME_COLUMN = 86; // a chassis keeps this much for its own name; bays fill the rest

/** The bays of a chassis, each holding its node or shown empty. */
function drawBays(chassis, height, right, ctx) {
  const rows = bayRows(chassis);
  const cols = bayCols(chassis);
  const nodes = ctx.nodes.get(chassis.id) || [];
  const width = (right - NAME_COLUMN) / cols;
  const cell = (height - 4) / rows;
  const group = s('g', { class: 'bays' }, s('rect', { x: NAME_COLUMN - 3, y: 1.5, width: right - NAME_COLUMN + 3, height: height - 3, class: 'device-body-fill' }));
  for (let bay = 1; bay <= rows * cols; bay++) {
    const x = NAME_COLUMN + ((bay - 1) % cols) * width;
    const y = 2 + Math.floor((bay - 1) / cols) * cell;
    const node = nodes.find((n) => n.bay === bay);
    if (!node) {
      group.append(
        s('rect', { x: x + 1, y: y + 1, width: width - 2, height: cell - 2, rx: 2, class: 'bay-empty' }, s('title', { text: `Bay ${bay} — empty` })),
        cell >= 11 ? s('text', { x: x + width / 2, y: y + cell / 2 + 3, class: 'bay-number', text: bay }) : null
      );
      continue;
    }
    const selected = ctx.selectedId === node.id;
    const dim = ctx.matchIds && !ctx.matchIds.has(node.id);
    const status = statusOf(ctx.config, node);
    const alert = node.alert?.text ? node.alert : null;
    const color = alert ? ctx.config.severities[alert.severity] || ctx.config.severities.info : status && status.shape !== 'none' ? status.color : null;
    const tooltip = [node.name, node.role, status && status.label, alert && alert.text, `Bay ${bay} of ${chassis.name}`].filter(Boolean).join('\n');
    const select = () => ctx.onSelect({ type: 'device', id: node.id });
    group.append(s(
      'svg',
      {
        x: x + 1, y: y + 1, width: width - 2, height: cell - 2,
        class: `device node kind-${kindOf(ctx.config, node).id}${node.status === 'planned' ? ' planned' : ''}${selected ? ' selected' : ''}${dim ? ' dim' : ''}${ctx.cablingFromId === node.id ? ' cable-from' : ''}`,
        tabindex: 0, role: 'button', 'aria-label': tooltip.replaceAll('\n', ', '), 'aria-pressed': selected ? 'true' : 'false', 'data-device': node.id,
        onclick: (e) => {
          e.stopPropagation();
          select();
        },
        onkeydown: (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            select();
          }
        },
      },
      s('title', { text: tooltip }),
      s('rect', { x: 0.5, y: 0.5, width: width - 3, height: cell - 3, rx: 1.5, class: 'device-body' }),
      color ? s('rect', { x: 0.5, y: 0.5, width: 3, height: cell - 3, fill: color }) : null,
      s('text', { x: color ? 6 : 4, y: Math.min(cell - 3, (cell - 2) / 2 + 3.5), class: 'device-text node-name', text: node.name })
    ));
  }
  return group;
}

function drawDevice(device, y, ctx) {
  const { config, selected, onSelect, editable, matchIds, cablingFromId, zoom, face, cabled } = ctx;
  const chassis = isChassis(device);
  const dim = matchIds && !matchIds.has(device.id);
  const height = deviceHeight(device) * U;
  const kind = kindOf(config, device);
  const status = statusOf(config, device);
  const alert = device.alert?.text ? device.alert : null;
  const alertColor = alert && (config.severities[alert.severity] || config.severities.info);
  const marker = status && statusMarker(status, BAY - 12, Math.min(height, U * 2) / 2);
  const tall = height >= U * 2;

  const line = s('text', { x: 12, y: tall ? 15 : U / 2 + 4, class: 'device-text' });
  line.append(s('tspan', { class: 'device-name', text: device.name }));
  if (alert) line.append(s('tspan', { dx: 8, class: 'device-alert', fill: alertColor, text: alert.text }));
  if (device.planned) line.append(s('tspan', { dx: 8, class: 'device-moving', text: `→ ${ctx.rackNames.get(device.planned.rack) ?? '?'} U${device.planned.u}` }));
  if (!tall && device.role) line.append(s('tspan', { dx: 8, class: 'device-role', text: device.role }));

  const tooltip = [
    device.name,
    device.role,
    status && status.label,
    alert && alert.text,
    device.planned && `Planned move to rack ${ctx.rackNames.get(device.planned.rack) ?? '?'} U${device.planned.u}`,
    `U${device.u}${deviceHeight(device) > 1 ? `–${device.u + deviceHeight(device) - 1}` : ''}`,
  ]
    .filter(Boolean)
    .join('\n');

  const select = (e) => onSelect({ type: 'device', id: device.id }, e);
  // A nested <svg> clips its content, which keeps long labels inside the device.
  return s(
    'svg',
    {
      x: GUTTER + RAIL,
      y,
      width: BAY,
      height,
      class: `device kind-${kind.id}${device.status === 'planned' ? ' planned' : ''}${device.planned ? ' moving' : ''}${ctx.cutIds?.has(device.id) ? ' cut' : ''}${selected ? ' selected' : ''}${dim ? ' dim' : ''}${cablingFromId === device.id ? ' cable-from' : ''}`,
      tabindex: 0,
      role: 'button',
      'aria-label': tooltip.replaceAll('\n', ', '),
      'aria-pressed': selected ? 'true' : 'false',
      'data-device': device.id,
      onclick: (e) => {
        e.stopPropagation();
        select(e);
      },
      onkeydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          select();
        }
      },
    },
    s('title', { text: tooltip }),
    s('rect', { x: 0.5, y: 0.5, width: BAY - 1, height: height - 1, rx: 2, class: 'device-body' }),
    s('rect', { x: 0.5, y: 0.5, width: 5, height: height - 1, rx: 2, fill: kind.color }),
    line,
    tall && device.role ? s('text', { x: 12, y: 31, class: 'device-text device-role', text: device.role }) : null,
    chassis ? drawBays(device, height, marker ? BAY - 28 : BAY - 3, ctx) : null,
    !chassis && zoom >= PORTS_FROM_ZOOM && device.portGroups?.length ? drawPorts(device, height, { face, cabled, right: marker ? BAY - 28 : BAY - 5 }) : null,
    marker && s('rect', { x: BAY - 26, y: 1.5, width: 25, height: Math.min(height, U * 2) - 3, class: 'device-body-fill' }),
    marker,
    selected && editable
      ? s('rect', { x: 0, y: height - 5, width: BAY, height: 5, class: 'resize-handle', 'data-resize': device.id },
          s('title', { text: 'Drag to change height' }))
      : null
  );
}

/** A zero-U device: a full-height strip beside the rack frame. */
/** The outline of a device at the place it is planned to move to. Selecting it selects the device. */
function drawArrival(device, y, ctx) {
  const height = deviceHeight(device) * U;
  const from = device.rack != null && Number.isInteger(device.u)
    ? `rack ${ctx.rackNames.get(device.rack) ?? '?'} U${device.u}`
    : 'unracked';
  const tooltip = `${device.name}\nPlanned move from ${from}`;
  const select = (e) => ctx.onSelect({ type: 'device', id: device.id }, e);
  return s(
    'svg',
    {
      x: GUTTER + RAIL, y, width: BAY, height,
      class: `arrival${ctx.selectedId === device.id ? ' selected' : ''}`,
      tabindex: 0,
      role: 'button',
      'aria-label': tooltip.replaceAll('\n', ', '),
      'data-arrival': device.id,
      onclick: (e) => {
        e.stopPropagation();
        select(e);
      },
      onkeydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          select();
        }
      },
    },
    s('title', { text: tooltip }),
    s('rect', { x: 1, y: 1, width: BAY - 2, height: height - 2, rx: 2, class: 'arrival-body' }),
    s('text', { x: BAY - 10, y: U / 2 + 4, 'text-anchor': 'end', class: 'arrival-text', text: `→ ${device.name}` })
  );
}

function drawStrip(device, x, height, ctx) {
  const { config, onSelect, matchIds, cablingFromId } = ctx;
  const kind = kindOf(config, device);
  const selected = ctx.selectedId === device.id || ctx.multiIds.has(device.id);
  const dim = matchIds && !matchIds.has(device.id);
  const tooltip = [device.name, device.role, `Zero-U, ${device.mount} side`, device.alert?.text].filter(Boolean).join('\n');
  const select = (e) => onSelect({ type: 'device', id: device.id }, e);
  return s(
    'svg',
    {
      x, y: PAD, width: STRIP - 3, height,
      class: `device zero-u kind-${kind.id}${device.status === 'planned' ? ' planned' : ''}${selected ? ' selected' : ''}${dim ? ' dim' : ''}${cablingFromId === device.id ? ' cable-from' : ''}`,
      tabindex: 0, role: 'button', 'aria-label': tooltip.replaceAll('\n', ', '), 'aria-pressed': selected ? 'true' : 'false',
      'data-device': device.id,
      onclick: (e) => { e.stopPropagation(); select(e); },
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(); } },
    },
    s('title', { text: tooltip }),
    s('rect', { x: 0.5, y: 0.5, width: STRIP - 4, height: height - 1, rx: 2, class: 'device-body' }),
    s('rect', { x: 0.5, y: 0.5, width: STRIP - 4, height: 5, rx: 2, fill: kind.color }),
    s('text', { x: 0, y: 0, class: 'device-text device-name', transform: 'translate(4 11) rotate(90)', text: `${device.name} · ${device.mount === 'left' ? 'L' : 'R'}` })
  );
}

function drawRack(rack, devices, ctx) {
  const { config, zoom } = ctx;
  const strips = (ctx.zeroU.get(rack.id) || []).slice().sort((a, b) => (a.mount === 'left' ? 0 : 1) - (b.mount === 'left' ? 0 : 1));
  const WIDTH = RACK_WIDTH + strips.length * STRIP;
  const units = rackHeight(rack, config);
  const bottomUp = config.uNumbering !== 'top-down';
  const bodyHeight = units * U;
  const total = bodyHeight + PAD * 2;
  // Top edge of a device whose lowest unit is `u`.
  const yOf = (u, height = 1) => PAD + rowOfU(u, height, units, bottomUp) * U;

  const svg = s('svg', {
    viewBox: `0 0 ${WIDTH} ${total}`,
    width: WIDTH * zoom,
    height: total * zoom,
    class: 'rack-svg',
    role: 'group',
    'aria-label': `Rack ${rack.name}`,
    'data-rack': rack.id,
    'data-units': units,
  });
  svg.append(
    s('rect', { x: GUTTER, y: 0.5, width: RAIL + BAY + RAIL, height: total - 1, rx: 3, class: 'rack-frame' }),
    s('rect', { x: GUTTER + RAIL, y: PAD, width: BAY, height: bodyHeight, class: 'rack-bay' })
  );
  // The frame above gives the rack its size; the contents are drawn by fill(),
  // straight away or, in a large layout, when the rack scrolls into view.
  const shown = devices.filter((d) => {
    const face = deviceFace(d);
    return face === 'full' || face === (ctx.face === 'rear' ? 'rear' : 'front');
  });
  const fill = () => {
    if (svg.dataset.filled) return;
    svg.dataset.filled = '1';
    for (let u = 1; u <= units; u++) {
      const y = yOf(u);
      svg.append(
        s('text', { x: GUTTER - 6, y: y + U / 2 + 3.5, class: 'u-label', text: u }),
        s('line', { x1: GUTTER + RAIL, x2: GUTTER + RAIL + BAY, y1: y + U, y2: y + U, class: 'u-line' })
      );
    }
    strips.forEach((device, i) => svg.append(drawStrip(device, RACK_WIDTH + i * STRIP, bodyHeight, ctx)));
    for (const device of shown) {
      const height = deviceHeight(device);
      if (device.u < 1 || device.u + height - 1 > units) continue; // reported in Issues
      svg.append(
        drawDevice(device, yOf(device.u, height), { ...ctx, selected: ctx.selectedId === device.id || ctx.multiIds.has(device.id) })
      );
    }
    // Planned moves: an outline where each device is going, drawn over whatever is there now.
    for (const device of ctx.arriving.get(rack.id) || []) {
      const height = deviceHeight(device);
      const u = device.planned.u;
      const face = deviceFace(device);
      if (!Number.isInteger(u) || u < 1 || u + height - 1 > units) continue; // reported in Issues
      if (face !== 'full' && face !== (ctx.face === 'rear' ? 'rear' : 'front')) continue;
      svg.append(drawArrival(device, yOf(u, height), ctx));
    }
  };
  const mustDraw = !ctx.lazy || ctx.selectedRackId === rack.id || devices.some((d) => d.id === ctx.selectedId || d.id === ctx.cablingFromId || (ctx.nodes.get(d.id) || []).some((n) => n.id === ctx.selectedId || n.id === ctx.cablingFromId));
  if (mustDraw) fill();
  else ctx.lazy.watch(svg, fill);

  const used = devices.reduce((n, d) => n + deviceHeight(d), 0);
  const watts = rackWatts(ctx.site, rack.id);
  const weight = rackWeight(ctx.site, rack.id);
  return h(
    'section',
    { class: `rack${ctx.selectedRackId === rack.id ? ' selected' : ''}` },
    h(
      'header',
      { class: 'rack-header' },
      h(
        'h3',
        null,
        h('button', {
          type: 'button',
          class: 'rack-title',
          text: rack.name,
          title: 'Rack details',
          onclick: (e) => {
            e.stopPropagation();
            ctx.onSelect({ type: 'rack', id: rack.id });
          },
        })
      ),
      h('span', { class: 'rack-meta', text: `${used} of ${units}U used${watts ? ` · ${formatWatts(watts)}` : ''}${weight ? ` · ${weight} kg` : ''}`,
        title: [watts ? `Recorded power draw ${formatWatts(watts)}, about ${btuPerHour(watts).toLocaleString()} BTU/h of heat` : null, weight ? `Recorded weight ${weight} kg${rack.maxWeightKg ? ` of ${rack.maxWeightKg} kg allowed` : ''}` : null].filter(Boolean).join('\n') || null })
    ),
    svg
  );
}

// Layouts with more racks than this draw each rack's contents only when it
// comes near the visible area, so hundreds of racks stay quick (DESIGN.md 6).
export const LAZY_ABOVE = 16;
let observer = null;

/**
 * Where a device sits on the page when its rack has not been drawn yet,
 * worked out from the rack's frame, so cables to it can still be drawn.
 * @returns {DOMRect-like {left, right, top, height} | null} in viewport coordinates
 */
export function deviceBoxInUndrawnRack(container, site, config, deviceId) {
  // A node is taken to be where its chassis is.
  const device = carrierOf(site, site.devices.find((d) => d.id === deviceId));
  if (!device) return null;
  const svg = container.querySelector(`svg.rack-svg[data-rack="${CSS.escape(device.rack)}"]`);
  if (!svg || svg.dataset.filled) return null; // drawn racks are measured directly
  const units = Number(svg.dataset.units);
  const height = deviceHeight(device);
  if (device.u < 1 || device.u + height - 1 > units) return null;
  const r = svg.getBoundingClientRect();
  const scale = r.height / (units * U + PAD * 2);
  const left = r.left + (GUTTER + RAIL) * scale;
  return {
    left, right: left + BAY * scale,
    top: r.top + (PAD + rowOfU(device.u, height, units, config.uNumbering !== 'top-down') * U) * scale,
    height: height * U * scale,
  };
}

/** Draw every rack that is still waiting, for printing or export. */
export function fillAllRacks(container) {
  for (const svg of container.querySelectorAll('svg.rack-svg')) svg._fill?.();
}

/**
 * Draw the racks into `container`, one line of racks per row.
 * @param {{site: object, config: object, zoom: number, selectedId: string|null,
 *          selectedRackId: string|null, editable: boolean,
 *          face: 'front'|'rear',  which face of the racks is shown
 *          scope: {row?: string|null, rack?: string}|null,  limit to one row or rack
 *          matchIds: Set<string>|null,  when set, other devices are dimmed
 *          onFilled: () => void,  called after racks are drawn late
 *          onScope: (scope: object|null) => void,
 *          onSelect: (selection: object|null) => void}} ctx
 */
export function renderRacks(container, ctx) {
  const { site, scope } = ctx;
  const nodes = new Map();
  for (const d of site.devices) {
    if (typeof d.chassis !== 'string') continue;
    if (!nodes.has(d.chassis)) nodes.set(d.chassis, []);
    nodes.get(d.chassis).push(d);
  }
  ctx = { ...ctx, nodes };
  // Which ports have a cable, looked up once for every device drawn.
  ctx = { ...ctx, cabled: new Set(site.cables.flatMap((c) => [c.a, c.b]).filter((e) => e.port).map((e) => `${e.device}|${e.port}`)) };
  const byRack = new Map();
  const zeroU = new Map();
  const arriving = new Map(); // rack id → devices with a planned move into it
  for (const device of site.devices) {
    if (device.planned && !ctx.hidePlanned) {
      if (!arriving.has(device.planned.rack)) arriving.set(device.planned.rack, []);
      arriving.get(device.planned.rack).push(device);
    }
    if (isZeroU(device)) {
      if (!zeroU.has(device.rack)) zeroU.set(device.rack, []);
      zeroU.get(device.rack).push(device);
    }
    if (!isRacked(device)) continue;
    if (!byRack.has(device.rack)) byRack.set(device.rack, []);
    byRack.get(device.rack).push(device);
  }
  ctx = { ...ctx, zeroU, arriving, rackNames: new Map(site.racks.map((r) => [r.id, r.name])), multiIds: ctx.multiIds || new Set() };
  let groups = rackGroups(site);
  if (scope?.racks) groups = groups.map((g) => ({ ...g, racks: g.racks.filter((r) => scope.racks.includes(r.id)) })).filter((g) => g.racks.length);
  else if (scope?.rack) groups = groups.map((g) => ({ ...g, racks: g.racks.filter((r) => r.id === scope.rack) })).filter((g) => g.racks.length);
  else if (scope && 'row' in scope) groups = groups.filter((g) => (g.row?.id ?? null) === scope.row);
  else groups = groups.filter((g) => g.racks.length);
  const total = groups.reduce((n, g) => n + g.racks.length, 0);

  observer?.disconnect();
  observer = null;
  let lazy = null;
  if (total > LAZY_ABOVE && 'IntersectionObserver' in window) {
    let pending = false;
    observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        entry.target._fill();
        pending = true;
      }
      if (pending) {
        pending = false;
        ctx.onFilled?.();
      }
    }, { root: container.closest('.canvas'), rootMargin: '600px' });
    lazy = { watch: (svg, fill) => { svg._fill = fill; observer.observe(svg); } };
  }

  const named = (site.rooms || []).length > 0;
  const scoped = scope ? groups[0] : null;
  const scopeText = !scope ? '' : scope.racks
    ? `Showing ${total} chosen rack${total === 1 ? '' : 's'}`
    : scope.rack
    ? `Showing rack ${scoped?.racks[0]?.name ?? ''} only`
    : `Showing ${scoped?.row ? `row ${scoped.row.name} in ${scoped.room.name}` : 'unassigned racks'} only`;
  container.replaceChildren(
    scope ? h('p', { class: 'scope-bar' }, h('span', { text: scopeText }),
      scope.racks && ctx.onChoose ? h('button', { type: 'button', class: 'small', text: 'Change…', title: 'Choose racks in the Floor view', onclick: ctx.onChoose }) : null,
      h('button', { type: 'button', class: 'small', text: 'Show all racks', onclick: () => ctx.onScope(null) })) : '',
    ...groups.map((group) =>
      h('section', { class: 'rack-row' },
        named ? h('h2', { class: 'rack-row-title', text: group.row ? `${group.room.name} · ${group.row.name}` : 'Unassigned' }) : null,
        h('div', { class: 'rack-line' }, group.racks.map((rack) => drawRack(rack, byRack.get(rack.id) || [], { ...ctx, lazy })))))
  );
}
