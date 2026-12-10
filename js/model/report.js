// Capacity reports (DESIGN.md 5.22): what each rack holds and has left, and
// what each power source carries. Only what is recorded is counted; a blank
// means the figure is not known, not that it is zero.

import { carrierOf } from './chassis.js';
import { deviceHeight, isRacked, isZeroU, rackHeight } from './placement.js';
import { btuPerHour, feedsOf, isPowerSource, loadOf, powerIndex, rackWatts, rackWeight } from './power.js';
import { rackGroups } from './rooms.js';

const num = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : null);

/**
 * One line per rack, in floor order.
 * `powerCapacityW` is the capacity of the rack's own power sources that are
 * not fed by another source in the same rack (so a UPS and the PDUs it feeds
 * are not counted twice). Planned devices are counted as present.
 */
export function rackReport(site, config) {
  const index = powerIndex(site);
  return rackGroups(site).flatMap((group) => group.racks.map((rack) => {
    const units = rackHeight(rack, config);
    const taken = new Array(units + 1).fill(false);
    let devices = 0;
    for (const d of site.devices) {
      if (carrierOf(site, d)?.rack === rack.id) devices += 1;
      if (!isRacked(d) || d.rack !== rack.id) continue;
      for (let u = d.u; u < d.u + deviceHeight(d); u++) if (u >= 1 && u <= units) taken[u] = true;
    }
    let used = 0;
    let largest = 0;
    let run = 0;
    for (let u = 1; u <= units; u++) {
      if (taken[u]) { used += 1; run = 0; } else { run += 1; largest = Math.max(largest, run); }
    }
    const sources = site.devices.filter((d) => isPowerSource(d) && (isRacked(d) || isZeroU(d)) && d.rack === rack.id);
    const top = sources.filter((s) => !feedsOf(site, s, index).some((f) => f.rack === rack.id));
    const capacity = top.reduce((n, s) => n + num(s.capacityW), 0);
    const powerW = rackWatts(site, rack.id);
    const weightKg = rackWeight(site, rack.id);
    const limit = num(rack.maxWeightKg);
    const noDraw = site.devices.filter((d) => !isPowerSource(d) && d.kind !== 'patch-panel' && d.kind !== 'blank' && d.kind !== 'shelf' && d.kind !== 'cable-manager' &&
      carrierOf(site, d)?.rack === rack.id && !num(d.powerW) && !site.devices.some((n) => n.chassis === d.id)).length;
    return {
      id: rack.id,
      rack: rack.name,
      room: group.room?.name ?? '',
      row: group.row?.name ?? '',
      units, usedU: used, freeU: units - used, largestFreeU: largest, usedPct: pct(used, units),
      devices,
      powerW, powerCapacityW: capacity || null, powerHeadroomW: capacity ? capacity - powerW : null, powerPct: pct(powerW, capacity),
      devicesWithoutDraw: noDraw,
      btu: powerW ? btuPerHour(powerW) : 0,
      weightKg, weightLimitKg: limit || null, weightHeadroomKg: limit ? Math.round((limit - weightKg) * 10) / 10 : null, weightPct: pct(weightKg, limit),
    };
  }));
}

/** One line per PDU and UPS: what is plugged in, what it carries, and what is left. */
export function powerReport(site) {
  const index = powerIndex(site);
  const racks = new Map(site.racks.map((r) => [r.id, r.name]));
  return site.devices.filter(isPowerSource).map((source) => {
    const load = loadOf(site, source, index);
    const capacity = num(source.capacityW);
    const outlets = (source.portGroups || []).filter((g) => g.role === 'power').reduce((n, g) => n + num(g.count), 0);
    const cabled = site.cables.filter((c) => c.power && (c.a.device === source.id || c.b.device === source.id)).length;
    return {
      id: source.id,
      name: source.name,
      kind: source.kind,
      rack: racks.get(source.rack) ?? '',
      feed: source.feed ?? '',
      fedFrom: feedsOf(site, source, index).map((f) => f.name).join(', '),
      outlets: outlets || null, outletsUsed: cabled,
      loadW: load.watts, capacityW: capacity || null, headroomW: capacity ? capacity - load.watts : null, pct: pct(load.watts, capacity),
      unknown: load.unknown,
    };
  }).sort((a, b) => a.rack.localeCompare(b.rack, undefined, { numeric: true }) || a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** Totals of the rack lines. */
export function rackTotals(rows) {
  const sum = (key) => rows.reduce((n, r) => n + (r[key] || 0), 0);
  const units = sum('units');
  const usedU = sum('usedU');
  const capacity = sum('powerCapacityW');
  return {
    rack: `${rows.length} rack${rows.length === 1 ? '' : 's'}`, units, usedU, freeU: units - usedU, usedPct: pct(usedU, units),
    largestFreeU: rows.reduce((n, r) => Math.max(n, r.largestFreeU), 0), devices: sum('devices'),
    powerW: sum('powerW'), powerCapacityW: capacity || null, powerHeadroomW: capacity ? capacity - sum('powerW') : null, powerPct: pct(sum('powerW'), capacity),
    btu: sum('btu'), weightKg: Math.round(sum('weightKg') * 10) / 10, devicesWithoutDraw: sum('devicesWithoutDraw'),
  };
}

export function rackReportCsv(rows) {
  return [
    ['Rack', 'Room', 'Row', 'Units', 'Used U', 'Free U', 'Largest free block (U)', 'Used %', 'Devices', 'Power draw (W)', 'Power capacity (W)',
      'Power headroom (W)', 'Power used %', 'Devices with no draw recorded', 'Heat (BTU/h)', 'Weight (kg)', 'Weight limit (kg)', 'Weight headroom (kg)'],
    ...rows.map((r) => [r.rack, r.room, r.row, r.units, r.usedU, r.freeU, r.largestFreeU, r.usedPct, r.devices, r.powerW, r.powerCapacityW,
      r.powerHeadroomW, r.powerPct, r.devicesWithoutDraw, r.btu, r.weightKg, r.weightLimitKg, r.weightHeadroomKg]),
  ];
}

export function powerReportCsv(rows) {
  return [
    ['Power source', 'Kind', 'Rack', 'Feed', 'Fed from', 'Outlets', 'Outlets used', 'Load (W)', 'Capacity (W)', 'Headroom (W)', 'Used %', 'Connected with no draw recorded'],
    ...rows.map((r) => [r.name, r.kind, r.rack, r.feed, r.fedFrom, r.outlets, r.outletsUsed, r.loadW, r.capacityW, r.headroomW, r.pct, r.unknown]),
  ];
}
