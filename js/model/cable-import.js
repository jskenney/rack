// Importing cables from a spreadsheet saved as CSV (DESIGN.md 5.27). The
// columns are the ones the Cables export writes; only "From" and "To" are
// needed. Devices are found by name and ports by their name on the device.
// A row for a cable that is already there updates it, so an export can be
// edited and read back in; a cell left empty never erases what is recorded.

import { addCable, breakoutLegs, cableAt, cableProblem, cablesAt, isPassThrough, sameSocket } from './cables.js';
import { newId } from './ids.js';
import { expandPorts } from './ports.js';

const key = (heading) => String(heading ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

const COLUMNS = {
  label: 'label', cable: 'label', cablelabel: 'label',
  from: 'from', fromdevice: 'from', a: 'from', devicea: 'from', enda: 'from',
  fromport: 'fromPort', porta: 'fromPort', aport: 'fromPort',
  labelatfrom: 'labelA', fromlabel: 'labelA', labela: 'labelA',
  to: 'to', todevice: 'to', b: 'to', deviceb: 'to', endb: 'to',
  toport: 'toPort', portb: 'toPort', bport: 'toPort',
  labelatto: 'labelB', tolabel: 'labelB', labelb: 'labelB',
  type: 'type', cabletype: 'type',
  colour: 'color', color: 'color',
  length: 'length',
  breakout: 'breakout',
  notes: 'notes', note: 'notes',
  // Worked out from the layout, so never read back.
  fullrun: 'skip', estimatedlengthm: 'skip', estimatedlength: 'skip',
};

const fieldsOf = (header) => header.map((h) => (Object.hasOwn(COLUMNS, key(h)) ? COLUMNS[key(h)] : null));

/** Whether a CSV's heading line is a cable list: it has From and To, and no device name. */
export function looksLikeCables(header = []) {
  const keys = header.map(key);
  const fields = fieldsOf(header);
  return fields.includes('from') && fields.includes('to') && !keys.includes('name') && !keys.includes('serial');
}

/** The one device a cell names: by name, else by hostname. */
function findDevice(site, text) {
  let found = site.devices.filter((d) => same(d.name, text));
  if (!found.length) found = site.devices.filter((d) => d.hostname && same(d.hostname, text));
  if (found.length === 1) return { device: found[0] };
  return { error: found.length ? `${found.length} devices are named "${text}"` : `no device is named "${text}"` };
}

/** The sockets a port cell may mean: "12", "12 (rear)", "eth0". Empty means no specific port. */
function findEnds(device, text) {
  if (!text) return { ends: [{ end: { device: device.id }, power: null }] };
  const m = text.match(/^(.*?)\s*\((front|rear)\)\s*$/i);
  const name = (m ? m[1] : text).trim().replace(/^port\s+/i, '');
  const rear = Boolean(m) && m[2].toLowerCase() === 'rear' && isPassThrough(device);
  const ports = expandPorts(device).filter((p) => same(p.name, name) || same(p.name, text));
  if (!ports.length) return { error: `${device.name} has no port named "${name}"` };
  return {
    ends: ports.map((p) => ({ end: { device: device.id, port: p.id, ...(rear ? { side: 'rear' } : {}) }, power: p.role === 'power' })),
  };
}

// A network port and a power inlet can share a name ("1"): take the pair of
// one kind, network first.
function choosePair(as, bs) {
  for (const power of [false, true]) {
    for (const a of as) for (const b of bs) {
      if ((a.power ?? power) === power && (b.power ?? power) === power) return [a.end, b.end];
    }
  }
  return [as[0].end, bs[0].end];
}

const sameEnd = (site, x, y) =>
  x.device === y.device && (x.port ? sameSocket(site, x, y) : !y.port);

function setDetails(cable, row, config, flipped, note) {
  if (row.label) cable.label = row.label;
  const [atA, atB] = flipped ? [row.labelB, row.labelA] : [row.labelA, row.labelB];
  if (atA) cable.labelA = atA;
  if (atB) cable.labelB = atB;
  if (row.type && !/^power$/i.test(row.type)) cable.type = config.cableTypes.find((t) => same(t, row.type)) || row.type.slice(0, 40);
  if (row.color) {
    const known = config.cableColors.find((c) => same(c, row.color));
    if (known) cable.color = known;
    else if (/^#[0-9a-f]{6}$/i.test(row.color)) cable.color = row.color.toLowerCase();
    else note(`colour "${row.color}" is not one this site uses (or a #rrggbb value); left as it was.`);
  }
  if (row.length) cable.length = row.length.slice(0, 40);
  if (row.notes) cable.notes = row.notes;
}

/**
 * Add or update cables from CSV rows (the first row names the columns).
 * Changes `site`.
 * @returns {{created: number, updated: number, moved: number, notes: string[], error?: string}}
 */
export function importCables(site, config, rows) {
  const result = { created: 0, updated: 0, moved: 0, notes: [] };
  const [header = [], ...lines] = rows;
  const fields = fieldsOf(header);
  if (!fields.includes('from') || !fields.includes('to')) {
    result.error = 'The first line must name the columns, and two of them must be "From" and "To".';
    return result;
  }
  const parsed = lines.map((cells, index) => {
    const row = { line: index + 2 };
    fields.forEach((field, i) => {
      const text = String(cells[i] ?? '').trim();
      if (field && field !== 'skip' && text !== '') row[field] = text;
    });
    return row;
  });
  // A label picks out a cable to move only when one cable and one row carry it.
  const count = (list, label) => list.filter((x) => same(x.label, label)).length;
  const seen = new Set(); // cables a row has already matched

  for (const row of parsed) {
    const note = (text) => result.notes.push(`Line ${row.line}: ${text}`);
    if (!row.from && !row.to) continue;
    if (!row.from || !row.to) { note('skipped, it needs both a From and a To device.'); continue; }
    const from = findDevice(site, row.from);
    const to = findDevice(site, row.to);
    if (from.error || to.error) { note(`skipped, ${from.error || to.error}.`); continue; }
    const fromEnds = findEnds(from.device, row.fromPort);
    const toEnds = findEnds(to.device, row.toPort);
    if (fromEnds.error || toEnds.error) { note(`skipped, ${fromEnds.error || toEnds.error}.`); continue; }
    const [a, b] = choosePair(fromEnds.ends, toEnds.ends);

    // The same two ends as a cable already here: that cable is updated.
    const existing = site.cables.find((c) => {
      if (seen.has(c.id)) return false;
      const straight = sameEnd(site, c.a, a) && sameEnd(site, c.b, b);
      const flipped = sameEnd(site, c.a, b) && sameEnd(site, c.b, a);
      if (!straight && !flipped) return false;
      // Cables with no ports are told apart by label, where the row has one.
      return a.port || b.port || !row.label || !c.label || same(c.label, row.label);
    });
    if (existing) {
      seen.add(existing.id);
      setDetails(existing, row, config, !(sameEnd(site, existing.a, a) && sameEnd(site, existing.b, b)), note);
      result.updated += 1;
      continue;
    }

    // A cable known by its label, with different ends in the file: it is moved.
    const labelled = row.label && count(site.cables, row.label) === 1 && count(parsed, row.label) === 1
      ? site.cables.find((c) => same(c.label, row.label) && !seen.has(c.id))
      : null;
    if (labelled) {
      if (labelled.breakout) { note(`skipped, "${row.label}" is a leg of a breakout cable; move it on the page.`); continue; }
      const problem = cableProblem(site, a, b, labelled);
      if (problem) { note(`"${row.label}" not moved: ${problem}`); continue; }
      labelled.a = a;
      labelled.b = b;
      if (fromEnds.ends.concat(toEnds.ends).some((e) => e.power && (e.end === a || e.end === b))) labelled.power = true;
      else delete labelled.power;
      seen.add(labelled.id);
      setDetails(labelled, row, config, false, note);
      result.moved += 1;
      continue;
    }

    // A new cable. "Leg 2 of 4" makes it a leg of the breakout at its From port.
    const props = {};
    const leg = row.breakout?.match(/(\d+)\s*of\s*(\d+)/i);
    if (leg && a.port) {
      const trunk = cablesAt(site, a).find((c) => c.breakout && sameSocket(site, c.a, a));
      const breakout = { id: trunk?.breakout.id || newId('bo'), lane: Number(leg[1]), of: Number(leg[2]) };
      if (breakoutLegs(site, { breakout }).some((c) => c.breakout.lane === breakout.lane)) {
        note(`skipped, the breakout cable at ${from.device.name} already has leg ${breakout.lane}.`);
        continue;
      }
      props.breakout = breakout;
    } else if (a.port && cableAt(site, a)?.breakout && !leg) {
      note(`skipped, ${from.device.name} port ${row.fromPort} holds a breakout cable; give the row a Breakout cell such as "Leg 2 of 4".`);
      continue;
    }
    const made = addCable(site, a, b, props);
    if (made.error) { note(`skipped: ${made.error}`); continue; }
    seen.add(made.cable.id);
    setDetails(made.cable, row, config, false, note);
    result.created += 1;
  }
  return result;
}
