// Right panel: details of the selected rack or device, editable unless the
// site is read-only. Sections with nothing in them are left out
// (DESIGN.md 5.5).

import { kindOf, statusOf } from '../config.js';
import {
  cablesOf, duplicateDevice, firstFit, highestUsedUnit, placeDevice, removeRack,
  setOrDelete, unrackDevice,
} from '../model/edit.js';
import { deviceFace, deviceHeight, isRacked, rackHeight } from '../model/placement.js';
import { expandPorts } from '../model/ports.js';
import { hardwareSummary, storageLabel } from '../model/summary.js';
import { confirmAction } from './dialog.js';
import { h } from './dom.js';

const has = (v) => v != null && v !== '' && !(Array.isArray(v) && v.length === 0);

// ---- read-only building blocks ------------------------------------------

function fields(pairs) {
  const rows = pairs.filter(([, value]) => has(value));
  if (!rows.length) return null;
  return h('dl', { class: 'fields' }, rows.map(([label, value]) => [h('dt', { text: label }), h('dd', { text: String(value) })]));
}

function section(title, ...content) {
  const body = content.flat().filter(Boolean);
  return body.length ? h('section', { class: 'inspector-section' }, h('h3', { text: title }), body) : null;
}

function table(columns, rows) {
  if (!rows.length) return null;
  const used = columns.filter(([, get]) => rows.some((row) => has(get(row))));
  return h(
    'table',
    { class: 'items' },
    h('thead', null, h('tr', null, used.map(([label]) => h('th', { text: label })))),
    h('tbody', null, rows.map((row) => h('tr', null, used.map(([, get]) => h('td', { text: has(get(row)) ? String(get(row)) : '' })))))
  );
}

const qty = (item) => item.count ?? (item.serial ? '' : 1);

const positionText = (device, rack) => {
  const height = deviceHeight(device);
  return rack && isRacked(device)
    ? `Rack ${rack.name}, U${device.u}${height > 1 ? `–${device.u + height - 1}` : ''}`
    : 'Unracked';
};

function summarySections(device, site, config) {
  const rack = site.racks.find((r) => r.id === device.rack);
  const status = statusOf(config, device);
  return [
    device.alert?.text
      ? h('p', {
          class: 'alert',
          style: `border-color:${config.severities[device.alert.severity] || config.severities.info}`,
          text: device.alert.text,
        })
      : null,
    section('Identity', fields([
      ['Kind', kindOf(config, device).label],
      ['Role', device.role],
      ['Status', status?.label],
    ])),
    section('Placement', fields([
      ['Position', positionText(device, rack)],
      ['Height', `${deviceHeight(device)}U`],
      ['Face', deviceFace(device) === 'full' ? '' : device.face],
    ])),
    section('Notes', has(device.notes) ? h('p', { class: 'notes', text: device.notes }) : null),
  ];
}

function detailSections(device, site) {
  const template = site.templates.find((t) => t.id === device.template);
  const nameOf = (id) => site.devices.find((d) => d.id === id)?.name || '(missing device)';
  const portName = (deviceId, portId) => {
    const other = site.devices.find((d) => d.id === deviceId);
    return (other && expandPorts(other).find((p) => p.id === portId)?.name) || '';
  };
  return [
    section('Asset', fields([
      ['Hostname', device.hostname],
      ['Domain', device.domain],
      ['Template', template?.name],
      ['Tags', (device.tags || []).join(', ')],
      ['Manufacturer', device.manufacturer],
      ['Model', device.model],
      ['Serial', device.serial],
      ['Asset tag', device.assetTag],
      ['Tracking number', device.trackingNumber],
      ['Owner', device.owner],
      ['Purchased', device.purchased],
      ['Warranty ends', device.warrantyEnds],
    ])),
    section(
      'Hardware',
      has(hardwareSummary(device)) ? h('p', { class: 'summary', text: hardwareSummary(device) }) : null,
      fields([
        ['Motherboard', device.motherboard?.model],
        ['Motherboard serial', device.motherboard?.serial],
      ]),
      table([['CPU', (c) => c.model], ['Qty', qty], ['GHz', (c) => c.speedGHz], ['Cores', (c) => c.cores]], device.cpus || []),
      table([['Memory', (m) => m.type], ['Qty', qty], ['GB', (m) => m.sizeGB], ['MHz', (m) => m.speedMHz], ['Serial', (m) => m.serial]], device.memory || []),
      table([['Storage', (d) => storageLabel(d.type)], ['Qty', qty], ['Size', (d) => d.size], ['Model', (d) => d.model], ['Bay', (d) => d.bay], ['Serial', (d) => d.serial]], device.storage || []),
      table([['Controller', (c) => c.type], ['Model', (c) => c.model], ['Firmware', (c) => c.firmware]], device.controllers || []),
      table([['Card', (c) => c.type], ['Slot', (c) => c.slot], ['Model', (c) => c.model]], device.cards || []),
      table([['PSU', (p) => p.model], ['Qty', qty], ['Watts', (p) => p.watts]], device.psus || []),
      table([['Firmware', (f) => f.component], ['Version', (f) => f.version], ['Date', (f) => f.date]], device.firmware || []),
      table([['Software', (x) => x.name], ['Version', (x) => x.version]], device.software || []),
      fields(Object.entries(device.custom || {}))
    ),
    section('Ports', table(
      [['Port', (p) => p.name], ['Speed', (p) => p.speed], ['Connector', (p) => p.connector], ['Role', (p) => (p.role === 'data' ? '' : p.role)], ['IP', (p) => p.ip], ['MAC', (p) => p.mac], ['VLAN', (p) => p.vlan]],
      expandPorts(device)
    )),
    section('Connections', table(
      [['Port', (c) => c.herePort], ['To', (c) => c.there], ['Far port', (c) => c.therePort], ['Label', (c) => c.label], ['Type', (c) => c.type], ['Length', (c) => c.length]],
      cablesOf(site, device.id).map((c) => {
        const [here, there] = c.a.device === device.id ? [c.a, c.b] : [c.b, c.a];
        return { ...c, herePort: portName(here.device, here.port), there: nameOf(there.device), therePort: portName(there.device, there.port) };
      })
    )),
  ];
}

// ---- form controls -------------------------------------------------------

function row(label, control) {
  return h('label', { class: 'form-row' }, h('span', { text: label }), control);
}

function textInput(name, value, onCommit, attrs = {}) {
  return h('input', {
    type: 'text', name, value: value ?? '', autocomplete: 'off', ...attrs,
    onchange: (e) => onCommit(e.target.value.trim()),
  });
}

function numberInput(name, value, onCommit, attrs = {}) {
  return h('input', {
    type: 'number', name, value: value ?? '', min: 1, step: 1, ...attrs,
    onchange: (e) => onCommit(e.target.value === '' ? null : Number(e.target.value)),
  });
}

function select(name, value, options, onCommit) {
  const el = h(
    'select',
    { name, onchange: (e) => onCommit(e.target.value) },
    options.map(([id, label]) => h('option', { value: id, text: label }))
  );
  if (!options.some(([id]) => id === (value ?? ''))) el.append(h('option', { value, text: value }));
  el.value = value ?? '';
  return el;
}

const isWhole = (n) => Number.isInteger(n) && n >= 1;

// ---- device --------------------------------------------------------------

function deviceForm(device, site, config, actions) {
  const { change, warn } = actions;
  const rack = site.racks.find((r) => r.id === device.rack);
  const racked = Boolean(rack) && isRacked(device);
  // Edit the live copy of this device inside a change.
  const edit = (fn) => change((draft) => fn(draft.devices.find((d) => d.id === device.id), draft));
  const set = (key) => (value) => edit((d) => setOrDelete(d, key, value));
  const reject = (message) => {
    warn(message);
    actions.refresh();
  };

  const move = (rackId, u, height) =>
    edit((d, draft) => placeDevice(draft, config, d.id, rackId, u, height)) ||
    reject(`${device.name} does not fit there.`);

  return h(
    'form',
    { class: 'form', onsubmit: (e) => e.preventDefault() },
    row('Name', textInput('name', device.name, (v) => (v ? set('name')(v) : reject('A device needs a name.')))),
    row('Kind', select('kind', device.kind || 'other', config.kinds.map((k) => [k.id, k.label]), set('kind'))),
    row('Role', textInput('role', device.role, set('role'), { placeholder: 'What it is for' })),
    row('Status', select('status', device.status, [['', '—'], ...config.statuses.map((x) => [x.id, x.label])], set('status'))),
    row('Alert', textInput('alert', device.alert?.text, (text) =>
      edit((d) => setOrDelete(d, 'alert', text ? { text, severity: d.alert?.severity || 'warning' } : null)),
      { placeholder: 'Shown on the device' })),
    device.alert?.text
      ? row('Severity', select('severity', device.alert.severity || 'warning',
          Object.keys(config.severities).map((x) => [x, x[0].toUpperCase() + x.slice(1)]),
          (severity) => edit((d) => { d.alert = { ...d.alert, severity }; })))
      : null,
    row('Rack', select('rack', racked ? rack.id : '', [['', 'Unracked'], ...site.racks.map((r) => [r.id, r.name])], (rackId) => {
      if (!rackId) return edit((d, draft) => unrackDevice(draft, d.id));
      const target = site.racks.find((r) => r.id === rackId);
      const size = { height: deviceHeight(device), face: deviceFace(device), ignoreId: device.id };
      const u = firstFit(site, config, target, size);
      if (u == null) return reject(`Rack ${target.name} has no free space for ${device.name}.`);
      move(rackId, u);
    })),
    racked
      ? row('Position (U)', numberInput('u', device.u, (u) =>
          isWhole(u) ? move(rack.id, u) : reject('Position must be a whole number.'),
          { max: rackHeight(rack, config) }))
      : null,
    row('Height (U)', numberInput('height', deviceHeight(device), (height) => {
      if (!isWhole(height)) return reject('Height must be a whole number of at least 1.');
      if (racked) return move(rack.id, device.u, height);
      edit((d) => setOrDelete(d, 'height', height === 1 ? null : height));
    })),
    row('Depth', select('face', deviceFace(device), [['full', 'Full depth'], ['front', 'Front half'], ['rear', 'Rear half']], (face) =>
      edit((d, draft) => {
        setOrDelete(d, 'face', face === 'full' ? null : face);
        // Going back to full depth may collide with a device on the other face.
        if (isRacked(d) && !placeDevice(draft, config, d.id, d.rack, d.u)) return false;
      }) || reject(`${device.name} cannot be full depth here; the other side is occupied.`))),
    row('Notes', h('textarea', { name: 'notes', rows: 3, text: device.notes ?? '', onchange: (e) => set('notes')(e.target.value.trim()) })),
    h(
      'div',
      { class: 'form-actions' },
      h('button', { type: 'button', text: 'Duplicate', onclick: () => {
        let copy;
        change((draft) => { copy = duplicateDevice(draft, device.id); });
        if (copy) actions.select({ type: 'device', id: copy.id });
      } }),
      racked ? h('button', { type: 'button', text: 'Unrack', onclick: () => edit((d, draft) => unrackDevice(draft, d.id)) }) : null,
      h('button', { type: 'button', class: 'danger', text: 'Delete', onclick: () => actions.deleteDevice(device.id) })
    )
  );
}

// ---- rack ----------------------------------------------------------------

function rackForm(rack, site, config, actions) {
  const { change, warn } = actions;
  const edit = (fn) => change((draft) => fn(draft.racks.find((r) => r.id === rack.id), draft));
  const reject = (message) => {
    warn(message);
    actions.refresh();
  };
  const count = site.devices.filter((d) => d.rack === rack.id).length;

  return h(
    'form',
    { class: 'form', onsubmit: (e) => e.preventDefault() },
    row('Name', textInput('rack-name', rack.name, (v) =>
      v ? edit((r) => { r.name = v; }) : reject('A rack needs a name.'))),
    row('Height (U)', numberInput('rack-height', rackHeight(rack, config), (height) => {
      if (!isWhole(height)) return reject('Height must be a whole number of at least 1.');
      const top = highestUsedUnit(site, rack.id);
      if (height < top) return reject(`Rack ${rack.name} has a device at U${top}; move it before making the rack shorter.`);
      edit((r) => { r.height = height; });
    })),
    row('Notes', h('textarea', { name: 'rack-notes', rows: 3, text: rack.notes ?? '', onchange: (e) => edit((r) => setOrDelete(r, 'notes', e.target.value.trim())) })),
    h(
      'div',
      { class: 'form-actions' },
      h('button', { type: 'button', class: 'danger', text: 'Delete rack', onclick: async () => {
        const ok = count === 0 || await confirmAction(
          `Delete rack ${rack.name}?`,
          `Its ${count} device${count === 1 ? '' : 's'} will be kept and moved to the unracked list.`,
          'Delete rack');
        if (ok) change((draft) => removeRack(draft, rack.id));
      } })
    )
  );
}

// ---- entry point ---------------------------------------------------------

/**
 * @param {{site: object, config: object, selected: object|null, editable: boolean,
 *          actions: object}} ctx
 */
export function renderInspector(container, { site, config, selected, editable, actions }) {
  const device = selected?.type === 'device' && site.devices.find((d) => d.id === selected.id);
  const rack = selected?.type === 'rack' && site.racks.find((r) => r.id === selected.id);
  container.hidden = !device && !rack;
  if (container.hidden) return container.replaceChildren();

  const close = h('button', { class: 'icon-button close', type: 'button', 'aria-label': 'Close details', onclick: () => actions.select(null), text: '×' });
  let body;
  if (device) {
    const rackOfDevice = site.racks.find((r) => r.id === device.rack);
    body = [
      h('h2', { class: 'inspector-title', text: device.name }),
      h('p', { class: 'inspector-subtitle', text: positionText(device, rackOfDevice) }),
      editable ? deviceForm(device, site, config, actions) : summarySections(device, site, config),
      detailSections(device, site),
    ];
  } else {
    const used = site.devices.filter((d) => d.rack === rack.id && isRacked(d)).reduce((n, d) => n + deviceHeight(d), 0);
    body = [
      h('h2', { class: 'inspector-title', text: `Rack ${rack.name}` }),
      h('p', { class: 'inspector-subtitle', text: `${used} of ${rackHeight(rack, config)}U used` }),
      editable
        ? rackForm(rack, site, config, actions)
        : section('Notes', has(rack.notes) ? h('p', { class: 'notes', text: rack.notes }) : null),
    ];
  }
  container.replaceChildren(close, ...body.flat(Infinity).filter(Boolean));
}
