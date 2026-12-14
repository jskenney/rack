// Reading `lshw -json` reports into devices (DESIGN.md 5.30). Each report is
// matched to a device by its file name (else the host name inside it), and
// fills in what the machine says about itself: make, model, serial, board,
// BIOS, CPUs, memory, drives, controllers, GPUs, power supplies and network
// ports with their MAC and IP addresses. What a report does not mention is
// never erased, and placement, cables and notes are never touched.

import { addPort, expandPorts } from './ports.js';

const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

// Text firmware vendors leave in fields they never filled in.
const PLACEHOLDER = /^(to be filled|default string|not specified|not available|not provided|system (serial|product|manufacturer|version)|base ?board|chassis serial|none$|n\/a$|unknown$|empty$|oem$|invalid$|0+$|x+$|\.+$|-+$|0?123456789)/i;
const real = (v) => { const t = clean(v); return t && !PLACEHOLDER.test(t) ? t : ''; };

/** Some lshw versions wrap the report in a one-element list. */
const rootOf = (data) => (Array.isArray(data) ? data.find((n) => n?.class === 'system') ?? data[0] : data);

export function looksLikeLshw(data) {
  const root = rootOf(data);
  return Boolean(root && typeof root === 'object' && root.class === 'system' && typeof root.id === 'string' && !Array.isArray(root.racks) && !Array.isArray(root.devices));
}

/** Visit every entry; `storage` is the nearest storage controller above it. */
function walk(node, fn, parent = null, storage = null, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 40) return;
  fn(node, parent, storage);
  const below = node.class === 'storage' ? node : storage;
  if (Array.isArray(node.children)) for (const child of node.children) walk(child, fn, node, below, depth + 1);
}

const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

/** Group equal items into one line with a count; a line of one keeps its serial. */
function grouped(items, key) {
  const out = new Map();
  for (const item of items) {
    const k = key(item);
    const have = out.get(k);
    if (have) { have.count += 1; delete have.serial; } else out.set(k, { ...item, count: 1 });
  }
  return [...out.values()].map((item) => Object.fromEntries(Object.entries(item).filter(([, v]) => v !== '' && v != null)));
}

/** Drive sizes as they are sold: 960GB, 1.92TB, 16TB (a "4TB" drive of 4096 GB is still 4TB). */
function driveSize(bytes) {
  if (bytes >= 1e12) {
    const tb = bytes / 1e12;
    return `${Math.abs(tb - Math.round(tb)) / tb <= 0.025 ? Math.round(tb) : Number(tb.toFixed(2))}TB`;
  }
  if (bytes >= 1e9) return `${Math.round(bytes / 1e9)}GB`;
  return `${Math.round(bytes / 1e6)}MB`;
}

const SSD = /ssd|solid state|\bMZ[0-9A-Z]{2}|MTFD|micron_|\bCT\d+[A-Z]|intel ss|KINGSTON S|\bSD[A-Z0-9]{4,}|THNS|\bKPM|\bPX0|\bXS\d+/i;
const HDD = /^(ST\d|WDC? ?WD|WUH|WUS|HGST|HUS|HUH|HUC|TOSHIBA (M|D|H)|MG0|MB0|AL1|HITACHI)/i;
function driveType(model, nvme) {
  if (nvme) return /\bM\.?2\b/i.test(model) ? 'nvme-m2' : /\bU\.?3\b/i.test(model) ? 'nvme-u3' : /\bU\.?2\b/i.test(model) ? 'nvme-u2' : ''; // only told when the model's name says so
  if (SSD.test(model)) return 'ssd';
  if (HDD.test(model)) return 'hdd';
  return '';
}

const SPEEDS = [[100e6, '100M'], [1e9, '1G'], [2.5e9, '2.5G'], [10e9, '10G'], [25e9, '25G'], [40e9, '40G'], [50e9, '50G'], [100e9, '100G'], [400e9, '400G']];
const FIBRE = { '1G': 'SFP', '10G': 'SFP+', '25G': 'SFP28', '40G': 'QSFP+', '100G': 'QSFP28', '400G': 'QSFP-DD' };

const caps = (node) => (node.capabilities && typeof node.capabilities === 'object' ? Object.keys(node.capabilities) : []);

function nicOf(node, config) {
  const bits = num(node.capacity) || num(node.size);
  let speed = SPEEDS.find(([b]) => b === bits)?.[1] ?? '';
  if (speed && !config.speeds.includes(speed)) speed = '';
  const medium = clean(node.configuration?.port).toLowerCase();
  const product = clean(node.product);
  const has = caps(node);
  // Copper says so in several places; anything else is a cage, named by the product or by its speed.
  const copper = /twisted/.test(medium) || has.includes('tp') || /base-?t\b/i.test(product);
  const cage = /fib(re|er)|direct attach/.test(medium) || has.includes('fibre') || /sfp/i.test(product);
  let connector = copper ? 'RJ45' : /qsfp/i.test(product) ? (speed === '40G' ? 'QSFP+' : 'QSFP28') : cage ? FIBRE[speed] ?? '' : '';
  if (connector && !config.connectors.includes(connector)) connector = '';
  const mac = clean(node.serial).toLowerCase();
  const bus = clean(node.businfo);
  return {
    name: clean(Array.isArray(node.logicalname) ? node.logicalname[0] : node.logicalname),
    mac: /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(mac) && !/^(00:){5}00$/.test(mac) ? mac : '',
    ip: clean(node.configuration?.ip),
    speed, connector, bus,
    card: bus.replace(/\.\d+$/, ''), // the ports of one card share everything but the last digit
    link: clean(node.configuration?.link) === 'yes',
  };
}

/** Ports of one card are alike: one that says nothing about itself takes after its neighbours. */
function fillFromCard(nics) {
  for (const nic of nics) {
    const others = nics.filter((n) => n.card === nic.card && n !== nic);
    if (!nic.connector) nic.connector = others.find((n) => n.connector)?.connector ?? '';
    if (!nic.speed) nic.speed = others.find((n) => n.speed)?.speed ?? '';
  }
  // A card with no copper and no named cage still has cages; its link speed says which kind.
  for (const nic of nics) if (!nic.connector && nic.speed) nic.connector = FIBRE[nic.speed] ?? '';
}

const INTEGRATED_GPU = /aspeed|matrox|\bbmc\b|hisilicon|virtio|vmware|cirrus|raphael|granite ridge|rembrandt|phoenix|cezanne|renoir|picasso|integrated|\b(u?hd|iris)\b.*graphics/i;

/** What one report says, in this program's terms. */
export function readLshw(data, config) {
  const root = rootOf(data);
  const facts = {
    // The product often ends in a SKU or an unfilled field in brackets.
    hostname: clean(root.id), manufacturer: real(root.vendor), model: real(clean(root.product).replace(/\s*\([^()]*\)$/, '')), serial: real(root.serial),
    board: null, bios: '', cpus: [], memory: [], storage: [], controllers: [], cards: [], psus: [], nics: [],
  };
  const cpus = []; const dimms = []; const drives = []; const psus = []; const raids = new Map();
  walk(root, (node, parent, storage) => {
    const id = clean(node.id); const text = clean(node.description); const bus = clean(node.businfo);
    if (node.class === 'bus' && id === 'core') {
      const board = { manufacturer: real(node.vendor), model: real(node.product), serial: real(node.serial) };
      if (board.model || board.serial) facts.board = board;
    } else if (node.class === 'memory' && id === 'firmware') {
      facts.bios = [real(node.version), real(node.date) && `(${clean(node.date)})`].filter(Boolean).join(' ');
    } else if (node.class === 'processor' && !node.disabled && real(node.product)) {
      const tidy = (text) => clean(text).replace(/\((R|TM)\)/gi, '').replace(/\s+/g, ' ').trim();
      // An ARM CPU's product is only its architecture, "ARMv8 (Q64-30)"; its name is in the version.
      const arm = clean(node.product).match(/^ARMv\d+\s*(?:\(([^()]+)\))?$/i);
      const model = arm && real(node.version) ? [tidy(node.version).replace(/\s+Processor$/i, ''), arm[1]].filter(Boolean).join(' ') : tidy(node.product);
      const rated = model.match(/@\s*([\d.]+)\s*GHz/i);
      // A CPU that reports one speed as both its current and its top speed runs at a fixed, rated speed.
      const fixed = num(node.size) && num(node.size) === num(node.capacity) ? Number((node.size / 1e9).toFixed(2)) : '';
      // Only the name gives the rated speed: `size` is what the CPU happened to be
      // running at when the report was made, and `capacity` its turbo limit.
      cpus.push({
        model: model.replace(/\s*@.*$/, '').replace(/\s+\d+-Core\b.*$/i, '').replace(/\s+(CPU|Processor)$/i, '').trim(),
        speedGHz: rated ? Number(rated[1]) : fixed,
        cores: num(node.configuration?.cores) || '',
      });
    } else if (node.class === 'memory' && /^bank/i.test(id) && num(node.size)) {
      // The description's speed is right; `clock` wraps round above 4.29 GHz.
      const mhz = Number(text.match(/(\d{3,5})\s*MHz/i)?.[1]) || (num(node.clock) ? Math.round(node.clock / 1e6) : '');
      // DDR5 modules are often described without their type; nothing older runs this fast.
      const type = text.match(/\b(DDR\d?|LPDDR\d?|SDRAM)\b/i)?.[1].toUpperCase() ?? (mhz >= 4400 ? 'DDR5' : '');
      dimms.push({ type, sizeGB: Number((node.size / 2 ** 30).toFixed(2)), speedMHz: mhz, serial: real(node.serial) });
    } else if (node.class === 'disk' && num(node.size) && !/^usb@/.test(bus) && !/cd|dvd/i.test(id)) {
      const names = [].concat(node.logicalname ?? []).join(' ');
      const nvme = /nvme/i.test(`${names} ${bus} ${parent?.id ?? ''} ${text}`);
      if (!nvme && storage && /raid/i.test(clean(storage.description))) {
        // What a RAID controller shows is a volume; the drives behind it are not in the report.
        const card = [real(node.vendor), real(node.product)].filter(Boolean).join(' ');
        if (card) raids.set(storage, card);
        drives.push({ type: '', size: driveSize(node.size), model: `RAID volume${card ? ` on ${card}` : ''}`, serial: '', nvme: false });
        return;
      }
      // An NVMe drive is described by the entry above it, whose "vendor" is only the maker of its chip.
      const from = real(node.product) ? node : nvme && parent?.class === 'storage' ? parent : node;
      const model = (nvme ? real(from.product) : [real(from.vendor), real(from.product)].filter(Boolean).join(' ')).replace(/^(ATA|NVMe) /i, '');
      drives.push({ type: driveType(model, nvme), size: driveSize(node.size), model: model || (nvme ? 'NVMe drive' : ''), serial: real(from.serial) || real(node.serial), nvme });
    } else if (node.class === 'storage' && /^pci@/.test(bus) && !/non-volatile|nvme|sata|ahci|\bide\b/i.test(`${text} ${node.product}`)) {
      const type = /raid/i.test(text) ? 'RAID' : /serial attached|sas/i.test(text) ? 'HBA' : clean(text.replace(/ controller$/i, ''));
      facts.controllers.push({ node, type, model: [real(node.vendor), real(node.product)].filter(Boolean).join(' '), firmware: real(node.configuration?.firmware) });
    } else if (node.class === 'display' && /^pci@/.test(bus) && !INTEGRATED_GPU.test(`${node.vendor} ${node.product}`)
      // Graphics the system cannot name (its product is only its vendor again) are a CPU's own.
      && real(node.product) && !same(node.product, node.vendor)) {
      facts.cards.push({ type: 'GPU', model: [real(node.vendor), real(node.product)].filter(Boolean).join(' ') });
    } else if (node.class === 'power' && !/battery/i.test(`${id} ${text}`) && (real(node.product) || real(text) || num(node.capacity))) {
      // The capacity is in watts, whatever unit the report gives it.
      const w = num(node.capacity);
      psus.push({ model: [real(node.vendor), real(node.product) || real(text)].filter(Boolean).join(' '), watts: w ? Math.round(w > 20000 ? w / 1000 : w) : '', serial: real(node.serial) });
    } else if (node.class === 'network' && /^pci@/.test(bus) && !/virtual function/i.test(`${node.product} ${text}`)) {
      const nic = nicOf(node, config);
      if (nic.name || nic.mac) facts.nics.push(nic);
    }
  });
  // A controller is better known by the name its volumes carry (the card's model) than by its chip.
  facts.controllers = facts.controllers.map(({ node, ...c }) => Object.fromEntries(Object.entries({ ...c, model: raids.get(node) || c.model }).filter(([, v]) => v)));
  fillFromCard(facts.nics);
  facts.cpus = grouped(cpus, (c) => `${c.model}|${c.cores}|${c.speedGHz}`);
  facts.memory = grouped(dimms, (m) => `${m.type}|${m.sizeGB}|${m.speedMHz}`);
  facts.storage = grouped(drives, (d) => `${d.model}|${d.size}|${d.type}`);
  facts.psus = grouped(psus, (p) => `${p.model}|${p.watts}`);
  facts.nics.sort((a, b) => a.bus.localeCompare(b.bus, undefined, { numeric: true }));
  return facts;
}

const SPECIAL = ['ipmi', 'mgmt', 'console', 'power'];
const CAGE = /SFP|XFP|CFP/i;
const rank = (speed) => SPEEDS.findIndex(([, name]) => name === speed);

/**
 * How well an interface suits a port: 2 the same kind, 1 a cage running
 * slower than it is rated (a 100G port linked at 40G reports 40G), 0 not at all.
 */
function fit(port, nic) {
  const connector = port.cage || port.connector || '';
  if (!port.speed && !connector) return 2;
  const sameSpeed = !port.speed || !nic.speed || port.speed === nic.speed;
  const sameConnector = !connector || !nic.connector || connector === nic.connector || port.connector === nic.connector;
  if (sameSpeed && sameConnector) return 2;
  const cages = CAGE.test(connector) && (!nic.connector || CAGE.test(nic.connector));
  return cages && (!port.speed || !nic.speed || rank(nic.speed) <= rank(port.speed)) ? 1 : 0;
}

/**
 * Give each network interface a port. One that is already recorded (by MAC,
 * interface name or IP) keeps its port. The rest go card by card: to a block
 * of ports of the same size and kind if there is one, else to single ports
 * that suit, else new ports are added. Where a block has cabled ports, the
 * interfaces with a link take those. Returns how many ports were added.
 */
function applyNics(device, nics, cabled) {
  const used = new Set();
  const placed = new Map(); // card → a port one of its interfaces was given
  const set = (id, nic) => {
    used.add(id);
    placed.set(nic.card, id);
    device.ports ??= {};
    const entry = { ...(device.ports[id] || {}) };
    if (nic.mac) entry.mac = nic.mac;
    if (nic.ip) entry.ip = nic.ip;
    if (nic.name && !entry.name) entry.name = nic.name;
    device.ports[id] = entry;
  };
  const free = () => expandPorts(device).filter((p) => p.role !== 'power' && !used.has(p.id));
  const blank = (p) => !SPECIAL.includes(p.role) && !p.mac && !p.ip && !device.ports?.[p.id]?.name;

  const waiting = [];
  for (const nic of nics) {
    const ports = free();
    const port = (nic.mac && ports.find((p) => same(p.mac, nic.mac)))
      || (nic.name && ports.find((p) => same(device.ports?.[p.id]?.name, nic.name)))
      || (nic.ip && ports.find((p) => same(String(p.ip ?? '').split('/')[0], nic.ip)));
    if (port) set(port.id, nic); else waiting.push(nic);
  }
  let added = 0;
  const cards = [...new Set(waiting.map((n) => n.card))].map((card) => waiting.filter((n) => n.card === card));
  const left = [];
  // Whole cards onto whole blocks first, best fit first, so a pair of ports is not split between two cards.
  for (const level of [2, 1]) {
    for (const card of cards) {
      if (card.done) continue;
      const ports = free();
      const block = (device.portGroups || []).map((g) => ports.filter((p) => p.group === g.id))
        .find((list) => list.length === card.length && list.length === expandPorts(device).filter((p) => p.group === list[0]?.group).length
          && list.every(blank) && card.every((nic, i) => fit(list[i], nic) >= level));
      if (!block) continue;
      card.done = true;
      const byCable = [...block].sort((a, b) => Number(cabled.has(b.id)) - Number(cabled.has(a.id)));
      const byLink = [...card].sort((a, b) => Number(b.link) - Number(a.link));
      byLink.forEach((nic, i) => set(byCable[i].id, nic));
    }
  }
  // Of a card that found no block, the interfaces with a link go first where a cabled port is
  // waiting for one; otherwise they keep the order the machine numbers them in.
  const waitingCable = free().some((p) => cabled.has(p.id) && blank(p));
  for (const card of cards) if (!card.done) left.push(...(waitingCable ? [...card].sort((a, b) => Number(b.link) - Number(a.link)) : card));
  for (const nic of left) {
    const ports = free().filter(blank);
    if (nic.link) ports.sort((a, b) => Number(cabled.has(b.id)) - Number(cabled.has(a.id)));
    const port = ports.find((p) => fit(p, nic) === 2) ?? ports.find((p) => fit(p, nic) === 1);
    if (port) { set(port.id, nic); continue; }
    // A new port is like the one its card-mate was given: that one's kind was set by hand.
    const mate = expandPorts(device).find((p) => p.id === placed.get(nic.card));
    const like = mate && !SPECIAL.includes(mate.role) ? { speed: mate.speed, connector: mate.cage || mate.connector } : { speed: nic.speed, connector: nic.connector };
    set(addPort(device, { speed: like.speed || undefined, connector: like.connector || undefined }), nic);
    added += 1;
  }
  return added;
}

/** Write one report's facts into a device. Returns a one-line account of what was read. */
export function applyLshw(device, facts, cabled = new Set()) {
  // Make and model as typed by hand stay (a model also ties the device to its template); the serial is a fact.
  for (const key of ['manufacturer', 'model']) if (facts[key] && !clean(device[key])) device[key] = facts[key];
  if (facts.serial) device.serial = facts.serial;
  if (facts.hostname && !clean(device.hostname) && !same(device.name, facts.hostname)) device.hostname = facts.hostname;
  if (facts.board) {
    device.motherboard = { ...(device.motherboard || {}) };
    if (facts.board.model) device.motherboard.model = facts.board.model;
    if (facts.board.serial) device.motherboard.serial = facts.board.serial;
  }
  if (facts.bios) {
    device.firmware ??= [];
    const item = device.firmware.find((f) => same(f.component, 'BIOS'));
    if (item) item.version = facts.bios; else device.firmware.push({ component: 'BIOS', version: facts.bios });
  }
  if (facts.cpus.length) {
    // A rated speed typed by hand for the same CPU ("Ryzen 7950X" is "AMD Ryzen 9 7950X") is kept when the report has none.
    const before = device.cpus || [];
    const words = (text) => String(text).toLowerCase().split(/\s+/).filter(Boolean);
    const known = (cpu) => before.find((old) => old.speedGHz && old.model && words(old.model).every((w) => words(cpu.model).includes(w)));
    device.cpus = facts.cpus.map((cpu) => (cpu.speedGHz || !known(cpu) ? cpu : { ...cpu, speedGHz: known(cpu).speedGHz }));
  }
  if (facts.memory.length) device.memory = facts.memory;
  if (facts.storage.length) {
    // The report cannot say what kind of bay a drive sits in; keep what was recorded for the same model.
    const before = device.storage || [];
    device.storage = facts.storage.map(({ nvme, ...drive }) => {
      const old = before.find((d) => d.model && same(d.model, drive.model)) ?? (nvme ? before.find((d) => /^nvme/.test(d.type || '') && (!d.size || same(d.size, drive.size))) ?? before.find((d) => /^nvme/.test(d.type || '')) : null);
      return { ...drive, ...(old?.type && (!drive.type || nvme) ? { type: old.type } : {}), ...(old?.bay && drive.count === 1 ? { bay: old.bay } : {}) };
    });
  }
  if (facts.controllers.length) device.controllers = facts.controllers;
  if (facts.cards.length) device.cards = [...(device.cards || []).filter((c) => !same(c.type, 'GPU')), ...facts.cards];
  if (facts.psus.length) device.psus = facts.psus;
  const added = facts.nics.length ? applyNics(device, facts.nics.map((n) => ({ ...n })), cabled) : 0;

  const sum = (list) => list.reduce((n, item) => n + (item.count || 1), 0);
  return [
    [device.manufacturer, device.model].filter(Boolean).join(' '),
    facts.serial && `serial ${facts.serial}`,
    facts.cpus.length && `${sum(facts.cpus)} CPU${sum(facts.cpus) === 1 ? '' : 's'}`,
    facts.memory.length && `${facts.memory.reduce((n, m) => n + m.count * m.sizeGB, 0)} GB memory`,
    facts.storage.length && `${sum(facts.storage)} drive${sum(facts.storage) === 1 ? '' : 's'}`,
    facts.nics.length && `${facts.nics.length} network port${facts.nics.length === 1 ? '' : 's'}${added ? ` (${added} added)` : ''}`,
  ].filter(Boolean).join(', ');
}

/** "web-01.json", "lshw-web-01.lshw.json", "web-01.example.net.txt" → the name to look for. */
export function hostOfFile(name) {
  return String(name ?? '').replace(/^.*[\\/]/, '').replace(/(\.(json|txt|lshw|out|log))+$/i, '').replace(/^lshw[-_.]|[-_.]lshw$/gi, '').trim();
}

/** A device is found by its name, hostname or full host name; "web-01 (apt)" is also web-01. */
function findDevice(site, wanted) {
  if (!wanted) return [];
  const short = wanted.split('.')[0];
  const lead = (d) => clean(d.name).split(/[\s(,;]/)[0];
  const is = (d, w) => same(d.name, w) || same(d.hostname, w) || (d.hostname && d.domain && same(`${d.hostname}.${d.domain}`, w));
  for (const w of new Set([wanted, short])) {
    const exact = site.devices.filter((d) => is(d, w));
    if (exact.length) return exact;
  }
  for (const w of new Set([wanted, short])) {
    const led = site.devices.filter((d) => same(lead(d), w));
    if (led.length) return led;
  }
  return [];
}

/**
 * Update devices from reports. `files` is [{ name, data }]. Returns
 * { updated: [{ name, text }], notes: [...] }; a report that matches no device
 * (or more than one) changes nothing and is listed in `notes`.
 */
export function importLshw(site, config, files) {
  const updated = []; const notes = []; const done = new Set();
  for (const file of files) {
    if (!looksLikeLshw(file.data)) { notes.push(`${file.name}: not the output of "lshw -json"; skipped.`); continue; }
    const facts = readLshw(file.data, config);
    const byFile = findDevice(site, hostOfFile(file.name));
    const found = byFile.length ? byFile : findDevice(site, facts.hostname);
    if (!found.length) { notes.push(`${file.name}: no device is named "${hostOfFile(file.name)}"${facts.hostname && !same(facts.hostname, hostOfFile(file.name)) ? ` or "${facts.hostname}"` : ''}; skipped.`); continue; }
    if (found.length > 1) { notes.push(`${file.name}: ${found.length} devices have that name (${found.map((d) => d.name).join('; ')}); skipped.`); continue; }
    const device = found[0];
    if (done.has(device.id)) { notes.push(`${file.name}: ${device.name} was already updated by another file; skipped.`); continue; }
    done.add(device.id);
    const cabled = new Set((site.cables || []).flatMap((c) => [c.a, c.b]).filter((end) => end?.device === device.id && end.port).map((end) => end.port));
    updated.push({ id: device.id, name: device.name, text: applyLshw(device, facts, cabled) || 'nothing it could use' });
  }
  return { updated, notes };
}
