// The device inventory as rows for CSV export (DESIGN.md 5.10).

import { carrierOf, hostOf } from './chassis.js';
import { deviceHeight } from './placement.js';
import { describePortGroups, expandPorts } from './ports.js';
import { hardwareSummary } from './summary.js';

const SPECIAL = ['ipmi', 'mgmt', 'console', 'power'];
/** The device's main port: the first ordinary port that records an address (IP first, else MAC). */
const mainPort = (d) => {
  const ports = expandPorts(d).filter((p) => !SPECIAL.includes(p.role));
  return ports.find((p) => p.ip) ?? ports.find((p) => p.mac);
};
/** Its remote-management port: the IPMI port, else a management port. */
const ipmiPort = (d) => {
  const ports = expandPorts(d);
  return ports.find((p) => p.role === 'ipmi') ?? ports.find((p) => p.role === 'mgmt');
};

export function inventoryRows(site, config) {
  const racks = new Map(site.racks.map((r) => [r.id, r]));
  const label = (list, id) => list.find((x) => x.id === id)?.label ?? id ?? '';
  const at = (d) => carrierOf(site, d); // the racked device that carries it
  const header = [
    'Name', 'Kind', 'Role', 'Status', 'Alert', 'Rack', 'U', 'Height (U)', 'Chassis', 'Bay', 'Hostname', 'Domain', 'Manufacturer',
    'Model', 'Serial', 'Asset tag', 'Tracking no.', 'Owner', 'Purchased', 'Warranty ends', 'Tags', 'Hardware',
    'Ports', 'IP addresses', 'IP', 'MAC', 'IPMI IP', 'IPMI MAC', 'Notes',
  ];
  const rows = [...site.devices]
    .sort((a, b) =>
      Number(!at(a)) - Number(!at(b)) ||
      String(racks.get(at(a)?.rack)?.name ?? '').localeCompare(String(racks.get(at(b)?.rack)?.name ?? ''), undefined, { numeric: true }) ||
      (at(b)?.u ?? 0) - (at(a)?.u ?? 0) || Number(Boolean(a.chassis)) - Number(Boolean(b.chassis)) || (a.bay ?? 0) - (b.bay ?? 0) || String(a.name).localeCompare(String(b.name)))
    .map((d) => [
      d.name, label(config.kinds, d.kind), d.role, label(config.statuses, d.status), d.alert?.text,
      at(d) ? racks.get(at(d).rack)?.name : '', at(d) ? at(d).u : '', hostOf(site, d) ? '' : deviceHeight(d), hostOf(site, d)?.name, hostOf(site, d) ? d.bay : '', d.hostname, d.domain,
      d.manufacturer, d.model, d.serial, d.assetTag, d.trackingNumber, d.owner, d.purchased, d.warrantyEnds,
      (d.tags || []).join(' '), hardwareSummary(d), describePortGroups(d),
      expandPorts(d).filter((p) => p.ip).map((p) => `${p.name}: ${p.ip}`).join('; '),
      mainPort(d)?.ip, mainPort(d)?.mac, ipmiPort(d)?.ip, ipmiPort(d)?.mac, d.notes,
    ]);
  return [header, ...rows];
}
