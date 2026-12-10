// Details panel for the selected device. Sections appear only when the device
// has something to show in them (DESIGN.md 5.5).

import { kindOf, statusOf } from '../config.js';
import { deviceHeight } from '../model/placement.js';
import { expandPorts } from '../model/ports.js';
import { hardwareSummary, storageLabel } from '../model/summary.js';
import { h } from './dom.js';

const has = (v) => v != null && v !== '' && !(Array.isArray(v) && v.length === 0);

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

function deviceDetails(device, site, config) {
  const rack = site.racks.find((r) => r.id === device.rack);
  const height = deviceHeight(device);
  const status = statusOf(config, device);
  const template = site.templates.find((t) => t.id === device.template);
  const position = rack
    ? `Rack ${rack.name}, U${device.u}${height > 1 ? `–${device.u + height - 1}` : ''}`
    : 'Unracked';
  const ports = expandPorts(device);
  const cables = site.cables.filter((c) => c.a.device === device.id || c.b.device === device.id);
  const nameOf = (id) => site.devices.find((d) => d.id === id)?.name || '(missing device)';
  const portName = (deviceId, portId) => {
    const other = site.devices.find((d) => d.id === deviceId);
    return (other && expandPorts(other).find((p) => p.id === portId)?.name) || '';
  };

  return [
    h('h2', { class: 'inspector-title', text: device.name }),
    device.alert?.text
      ? h('p', {
          class: 'alert',
          style: `border-color:${config.severities[device.alert.severity] || config.severities.info}`,
          text: device.alert.text,
        })
      : null,
    section(
      'Identity',
      fields([
        ['Kind', kindOf(config, device).label],
        ['Role', device.role],
        ['Status', status?.label],
        ['Hostname', device.hostname],
        ['Domain', device.domain],
        ['Template', template?.name],
        ['Tags', (device.tags || []).join(', ')],
      ])
    ),
    section(
      'Placement',
      fields([
        ['Position', position],
        ['Height', `${height}U`],
        ['Face', device.face && device.face !== 'full' ? device.face : ''],
      ])
    ),
    section(
      'Asset',
      fields([
        ['Manufacturer', device.manufacturer],
        ['Model', device.model],
        ['Serial', device.serial],
        ['Asset tag', device.assetTag],
        ['Tracking number', device.trackingNumber],
        ['Owner', device.owner],
        ['Purchased', device.purchased],
        ['Warranty ends', device.warrantyEnds],
      ])
    ),
    section(
      'Hardware',
      has(hardwareSummary(device)) ? h('p', { class: 'summary', text: hardwareSummary(device) }) : null,
      fields([
        ['Motherboard', device.motherboard?.model],
        ['Motherboard serial', device.motherboard?.serial],
      ]),
      table(
        [['CPU', (c) => c.model], ['Qty', qty], ['GHz', (c) => c.speedGHz], ['Cores', (c) => c.cores]],
        device.cpus || []
      ),
      table(
        [['Memory', (m) => m.type], ['Qty', qty], ['GB', (m) => m.sizeGB], ['MHz', (m) => m.speedMHz], ['Serial', (m) => m.serial]],
        device.memory || []
      ),
      table(
        [['Storage', (d) => storageLabel(d.type)], ['Qty', qty], ['Size', (d) => d.size], ['Model', (d) => d.model], ['Bay', (d) => d.bay], ['Serial', (d) => d.serial]],
        device.storage || []
      ),
      table(
        [['Controller', (c) => c.type], ['Model', (c) => c.model], ['Firmware', (c) => c.firmware]],
        device.controllers || []
      ),
      table([['Card', (c) => c.type], ['Slot', (c) => c.slot], ['Model', (c) => c.model]], device.cards || []),
      table([['PSU', (p) => p.model], ['Qty', qty], ['Watts', (p) => p.watts]], device.psus || []),
      table(
        [['Firmware', (f) => f.component], ['Version', (f) => f.version], ['Date', (f) => f.date]],
        device.firmware || []
      ),
      table([['Software', (x) => x.name], ['Version', (x) => x.version]], device.software || []),
      fields(Object.entries(device.custom || {}))
    ),
    section(
      'Ports',
      table(
        [['Port', (p) => p.name], ['Speed', (p) => p.speed], ['Connector', (p) => p.connector], ['Role', (p) => (p.role === 'data' ? '' : p.role)], ['IP', (p) => p.ip], ['MAC', (p) => p.mac], ['VLAN', (p) => p.vlan]],
        ports
      )
    ),
    section(
      'Connections',
      table(
        [
          ['Port', (c) => c.herePort],
          ['To', (c) => c.there],
          ['Far port', (c) => c.therePort],
          ['Label', (c) => c.label],
          ['Type', (c) => c.type],
          ['Length', (c) => c.length],
        ],
        cables.map((c) => {
          const [here, there] = c.a.device === device.id ? [c.a, c.b] : [c.b, c.a];
          return {
            ...c,
            herePort: portName(here.device, here.port),
            there: nameOf(there.device),
            therePort: portName(there.device, there.port),
          };
        })
      )
    ),
    section('Notes', has(device.notes) ? h('p', { class: 'notes', text: device.notes }) : null),
  ];
}

export function renderInspector(container, { site, config, selected, onClose }) {
  const device = selected?.type === 'device' && site.devices.find((d) => d.id === selected.id);
  container.hidden = !device;
  if (!device) return container.replaceChildren();
  container.replaceChildren(
    h('button', { class: 'icon-button close', type: 'button', 'aria-label': 'Close details', onclick: onClose, text: '×' }),
    ...deviceDetails(device, site, config).filter(Boolean)
  );
}
