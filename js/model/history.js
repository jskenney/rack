// Change history (DESIGN.md 5.14). While a layout is edited, the first value
// of everything touched since the last save is remembered ("pending"). At
// save time those are compared with the layout as it is now, and what really
// changed is written, in words, as one entry of `site.history`. An edit that
// was undone leaves nothing behind.

const LISTS = ['rooms', 'racks', 'templates', 'devices', 'cables', 'networks'];
const MAX_LINES = 100; // per entry; the rest is counted, not listed

export const emptyPending = () => ({ rooms: {}, racks: {}, templates: {}, devices: {}, cables: {} });

/** Note the first-seen value of every item that differs between two versions of a layout. */
export function trackChanges(pending, before, after) {
  for (const list of LISTS) {
    const seen = (pending[list] ??= {});
    const old = new Map((before[list] || []).map((x) => [x.id, x]));
    for (const item of after[list] || []) {
      const was = old.get(item.id);
      old.delete(item.id);
      if (item.id in seen) continue;
      if (!was) seen[item.id] = null; // new since the last save
      else if (JSON.stringify(was) !== JSON.stringify(item)) seen[item.id] = was;
    }
    for (const [id, was] of old) if (!(id in seen)) seen[id] = was; // removed
  }
  if (before.name !== after.name && !('name' in pending)) pending.name = before.name ?? '';
  return pending;
}

const quote = (v) => (v == null || v === '' ? 'nothing' : `“${String(v).slice(0, 60)}”`);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// Device fields written as "label old → new"; anything else is "x changed".
const PLAIN = {
  kind: 'kind', role: 'role', status: 'status', hostname: 'hostname', domain: 'domain', manufacturer: 'manufacturer',
  model: 'model', serial: 'serial', assetTag: 'asset tag', trackingNumber: 'tracking no.', owner: 'owner',
  weightKg: 'weight (kg)', purchased: 'purchase date', warrantyEnds: 'warranty end', powerW: 'power draw (W)', capacityW: 'capacity (W)', feed: 'feed',
};
const PLACE = ['rack', 'u', 'chassis', 'bay', 'mount'];
const WORDS = {
  ports: 'port details', portGroups: 'ports', cpus: 'CPUs', memory: 'memory', storage: 'storage', controllers: 'controllers', cards: 'add-in cards',
  psus: 'power supplies', firmware: 'firmware', software: 'software', custom: 'extra fields', tags: 'tags', notes: 'notes',
  alert: 'alert', motherboard: 'motherboard', bays: 'node bays', height: 'height', face: 'depth', links: 'links', template: 'template',
};

/**
 * What changed since the last save, in words.
 * @returns {{text: string, ids: string[]}[]}
 */
export function describeChanges(site, pending) {
  const lines = [];
  const add = (text, ...ids) => lines.push({ text, ids: ids.filter(Boolean) });
  const now = (list) => new Map((site[list] || []).map((x) => [x.id, x]));
  const racks = now('racks');
  const devices = now('devices');
  const oldRack = (id) => racks.get(id) ?? pending.racks?.[id];
  const oldDevice = (id) => devices.get(id) ?? pending.devices?.[id];
  const place = (d) => {
    if (d.chassis) return `${oldDevice(d.chassis)?.name ?? 'a chassis'} bay ${d.bay ?? '?'}`;
    if (d.rack) return `rack ${oldRack(d.rack)?.name ?? '?'}${d.u ? ` U${d.u}` : d.mount ? ` zero-U ${d.mount}` : ''}`;
    return 'unracked';
  };
  const each = (list, fn) => {
    const current = now(list);
    for (const [id, was] of Object.entries(pending[list] || {})) fn(was, current.get(id) ?? null, id);
  };

  if ('name' in pending && pending.name !== (site.name ?? '')) add(`Layout renamed from ${quote(pending.name)} to ${quote(site.name)}`);

  each('rooms', (was, is) => {
    if (!was && is) add(`Room ${quote(is.name)} added`);
    else if (was && !is) add(`Room ${quote(was.name)} removed`);
    else if (was && is && !same(was, is)) add(was.name !== is.name ? `Room ${quote(was.name)} renamed ${quote(is.name)}` : `Room ${quote(is.name)} changed`);
  });
  each('racks', (was, is, id) => {
    if (!was && is) return add(`Rack ${is.name} added`, id);
    if (was && !is) return add(`Rack ${was.name} removed`, id);
    if (!was || same(was, is)) return;
    const parts = [];
    if (was.name !== is.name) parts.push(`renamed from ${quote(was.name)}`);
    if (was.height !== is.height) parts.push(`height ${was.height ?? 'default'} → ${is.height ?? 'default'}`);
    if (was.row !== is.row || was.col !== is.col || was.order !== is.order) parts.push('moved on the floor');
    if (was.facing !== is.facing) parts.push('facing changed');
    if (was.maxWeightKg !== is.maxWeightKg) parts.push(`weight limit ${was.maxWeightKg ?? 'none'} → ${is.maxWeightKg ?? 'none'} kg`);
    add(`Rack ${is.name}: ${parts.join('; ') || 'details changed'}`, id);
  });
  each('devices', (was, is, id) => {
    if (!was && is) return add(`${is.name} added (${place(is)})`, id);
    if (was && !is) return add(`${was.name} removed (was ${place(was)})`, id);
    if (!was || same(was, is)) return;
    const parts = [];
    if (was.name !== is.name) parts.push(`renamed from ${quote(was.name)}`);
    if (PLACE.some((k) => was[k] !== is[k])) parts.push(`moved from ${place(was)} to ${place(is)}`);
    const other = new Set();
    for (const k of new Set([...Object.keys(was), ...Object.keys(is)])) {
      if (k === 'id' || k === 'name' || PLACE.includes(k) || same(was[k], is[k])) continue;
      if (PLAIN[k]) parts.push(`${PLAIN[k]} ${quote(was[k])} → ${quote(is[k])}`);
      else other.add(WORDS[k] ?? k);
    }
    if (other.size) parts.push(`${[...other].join(', ')} changed`);
    add(`${is.name}: ${parts.join('; ')}`, id);
  });
  const endName = (end) => {
    const d = oldDevice(end?.device);
    return d ? d.name : 'a removed device';
  };
  const cableName = (c) => `${c.power ? 'Power cable' : 'Cable'} ${c.label ? `${quote(c.label)} ` : ''}${endName(c.a)} ↔ ${endName(c.b)}`;
  each('cables', (was, is, id) => {
    if (!was && is) return add(`${cableName(is)} added`, id, is.a?.device, is.b?.device);
    if (was && !is) return add(`${cableName(was)} removed`, id, was.a?.device, was.b?.device);
    if (!was || same(was, is)) return;
    const moved = !same(was.a, is.a) || !same(was.b, is.b);
    add(`${cableName(is)}: ${moved ? `moved (was ${endName(was.a)} ↔ ${endName(was.b)})` : 'details changed'}`,
      id, is.a?.device, is.b?.device, was.a?.device, was.b?.device);
  });
  each('templates', (was, is) => {
    if (!was && is) add(`Template ${quote(is.name)} added`);
    else if (was && !is) add(`Template ${quote(was.name)} removed`);
    else if (was && is && !same(was, is)) add(`Template ${quote(is.name)} changed`);
  });
  each('networks', (was, is) => {
    const label = (n) => quote(n.name || n.cidr);
    if (!was && is) add(`Network ${label(is)} added`);
    else if (was && !is) add(`Network ${label(was)} removed`);
    else if (was && is && !same(was, is)) add(`Network ${label(is)} changed`);
  });
  return lines;
}

/**
 * The history list to save: the current one plus an entry for what changed.
 * Returns the list unchanged when nothing did. Oldest entries drop off past `limit`.
 */
export function withHistoryEntry(site, pending, { at, by, revision, limit = 200 } = {}) {
  const history = Array.isArray(site.history) ? site.history : [];
  if (!(limit > 0)) return history;
  const changes = describeChanges(site, pending || emptyPending());
  if (!changes.length) return history;
  const entry = { at, revision, changes: changes.slice(0, MAX_LINES) };
  if (by) entry.by = String(by).slice(0, 80);
  if (changes.length > MAX_LINES) entry.more = changes.length - MAX_LINES;
  return [...history, entry].slice(-limit);
}

/** Saved history lines that mention this device, rack or cable, newest first. */
export function historyFor(site, id) {
  const out = [];
  for (const entry of [...(Array.isArray(site.history) ? site.history : [])].reverse()) {
    for (const change of entry?.changes || []) {
      if (change?.ids?.includes(id)) out.push({ at: entry.at, by: entry.by, text: change.text });
    }
  }
  return out;
}
