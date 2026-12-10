// Port groups (DESIGN.md 4.5). A port is addressed as "<group id>:<index>".

/**
 * Expand a device's port groups into individual ports, applying the sparse
 * per-port overrides in device.ports.
 */
export function expandPorts(device) {
  const out = [];
  const overrides = device.ports || {};
  for (const group of device.portGroups || []) {
    const count = Number.isInteger(group.count) && group.count > 0 ? group.count : 0;
    const start = Number.isInteger(group.start) ? group.start : 1;
    const prefix = typeof group.prefix === 'string' ? group.prefix : '';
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
      return `${g.count} × ${parts}${role}`;
    })
    .join(', ');
}
