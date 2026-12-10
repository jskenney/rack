// Importing devices from a spreadsheet saved as CSV (DESIGN.md 5.11). The
// columns are the ones "Devices CSV" writes, so an export can be edited in a
// spreadsheet and brought back. Only "Name" (or "Serial") is needed; a cell
// left empty never erases what is already recorded.

import { isChassis, setBay } from './chassis.js';
import { addDevice, firstFit, placeDevice } from './edit.js';
import { newId } from './ids.js';
import { deviceFace, deviceHeight } from './placement.js';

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
};
const TEXT_FIELDS = ['role', 'hostname', 'domain', 'manufacturer', 'model', 'serial', 'assetTag', 'trackingNumber', 'owner', 'purchased', 'warrantyEnds', 'notes'];

const key = (heading) => String(heading).toLowerCase().replace(/[^a-z0-9]/g, '');
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const whole = (text) => (/^\d+$/.test(text) ? Number(text) : null);

function option(list, text) {
  return list.find((x) => same(x.id, text) || same(x.label, text))?.id ?? null;
}

/**
 * Bring rows of a device spreadsheet into the layout. A row updates the device
 * with the same serial number, else the only device with the same name, else
 * it adds a device. Racks that are named but missing are created. A device
 * that cannot go where the row says is still imported, and the reason noted.
 *
 * @param {string[][]} rows  the first row holds the column headings
 * @returns {{created: number, updated: number, racks: string[], notes: string[], error?: string}}
 */
export function importDevices(site, config, rows) {
  const result = { created: 0, updated: 0, racks: [], notes: [] };
  const [header = [], ...lines] = rows;
  const fields = header.map((h) => COLUMNS[key(h)] ?? null);
  if (!fields.includes('name') && !fields.includes('serial')) {
    result.error = 'The first line must name the columns, and one of them must be "Name" or "Serial".';
    return result;
  }
  const note = (line, text) => result.notes.push(`Line ${line}: ${text}`);

  lines.forEach((cells, index) => {
    const line = index + 2;
    const row = {};
    fields.forEach((field, i) => {
      const text = String(cells[i] ?? '').trim();
      if (field && text !== '') row[field] = text;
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

