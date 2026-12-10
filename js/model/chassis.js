// Multi-node chassis (DESIGN.md 4.9). A chassis is a racked device with
// `bays: {rows, cols}`. Each node is a device in its own right, with its own
// hardware, ports and cables, that records `chassis` (the chassis id) and
// `bay` (1-based, counted along the rows) instead of a rack position.

import { addDevice } from './edit.js';
import { deviceHeight, isRacked, isZeroU } from './placement.js';

const whole = (n) => (Number.isInteger(n) && n > 0 ? n : 0);

export const bayRows = (device) => whole(device?.bays?.rows);
export const bayCols = (device) => whole(device?.bays?.cols);
export const bayCount = (device) => bayRows(device) * bayCols(device);
export const isChassis = (device) => bayCount(device) > 0;

/** The chassis a node sits in, or null. */
export function hostOf(site, device) {
  if (!device || typeof device.chassis !== 'string') return null;
  const host = site.devices.find((d) => d.id === device.chassis);
  return host && host !== device ? host : null;
}

/** The racked device that carries this one: itself, or its chassis. Null if neither is racked. */
export function carrierOf(site, device) {
  if (!device) return null;
  if (isRacked(device) || isZeroU(device)) return device;
  const host = hostOf(site, device);
  return host && isRacked(host) ? host : null;
}

/** A device that is neither in a rack nor in a chassis. */
export const isLoose = (site, device) => !isRacked(device) && !isZeroU(device) && !hostOf(site, device);

export function nodesOf(site, chassisId) {
  return site.devices.filter((d) => d.chassis === chassisId && d.id !== chassisId).sort((a, b) => (a.bay ?? 0) - (b.bay ?? 0));
}

/** "Rack 107 · U5–7 · bay 3", "In chassis-1 · bay 3" or "Unracked". */
export function locationText(site, device) {
  const host = hostOf(site, device);
  const carrier = carrierOf(site, device);
  const bay = host ? ` · bay ${device.bay ?? '?'}` : '';
  if (!carrier) return host ? `${host.name}${bay} (unracked)` : 'Unracked';
  const rack = site.racks.find((r) => r.id === carrier.rack);
  if (!rack) return 'Unracked';
  if (isZeroU(carrier)) return `Rack ${rack.name} · zero-U, ${carrier.mount} side`;
  const top = carrier.u + deviceHeight(carrier) - 1;
  return `Rack ${rack.name} · U${carrier.u}${top > carrier.u ? `–${top}` : ''}${bay}`;
}

/** Bays of a chassis that hold no node. */
export function freeBays(site, chassis, ignoreId) {
  const used = new Set(nodesOf(site, chassis.id).filter((n) => n.id !== ignoreId).map((n) => n.bay));
  return Array.from({ length: bayCount(chassis) }, (_, i) => i + 1).filter((bay) => !used.has(bay));
}

/**
 * Put a device into a bay of a chassis. It leaves any rack it was in.
 * @returns {string|null} why not, or null on success
 */
export function setBay(site, deviceId, chassisId, bay) {
  const device = site.devices.find((d) => d.id === deviceId);
  const chassis = site.devices.find((d) => d.id === chassisId);
  if (!device || !chassis || !isChassis(chassis)) return 'That chassis no longer exists.';
  if (device === chassis || isChassis(device)) return 'A chassis cannot go inside a chassis.';
  if (!freeBays(site, chassis, device.id).includes(bay)) return `Bay ${bay} of ${chassis.name} is not free.`;
  delete device.rack;
  delete device.u;
  delete device.mount;
  device.chassis = chassis.id;
  device.bay = bay;
  return null;
}

/** Take a node out of its chassis; it becomes an unracked device. */
export function removeFromChassis(site, deviceId) {
  const device = site.devices.find((d) => d.id === deviceId);
  if (!device) return;
  delete device.chassis;
  delete device.bay;
}

/** Add a new node to the first free bay (or the one given). */
export function addNode(site, chassisId, bay, proto = {}) {
  const chassis = site.devices.find((d) => d.id === chassisId);
  if (!chassis) return null;
  const free = freeBays(site, chassis);
  const target = bay ?? free[0];
  if (!free.includes(target)) return null;
  const taken = new Set(site.devices.map((d) => d.name));
  let name = `${chassis.name}-${target}`;
  for (let n = 2; taken.has(name); n++) name = `${chassis.name}-${target} (${n})`;
  const node = addDevice(site, { kind: 'server', ...proto, name: proto.name || name });
  node.chassis = chassis.id;
  node.bay = target;
  return node;
}

/**
 * Change how many bays a chassis has. Refused if a node sits in a bay that
 * would no longer exist. Setting either to 0 makes it an ordinary device.
 * @returns {string|null} why not, or null on success
 */
export function setBays(site, chassisId, rows, cols) {
  const chassis = site.devices.find((d) => d.id === chassisId);
  if (!chassis) return 'That device no longer exists.';
  const count = whole(rows) * whole(cols);
  const stranded = nodesOf(site, chassisId).filter((n) => !(n.bay >= 1 && n.bay <= count));
  if (stranded.length) return `${stranded.map((n) => n.name).join(', ')} would have no bay; move or remove ${stranded.length === 1 ? 'it' : 'them'} first.`;
  if (count) chassis.bays = { rows, cols };
  else delete chassis.bays;
  return null;
}
