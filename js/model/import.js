// Importing devices from a spreadsheet saved as CSV (DESIGN.md 5.11). What
// is imported follows the columns the file has: the ones "Devices CSV" writes,
// plus addresses, ports and hardware, and any other column becomes an extra
// field of that name. Only "Name" (or "Serial") is needed; a cell left empty
// never erases what is already recorded.

import { adoptModel, modelTemplate } from './models.js';
import { isChassis, setBay } from './chassis.js';
import { addDevice, firstFit, placeDevice } from './edit.js';
import { newId } from './ids.js';
import { deviceFace, deviceHeight } from './placement.js';
import { describePortGroups, expandPorts, parsePortShorthand } from './ports.js';

/** RFC 4180 CSV text as rows of cells. Also accepts tabs or semicolons as the separator. */
export function parseCsv(text) {
  const source = String(text).replace(/^﻿/, '');
  const firstLine = source.split(/\r?\n/, 1)[0];
  const count = (ch) => firstLine.split(ch).length - 1;
  const sep = count('\t') > count(',') ? '\t' : count(';') > count(',') ? ';' : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

// Column heading (lower case, letters and digits only) -> what it sets.
const COLUMNS = {
  name: 'name', device: 'name',
  kind: 'kind', type: 'kind',
  role: 'role', status: 'status', alert: 'alert',
  rack: 'rack', u: 'u', position: 'u', heightu: 'height', height: 'height',
  chassis: 'chassis', bay: 'bay',
  hostname: 'hostname', domain: 'domain', manufacturer: 'manufacturer', make: 'manufacturer', model: 'model',
  serial: 'serial', serialnumber: 'serial', serialno: 'serial',
  assettag: 'assetTag', trackingno: 'trackingNumber', trackingnumber: 'trackingNumber',
  owner: 'owner', purchased: 'purchased', warrantyends: 'warrantyEnds', warranty: 'warrantyEnds',
  tags: 'tags', notes: 'notes',
  // addresses and ports
  ip: 'ip', ipaddress: 'ip', ipv4: 'ip', primaryip: 'ip', mac: 'mac', macaddress: 'mac', vlan: 'vlan', vlans: 'vlan',
  ipmi: 'ipmiIp', ipmiip: 'ipmiIp', ipmiaddress: 'ipmiIp', bmc: 'ipmiIp', bmcip: 'ipmiIp', idrac: 'ipmiIp', ilo: 'ipmiIp',
  ipmimac: 'ipmiMac', bmcmac: 'ipmiMac',
  ipaddresses: 'ipList', ports: 'portGroups',
  // hardware
  cpu: 'cpuModel', cpumodel: 'cpuModel', processor: 'cpuModel',
  cpus: 'cpuCount', cpuqty: 'cpuCount', cpucount: 'cpuCount', sockets: 'cpuCount',
  cores: 'cpuCores', corespercpu: 'cpuCores', coreseach: 'cpuCores',
  ghz: 'cpuSpeed', cpuspeed: 'cpuSpeed', cpughz: 'cpuSpeed', speedghz: 'cpuSpeed',
  memory: 'memory', ram: 'memory', storage: 'storage', drives: 'storage', disks: 'storage',
  motherboard: 'motherboard', mainboard: 'motherboard', bios: 'bios', biosversion: 'bios', bmcfirmware: 'bmcFirmware', ipmifirmware: 'bmcFirmware',
  software: 'software', os: 'software', operatingsystem: 'software',
  // physical
  powerdraww: 'powerW', powerdraw: 'powerW', powerw: 'powerW', watts: 'powerW', weightkg: 'weightKg', weight: 'weightKg', depth: 'face',
  // written by the export as a summary of other columns; nothing to read back
  hardware: 'skip',
};
const NAMES = {
  ip: 'IP address', mac: 'MAC address', vlan: 'VLAN', ipmiIp: 'IPMI address', ipmiMac: 'IPMI MAC address', ipList: 'IP addresses by port',
  portGroups: 'Ports', cpuModel: 'CPU model', cpuCount: 'CPU quantity', cpuCores: 'Cores per CPU', cpuSpeed: 'CPU GHz', memory: 'Memory',
  storage: 'Storage', motherboard: 'Motherboard', bios: 'BIOS version', bmcFirmware: 'BMC firmware', software: 'Software',
  powerW: 'Power draw (W)', weightKg: 'Weight (kg)', face: 'Depth',
};
const NOT_FIELD_NAMES = new Set(['__proto__', 'constructor', 'prototype']);
const TEXT_FIELDS = ['role', 'hostname', 'domain', 'manufacturer', 'model', 'serial', 'assetTag', 'trackingNumber', 'owner', 'purchased', 'warrantyEnds', 'notes'];

const key = (heading) => String(heading).toLowerCase().replace(/[^a-z0-9]/g, '');
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const whole = (text) => (/^\d+$/.test(text) ? Number(text) : null);
const amount = (text) => {
  const n = Number(String(text).replace(/,/g, '.').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};

// "8 x 32GB DDR4, 2 x 16GB" as [{count, rest}]; a part with no quantity counts once.
const quantities = (text) => text.split(/[,;\n]+/).map((p) => p.trim()).filter(Boolean).map((part) => {
  const m = part.match(/^(\d+)\s*[x×*]\s*(.+)$/i);
  return m ? { count: Number(m[1]), rest: m[2].trim() } : { count: 1, rest: part };
});

function parseMemory(text) {
  return quantities(text).map(({ count, rest }) => {
    const size = rest.match(/(\d+(?:\.\d+)?)\s*(tb|gb|mb|g|t)\b/i);
    const item = { count };
    if (size) {
      const unit = size[2].toLowerCase()[0];
      item.sizeGB = Number(size[1]) * (unit === 't' ? 1024 : unit === 'm' ? 1 / 1024 : 1);
    }
    const type = (size ? rest.replace(size[0], '') : rest).trim();
    if (type) item.type = type;
    return item;
  });
}

const DRIVE_TYPES = [[/nvme.*m\.?2|m\.?2/i, 'nvme-m2'], [/u\.?3/i, 'nvme-u3'], [/nvme|u\.?2/i, 'nvme-u2'], [/ssd/i, 'ssd'], [/hdd|sas|sata|disk/i, 'hdd']];
function parseStorage(text) {
  return quantities(text).map(({ count, rest }) => {
    const size = rest.match(/\d+(?:\.\d+)?\s*(?:tb|gb|mb|t|g)\b/i);
    const item = { count };
    if (size) item.size = size[0].replace(/\s+/g, '').toUpperCase();
    const type = DRIVE_TYPES.find(([re]) => re.test(rest))?.[1];
    if (type) item.type = type;
    if (!size && !type) item.model = rest;
    return item;
  });
}

const SPECIAL_ROLES = ['ipmi', 'mgmt', 'console', 'power'];

/** The port a plain "IP" column describes: the first ordinary network port, added if the device has none. */
function primaryPort(device) {
  const found = expandPorts(device).find((p) => !SPECIAL_ROLES.includes(p.role));
  if (found) return found.id;
  const group = { id: newId('g'), count: 1 };
  (device.portGroups ??= []).push(group);
  return `${group.id}:1`;
}

/** The IPMI port (else a management port), added as 1 × 1G RJ45 if the device has neither. */
function ipmiPort(device) {
  const ports = expandPorts(device);
  const found = ports.find((p) => p.role === 'ipmi') ?? ports.find((p) => p.role === 'mgmt');
  if (found) return found.id;
  const group = { id: newId('g'), count: 1, speed: '1G', connector: 'RJ45', role: 'ipmi' };
  (device.portGroups ??= []).push(group);
  return `${group.id}:1`;
}

function setPort(device, portId, values) {
  device.ports ??= {};
  device.ports[portId] = { ...(device.ports[portId] || {}), ...values };
}

function setFirmware(device, component, version) {
  device.firmware ??= [];
  const item = device.firmware.find((f) => same(f.component, component));
  if (item) item.version = version;
  else device.firmware.push({ component, version });
}

/** Addresses, ports, hardware and extra fields of one row. `note` reports what could not be used. */
function applyDetails(device, row, extras, config, note) {
  const label = device.name;
  if (row.portGroups) {
    const network = (device.portGroups || []).filter((g) => g.role !== 'power');
    const { groups, errors } = parsePortShorthand(row.portGroups, config);
    const shape = (list) => JSON.stringify(list.map((g) => [g.count, g.speed ?? '', g.connector ?? '', g.role && g.role !== 'data' ? g.role : '']));
    if (!network.length) {
      if (errors.length) note(`${label}: ports not read. ${errors[0]}`);
      else (device.portGroups ??= []).push(...groups.map((g) => ({ id: newId('g'), ...g })));
    } else if (!same(describePortGroups(device), row.portGroups) && (errors.length || shape(groups) !== shape(network))) {
      note(`${label}: it already has ports, so the Ports column was left alone.`);
    }
  }
  const primary = {};
  if (row.ip) primary.ip = row.ip;
  if (row.mac) primary.mac = row.mac;
  if (row.vlan) primary.vlan = row.vlan;
  if (Object.keys(primary).length) setPort(device, primaryPort(device), primary);
  const ipmi = {};
  if (row.ipmiIp) ipmi.ip = row.ipmiIp;
  if (row.ipmiMac) ipmi.mac = row.ipmiMac;
  if (Object.keys(ipmi).length) setPort(device, ipmiPort(device), ipmi);
  if (row.ipList) {
    // "port: address; port: address", as the export writes it. A bare address goes to the first port.
    for (const part of row.ipList.split(/[;\n]+/).map((p) => p.trim()).filter(Boolean)) {
      const at = part.lastIndexOf(': ');
      if (at < 0) { setPort(device, primaryPort(device), { ip: part }); continue; }
      const name = part.slice(0, at).trim();
      const port = expandPorts(device).find((p) => same(p.name, name));
      if (port) setPort(device, port.id, { ip: part.slice(at + 2).trim() });
      else note(`${label}: no port named "${name}"; that address was not recorded.`);
    }
  }

  if (row.cpuModel || row.cpuCount || row.cpuCores || row.cpuSpeed) {
    device.cpus ??= [];
    const cpu = device.cpus[0] ?? (device.cpus[0] = {});
    if (row.cpuModel) cpu.model = row.cpuModel;
    for (const [field, key] of [['cpuCount', 'count'], ['cpuCores', 'cores'], ['cpuSpeed', 'speedGHz']]) {
      if (!row[field]) continue;
      const n = amount(row[field]);
      if (n && (key === 'speedGHz' || Number.isInteger(n))) cpu[key] = n;
      else note(`${label}: ${NAMES[field]} "${row[field]}" is not a number; ignored.`);
    }
  }
  if (row.memory) device.memory = parseMemory(row.memory);
  if (row.storage) device.storage = parseStorage(row.storage);
  if (row.motherboard) device.motherboard = { ...(device.motherboard || {}), model: row.motherboard };
  if (row.bios) setFirmware(device, 'BIOS', row.bios);
  if (row.bmcFirmware) setFirmware(device, 'BMC', row.bmcFirmware);
  if (row.software) {
    device.software ??= [];
    for (const name of row.software.split(/[;\n]+/).map((p) => p.trim()).filter(Boolean)) {
      if (!device.software.some((x) => same(x.name, name))) device.software.push({ name });
    }
  }
  for (const field of ['powerW', 'weightKg']) {
    if (!row[field]) continue;
    const n = amount(row[field]);
    if (n) device[field] = n;
    else note(`${label}: ${NAMES[field]} "${row[field]}" is not a number; ignored.`);
  }
  if (row.face) {
    const face = ['full', 'front', 'rear'].find((f) => row.face.toLowerCase().startsWith(f));
    if (!face) note(`${label}: depth "${row.face}" should be full, front or rear; ignored.`);
    else if (face === 'full') delete device.face;
    else device.face = face;
  }
  for (const [name, value] of extras) {
    device.custom ??= {};
    device.custom[name] = value;
  }
}

function option(list, text) {
  return list.find((x) => same(x.id, text) || same(x.label, text))?.id ?? null;
}

/**
 * Bring rows of a device spreadsheet into the layout. A row updates the device
 * with the same serial number, else the only device with the same name, else
 * it adds a device. Racks that are named but missing are created. A device
 * that cannot go where the row says is still imported, and the reason noted.
 * Columns this does not know are kept as extra fields named after their heading.
 *
 * @param {string[][]} rows  the first row holds the column headings
 * @returns {{created: number, updated: number, racks: string[], notes: string[], extraColumns: string[], error?: string}}
 */
export function importDevices(site, config, rows) {
  const result = { created: 0, updated: 0, racks: [], notes: [], extraColumns: [] };
  const [header = [], ...lines] = rows;
  const fields = header.map((h) => (Object.hasOwn(COLUMNS, key(h)) ? COLUMNS[key(h)] : null));
  // A heading that is not recognised becomes an extra field with that name.
  const extraAt = header.map((h, i) => {
    const name = String(h ?? '').trim().slice(0, 60);
    return !fields[i] && name && !NOT_FIELD_NAMES.has(name) ? name : null;
  });
  result.extraColumns = [...new Set(extraAt.filter(Boolean))];
  if (!fields.includes('name') && !fields.includes('serial')) {
    result.error = 'The first line must name the columns, and one of them must be "Name" or "Serial".';
    return result;
  }
  const note = (line, text) => result.notes.push(`Line ${line}: ${text}`);

  lines.forEach((cells, index) => {
    const line = index + 2;
    const row = {};
    const extras = [];
    fields.forEach((field, i) => {
      const text = String(cells[i] ?? '').trim();
      if (text === '') return;
      if (field && field !== 'skip') row[field] = text;
      else if (extraAt[i]) extras.push([extraAt[i], text]);
    });
    if (!row.name && !row.serial) return note(line, 'skipped, it has no name or serial number.');

    let device = row.serial ? site.devices.find((d) => same(d.serial, row.serial)) : null;
    if (!device && row.name) {
      const named = site.devices.filter((d) => same(d.name, row.name) && !(row.serial && d.serial));
      if (named.length === 1) [device] = named;
      else if (named.length > 1) note(line, `${named.length} devices are named "${row.name}", so a new one was added. Add serial numbers to tell them apart.`);
    }
    const label = row.name || row.serial;
    if (device) result.updated++;
    else {
      device = addDevice(site, { name: label, kind: 'server' });
      result.created++;
    }

    if (row.name) device.name = row.name;
    for (const field of TEXT_FIELDS) if (row[field]) device[field] = row[field];
    if (row.kind) {
      const kind = option(config.kinds, row.kind);
      if (kind) device.kind = kind;
      else note(line, `kind "${row.kind}" is not one this site uses; left as it was.`);
    }
    if (row.status) {
      const status = option(config.statuses, row.status);
      if (status) device.status = status;
      else note(line, `status "${row.status}" is not one this site uses; left as it was.`);
    }
    if (row.alert) device.alert = { ...(device.alert || {}), text: row.alert };
    if (row.tags) device.tags = [...new Set(row.tags.split(/[\s,;]+/).filter(Boolean))];
    applyDetails(device, row, extras, config, (text) => note(line, text));
    // A device with no ports whose model has a template takes that model's layout (DESIGN.md 4.5.3).
    const model = device.portGroups?.length ? null : modelTemplate(site, device);
    if (model?.portGroups?.length) adoptModel(site, device, model);

    let height = null;
    if (row.height) {
      height = whole(row.height);
      if (!height) note(line, `height "${row.height}" is not a whole number; ignored.`);
    }

    if (row.chassis) {
      const chassis = site.devices.find((d) => same(d.name, row.chassis) && isChassis(d));
      const bay = whole(row.bay ?? '');
      if (!chassis) note(line, `${label}: no chassis named "${row.chassis}"; not placed.`);
      else if (!bay) note(line, `${label}: a bay number is needed to place it in ${chassis.name}.`);
      else {
        const problem = setBay(site, device.id, chassis.id, bay);
        if (problem) note(line, `${label}: ${problem}`);
      }
      return;
    }

    if (!row.rack) {
      if (height && !device.rack) setHeight(device, height);
      else if (height && height !== deviceHeight(device)) {
        const rack = site.racks.find((r) => r.id === device.rack);
        if (!placeDevice(site, config, device.id, rack?.id, device.u, height)) note(line, `${label}: no room to make it ${height}U where it is; height left as it was.`);
      }
      if (row.u) note(line, `${label}: a U position needs a rack as well; position ignored.`);
      return;
    }

    let rack = site.racks.find((r) => same(r.name, row.rack));
    if (!rack) {
      rack = { id: newId('r'), name: row.rack, height: config.defaultRackHeight };
      site.racks.push(rack);
      result.racks.push(rack.name);
    }
    const h = height ?? deviceHeight(device);
    let u = row.u ? whole(row.u) : null;
    if (row.u && !u) note(line, `${label}: U position "${row.u}" is not a whole number.`);
    if (!u && device.rack === rack.id) u = device.u; // already in that rack: stays put
    if (!u) u = firstFit(site, config, rack, { height: h, face: deviceFace(device), ignoreId: device.id });
    if (u && placeDevice(site, config, device.id, rack.id, u, h)) return;
    if (!device.rack && !device.chassis && height) setHeight(device, height);
    note(line, u
      ? `${label}: ${h}U does not fit at U${u} of rack ${rack.name}; ${device.rack || device.chassis ? 'left where it was' : 'added as unracked'}.`
      : `${label}: rack ${rack.name} has no room for ${h}U; ${device.rack || device.chassis ? 'left where it was' : 'added as unracked'}.`);
  });
  return result;
}

function setHeight(device, height) {
  if (height === 1) delete device.height;
  else device.height = height;
}

