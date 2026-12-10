// Power (DESIGN.md 4.11). Power uses the same building blocks as networking:
// a port group with role "power" is a set of inlets or outlets, and a cable
// with `power: true` is a power cable. The network and power layers are two
// views of the same layout, each showing only its own ports and cables.

import { carrierOf } from './chassis.js';

export const isPowerGroup = (group) => group?.role === 'power';
export const isPowerCable = (cable) => cable?.power === true;
/** Devices that supply power: their outlets are defined up front, like a switch's ports. */
export const isPowerSource = (device) => device?.kind === 'pdu' || device?.kind === 'ups';

/**
 * The layout as one layer sees it: only that layer's cables, and devices with
 * only that layer's port groups. Ids are unchanged, so an end found in a
 * layer can be used on the real layout. Arrangements saved for the power
 * explorer are kept apart from the network explorer's.
 * @param {'network'|'power'} layer
 */
export function layerOf(site, layer) {
  const power = layer === 'power';
  const keep = (group) => isPowerGroup(group) === power;
  return {
    ...site,
    cables: site.cables.filter((c) => isPowerCable(c) === power),
    devices: site.devices.map((d) =>
      d.portGroups?.length && !d.portGroups.every(keep) ? { ...d, portGroups: d.portGroups.filter(keep) } : d
    ),
    views: { ...site.views, explorer: (power ? site.views?.power : site.views?.explorer) || {} },
  };
}

const watts = (device) => (Number.isFinite(device?.powerW) && device.powerW > 0 ? device.powerW : 0);

/**
 * Who shares a power cable with whom: device id -> the devices at the far
 * ends of its power cables, one entry per cable. Built once and passed
 * around, so checking a whole layout stays quick.
 *
 * `up` lists, for each power source, the sources that feed it (a PDU plugged
 * into a UPS). When a cable joins two sources, a UPS feeds a PDU; between two
 * of the same kind, the one the cable was drawn to (end b) feeds the one it
 * was drawn from, the same way round as a server clicked before its PDU.
 */
export function powerIndex(site) {
  const byId = new Map(site.devices.map((d) => [d.id, d]));
  const links = new Map();
  const up = new Map();
  const add = (map, from, other) => {
    if (!map.has(from)) map.set(from, []);
    map.get(from).push(other);
  };
  for (const cable of site.cables) {
    if (!isPowerCable(cable) || cable.a.device === cable.b.device) continue;
    const a = byId.get(cable.a.device);
    const b = byId.get(cable.b.device);
    if (!a || !b) continue;
    add(links, a.id, b);
    add(links, b.id, a);
    if (isPowerSource(a) && isPowerSource(b)) {
      if (a.kind === 'ups' && b.kind !== 'ups') add(up, b.id, a);
      else add(up, a.id, b);
    }
  }
  links.up = up;
  return links;
}

/** The power sources a device (or a PDU) is plugged into, one entry per power cable. */
export const feedsOf = (site, device, index = powerIndex(site)) =>
  isPowerSource(device) ? index.up?.get(device.id) || [] : (index.get(device.id) || []).filter(isPowerSource);

/**
 * What a power source is carrying: the recorded draw of everything plugged
 * into it, including what the PDUs plugged into it carry in turn. A device
 * (or PDU) plugged into several sources is shared equally between its cables.
 * @returns {{watts: number, devices: object[], unknown: number}} `devices`
 *   are those plugged straight in; `unknown` counts the ones with no draw recorded
 */
export function loadOf(site, source, index = powerIndex(site), trail = new Set()) {
  let total = 0;
  let unknown = 0;
  const devices = [];
  const seen = new Set();
  if (trail.has(source.id)) return { watts: 0, devices, unknown }; // a loop of sources
  const below = new Set(trail).add(source.id);
  for (const other of index.get(source.id) || []) {
    if (seen.has(other.id)) continue;
    seen.add(other.id);
    const feeds = feedsOf(site, other, index);
    const mine = feeds.filter((f) => f.id === source.id).length;
    if (isPowerSource(other)) {
      if (!mine) continue; // it feeds this one, not the other way round
      devices.push(other);
      const carried = loadOf(site, other, index, below);
      unknown += carried.unknown;
      total += (carried.watts * mine) / feeds.length;
      continue;
    }
    devices.push(other);
    if (!watts(other)) unknown += 1;
    total += feeds.length ? (watts(other) * mine) / feeds.length : 0;
  }
  return { watts: Math.round(total), devices, unknown };
}

/** The recorded draw of everything in a rack, chassis nodes included. */
export function rackWatts(site, rackId) {
  let total = 0;
  for (const device of site.devices) {
    if (!isPowerSource(device) && carrierOf(site, device)?.rack === rackId) total += watts(device);
  }
  return total;
}

const kilos = (device) => (Number.isFinite(device?.weightKg) && device.weightKg > 0 ? device.weightKg : 0);

/** The recorded weight of everything in a rack (kg), chassis nodes and zero-U devices included. */
export function rackWeight(site, rackId) {
  let total = 0;
  for (const device of site.devices) if (carrierOf(site, device)?.rack === rackId) total += kilos(device);
  return Math.round(total * 10) / 10;
}

/** Heat given off, in BTU per hour, by a load in watts. */
export const btuPerHour = (w) => Math.round(w * 3.412);

/** "850 W" or "3.2 kW" */
export const formatWatts = (w) => (w >= 1000 ? `${(w / 1000).toFixed(w % 1000 ? 1 : 0)} kW` : `${w} W`);

/** Problems with power: overloaded sources, and both supplies on one feed. */
export function powerIssues(site) {
  const issues = [];
  const index = powerIndex(site);
  for (const device of index.size ? site.devices : []) {
    if (isPowerSource(device)) {
      const load = loadOf(site, device, index).watts;
      if (Number.isFinite(device.capacityW) && device.capacityW > 0 && load > device.capacityW) {
        issues.push({ message: `${device.name} carries ${formatWatts(load)}, more than its capacity of ${formatWatts(device.capacityW)}.`, device: device.id });
      }
      continue;
    }
    const feeds = feedsOf(site, device, index);
    const named = feeds.map((f) => f.feed).filter(Boolean);
    if (feeds.length > 1 && named.length === feeds.length && new Set(named).size === 1) {
      issues.push({ message: `${device.name} has all ${feeds.length} of its power cables on feed ${named[0]}.`, device: device.id });
    }
  }
  for (const rack of site.racks) {
    if (!(Number.isFinite(rack.maxWeightKg) && rack.maxWeightKg > 0)) continue;
    const weight = rackWeight(site, rack.id);
    if (weight > rack.maxWeightKg) issues.push({ message: `Rack ${rack.name} holds ${weight} kg, more than its limit of ${rack.maxWeightKg} kg.`, rack: rack.id });
  }
  return issues;
}
