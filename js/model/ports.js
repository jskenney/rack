// Port groups (DESIGN.md 4.5). A port is addressed as "<group id>:<index>".

import { newId } from './ids.js';

/**
 * Expand a device's port groups into individual ports, applying the sparse
 * per-port overrides in device.ports.
 */
export function expandPorts(device) {
  const out = [];
  const overrides = device.ports || {};
  // Groups without a prefix are numbered straight through (1-8, then 9-10), so
  // default port names are unique on the device. A prefix starts again at 1.
  let next = 1;
  for (const group of device.portGroups || []) {
    const count = Number.isInteger(group.count) && group.count > 0 ? group.count : 0;
    const prefix = typeof group.prefix === 'string' ? group.prefix : '';
    const start = Number.isInteger(group.start) ? group.start : prefix ? 1 : next;
    if (!prefix) next = start + count;
    for (let i = 1; i <= count; i++) {
      const id = `${group.id}:${i}`;
      const extra = overrides[id] || {};
      out.push({
        id,
        group: group.id,
        index: i,
        speed: group.speed,
        connector: group.connector,
        role: group.role || 'data',
        face: group.face,
        ...extra,
        name: extra.name || `${prefix}${start + i - 1}`,
      });
    }
  }
  return out;
}

/** "8 × 25G SFP28, 2 × 100G QSFP28" */
export function describePortGroups(device) {
  return (device.portGroups || [])
    .map((g) => {
      const parts = [g.speed, g.connector].filter(Boolean).join(' ');
      const role = g.role && g.role !== 'data' ? ` (${g.role.toUpperCase()})` : '';
      return `${g.count} × ${parts || (g.count === 1 ? 'port' : 'ports')}${role}`;
    })
    .join(', ');
}

/**
 * Add one data port to a device and return its id. The port joins the last
 * group when that group is of the same kind, so ports added one cable at a
 * time still read as "3 × 10G RJ45" and not as three groups.
 */
export function addPort(device, { speed, connector } = {}) {
  device.portGroups ??= [];
  const last = device.portGroups.at(-1);
  const plain = (g) => (g.role || 'data') === 'data' && !g.prefix && g.start == null && !g.face;
  // With nothing known about the new port, it is assumed to be like the last one.
  const same = !last || (!speed && !connector) || ((last.speed || '') === (speed || '') && (last.connector || '') === (connector || ''));
  if (last && plain(last) && same) {
    last.count += 1;
    return `${last.id}:${last.count}`;
  }
  const group = { id: newId('g'), count: 1, ...(speed && { speed }), ...(connector && { connector }) };
  device.portGroups.push(group);
  return `${group.id}:1`;
}

export const PORT_ROLES = ['data', 'ipmi', 'mgmt', 'console', 'uplink'];

/**
 * Parse shorthand such as "10x10G RJ45, 2x100G QSFP28, 1 x 1Gb RJ45 (IPMI)".
 * @returns {{groups: {count: number, speed?: string, connector?: string, role?: string}[], errors: string[]}}
 */
export function parsePortShorthand(text, config) {
  const groups = [];
  const errors = [];
  for (const raw of text.split(/[,;\n]+/)) {
    const part = raw.trim();
    if (!part) continue;
    const match = part.match(/^(\d+)\s*[x×*]\s*(.*)$/i);
    if (!match || Number(match[1]) < 1) {
      errors.push(`"${part}" should start with a quantity, like "4x10G RJ45".`);
      continue;
    }
    const group = { count: Number(match[1]) };
    let unknown = null;
    for (const token of match[2].split(/[\s()]+/).filter(Boolean)) {
      const speed = token.match(/^(\d+(?:\.\d+)?)(m|g)(?:b|be|bps|bit)?$/i);
      const connector = config.connectors.find((c) => c.toLowerCase() === token.toLowerCase());
      const role = PORT_ROLES.find((r) => r === token.toLowerCase());
      if (speed && !group.speed) group.speed = `${speed[1]}${speed[2].toUpperCase()}`;
      else if (connector && !group.connector) group.connector = connector;
      else if (role && !group.role) group.role = role;
      else unknown ??= token;
    }
    if (unknown) errors.push(`"${part}": "${unknown}" is not a known speed, connector or role.`);
    else groups.push(group);
  }
  return { groups, errors };
}
