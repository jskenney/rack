// Links out from a device (DESIGN.md 5.15): to its IPMI page, monitoring, a
// ticket. Site-wide links come from config.json as address patterns; a device
// can also carry its own. Only web and ssh addresses are ever offered.

import { expandPorts } from './ports.js';

const SAFE = new Set(['http:', 'https:', 'ssh:']);

/** The address if it is one a link may open, else null. */
export function safeUrl(url) {
  try {
    const parsed = new URL(String(url).trim());
    return SAFE.has(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

const bare = (ip) => String(ip).trim().split('/')[0]; // "10.0.0.5/24" -> "10.0.0.5"

/** Values a link pattern can use, for one device. Missing ones are absent. */
export function linkValues(device) {
  const ports = expandPorts(device).filter((p) => p.ip);
  const ipmi = ports.find((p) => p.role === 'ipmi') ?? ports.find((p) => p.role === 'mgmt');
  const values = {
    name: device.name, hostname: device.hostname, serial: device.serial, assetTag: device.assetTag,
    fqdn: device.hostname && device.domain ? `${device.hostname}.${device.domain}` : device.hostname,
    ip: ports[0] && bare(ports[0].ip), ipmi: ipmi && bare(ipmi.ip),
  };
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v != null && v !== ''));
}

/** Fill a pattern such as "https://{ipmi}/". Null when the device lacks a value it uses. */
export function fillPattern(pattern, values) {
  let missing = false;
  const url = String(pattern).replace(/\{(\w+)\}/g, (_, key) => {
    if (!(key in values)) missing = true;
    return encodeURIComponent(values[key] ?? '');
  });
  return missing ? null : safeUrl(url);
}

/** Every link to show for a device: the site's patterns it satisfies, then its own. */
export function deviceLinks(device, config) {
  const values = linkValues(device);
  const out = [];
  for (const link of Array.isArray(config.links) ? config.links : []) {
    if (!link || typeof link.url !== 'string') continue;
    const url = fillPattern(link.url, values);
    if (url) out.push({ label: String(link.label || url), url });
  }
  for (const link of Array.isArray(device.links) ? device.links : []) {
    const url = link && safeUrl(link.url);
    if (url) out.push({ label: String(link.label || url), url });
  }
  return out;
}
