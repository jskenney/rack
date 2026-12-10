// Follow a cable run through patch panels (DESIGN.md 4.7).

import { cableAt, endLabel, isPassThrough } from './cables.js';

/** The socket on the other side of a patch-panel port, or null if this end is not on one. */
function throughPanel(site, end) {
  const device = site.devices.find((d) => d.id === end.device);
  if (!end.port || !isPassThrough(device)) return null;
  return { device: end.device, port: end.port, side: end.side === 'rear' ? 'front' : 'rear' };
}

/**
 * The whole run a cable belongs to.
 * @returns {{cable: object, from: object, to: object}[]} segments in order,
 *   each oriented so one segment's `to` and the next one's `from` are the two
 *   sides of the same patch-panel port.
 */
export function traceCable(site, cable) {
  const seen = new Set([cable.id]);
  const extend = (end) => {
    const out = [];
    for (;;) {
      const exit = throughPanel(site, end);
      const next = exit && cableAt(site, exit);
      if (!next || seen.has(next.id)) return out;
      seen.add(next.id);
      const [from, to] =
        next.a.device === exit.device && next.a.port === exit.port && (next.a.side === 'rear') === (exit.side === 'rear')
          ? [next.a, next.b]
          : [next.b, next.a];
      out.push({ cable: next, from, to });
      end = to;
    }
  };
  const forward = extend(cable.b);
  const backward = extend(cable.a).map((s) => ({ cable: s.cable, from: s.to, to: s.from })).reverse();
  return [...backward, { cable, from: cable.a, to: cable.b }, ...forward];
}

/** The two outermost ends of the run a cable belongs to. */
export function farEnds(site, cable) {
  const run = traceCable(site, cable);
  return [run[0].from, run[run.length - 1].to];
}

/** "web-01 · 1 → PP1 · 12 (front) ⇢ PP1 · 12 (rear) → sw-01 · 5" */
export function describeTrace(site, cable) {
  return traceCable(site, cable)
    .map((s, i) => `${i ? '' : `${endLabel(site, s.from)} → `}${endLabel(site, s.to)}`)
    .join(' → ');
}

/** From `deviceId`'s point of view: the end at the far side of the whole run. */
export function farEndFrom(site, cable, deviceId) {
  const [first, last] = farEnds(site, cable);
  return first.device === deviceId ? last : first;
}
