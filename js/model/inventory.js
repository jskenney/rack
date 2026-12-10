// The device inventory as rows for CSV export (DESIGN.md 5.10).

import { deviceHeight, isRacked } from './placement.js';
import { describePortGroups, expandPorts } from './ports.js';
import { hardwareSummary } from './summary.js';

export function inventoryRows(site, config) {
  const racks = new Map(site.racks.map((r) => [r.id, r]));
  const label = (list, id) => list.find((x) => x.id === id)?.label ?? id ?? '';
  const header = [
    'Name', 'Kind', 'Role', 'Status', 'Alert', 'Rack', 'U', 'Height (U)', 'Hostname', 'Domain', 'Manufacturer',
    'Model', 'Serial', 'Asset tag', 'Tracking no.', 'Owner', 'Purchased', 'Warranty ends', 'Tags', 'Hardware',
    'Ports', 'IP addresses', 'Notes',
  ];
  const rows = [...site.devices]
    .sort((a, b) =>
      Number(!isRacked(a)) - Number(!isRacked(b)) ||
      String(racks.get(a.rack)?.name ?? '').localeCompare(String(racks.get(b.rack)?.name ?? ''), undefined, { numeric: true }) ||
      (b.u ?? 0) - (a.u ?? 0) || String(a.name).localeCompare(String(b.name)))
    .map((d) => [
      d.name, label(config.kinds, d.kind), d.role, label(config.statuses, d.status), d.alert?.text,
      isRacked(d) ? racks.get(d.rack)?.name : '', isRacked(d) ? d.u : '', deviceHeight(d), d.hostname, d.domain,
      d.manufacturer, d.model, d.serial, d.assetTag, d.trackingNumber, d.owner, d.purchased, d.warrantyEnds,
      (d.tags || []).join(' '), hardwareSummary(d), describePortGroups(d),
      expandPorts(d).filter((p) => p.ip).map((p) => `${p.name}: ${p.ip}`).join('; '), d.notes,
    ]);
  return [header, ...rows];
}
