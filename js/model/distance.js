// A rough cable length from where the two ends are (DESIGN.md 5.16): up the
// rack, across the tops of the racks along the floor grid, and down again.
// It is an aid for choosing a stock length, not a measurement.

import { carrierOf } from './chassis.js';
import { deviceHeight, isZeroU, rackHeight } from './placement.js';
import { rackGroups } from './rooms.js';

const U_M = 0.04445; // one rack unit

/** Where every placed rack stands: rack id -> {room, line, col}. Build once for many cables. */
export function floorPositions(site) {
  const out = new Map();
  for (const group of rackGroups(site)) {
    if (!group.room) continue;
    const line = (group.room.rows || []).findIndex((row) => row.id === group.row.id);
    for (const [rack, col] of group.cells) out.set(rack.id, { room: group.room.id, line, col });
  }
  return out;
}

/**
 * Estimated length of a cable in metres, rounded up to the next half metre,
 * or null when the layout does not say where both ends are (an unracked
 * device, a rack not placed in a room, racks in different rooms).
 */
export function estimateLength(site, config, cable, positions = floorPositions(site)) {
  const spot = (end) => {
    const device = site.devices.find((d) => d.id === end?.device);
    const carrier = device && carrierOf(site, device);
    const rack = carrier && site.racks.find((r) => r.id === carrier.rack);
    if (!rack) return null;
    const units = rackHeight(rack, config);
    // Height above the rack floor, in units, of the middle of the device.
    const at = isZeroU(carrier) ? units / 2 : carrier.u - 1 + deviceHeight(carrier) / 2;
    return { rack, units, at };
  };
  const a = spot(cable.a);
  const b = spot(cable.b);
  if (!a || !b) return null;
  const measure = config.measure || {};
  const num = (v, fallback) => (Number.isFinite(v) && v >= 0 ? v : fallback);
  const slack = num(measure.slackM, 0.5);
  const width = num(measure.rackWidthM, 0.6);
  let metres;
  if (a.rack.id === b.rack.id) {
    metres = Math.abs(a.at - b.at) * U_M + width; // along the side of the rack and back in
  } else {
    const pa = positions.get(a.rack.id);
    const pb = positions.get(b.rack.id);
    if (!pa || !pb || pa.room !== pb.room) return null;
    const across = Math.abs(pa.col - pb.col) * width + Math.abs(pa.line - pb.line) * num(measure.rowPitchM, 1.2);
    metres = (a.units - a.at) * U_M + (b.units - b.at) * U_M + across + width;
  }
  return Math.ceil((metres + slack) * 2) / 2;
}
