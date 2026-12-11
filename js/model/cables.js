// Cables (DESIGN.md 4.6, 4.7). An end is {device, port?, side?}; `port` is
// optional so a cable can be recorded before any ports are defined, and
// `side` ("front" or "rear") applies only to pass-through patch-panel ports.

import { newId } from './ids.js';
import { addPort, expandPorts, isCage } from './ports.js';

const find = (list, id) => list.find((item) => item.id === id);

/** Patch-panel ports pass through: one cable on the front, one on the rear. */
export const isPassThrough = (device) => device?.kind === 'patch-panel';

const sideOf = (end) => (end.side === 'rear' ? 'rear' : 'front');

/** Whether two ends occupy the same physical socket. Ends without a port never do. */
export function sameSocket(site, x, y) {
  if (!x.port || !y.port || x.device !== y.device || x.port !== y.port) return false;
  return !isPassThrough(find(site.devices, x.device)) || sideOf(x) === sideOf(y);
}

/**
 * Breakout cables (DESIGN.md 4.10). One plug (the trunk) fans out into
 * several legs, e.g. 100G QSFP28 to 4 x 25G SFP28. Each leg is an ordinary
 * cable record carrying `breakout: {id, lane, of}`; every leg's `a` end is
 * the shared trunk socket, and its `b` end is where that leg goes.
 */
export const breakoutLegs = (site, cable) =>
  cable?.breakout
    ? site.cables.filter((c) => c.breakout?.id === cable.breakout.id).sort((x, y) => (x.breakout.lane || 0) - (y.breakout.lane || 0))
    : [];

/**
 * The cable plugged into this socket, if any. `ignore` is a cable (or its
 * id) that does not count; nor do the other legs of its breakout where they
 * share its trunk socket.
 */
export function cableAt(site, end, ignore) {
  if (!end.port) return null;
  const skip = typeof ignore === 'string' ? find(site.cables, ignore) || { id: ignore } : ignore;
  return (
    site.cables.find((c) => {
      if (skip && c.id === skip.id) return false;
      const onTrunk = sameSocket(site, c.a, end);
      if (!onTrunk && !sameSocket(site, c.b, end)) return false;
      return !(onTrunk && skip?.breakout && c.breakout?.id === skip.breakout.id);
    }) || null
  );
}

/** Every cable plugged into this socket: more than one only for a breakout trunk. */
export function cablesAt(site, end) {
  if (!end.port) return [];
  return site.cables.filter((c) => sameSocket(site, c.a, end) || sameSocket(site, c.b, end));
}

export function portOf(site, end) {
  const device = find(site.devices, end.device);
  return (device && end.port && expandPorts(device).find((p) => p.id === end.port)) || null;
}

/** "web-01 · port 3" or "PP1 · port 12 (rear)". */
export function endLabel(site, end) {
  const device = find(site.devices, end.device);
  if (!device) return '(missing device)';
  const port = portOf(site, end);
  if (!port) return device.name;
  return `${device.name} · ${port.name}${isPassThrough(device) ? ` (${sideOf(end)})` : ''}`;
}

/** True when either connector is unknown or the two may be cabled together. */
export function connectorsCompatible(config, a, b) {
  if (!a || !b || a === b) return true;
  const group = config.connectorCompatibility.find((g) => g.includes(a));
  return Boolean(group && group.includes(b));
}

/** A warning if the two ends have connectors that do not normally mate, else null. */
export function mismatch(site, config, cable) {
  if (cable.breakout || cable.power) return null; // these differ at each end by design
  const a = portOf(site, cable.a);
  const b = portOf(site, cable.b);
  if (!a || !b || connectorsCompatible(config, a.connector, b.connector)) return null;
  return `${a.connector} is cabled to ${b.connector}`;
}

/**
 * The first free, empty cage on a device that could take a transceiver for a
 * cable of `kind` (a copper or fibre cable arriving at a switch that has only
 * SFP-style ports left): same speed first, then any. Null when the cable is
 * itself for a cage, or no empty cage is free.
 * @returns {{end: object, fit: string}|null} the socket, and the connector to fit in it
 */
export function pickEmptyCage(site, config, device, kind = {}, exclude = null) {
  if (!kind.connector || isCage(kind.connector) || kind.power) return null;
  const ports = new Map(expandPorts(device).map((p) => [p.id, p]));
  const free = socketChoices(site, device)
    .filter((c) => !c.taken && !(exclude && sameSocket(site, c.end, exclude)))
    .map((c) => ({ ...c, port: ports.get(c.end.port) }))
    .filter((c) => c.port && isCage(c.port.cage) && !c.port.xcvr && (c.port.role === 'data' || c.port.role === 'uplink') && c.end.side !== 'rear');
  const found = free.find((c) => !kind.speed || !c.port.speed || c.port.speed === kind.speed) ?? free[0];
  return found ? { end: found.end, fit: kind.connector } : null;
}

/**
 * When a mismatched cable would be put right by a transceiver, which one:
 * the end that is an empty cage, and the connector of the other end. Null
 * when neither end is an empty cage or the other end is a cage too.
 * @returns {{end: 'a'|'b', device: string, port: string, name: string, connector: string}|null}
 */
export function transceiverFix(site, config, cable) {
  if (!mismatch(site, config, cable)) return null;
  for (const [end, other] of [['a', 'b'], ['b', 'a']]) {
    const port = portOf(site, cable[end]);
    const far = portOf(site, cable[other]);
    if (port && far && isCage(port.connector) && !port.xcvr && far.connector && !isCage(far.connector)) {
      return { end, device: cable[end].device, port: port.id, name: endLabel(site, cable[end]), connector: far.connector };
    }
  }
  return null;
}

function cleanEnd(site, end) {
  const out = { device: end.device };
  if (end.port) out.port = end.port;
  if (end.port && isPassThrough(find(site.devices, end.device)) && end.side === 'rear') out.side = 'rear';
  return out;
}

/** Why this pair of ends cannot be cabled, or null if it can. */
export function cableProblem(site, a, b, ignore) {
  if (!find(site.devices, a.device) || !find(site.devices, b.device)) return 'Both ends need a device.';
  if (a.device === b.device && (!a.port || !b.port || sameSocket(site, a, b))) {
    return 'A cable needs two different ends.';
  }
  for (const end of [a, b]) {
    if (cableAt(site, end, ignore)) return `${endLabel(site, end)} already has a cable.`;
  }
  return null;
}

/** @returns {{cable: object} | {error: string}} */
export function addCable(site, a, b, props = {}) {
  const ends = [cleanEnd(site, a), cleanEnd(site, b)];
  const { breakout } = props;
  if (breakout) {
    if (!ends[0].port) return { error: 'A breakout cable needs a port for its trunk end.' };
    const legs = breakoutLegs(site, { breakout });
    if (legs.length >= breakout.of) return { error: `That breakout cable already has all ${breakout.of} of its legs.` };
    if (legs.length && !sameSocket(site, legs[0].a, ends[0])) return { error: 'Every leg of a breakout cable starts at the same port.' };
  }
  const error = cableProblem(site, ends[0], ends[1], breakout ? { breakout } : undefined);
  if (error) return { error };
  const cable = { id: newId('c'), a: ends[0], b: ends[1] };
  // A cable in a power inlet or outlet is a power cable.
  if (ends.some((end) => portOf(site, end)?.role === 'power')) cable.power = true;
  for (const [key, value] of Object.entries(props)) if (value != null && value !== '') cable[key] = value;
  site.cables.push(cable);
  return { cable };
}

/** Move one end of a cable. @returns {string|null} an error, or null on success */
export function setCableEnd(site, cableId, which, end) {
  const cable = find(site.cables, cableId);
  if (!cable) return 'That cable no longer exists.';
  const next = cleanEnd(site, end);
  // The trunk end of a breakout is one plug: moving it moves every leg.
  const moved = cable.breakout && which === 'a' ? breakoutLegs(site, cable) : [cable];
  if (moved.length > 1 && !next.port) return 'A breakout cable needs a port for its trunk end.';
  for (const leg of moved) {
    const error = cableProblem(site, next, which === 'a' ? leg.b : leg.a, leg);
    if (error) return error;
  }
  for (const leg of moved) leg[which] = { ...next };
  return null;
}

export function removeCable(site, cableId) {
  site.cables = site.cables.filter((c) => c.id !== cableId);
}

/** Remove every leg of the breakout a cable belongs to. */
export function removeBreakout(site, cable) {
  if (!cable?.breakout) return;
  site.cables = site.cables.filter((c) => c.breakout?.id !== cable.breakout.id);
}

/** The lowest lane number of a breakout that no leg uses yet. */
export function nextLane(site, breakout) {
  const used = new Set(breakoutLegs(site, { breakout }).map((c) => c.breakout.lane));
  for (let lane = 1; lane <= breakout.of; lane += 1) if (!used.has(lane)) return lane;
  return null;
}

/**
 * Sockets on a device that a cable could be plugged into, for pickers.
 * `keep` is a cable whose own sockets count as free (when editing it).
 * @returns {{end: object, label: string, taken: boolean, connector?: string}[]}
 */
export function socketChoices(site, device, keepId) {
  const sides = isPassThrough(device) ? ['front', 'rear'] : [null];
  return expandPorts(device).flatMap((port) =>
    sides.map((side) => {
      const end = cleanEnd(site, { device: device.id, port: port.id, side });
      const detail = [port.speed, port.connector, port.role !== 'data' && port.role.toUpperCase()].filter(Boolean).join(' ');
      return {
        end,
        connector: port.connector,
        speed: port.speed,
        role: port.role,
        taken: Boolean(cableAt(site, end, keepId)),
        label: `${port.name}${side ? ` ${side}` : ''}${detail ? ` — ${detail}` : ''}`,
      };
    })
  );
}

/** Encode an end as a <select> value and back. */
export const endKey = (end) => (end.port ? `${end.port}|${end.side === 'rear' ? 'rear' : ''}` : '');
export const endFromKey = (deviceId, key) => {
  if (!key) return { device: deviceId };
  const [port, side] = key.split('|');
  return side ? { device: deviceId, port, side } : { device: deviceId, port };
};

/**
 * Choose the socket a cable of `kind` ({speed?, connector?, label?}) would use
 * on a device: the first free port of the right connector and speed, then the
 * right connector at any speed, then any connector that mates with it. Only
 * an exact match will use a management port (IPMI, mgmt, console). A device
 * with no ports defined is cabled at device level.
 * @returns {{end: object} | {error: string}}
 */
export function pickSocket(site, config, device, kind = {}, exclude = null) {
  const all = socketChoices(site, device);
  if (!all.length) return { end: { device: device.id } };
  const free = all.filter((c) => !c.taken && !(exclude && sameSocket(site, c.end, exclude)));
  const speedOk = (c) => !kind.speed || !c.speed || c.speed === kind.speed;
  const data = (c) => c.role === 'data' || c.role === 'uplink';
  const mates = (c) => c.connector && connectorsCompatible(config, kind.connector, c.connector);
  const tiers = kind.connector
    ? [
        (c) => c.connector === kind.connector && speedOk(c),
        (c) => c.connector === kind.connector && data(c),
        (c) => mates(c) && speedOk(c) && data(c),
        (c) => mates(c) && data(c),
      ]
    : [speedOk];
  for (const tier of tiers) {
    const found = free.find(tier);
    if (found) return { end: found.end };
  }
  const what = kind.connector ? [kind.speed, kind.connector].filter(Boolean).join(' ') : '';
  return { error: `${device.name} has no free ${what ? `${what} ` : ''}port.` };
}

/**
 * Whether cabling to "the device" should add a port to it. Switches and
 * patch panels have a fixed set of ports that is defined up front; anything
 * else gains a port the first time each cable is plugged in.
 */
export const growsPorts = (device, power = false) =>
  Boolean(device) && (power ? device.kind !== 'pdu' && device.kind !== 'ups' : device.kind !== 'switch' && !isPassThrough(device));

/**
 * Turn a cable end without a port into a new port on its device, where the
 * device is one that gains ports (see growsPorts). The new port takes the
 * speed and connector of the cable being drawn, or of the port at the other
 * end. Changes `site`; returns the end to use.
 */
export function growEnd(site, end, other, kind = {}) {
  if (end.port) return end;
  const device = find(site.devices, end.device);
  if (!growsPorts(device, kind.power)) return end;
  if (kind.power) return { device: device.id, port: addPort(device, { role: 'power', connector: kind.connector }) };
  const like = kind.connector || kind.speed ? kind : (other && portOf(site, other)) || {};
  return { device: device.id, port: addPort(device, { speed: like.speed, connector: like.connector }) };
}

/**
 * Devices cabled directly to `deviceId`, in the order of its own ports
 * (device-level cables last). A patch panel counts as a device in its own
 * right; nothing is looked through.
 */
export function neighbours(site, deviceId) {
  const device = find(site.devices, deviceId);
  if (!device) return [];
  const order = new Map(expandPorts(device).map((p, i) => [p.id, i]));
  const rank = (end) => (end.port && order.has(end.port) ? order.get(end.port) : Infinity);
  const seen = new Map(); // other device id -> best (lowest) port position
  for (const cable of site.cables) {
    for (const [here, there] of [[cable.a, cable.b], [cable.b, cable.a]]) {
      if (here.device !== deviceId || there.device === deviceId) continue;
      seen.set(there.device, Math.min(seen.get(there.device) ?? Infinity, rank(here)));
    }
  }
  return [...seen.entries()]
    .sort((x, y) => x[1] - y[1])
    .map(([id]) => find(site.devices, id))
    .filter(Boolean);
}
