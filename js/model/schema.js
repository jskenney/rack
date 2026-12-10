// Validation and version migration for site.json (DESIGN.md section 4).
//
// The loaded object is kept as-is apart from filling in missing collections,
// so any property this version does not know about survives a round trip.

import { networkIssues } from './network.js';
import { warrantyState } from './search.js';
import { cableAt, endLabel, mismatch, portOf } from './cables.js';
import { powerIssues } from './power.js';
import { devicesOverlap, deviceHeight, isRacked, isZeroU, rackHeight } from './placement.js';

export const SCHEMA_VERSION = 1;

const COLLECTIONS = ['rooms', 'racks', 'templates', 'devices', 'cables'];

export function emptySite() {
  return {
    schema: SCHEMA_VERSION,
    revision: 0,
    name: '',
    rooms: [],
    racks: [],
    templates: [],
    devices: [],
    cables: [],
  };
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isName = (v) => typeof v === 'string' && v.trim() !== '';

/**
 * Check that `data` is a loadable layout.
 * @returns {{ok: true, site: object} | {ok: false, errors: string[]}}
 */
export function parseSite(data) {
  const errors = [];
  if (!isObject(data)) return { ok: false, errors: ['The file is not a JSON object.'] };

  const version = data.schema ?? SCHEMA_VERSION;
  if (!Number.isInteger(version) || version < 1) {
    errors.push('"schema" must be a whole number.');
  } else if (version > SCHEMA_VERSION) {
    errors.push(
      `This file uses layout format ${version}; this version of the app reads up to ${SCHEMA_VERSION}.`
    );
  }

  for (const key of COLLECTIONS) {
    if (data[key] !== undefined && !Array.isArray(data[key])) errors.push(`"${key}" must be a list.`);
  }
  if (data.history !== undefined && !Array.isArray(data.history)) errors.push('"history" must be a list.');
  if (errors.length) return { ok: false, errors };

  const site = data;
  site.schema = SCHEMA_VERSION;
  for (const key of COLLECTIONS) site[key] ??= [];

  for (const key of COLLECTIONS) {
    const seen = new Set();
    site[key].forEach((item, i) => {
      const where = `${key}[${i}]`;
      if (!isObject(item)) return errors.push(`${where} is not an object.`);
      if (typeof item.id !== 'string' || item.id === '') return errors.push(`${where} has no "id".`);
      if (seen.has(item.id)) errors.push(`${where} repeats the id "${item.id}".`);
      seen.add(item.id);
      if ((key === 'racks' || key === 'devices') && !isName(item.name)) {
        errors.push(`${where} (id "${item.id}") has no "name".`);
      }
    });
  }
  site.cables.forEach((cable, i) => {
    if (!isObject(cable)) return;
    for (const end of ['a', 'b']) {
      if (!isObject(cable[end]) || typeof cable[end].device !== 'string') {
        errors.push(`cables[${i}] end "${end}" does not name a device.`);
      }
    }
  });

  return errors.length ? { ok: false, errors } : { ok: true, site };
}

/**
 * Problems that do not stop a layout loading (DESIGN.md 5.9).
 * @returns {{message: string, device?: string, rack?: string}[]}
 */
export function findIssues(site, config) {
  const issues = [];
  const warn = config.warrantyWarnDays;
  if (warn > 0) {
    for (const d of site.devices) {
      if (d.status === 'retired') continue;
      const w = warrantyState(d, warn);
      if (w?.state === 'expired') issues.push({ message: `${d.name}: warranty ended ${d.warrantyEnds}.`, device: d.id, notice: true });
      else if (w?.state === 'soon') issues.push({ message: `${d.name}: warranty ends in ${w.days} day${w.days === 1 ? '' : 's'} (${d.warrantyEnds}).`, device: d.id, notice: true });
    }
  }
  const racks = new Map(site.racks.map((r) => [r.id, r]));
  const devices = new Map(site.devices.map((d) => [d.id, d]));
  const byRack = new Map();

  // Planned moves: where each device is going, checked against what stays put and against each other.
  const movers = site.devices.filter((d) => isObject(d.planned));
  const spot = (d) => ({ id: d.id, name: d.name, rack: d.planned.rack, u: d.planned.u, height: d.height, face: d.face });
  movers.forEach((d, i) => {
    const rack = racks.get(d.planned.rack);
    if (!rack) return issues.push({ message: `${d.name} is planned to move to a rack that does not exist.`, device: d.id });
    const top = d.planned.u + deviceHeight(d) - 1;
    if (!Number.isInteger(d.planned.u) || d.planned.u < 1 || top > rackHeight(rack, config)) {
      return issues.push({ message: `${d.name} is planned to move outside rack ${rack.name}.`, device: d.id, rack: rack.id });
    }
    const here = spot(d);
    for (const other of site.devices) {
      if (other.id === d.id || other.planned || !isRacked(other) || !devicesOverlap(here, other)) continue;
      issues.push({ message: `${d.name} is planned to move to rack ${rack.name} U${d.planned.u}, where ${other.name} is and has no move planned.`, device: d.id, rack: rack.id });
    }
    for (const other of movers.slice(i + 1)) {
      if (racks.has(other.planned.rack) && Number.isInteger(other.planned.u) && devicesOverlap(here, spot(other))) {
        issues.push({ message: `${d.name} and ${other.name} are both planned to move to the same space in rack ${rack.name}.`, device: d.id, rack: rack.id });
      }
    }
  });

  for (const d of site.devices) {
    if (d.rack == null) continue;
    const rack = racks.get(d.rack);
    if (!rack) {
      issues.push({ message: `${d.name} refers to a rack that does not exist.`, device: d.id });
      continue;
    }
    if (isZeroU(d)) continue;
    if (!Number.isInteger(d.u)) {
      issues.push({ message: `${d.name} is in rack ${rack.name} but has no U position.`, device: d.id });
      continue;
    }
    const top = d.u + deviceHeight(d) - 1;
    if (d.u < 1 || top > rackHeight(rack, config)) {
      issues.push({
        message: `${d.name} (U${d.u}${top > d.u ? `–${top}` : ''}) is outside rack ${rack.name}.`,
        device: d.id,
        rack: rack.id,
      });
    }
    if (!byRack.has(rack.id)) byRack.set(rack.id, []);
    byRack.get(rack.id).push(d);
  }

  for (const [rackId, list] of byRack) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        if (isRacked(list[i]) && isRacked(list[j]) && devicesOverlap(list[i], list[j])) {
          issues.push({
            message: `${list[i].name} and ${list[j].name} overlap in rack ${racks.get(rackId).name}.`,
            device: list[i].id,
            rack: rackId,
          });
        }
      }
    }
  }

  // Chassis nodes: each needs its chassis and a bay of its own.
  const bays = new Map();
  for (const d of site.devices) {
    if (d.chassis == null) continue;
    const host = devices.get(d.chassis);
    const count = (host?.bays?.rows || 0) * (host?.bays?.cols || 0);
    if (!host || !count) {
      issues.push({ message: `${d.name} is recorded in a chassis that does not exist; it is shown as unracked.`, device: d.id });
    } else if (!(Number.isInteger(d.bay) && d.bay >= 1 && d.bay <= count)) {
      issues.push({ message: `${d.name} is in bay ${d.bay ?? '?'} of ${host.name}, which has bays 1 to ${count}.`, device: d.id });
    } else if (bays.has(`${host.id}|${d.bay}`)) {
      issues.push({ message: `${d.name} and ${bays.get(`${host.id}|${d.bay}`).name} are both in bay ${d.bay} of ${host.name}.`, device: d.id });
    } else bays.set(`${host.id}|${d.bay}`, d);
  }

  const rowIds = new Set((site.rooms || []).flatMap((room) => (room.rows || []).map((row) => row.id)));
  for (const rack of site.racks) {
    if (rack.row != null && !rowIds.has(rack.row)) {
      issues.push({ message: `Rack ${rack.name} refers to a row that does not exist; it is shown as unassigned.`, rack: rack.id });
    }
  }

  // The same serial number or IP address recorded twice is usually a typing slip.
  const twice = (what, entries) => {
    const seen = new Map();
    for (const [value, device] of entries) {
      const key = String(value).trim().toLowerCase();
      if (!key) continue;
      const first = seen.get(key);
      if (first && first !== device) {
        issues.push({ message: `${what} ${String(value).trim()} is recorded on both ${first.name} and ${device.name}.`, device: device.id });
      } else if (!first) seen.set(key, device);
    }
  };
  twice('Serial number', site.devices.filter((d) => d.serial).map((d) => [d.serial, d]));
  twice('IP address', site.devices.flatMap((d) => Object.values(d.ports || {}).filter((p) => p && p.ip).map((p) => [p.ip, d])));

  site.cables.forEach((cable) => {
    const name = cable.label ? `Cable ${cable.label}` : 'An unlabelled cable';
    let intact = true;
    for (const key of ['a', 'b']) {
      const end = cable[key];
      if (!devices.has(end.device)) {
        intact = false;
        issues.push({ message: `${name} is attached to a device that does not exist.`, cable: cable.id });
      } else if (end.port && !portOf(site, end)) {
        intact = false;
        issues.push({ message: `${name} is attached to a port that ${devices.get(end.device).name} no longer has.`, cable: cable.id });
      } else if (cableAt(site, end, cable.id)) {
        issues.push({ message: `${endLabel(site, end)} has more than one cable.`, cable: cable.id });
      }
    }
    const warning = intact && mismatch(site, config, cable);
    if (warning) issues.push({ message: `${name}: ${warning} (${endLabel(site, cable.a)} to ${endLabel(site, cable.b)}).`, cable: cable.id });
  });

  issues.push(...powerIssues(site));
  issues.push(...networkIssues(site));
  if (site.networks !== undefined && !Array.isArray(site.networks)) issues.push({ message: '"networks" is not a list and is ignored.' });
  return issues;
}
