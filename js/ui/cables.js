// Cables drawn as an SVG layer over the rack view (DESIGN.md 5.6). Geometry is
// read from the devices already on the page, so this never has to know how
// racks are laid out.

import { s } from './dom.js';

const NAMED = {
  blue: '#3b82f6', red: '#ef4444', green: '#22c55e', yellow: '#eab308', orange: '#f97316',
  purple: '#a855f7', black: '#1f2937', white: '#f3f4f6', grey: '#9ca3af', gray: '#9ca3af',
};

export function cableColor(cable) {
  const value = cable.color;
  if (!value) return 'var(--accent)';
  if (NAMED[value]) return NAMED[value];
  return CSS.supports('color', value) ? value : 'var(--accent)';
}

/**
 * Draw `cables` over `container` (the element holding the racks). Cables with
 * an end that is not on screen, such as an unracked device, are skipped.
 * @param {{cables: object[], strong: Set<string>, showLabels: boolean,
 *          locate?: (deviceId: string) => {left, right, top, height}|null,  for devices not drawn yet
 *          onSelect: (selection: object) => void}} options
 */
export function drawCables(container, { cables, strong, showLabels, onSelect, locate }) {
  container.querySelector(':scope > svg.cable-layer')?.remove();
  if (!cables.length) return;

  const origin = container.getBoundingClientRect();
  const boxOf = (deviceId) => {
    const el = container.querySelector(`svg.device[data-device="${CSS.escape(deviceId)}"]`);
    const r = el ? el.getBoundingClientRect() : locate?.(deviceId);
    if (!r) return null;
    return { left: r.left - origin.left, right: r.right - origin.left, y: r.top - origin.top + r.height / 2 };
  };

  const layer = s('svg', { class: 'cable-layer', width: container.scrollWidth, height: container.scrollHeight });
  // Several cables between the same pair of devices are fanned out slightly.
  const perPair = new Map();

  for (const cable of cables) {
    const a = boxOf(cable.a.device);
    const b = boxOf(cable.b.device);
    if (!a || !b) continue;
    const pair = [cable.a.device, cable.b.device].sort().join('|');
    const nth = perPair.get(pair) || 0;
    perPair.set(pair, nth + 1);

    let d;
    let mid;
    if (Math.abs(a.left - b.left) < 4) {
      // Same rack: loop out to the right, staying within the gap between racks.
      const bulge = Math.min(24 + Math.abs(a.y - b.y) * 0.12, 58) + nth * 6;
      d = `M${a.right} ${a.y} C${a.right + bulge} ${a.y} ${b.right + bulge} ${b.y} ${b.right} ${b.y}`;
      mid = { x: a.right + bulge * 0.75, y: (a.y + b.y) / 2 };
    } else {
      const [from, to] = a.left < b.left ? [a, b] : [b, a];
      const half = (to.left - from.right) / 2;
      const lift = nth * 8;
      d = `M${from.right} ${from.y} C${from.right + half} ${from.y - lift} ${to.left - half} ${to.y - lift} ${to.left} ${to.y}`;
      mid = { x: from.right + half, y: (from.y + to.y) / 2 - lift * 0.75 };
    }

    const color = cableColor(cable);
    const select = (e) => {
      e.stopPropagation();
      onSelect({ type: 'cable', id: cable.id });
    };
    const group = s(
      'g',
      { class: `cable${strong.has(cable.id) ? ' strong' : ''}`, 'data-cable': cable.id },
      s('title', { text: cable.label || 'Cable' }),
      s('path', { d, class: 'cable-hit', onclick: select }),
      s('path', { d, class: 'cable-halo' }),
      s('path', { d, class: 'cable-line', stroke: color }),
      s('circle', { cx: a.left < b.left || Math.abs(a.left - b.left) < 4 ? a.right : a.left, cy: a.y, r: 3.5, fill: color, class: 'cable-end' }),
      s('circle', { cx: Math.abs(a.left - b.left) < 4 || b.left < a.left ? b.right : b.left, cy: b.y, r: 3.5, fill: color, class: 'cable-end' }),
      showLabels && cable.label ? s('text', { x: mid.x, y: mid.y + 4, class: 'cable-label', text: cable.label }) : null
    );
    layer.append(group);
  }
  container.append(layer);
}
