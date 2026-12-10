// Networking beyond cables (DESIGN.md 5.18): addresses grouped by network,
// VLAN membership, bonded ports, and the cabled path between two devices.
// Everything here is read from what ports record (ip, vlan, lag) plus an
// optional list of named networks, `site.networks: [{id, name, cidr, vlan, notes}]`.

import { isPassThrough, portOf } from './cables.js';
import { expandPorts } from './ports.js';

/** "10.0.0.5/24" -> {n, prefix, text}; null for anything that is not IPv4. */
export function parseIp(text) {
  const m = /^\s*(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?\s*$/.exec(String(text ?? ''));
  if (!m) return null;
  const parts = m.slice(1, 5).map(Number);
  const prefix = m[5] == null ? null : Number(m[5]);
  if (parts.some((p) => p > 255) || (prefix != null && prefix > 32)) return null;
  return { n: ((parts[0] * 256 + parts[1]) * 256 + parts[2]) * 256 + parts[3], prefix, text: parts.join('.') };
}

export const ipText = (n) => [n / 16777216, n / 65536, n / 256, n].map((x) => Math.floor(x) % 256).join('.');

/** A network written as "10.0.0.0/24": its first address, size and prefix. */
export function parseCidr(text) {
  const ip = parseIp(text);
  if (!ip || ip.prefix == null) return null;
  const size = 2 ** (32 - ip.prefix);
  return { base: Math.floor(ip.n / size) * size, size, prefix: ip.prefix };
}

const inside = (cidr, n) => n >= cidr.base && n < cidr.base + cidr.size;

/** "10", "10,20", "10-12 trunk" -> the VLAN numbers named. */
export function vlanSet(text) {
  const out = new Set();
  for (const m of String(text ?? '').matchAll(/(\d+)(?:\s*-\s*(\d+))?/g)) {
    const from = Number(m[1]);
    const to = m[2] == null ? from : Number(m[2]);
    if (from < 1 || to > 4094 || to < from || to - from > 4094) continue;
    for (let v = from; v <= to; v++) out.add(v);
  }
  return out;
}

/** Every port that records an address, a VLAN or a bond, as flat rows. */
export function portRows(site) {
  const rows = [];
  for (const device of site.devices) {
    if (!device.ports) continue;
    for (const port of expandPorts(device)) {
      if (!port.ip && !port.vlan && !port.lag && !port.mac) continue;
      rows.push({
        device: device.id, deviceName: device.name, hostname: device.hostname || '', port: port.id, portName: port.name,
        role: port.role, ip: port.ip || '', mac: port.mac || '', vlan: port.vlan || '', lag: port.lag || '',
      });
    }
  }
  return rows;
}

/**
 * Addresses grouped by network: first the named networks, then a group for
 * each subnet implied by an address written with a prefix, then the rest.
 * Named networks up to 4096 addresses also report how many are free and the
 * next free one (the network and broadcast addresses are not offered).
 */
export function addressGroups(site, rows = portRows(site)) {
  const withIp = rows.filter((r) => r.ip).map((r) => ({ ...r, parsed: parseIp(r.ip) }));
  const groups = [];
  const taken = new Set();
  const byNumber = (a, b) => (a.parsed?.n ?? Infinity) - (b.parsed?.n ?? Infinity) || a.ip.localeCompare(b.ip);
  for (const network of Array.isArray(site.networks) ? site.networks : []) {
    const cidr = parseCidr(network.cidr);
    const members = cidr ? withIp.filter((r) => r.parsed && inside(cidr, r.parsed.n)) : [];
    members.forEach((r) => taken.add(r));
    const group = { network, name: network.name || network.cidr || 'Network', cidr: network.cidr || '', vlan: network.vlan ?? '', rows: members.sort(byNumber) };
    if (cidr && cidr.size <= 4096) {
      const used = new Set(members.map((r) => r.parsed.n));
      const hosts = cidr.prefix >= 31 ? cidr.size : cidr.size - 2;
      const first = cidr.prefix >= 31 ? cidr.base : cidr.base + 1;
      group.size = hosts;
      group.used = [...used].filter((n) => n >= first && n < first + hosts).length;
      for (let n = first; n < first + hosts; n++) if (!used.has(n)) { group.nextFree = ipText(n); break; }
    }
    groups.push(group);
  }
  const implied = new Map();
  const rest = [];
  for (const row of withIp) {
    if (taken.has(row)) continue;
    const cidr = row.parsed?.prefix != null ? parseCidr(row.ip) : null;
    if (!cidr) { rest.push(row); continue; }
    const key = `${ipText(cidr.base)}/${cidr.prefix}`;
    if (!implied.has(key)) implied.set(key, { name: key, cidr: key, vlan: '', rows: [], implied: true, base: cidr.base });
    implied.get(key).rows.push(row);
  }
  groups.push(...[...implied.values()].sort((a, b) => a.base - b.base).map((g) => ({ ...g, rows: g.rows.sort(byNumber) })));
  if (rest.length) groups.push({ name: 'No network recorded', cidr: '', vlan: '', rows: rest.sort(byNumber), other: true });
  return groups;
}

/** VLANs in use: number -> its name (from a named network) and the ports on it. */
export function vlanGroups(site, rows = portRows(site)) {
  const groups = new Map();
  const get = (v) => {
    if (!groups.has(v)) groups.set(v, { vlan: v, names: [], ports: [] });
    return groups.get(v);
  };
  for (const network of Array.isArray(site.networks) ? site.networks : []) {
    for (const v of vlanSet(network.vlan)) get(v).names.push(network.name || network.cidr);
  }
  for (const row of rows) for (const v of vlanSet(row.vlan)) get(v).ports.push(row);
  return [...groups.values()].sort((a, b) => a.vlan - b.vlan);
}

/** Bonded ports of a device: each named group, its ports and where their cables go. */
export function lagsOf(site, device) {
  const groups = new Map();
  for (const port of expandPorts(device)) {
    if (!port.lag) continue;
    if (!groups.has(port.lag)) groups.set(port.lag, { name: port.lag, ports: [], peers: new Set(), speeds: new Set() });
    const group = groups.get(port.lag);
    group.ports.push(port);
    if (port.speed) group.speeds.add(port.speed);
    for (const cable of site.cables) {
      for (const [mine, far] of [[cable.a, cable.b], [cable.b, cable.a]]) {
        if (mine.device === device.id && mine.port === port.id) {
          const other = site.devices.find((d) => d.id === far.device);
          if (other) group.peers.add(other.name);
        }
      }
    }
  }
  return [...groups.values()].map((g) => ({ ...g, peers: [...g.peers], speeds: [...g.speeds] }));
}

/** Problems worth a look: VLANs that differ across a cable, and bonds of mixed speeds or a single port. */
export function networkIssues(site) {
  const issues = [];
  for (const cable of site.cables) {
    if (cable.power) continue;
    const a = portOf(site, cable.a);
    const b = portOf(site, cable.b);
    const va = vlanSet(a?.vlan);
    const vb = vlanSet(b?.vlan);
    if (va.size && vb.size && ![...va].some((v) => vb.has(v))) {
      const name = (end) => site.devices.find((d) => d.id === end.device)?.name ?? '?';
      issues.push({ message: `${name(cable.a)} · ${a.name} is on VLAN ${a.vlan} but its cable goes to ${name(cable.b)} · ${b.name} on VLAN ${b.vlan}.`, cable: cable.id });
    }
  }
  for (const device of site.devices) {
    if (!device.ports) continue;
    for (const lag of lagsOf(site, device)) {
      if (lag.speeds.length > 1) issues.push({ message: `${device.name}: bond ${lag.name} mixes port speeds (${lag.speeds.join(', ')}).`, device: device.id });
      if (lag.ports.length === 1) issues.push({ message: `${device.name}: bond ${lag.name} has only one port.`, device: device.id, notice: true });
    }
  }
  return issues;
}

const sideOf = (end) => (end.side === 'rear' ? 'rear' : 'front');

/**
 * The shortest cabled route between two devices, as the cables to follow in
 * order. A patch panel is passed straight through: in at a port on one side,
 * out at the same port on the other. Power cables are not followed.
 * @returns {{cable: object, from: object, to: object}[] | null} null when there is no route
 */
export function findPath(site, fromId, toId) {
  if (fromId === toId) return [];
  const devices = new Map(site.devices.map((d) => [d.id, d]));
  if (!devices.has(fromId) || !devices.has(toId)) return null;
  const at = new Map(); // device id -> [{cable, mine, far}]
  for (const cable of site.cables) {
    if (cable.power) continue;
    for (const [mine, far] of [[cable.a, cable.b], [cable.b, cable.a]]) {
      if (!at.has(mine.device)) at.set(mine.device, []);
      at.get(mine.device).push({ cable, mine, far });
    }
  }
  // A place in the search: a whole device, or one side of one port of a patch panel.
  const keyOf = (end) => {
    const device = devices.get(end.device);
    return isPassThrough(device) && end.device !== toId && end.device !== fromId ? `${end.device}|${end.port ?? ''}|${sideOf(end)}` : end.device;
  };
  const exits = (place) => {
    const links = at.get(place.device) || [];
    if (!place.panel) return links;
    // Through a panel: only the cable on the other side of the port we came in on.
    return place.port ? links.filter((l) => l.mine.port === place.port && sideOf(l.mine) !== place.side) : [];
  };
  const seen = new Map([[fromId, null]]);
  let queue = [{ key: fromId, device: fromId, panel: false }];
  while (queue.length) {
    const next = [];
    for (const place of queue) {
      for (const link of exits(place)) {
        const key = keyOf(link.far);
        if (seen.has(key)) continue;
        seen.set(key, { prev: place.key, step: { cable: link.cable, from: link.mine, to: link.far } });
        if (link.far.device === toId) {
          const steps = [];
          for (let k = key; seen.get(k); k = seen.get(k).prev) steps.unshift(seen.get(k).step);
          return steps;
        }
        next.push({ key, device: link.far.device, panel: key !== link.far.device, port: link.far.port, side: sideOf(link.far) });
      }
    }
    queue = next;
  }
  return null;
}
