// Rack elevations drawn as SVG (DESIGN.md 5.2).

import { kindOf, statusOf } from '../config.js';
import { deviceHeight, isRacked, rackHeight } from '../model/placement.js';
import { h, s } from './dom.js';

export const U = 20; // height of one rack unit
export const GUTTER = 28; // U numbers
export const RAIL = 8; // mounting rail on each side
export const BAY = 300; // usable device width
export const PAD = 6; // above and below the U space
const WIDTH = GUTTER + RAIL + BAY + RAIL + 4;

const byName = (a, b) =>
  String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: 'base' });

// Rows count from the top of the rack downwards, whichever way units are
// numbered. A device of height `h` whose lowest unit is `u` starts at this row.
export const rowOfU = (u, h, units, bottomUp) => (bottomUp ? units - (u + h - 1) : u - 1);
export const uOfRow = (row, h, units, bottomUp) => (bottomUp ? units - row - h + 1 : row + 1);

export function sortedRacks(site) {
  return [...site.racks].sort(
    (a, b) =>
      String(a.row ?? '').localeCompare(String(b.row ?? '')) ||
      (a.order ?? Infinity) - (b.order ?? Infinity) ||
      byName(a, b)
  );
}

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

function drawDevice(device, y, { config, selected, onSelect, editable, matchIds, cablingFromId }) {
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
  if (!tall && device.role) line.append(s('tspan', { dx: 8, class: 'device-role', text: device.role }));

  const tooltip = [
    device.name,
    device.role,
    status && status.label,
    alert && alert.text,
    `U${device.u}${deviceHeight(device) > 1 ? `–${device.u + deviceHeight(device) - 1}` : ''}`,
  ]
    .filter(Boolean)
    .join('\n');

  const select = () => onSelect({ type: 'device', id: device.id });
  // A nested <svg> clips its content, which keeps long labels inside the device.
  return s(
    'svg',
    {
      x: GUTTER + RAIL,
      y,
      width: BAY,
      height,
      class: `device kind-${kind.id}${selected ? ' selected' : ''}${dim ? ' dim' : ''}${cablingFromId === device.id ? ' cable-from' : ''}`,
      tabindex: 0,
      role: 'button',
      'aria-label': tooltip.replaceAll('\n', ', '),
      'aria-pressed': selected ? 'true' : 'false',
      'data-device': device.id,
      onclick: (e) => {
        e.stopPropagation();
        select();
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
    marker && s('rect', { x: BAY - 26, y: 1.5, width: 25, height: Math.min(height, U * 2) - 3, class: 'device-body-fill' }),
    marker,
    selected && editable
      ? s('rect', { x: 0, y: height - 5, width: BAY, height: 5, class: 'resize-handle', 'data-resize': device.id },
          s('title', { text: 'Drag to change height' }))
      : null
  );
}

function drawRack(rack, devices, ctx) {
  const { config, zoom } = ctx;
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
  for (let u = 1; u <= units; u++) {
    const y = yOf(u);
    svg.append(
      s('text', { x: GUTTER - 6, y: y + U / 2 + 3.5, class: 'u-label', text: u }),
      s('line', { x1: GUTTER + RAIL, x2: GUTTER + RAIL + BAY, y1: y + U, y2: y + U, class: 'u-line' })
    );
  }
  for (const device of devices) {
    const height = deviceHeight(device);
    if (device.u < 1 || device.u + height - 1 > units) continue; // reported in Issues
    svg.append(
      drawDevice(device, yOf(device.u, height), { ...ctx, selected: ctx.selectedId === device.id })
    );
  }

  const used = devices.reduce((n, d) => n + deviceHeight(d), 0);
  return h(
    'section',
    { class: `rack${ctx.selectedRackId === rack.id ? ' selected' : ''}` },
    h(
      'header',
      { class: 'rack-header' },
      h(
        'h2',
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
      h('span', { class: 'rack-meta', text: `${used} of ${units}U used` })
    ),
    svg
  );
}

/**
 * Draw every rack side by side into `container`.
 * @param {{site: object, config: object, zoom: number, selectedId: string|null,
 *          selectedRackId: string|null, editable: boolean,
 *          matchIds: Set<string>|null,  when set, other devices are dimmed
 *          onSelect: (selection: object|null) => void}} ctx
 */
export function renderRacks(container, ctx) {
  const byRack = new Map();
  for (const device of ctx.site.devices) {
    if (!isRacked(device)) continue;
    if (!byRack.has(device.rack)) byRack.set(device.rack, []);
    byRack.get(device.rack).push(device);
  }
  container.replaceChildren(
    ...sortedRacks(ctx.site).map((rack) => drawRack(rack, byRack.get(rack.id) || [], ctx))
  );
}
