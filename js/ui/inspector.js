// Right panel: details of the selected rack or device, editable unless the
// site is read-only. Sections with nothing in them are left out
// (DESIGN.md 5.5).

import { lagsOf } from '../model/network.js';
import { estimateLength } from '../model/distance.js';
import { historyFor } from '../model/history.js';
import { deviceLinks, fillPattern, linkValues, safeUrl } from '../model/links.js';
import { kindOf, statusOf } from '../config.js';
import {
  applyTemplate, cablesOf, canPlanMove, duplicateDevice, firstFit, plannedBlockers, highestUsedUnit, mountZeroU, placeDevice,
  portGroupBlockers, removeRack, removeTemplate, saveAsTemplate, setOrDelete, unrackDevice,
} from '../model/edit.js';
import {
  breakoutLegs, cableAt, endFromKey, endKey, endLabel, mismatch, portOf, removeBreakout, removeCable, setCableEnd, socketChoices, transceiverFix,
} from '../model/cables.js';
import { newId } from '../model/ids.js';
import { layoutDifference } from '../model/models.js';
import { describeTrace, farEndFrom, traceCable } from '../model/trace.js';
import { deviceFace, deviceHeight, isRacked, isZeroU, rackHeight } from '../model/placement.js';
import { btuPerHour, feedsOf, formatWatts, isPowerCable, isPowerSource, loadOf, rackWatts, rackWeight } from '../model/power.js';
import {
  arrangementChoices, arrangementOf, setArrangement, setGroupCount, groupOrder, isPlaced, moveGroup, PORT_ROLES, SINGLE_PORT_ROLES, connectorText, describePortGroups, expandPorts, isCage,
  parsePortShorthand, setTransceiver, transceiverChoices, transceiverCounts,
} from '../model/ports.js';
import { hardwareSummary, storageLabel } from '../model/summary.js';
import { cableColor } from './cables.js';
import { moveRack, rowList, rowName } from '../model/rooms.js';
import {
  addNode, bayCols, bayCount, bayRows, freeBays, hostOf, isChassis, locationText, nodesOf, removeFromChassis, setBay, setBays,
} from '../model/chassis.js';
import { checkDialog, confirmAction } from './dialog.js';
import { h } from './dom.js';
import { plate, plateFaces, roleName } from './layout.js';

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
      ['Position', locationText(site, device)],
      ['Height', `${deviceHeight(device)}U`],
      ['Face', deviceFace(device) === 'full' ? '' : device.face],
    ])),
    section('Notes', has(device.notes) ? h('p', { class: 'notes', text: device.notes }) : null),
  ];
}

function detailSections(device, site, config, actions) {
  const template = site.templates.find((t) => t.id === device.template);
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
    connectionsSection(device, site, config, actions, false),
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

function select(name, value, options, onCommit, attrs = {}) {
  const el = h(
    'select',
    { name, ...attrs, onchange: (e) => onCommit(e.target.value) },
    options.map(([id, label]) => h('option', { value: id, text: label }))
  );
  if (!options.some(([id]) => id === (value ?? ''))) el.append(h('option', { value, text: value }));
  el.value = value ?? '';
  return el;
}

const isWhole = (n) => Number.isInteger(n) && n >= 1;

// Sections the user has opened or closed by hand, for the current selection.
// Otherwise a section is open exactly when it has something in it.
const userOpen = new Map();
let userOpenFor = null;
let pendingFocus = null; // name of the field to focus after the next render

function collapsible(key, title, hasData, ...body) {
  const open = userOpen.has(key) ? userOpen.get(key) : hasData;
  const details = h(
    'details',
    { class: 'inspector-section', open },
    h('summary', null, h('h3', { text: title }), hasData ? null : h('span', { class: 'add-hint', text: 'Add…' })),
    body
  );
  details.firstChild.addEventListener('click', () => userOpen.set(key, !details.open));
  return details;
}

// ---- asset ---------------------------------------------------------------

const ASSET_FIELDS = [
  ['hostname', 'Hostname'], ['domain', 'Domain'], ['manufacturer', 'Manufacturer'], ['model', 'Model'],
  ['serial', 'Serial'], ['assetTag', 'Asset tag'], ['trackingNumber', 'Tracking no.'], ['owner', 'Owner'],
  ['purchased', 'Purchased', 'date'], ['warrantyEnds', 'Warranty ends', 'date'],
];
const TEMPLATE_ASSET_FIELDS = ASSET_FIELDS.filter(([key]) => key === 'manufacturer' || key === 'model');

function assetSection(obj, edit, isTemplate, onModel) {
  const list = isTemplate ? TEMPLATE_ASSET_FIELDS : ASSET_FIELDS;
  const hasData = list.some(([key]) => has(obj[key])) || has(obj.tags);
  return collapsible(
    'asset', isTemplate ? 'Model' : 'Asset', hasData,
    list.map(([key, label, type]) =>
      row(label, textInput(key, obj[key], (v) => {
        edit((o) => setOrDelete(o, key, v));
        if (onModel && (key === 'model' || key === 'manufacturer')) onModel();
      }, type ? { type } : {}))),
    isTemplate ? null : row('Tags', textInput('tags', (obj.tags || []).join(', '), (v) =>
      edit((o) => {
        const tags = [...new Set(v.split(',').map((t) => t.trim()).filter(Boolean))];
        setOrDelete(o, 'tags', tags.length ? tags : null);
      }), { placeholder: 'comma, separated' }))
  );
}

// ---- hardware ------------------------------------------------------------

const STORAGE_TYPES = ['hdd', 'ssd', 'nvme-m2', 'nvme-u2', 'nvme-u3'].map((t) => [t, storageLabel(t)]);
const text = (k, l, w = 2) => ({ k, l, w });
const num = (k, l, w = 1) => ({ k, l, w, number: true });

const HARDWARE_LISTS = [
  { key: 'cpus', title: 'CPUs', one: 'CPU', cols: [text('model', 'Model', 3), num('count', 'Qty'), num('speedGHz', 'GHz'), num('cores', 'Cores each')] },
  { key: 'memory', title: 'Memory', one: 'Memory', cols: [text('type', 'Type'), num('count', 'Qty'), num('sizeGB', 'GB each'), num('speedMHz', 'MHz'), text('serial', 'Serial')] },
  { key: 'storage', title: 'Storage', one: 'Drive', cols: [{ k: 'type', l: 'Type', w: 2, options: STORAGE_TYPES }, num('count', 'Qty'), text('size', 'Size', 1), text('model', 'Model'), text('bay', 'Bay', 1), text('serial', 'Serial')] },
  { key: 'controllers', title: 'Controllers', one: 'Controller', cols: [text('type', 'Type (HBA, RAID)'), text('model', 'Model'), text('firmware', 'Firmware')] },
  { key: 'cards', title: 'Add-in cards', one: 'Card', cols: [text('type', 'Type (NIC, GPU)'), text('slot', 'Slot', 1), text('model', 'Model', 3)] },
  { key: 'psus', title: 'Power supplies', one: 'PSU', cols: [text('model', 'Model', 3), num('count', 'Qty'), num('watts', 'Watts')] },
  { key: 'firmware', title: 'Firmware', one: 'Firmware', cols: [text('component', 'Component (BIOS, BMC)'), text('version', 'Version'), { k: 'date', l: 'Date', w: 2, type: 'date' }] },
  { key: 'software', title: 'Software', one: 'Software', cols: [text('name', 'Name', 3), text('version', 'Version')] },
];

function itemControl(listKey, index, col, item, edit) {
  const name = `${listKey}.${index}.${col.k}`;
  const commit = (value) => edit((o) => setOrDelete(o[listKey][index], col.k, value));
  const attrs = { placeholder: col.l, title: col.l, 'aria-label': col.l, style: `--w:${col.w}` };
  if (col.options) return select(name, item[col.k], [['', col.l], ...col.options], commit, attrs);
  if (col.number) return numberInput(name, item[col.k], commit, { ...attrs, min: 0, step: 'any' });
  return textInput(name, item[col.k], commit, col.type ? { ...attrs, type: col.type } : attrs);
}

function itemList(def, obj, edit) {
  const items = obj[def.key] || [];
  if (!items.length) return null;
  return h(
    'div',
    { class: 'item-list' },
    h('h4', { text: def.title }),
    items.map((item, i) =>
      h(
        'div',
        { class: 'item-row' },
        def.cols.map((col) => itemControl(def.key, i, col, item, edit)),
        h('button', {
          type: 'button', class: 'icon-button small', text: '×', 'aria-label': `Remove ${def.one}`, title: 'Remove',
          onclick: () => edit((o) => {
            o[def.key].splice(i, 1);
            if (!o[def.key].length) delete o[def.key];
          }),
        })
      )
    )
  );
}

function customFields(obj, edit, config) {
  const custom = obj.custom || {};
  const keys = [...new Set([...config.customFields.filter((k) => typeof k === 'string'), ...Object.keys(custom)])];
  const setCustom = (key, value) => edit((o) => {
    o.custom ??= {};
    setOrDelete(o.custom, key, value);
    if (!Object.keys(o.custom).length) delete o.custom;
  });
  const nameBox = h('input', { type: 'text', name: 'custom-new-name', placeholder: 'Field name', 'aria-label': 'New field name', autocomplete: 'off' });
  const valueBox = h('input', { type: 'text', name: 'custom-new-value', placeholder: 'Value', 'aria-label': 'New field value', autocomplete: 'off' });
  const add = () => {
    const key = nameBox.value.trim();
    const value = valueBox.value.trim();
    if (key && value) setCustom(key, value);
  };
  valueBox.addEventListener('change', add);
  return h(
    'div',
    { class: 'item-list' },
    h('h4', { text: 'Other fields' }),
    keys.map((key) => row(key, textInput(`custom.${key}`, custom[key], (v) => setCustom(key, v)))),
    h('div', { class: 'item-row' }, nameBox, valueBox, h('button', { type: 'button', class: 'small', text: 'Add', onclick: add }))
  );
}

function hardwareSection(obj, edit, config, isTemplate) {
  const summary = hardwareSummary(obj);
  const hasData = HARDWARE_LISTS.some((def) => has(obj[def.key])) || has(obj.motherboard) || has(obj.custom);
  const setBoard = (key) => (value) => edit((o) => {
    o.motherboard ??= {};
    setOrDelete(o.motherboard, key, value);
    if (!Object.keys(o.motherboard).length) delete o.motherboard;
  });
  return collapsible(
    'hardware', 'Hardware', hasData,
    summary ? h('p', { class: 'summary', text: summary }) : null,
    row('Motherboard', textInput('motherboard.model', obj.motherboard?.model, setBoard('model'), { placeholder: 'Model' })),
    isTemplate ? null : row('Board serial', textInput('motherboard.serial', obj.motherboard?.serial, setBoard('serial'))),
    HARDWARE_LISTS.map((def) => itemList(def, obj, edit)),
    h(
      'div',
      { class: 'add-buttons' },
      HARDWARE_LISTS.map((def) =>
        h('button', {
          type: 'button', class: 'small', text: `+ ${def.one}`,
          onclick: () => {
            pendingFocus = `${def.key}.${(obj[def.key] || []).length}.${def.cols[0].k}`;
            edit((o) => (o[def.key] ??= []).push({}));
          },
        })
      )
    ),
    isTemplate ? null : customFields(obj, edit, config)
  );
}

// ---- ports ---------------------------------------------------------------

/**
 * A small picture of the device's ports as they sit on it, drawn from its
 * layout: cabled ports filled, and ports with a special role (IPMI and so on)
 * coloured and named, so the right socket can be found on the real thing.
 */
export function faceplate(device, site) {
  const roles = [...new Set(expandPorts(device).map((p) => p.role).filter((r) => r !== 'data'))];
  return h('div', { class: 'faceplate', 'aria-label': 'Port layout' },
    plateFaces(device).map((face) => h('div', { class: 'fp' },
      face ? h('span', { class: 'fp-face', text: face === 'front' ? 'Front' : 'Rear' }) : null,
      h('div', { class: 'fp-scroll' }, plate(device, face, { site })))),
    h('div', { class: 'fp-legend' },
      site ? h('span', null, h('i', { class: 'fp-port cabled' }), 'Cabled') : null,
      expandPorts(device).some((p) => p.xcvr) ? h('span', null, h('i', { class: 'fp-port xcvr' }), 'Transceiver') : null,
      roles.map((r) => h('span', null, h('i', { class: `fp-port role-${r}` }), roleName(r)))));
}

/** How a device's blocks stand against its model's, in a few words. */
function modelNote(site, device) {
  const diff = layoutDifference(site, device);
  if (!diff) return '';
  const template = site.templates.find((t) => t.id === device.template);
  if (!template?.portGroups?.length) return '';
  const parts = [diff.added ? `${diff.added} own block${diff.added === 1 ? '' : 's'}` : '', diff.changed ? `${diff.changed} changed` : '', diff.missing ? `${diff.missing} missing` : ''].filter(Boolean);
  return `Model layout: ${template.name}${parts.length ? ` (${parts.join(', ')})` : ''}`;
}

function portsSection(obj, edit, { site, config, actions, isTemplate }) {
  const groups = obj.portGroups || [];
  const reject = (message) => {
    actions.warn(message);
    actions.refresh();
  };
  // Shrinking or removing a group must not orphan cables or recorded details.
  const blocked = (group, newCount) => {
    if (isTemplate) return false;
    const reasons = portGroupBlockers(site, obj, group.id, newCount);
    if (!reasons.length) return false;
    const more = reasons.length > 3 ? ` and ${reasons.length - 3} more` : '';
    reject(`Cannot remove those ports: ${reasons.slice(0, 3).join(', ')}${more}.`);
    return true;
  };
  const setGroup = (i, key) => (value) => edit((o) => setOrDelete(o.portGroups[i], key, value));

  const groupRow = (group, i) =>
    h(
      'div',
      { class: 'item-row' },
      numberInput(`pg.${i}.count`, group.count, (count) => {
        if (!isWhole(count)) return reject('A port group needs at least one port.');
        if (!blocked(group, count)) edit((o) => { setGroupCount(o.portGroups[i], count); });
      }, { title: 'Quantity', 'aria-label': 'Quantity', style: '--w:0.9' }),
      select(`pg.${i}.speed`, group.speed, [['', 'Speed'], ...config.speeds.map((x) => [x, x])], setGroup(i, 'speed'), { 'aria-label': 'Speed', style: '--w:1.6' }),
      select(`pg.${i}.connector`, group.connector, [['', 'Connector'], ...(group.role === 'power' ? config.powerConnectors : config.connectors).map((x) => [x, x])], setGroup(i, 'connector'), { 'aria-label': 'Connector', style: '--w:2' }),
      select(`pg.${i}.role`, group.role || 'data', PORT_ROLES.map((r) => [r, roleName(r)]),
        (role) => edit((o) => setOrDelete(o.portGroups[i], 'role', role === 'data' ? null : role)), { 'aria-label': 'Role', style: '--w:1.8' }),
      textInput(`pg.${i}.prefix`, group.prefix, setGroup(i, 'prefix'), { placeholder: 'Prefix', title: 'Port name prefix, e.g. "eth"', 'aria-label': 'Port name prefix', style: '--w:1' }),
      h('button', {
        type: 'button', class: 'icon-button small', text: '×', 'aria-label': 'Remove port group', title: 'Remove',
        onclick: () => {
          if (blocked(group, 0)) return;
          edit((o) => {
            o.portGroups.splice(i, 1);
            if (!o.portGroups.length) delete o.portGroups;
          });
        },
      })
    );

  // How the group sits on the faceplate (DESIGN.md 4.5). Once blocks are placed in the designer, order is set there.
  const placed = groups.some(isPlaced);
  const layoutRow = (group, i) =>
    h(
      'div',
      { class: 'item-row layout-row' },
      h('span', { class: 'hint', text: 'Layout' }),
      select(`pg.${i}.rows`, arrangementOf(group), arrangementChoices(group),
        (v) => edit((o) => { setArrangement(o.portGroups[i], v); }), { 'aria-label': 'Arrangement', title: 'How the ports of this block are arranged', style: '--w:2.6' }),
      select(`pg.${i}.order`, groupOrder(group), [['down', 'Down'], ['across', 'Across']],
        (v) => edit((o) => setOrDelete(o.portGroups[i], 'order', v === 'across' ? v : null)),
        { 'aria-label': 'Numbering', title: 'How the ports are numbered. Down: 1 above 2, 3 above 4. Across: 1, 2, 3 along the top row.', disabled: ['row', 'column'].includes(arrangementOf(group)), style: '--w:1.4' }),
      select(`pg.${i}.face`, group.face || '', [['', 'Any side'], ['front', 'Front'], ['rear', 'Rear']], setGroup(i, 'face'), { 'aria-label': 'Side of the device', title: 'Which side of the device these ports are on', style: '--w:1.9' }),
      placed ? null : h('button', { type: 'button', class: 'icon-button small', text: '←', title: 'Move this block left', 'aria-label': 'Move this block left', disabled: i === 0,
        onclick: () => edit((o) => { moveGroup(o, group.id, -1); }) }),
      placed ? null : h('button', { type: 'button', class: 'icon-button small', text: '→', title: 'Move this block right', 'aria-label': 'Move this block right', disabled: i === groups.length - 1,
        onclick: () => edit((o) => { moveGroup(o, group.id, 1); }) })
    );

  // Transceivers for a whole block of cages at once (DESIGN.md 4.5.1); single ports are set under per-port details.
  const transceiverRow = (group, i) => {
    if (isTemplate || !isCage(group.connector)) return null;
    const mine = expandPorts(obj).filter((p) => p.group === group.id);
    const fitted = mine.filter((p) => p.xcvr);
    const kinds = [...new Set(fitted.map((p) => p.xcvr))];
    const value = !fitted.length ? '' : fitted.length === mine.length && kinds.length === 1 ? kinds[0] : 'mixed';
    return h(
      'div',
      { class: 'item-row layout-row' },
      h('span', { class: 'hint', text: 'Modules' }),
      select(`pg.${i}.xcvr`, value,
        [['', 'No transceivers'], ...(value === 'mixed' ? [['mixed', `Transceivers in ${fitted.length} of ${mine.length} ports`]] : []), ...transceiverChoices(config).map((c) => [c, `${c} transceiver in every port`])],
        (v) => v !== 'mixed' && edit((o) => { setTransceiver(o, group.id, v || null); }),
        { 'aria-label': 'Transceivers in this group', title: `Say that these ${group.connector} ports hold transceivers, such as ${group.connector} to RJ45. Cables then match what the transceiver presents.`, style: '--w:4' })
    );
  };

  const shorthand = h('input', {
    type: 'text', name: 'port-shorthand', autocomplete: 'off', 'aria-label': 'Add ports from text',
    placeholder: 'e.g. 2x10G RJ45, 1x1G RJ45 (IPMI)',
  });
  const addShorthand = () => {
    if (!shorthand.value.trim()) return;
    const { groups: parsed, errors } = parsePortShorthand(shorthand.value, config);
    if (errors.length) return actions.warn(errors.join(' '));
    edit((o) => (o.portGroups ??= []).push(...parsed.map((g) => ({ id: newId('g'), ...g }))));
  };
  shorthand.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addShorthand();
    }
  });

  const ports = isTemplate ? [] : expandPorts(obj);
  const setPort = (id, key) => (value) => edit((o) => {
    o.ports ??= {};
    o.ports[id] ??= {};
    setOrDelete(o.ports[id], key, value);
    if (!Object.keys(o.ports[id]).length) delete o.ports[id];
    if (!Object.keys(o.ports).length) delete o.ports;
  });
  const hasPortDetails = has(obj.ports) && Object.keys(obj.ports).length > 0;

  return collapsible(
    'ports', 'Ports', groups.length > 0,
    groups.length ? h('p', { class: 'summary', text: describePortGroups(obj) }) : null,
    groups.map((group, i) => [groupRow(group, i), layoutRow(group, i), transceiverRow(group, i)]),
    groups.length ? faceplate(obj, isTemplate ? null : site) : null,
    h('div', { class: 'item-row' },
      h('button', { type: 'button', class: 'small', text: 'Design layout…', title: 'Place the port blocks where they sit on the device, split blocks, and name or mark single ports',
        onclick: () => actions.designLayout(isTemplate ? 'template' : 'device', obj.id) }),
      !isTemplate && modelNote(site, obj) ? h('span', { class: 'hint', text: modelNote(site, obj) }) : null),
    !isTemplate && transceiverCounts(obj).length
      ? h('p', { class: 'hint', text: `Transceivers fitted: ${transceiverCounts(obj).map(([c, n]) => `${n} × ${c}`).join(', ')}.` })
      : null,
    h('div', { class: 'item-row' }, shorthand, h('button', { type: 'button', class: 'small', text: 'Add ports', onclick: addShorthand })),
    isTemplate || !site ? null : lagsOf(site, obj).map((lag) => h('p', { class: 'hint', text: `Bond ${lag.name}: port${lag.ports.length === 1 ? '' : 's'} ${lag.ports.map((p) => p.name).join(', ')}${lag.peers.length ? ` → ${lag.peers.join(', ')}` : ''}` })),
    ports.length
      ? collapsible(
          'port-details', 'Per-port details', hasPortDetails,
          h('p', { class: 'hint', text: 'VLAN: one number, or a list such as 10,20-25 for a trunk. Bond: give ports that are aggregated together (LACP) the same name, for example bond0.' }),
          h('div', { class: `port-grid${ports.some((p) => isCage(p.cage)) ? ' with-xcvr' : ''}` },
            ['Port', 'Role', 'IP', 'MAC', 'VLAN', 'Bond', ...(ports.some((p) => isCage(p.cage)) ? ['Transceiver'] : [])].map((label) => h('span', { class: 'port-grid-head', text: label })),
            ports.map((port) => {
              const own = obj.ports?.[port.id] || {};
              const cell = (key, placeholder) =>
                textInput(`port.${port.id}.${key}`, own[key], setPort(port.id, key), { placeholder, 'aria-label': `${port.name} ${key}` });
              const groupRole = groups.find((g) => g.id === port.group)?.role || 'data';
              const role = port.role === 'power' ? h('span', { class: 'hint', text: 'Power' }) : select(`port.${port.id}.role`, port.role, SINGLE_PORT_ROLES.map((r) => [r, roleName(r)]),
                (v) => setPort(port.id, 'role')(v === groupRole ? null : v), { 'aria-label': `${port.name} role` });
              const xcvr = !ports.some((p) => isCage(p.cage)) ? []
                : [isCage(port.cage)
                    ? select(`port.${port.id}.xcvr`, port.xcvr || '', [['', '—'], ...transceiverChoices(config).map((c) => [c, c])],
                        (v) => edit((o) => { setTransceiver(o, port.id, v || null); }), { 'aria-label': `${port.name} transceiver`, title: `A transceiver fitted in this ${port.cage} port` })
                    : h('span')];
              return [cell('name', port.name), role, cell('ip', ''), cell('mac', ''), cell('vlan', ''), port.role === 'power' ? h('span') : cell('lag', ''), ...xcvr];
            }))
        )
      : null
  );
}

function connectionsSection(device, site, config, actions, editable) {
  const cables = cablesOf(site, device.id);
  const mine = (c) => (c.a.device === device.id ? [c.a, c.b] : [c.b, c.a]);
  const rows = cables.map((cable) => {
    const [here, there] = mine(cable);
    const far = farEndFrom(site, cable, device.id);
    const through = traceCable(site, cable).length > 1;
    const warning = mismatch(site, config, cable);
    return h(
      'tr',
      { class: 'clickable', tabindex: 0, title: 'Show this cable',
        onclick: () => actions.select({ type: 'cable', id: cable.id }),
        onkeydown: (e) => e.key === 'Enter' && actions.select({ type: 'cable', id: cable.id }) },
      h('td', { text: portOf(site, here)?.name ?? '—' }),
      h('td', null, warning ? h('span', { class: 'warn-mark', title: warning, text: '⚠ ' }) : null, cable.label || ''),
      h('td', { text: endLabel(site, there) }),
      h('td', { text: through ? endLabel(site, far) : '' }),
      h('td', { text: [isPowerCable(cable) && 'Power', cable.type, cable.length].filter(Boolean).join(' ') })
    );
  });

  let connect = null;
  if (editable) {
    const free = socketChoices(site, device).filter((c) => !c.taken);
    const from = select('connect-from', '', [['', device.portGroups?.length ? 'No specific port' : 'No ports defined'], ...free.map((c) => [endKey(c.end), c.label])], () => {});
    connect = h(
      'div',
      { class: 'item-row' },
      from,
      h('button', { type: 'button', class: 'small', text: 'Connect to…', title: 'Then click the device at the other end',
        onclick: () => actions.startCabling(endFromKey(device.id, from.value)) }),
      h('button', { type: 'button', class: 'small', text: 'Explore cabling', title: 'See this device and everything cabled to it, port by port',
        onclick: () => actions.explore(device.id) })
    );
  }
  const body = [
    rows.length
      ? h('table', { class: 'items' },
          h('thead', null, h('tr', null, ['Port', 'Cable', 'To', 'Far end', ''].map((t) => h('th', { text: t })))),
          h('tbody', null, rows))
      : null,
    connect,
  ];
  if (!editable) return section('Connections', body);
  return collapsible('connections', `Connections${cables.length ? ` (${cables.length})` : ''}`, cables.length > 0, body);
}

// ---- cable ---------------------------------------------------------------

/** Swatches for the site's named cable colours, plus any other colour. */
function colourPicker(cable, config, onPick) {
  const swatch = (value, label) =>
    h('button', {
      type: 'button', class: `colour${(cable.color || '') === value ? ' selected' : ''}`, title: label, 'aria-label': label,
      'aria-pressed': String((cable.color || '') === value), 'data-colour': value,
      style: value ? `background:${cableColor({ color: value })}` : null, text: value ? '' : '—',
      onclick: () => onPick(value),
    });
  const custom = Boolean(cable.color) && !config.cableColors.includes(cable.color);
  return h(
    'div',
    { class: 'colours' },
    swatch('', 'Default colour'),
    config.cableColors.map((name) => swatch(name, name[0].toUpperCase() + name.slice(1))),
    h('input', {
      type: 'color', name: 'cable-color-custom', class: custom ? 'selected' : '', title: 'Any other colour', 'aria-label': 'Any other colour',
      value: /^#[0-9a-f]{6}$/i.test(cable.color || '') ? cable.color : '#888888',
      onchange: (e) => onPick(e.target.value),
    })
  );
}

/** "About 3.5 m" worked out from where the two ends are, when the layout says. */
function lengthHint(cable, site, config) {
  const metres = estimateLength(site, config, cable);
  return metres == null ? null : h('p', { class: 'hint', title: 'Up the rack, across the tops of the racks along the floor grid and down again, plus slack. Change the allowances with "measure" in config.json.',
    text: `Estimated from positions: about ${metres} m.` });
}

function cableForm(cable, site, config, actions) {
  const { change, warn } = actions;
  const edit = (fn) => change((draft) => fn(draft.cables.find((c) => c.id === cable.id), draft));
  const set = (key) => (value) => edit((c) => setOrDelete(c, key, value));
  const warning = mismatch(site, config, cable);
  const fix = editableFix(site, config, cable);
  const legs = breakoutLegs(site, cable);

  const endRow = (which, title) => {
    const end = cable[which];
    const device = site.devices.find((d) => d.id === end.device);
    if (!device) return row(title, h('span', { text: '(missing device)' }));
    const choices = socketChoices(site, device, cable.id);
    return h(
      'div',
      { class: 'form-row' },
      h('span', { text: title }),
      h(
        'div',
        { class: 'end-controls' },
        h('button', { type: 'button', class: 'small link', text: device.name, title: 'Show this device', onclick: () => actions.select({ type: 'device', id: device.id }) }),
        select(`cable-${which}`, endKey(end), [['', 'No specific port'], ...choices.filter((c) => !c.taken).map((c) => [endKey(c.end), c.label])], (key) => {
          let error;
          const ok = edit((c, draft) => {
            error = setCableEnd(draft, c.id, which, endFromKey(device.id, key));
            return !error;
          });
          if (!ok) {
            warn(error);
            actions.refresh();
          }
        }, { 'aria-label': `${title} port` })
      )
    );
  };

  return h(
    'form',
    { class: 'form', onsubmit: (e) => e.preventDefault() },
    warning ? h('p', { class: 'alert', style: `border-color:${config.severities.warning}`, text: `Connector mismatch: ${warning}.` }) : null,
    fix ? h('div', { class: 'form-actions' }, h('button', {
      type: 'button', text: `Fit a ${fix.connector} transceiver in ${fix.name}`,
      title: 'Record that this port holds a transceiver, which is what the cable plugs into',
      onclick: () => change((draft) => { setTransceiver(draft.devices.find((d) => d.id === fix.device), fix.port, fix.connector); }),
    })) : null,
    legs.length ? h('p', { class: 'hint', text: `Leg ${cable.breakout.lane} of a ${cable.breakout.of}-way breakout cable. All legs share the trunk port; changing it moves every leg.` }) : null,
    endRow('a', legs.length ? 'Trunk' : 'From'),
    endRow('b', legs.length ? 'Leg to' : 'To'),
    legs.length > 1
      ? h('div', { class: 'form-row' }, h('span', { text: 'Other legs' }),
        h('ul', { class: 'plain-list bay-list' }, legs.filter((c) => c.id !== cable.id).map((c) =>
          h('li', {}, h('button', {
            type: 'button', class: 'small link', text: `${c.breakout.lane}: ${endLabel(site, c.b)}`,
            onclick: () => actions.select({ type: 'cable', id: c.id }),
          })))))
      : null,
    row('Label', textInput('cable-label', cable.label, set('label'))),
    row('Type', select('cable-type', cable.type, [['', '—'], ...config.cableTypes.map((x) => [x, x])], set('type'))),
    h('div', { class: 'form-row' }, h('span', { text: 'Colour' }), colourPicker(cable, config, set('color'))),
    row('Length', textInput('cable-length', cable.length, set('length'), { placeholder: 'e.g. 2m' })),
    lengthHint(cable, site, config),
    row('Label at from', textInput('cable-labelA', cable.labelA, set('labelA'), { placeholder: 'If the ends are labelled differently' })),
    row('Label at to', textInput('cable-labelB', cable.labelB, set('labelB'))),
    row('Notes', h('textarea', { name: 'cable-notes', rows: 2, text: cable.notes ?? '', onchange: (e) => set('notes')(e.target.value.trim()) })),
    h('div', { class: 'form-actions' },
      legs.length && legs.length < cable.breakout.of && actions.continueBreakout
        ? h('button', { type: 'button', text: `Add a leg (${legs.length} of ${cable.breakout.of} used)`, title: 'Then click the device the next leg goes to', onclick: () => actions.continueBreakout(cable.id) })
        : null,
      legs.length > 1
        ? h('button', { type: 'button', class: 'danger', text: `Delete all ${legs.length} legs`, onclick: () => change((draft) => removeBreakout(draft, cable)) })
        : null,
      h('button', { type: 'button', class: 'danger', text: legs.length ? 'Delete this leg' : 'Delete cable', onclick: () => change((draft) => removeCable(draft, cable.id)) }))
  );
}

function cableSummary(cable, site, config) {
  const warning = mismatch(site, config, cable);
  return [
    warning ? h('p', { class: 'alert', style: `border-color:${config.severities.warning}`, text: `Connector mismatch: ${warning}.` }) : null,
    fields([
      ['From', endLabel(site, cable.a)], ['To', endLabel(site, cable.b)], ['Label', cable.label],
      ['Breakout', cable.breakout && `Leg ${cable.breakout.lane} of ${cable.breakout.of}`],
      ['Type', cable.type], ['Colour', cable.color], ['Length', cable.length],
      ['Label at from', cable.labelA], ['Label at to', cable.labelB],
    ]),
    has(cable.notes) ? h('p', { class: 'notes', text: cable.notes }) : null,
  ];
}

// ---- device --------------------------------------------------------------

/** Power draw for a device; capacity, feed and present load for a PDU. */
/** A planned move: where the device is going, with buttons to carry it out or drop the plan. */
const editableFix = (site, config, cable) => transceiverFix(site, config, cable);

function plannedMoveRows(device, site, actions) {
  if (!canPlanMove(device)) return [];
  if (!device.planned) {
    return [h('div', { class: 'form-row' }, h('span', { text: 'Planned move' }),
      h('button', { type: 'button', text: 'Plan a move…', title: 'Record where this device is going, without moving it yet. Alt+drag in the rack view does the same.',
        onclick: () => actions.planMove(device.id) }))];
  }
  const rack = site.racks.find((r) => r.id === device.planned.rack);
  const blockers = plannedBlockers(site, device);
  return [
    h('div', { class: 'planned-move' },
      h('strong', { text: `Planned move to ${rack ? `rack ${rack.name}` : 'a missing rack'} U${device.planned.u}` }),
      blockers.length
        ? h('p', { class: 'hint', text: `In the way now: ${blockers.map((d) => d.name).join(', ')}.` })
        : null,
      h('div', { class: 'form-actions' },
        h('button', { type: 'button', class: 'primary', text: 'Carry out move', disabled: blockers.length > 0 || !rack,
          title: blockers.length ? 'The space is still in use' : 'The device has been moved: put it at its planned place',
          onclick: () => actions.carryOutMove(device.id) }),
        h('button', { type: 'button', text: 'Change…', onclick: () => actions.planMove(device.id) }),
        h('button', { type: 'button', text: 'Cancel plan', onclick: () => actions.cancelMove(device.id) }))),
  ];
}

function powerRows(device, site, edit, reject) {
  const wattInput = (name, key, title) =>
    h('input', {
      type: 'number', name, min: 0, step: 1, value: device[key] ?? '', title, placeholder: 'Optional',
      onchange: (e) => {
        const value = e.target.value === '' ? null : Number(e.target.value);
        if (value != null && !(value >= 0)) return reject('Watts cannot be negative.');
        edit((d) => setOrDelete(d, key, value || null));
      },
    });
  const weightRow = row('Weight (kg)', h('input', {
    type: 'number', name: 'weightKg', min: 0, step: 'any', value: device.weightKg ?? '', placeholder: 'Optional', title: 'For the rack’s total weight',
    onchange: (e) => {
      const value = e.target.value === '' ? null : Number(e.target.value);
      if (value != null && !(value >= 0)) return reject('Weight cannot be negative.');
      edit((d) => setOrDelete(d, 'weightKg', value || null));
    },
  }));
  if (isPowerSource(device)) {
    const load = loadOf(site, device);
    const upstream = feedsOf(site, device);
    const over = device.capacityW > 0 && load.watts > device.capacityW;
    return [
      row('Capacity (W)', wattInput('capacityW', 'capacityW', 'The most this PDU can supply')),
      row('Feed', textInput('feed', device.feed, (v) => edit((d) => setOrDelete(d, 'feed', v)), { placeholder: 'e.g. A', title: 'Which supply this PDU is on, to check that a device’s supplies are on different feeds' })),
      load.devices.length
        ? h('p', { class: `hint${over ? ' over' : ''}`, text:
          `Carrying ${formatWatts(load.watts)}${device.capacityW > 0 ? ` of ${formatWatts(device.capacityW)}` : ''} for ${load.devices.length} device${load.devices.length === 1 ? '' : 's'}`
          + `${load.unknown ? ` (${load.unknown} with no power draw recorded)` : ''}.` })
        : null,
      upstream.length ? h('p', { class: 'hint', text: `Fed from ${upstream.map((f) => f.name).join(', ')}; this load counts towards theirs.` }) : null,
      weightRow,
    ];
  }
  const feeds = feedsOf(site, device);
  return [
    row('Power draw (W)', wattInput('powerW', 'powerW', 'What this device draws, for rack and PDU totals')),
    device.powerW > 0 ? h('p', { class: 'hint', text: `About ${btuPerHour(device.powerW).toLocaleString()} BTU/h of heat.` }) : null,
    weightRow,
    feeds.length ? h('p', { class: 'hint', text: `Powered from ${feeds.map((f) => f.name + (f.feed ? ` (feed ${f.feed})` : '')).join(', ')}.` }) : null,
  ];
}

/** Node bays: turns a device into a multi-node chassis and lists what is in each bay. */
function baysSection(device, site, actions, reject) {
  const { change } = actions;
  const rows = bayRows(device);
  const cols = bayCols(device);
  const nodes = nodesOf(site, device.id);
  const resize = (r, c) => {
    let error;
    change((draft) => {
      error = setBays(draft, device.id, r, c);
      return !error;
    });
    if (error) reject(error);
  };
  const dimension = (name, value, label, apply) =>
    numberInput(name, value, (v) => (Number.isInteger(v) && v >= 0 && v <= 12 ? apply(v) : reject('Use a whole number from 0 to 12.')),
      { min: 0, max: 12, 'aria-label': label, title: label, style: '--w:1' });
  return collapsible(
    'bays', 'Node bays', isChassis(device),
    h('p', { class: 'hint', text: isChassis(device)
      ? 'Each bay holds a node: a device with its own hardware, ports and cables.'
      : 'For a multi-node chassis or blade enclosure, say how its bays are arranged.' }),
    h('div', { class: 'item-row' },
      h('span', { class: 'hint', text: 'Rows' }), dimension('bays-rows', rows, 'Rows of bays', (v) => resize(v, cols || (v ? 1 : 0))),
      h('span', { class: 'hint', text: 'Across' }), dimension('bays-cols', cols, 'Bays in each row', (v) => resize(rows || (v ? 1 : 0), v))),
    isChassis(device)
      ? h('ul', { class: 'bay-list' }, Array.from({ length: bayCount(device) }, (_, i) => {
          const bay = i + 1;
          const node = nodes.find((n) => n.bay === bay);
          return h('li', null, h('span', { class: 'hint', text: `Bay ${bay}` }), node
            ? h('button', { type: 'button', class: 'link', text: node.name, onclick: () => actions.select({ type: 'device', id: node.id }) })
            : h('button', { type: 'button', class: 'small', text: 'Add node', onclick: () => {
                let made;
                change((draft) => { made = addNode(draft, device.id, bay); });
                if (made) actions.select({ type: 'device', id: made.id });
              } }));
        }))
      : null
  );
}

// ---- links out and history ----------------------------------------------

/** Buttons that open the device's IPMI page and other links in a new tab. */
function linkBar(device, config) {
  const links = deviceLinks(device, config);
  if (!links.length) return null;
  return h('p', { class: 'link-bar' }, links.map((l) =>
    h('a', { class: 'link-out', href: l.url, target: '_blank', rel: 'noopener noreferrer', title: l.url, text: `${l.label} ↗` })));
}

function linksSection(device, edit, config) {
  const own = device.links || [];
  const patterns = (config.links || []).filter((l) => l && typeof l.url === 'string');
  const values = linkValues(device);
  const waiting = patterns.filter((l) => !fillPattern(l.url, values)).map((l) => l.label || l.url);
  const setLink = (i, key) => (value) => edit((d) => setOrDelete(d.links[i], key, value));
  return collapsible(
    'links', 'Links', own.length > 0,
    waiting.length
      ? h('p', { class: 'hint', text: `${waiting.join(', ')}: appears once this device records what the link needs (for IPMI, an IP address on its IPMI port).` })
      : null,
    own.map((link, i) => h(
      'div', { class: 'item-row' },
      textInput(`links.${i}.label`, link.label, setLink(i, 'label'), { placeholder: 'Label', 'aria-label': 'Label', style: '--w:2' }),
      textInput(`links.${i}.url`, link.url, setLink(i, 'url'), { placeholder: 'https://…', 'aria-label': 'Address', style: '--w:4' }),
      h('button', { type: 'button', class: 'icon-button small', text: '×', 'aria-label': 'Remove link', title: 'Remove',
        onclick: () => edit((d) => { d.links.splice(i, 1); if (!d.links.length) delete d.links; }) })
    )),
    own.some((l) => l.url && !safeUrl(l.url)) ? h('p', { class: 'hint', text: 'A link is shown only when its address starts with https://, http:// or ssh://.' }) : null,
    h('button', { type: 'button', class: 'small', text: 'Add link', onclick: () => edit((d) => { (d.links ??= []).push({}); }) })
  );
}

const shortDate = (iso) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? String(iso ?? '') : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};

/** Saved changes that mention this item. */
function historySection(site, id) {
  const lines = historyFor(site, id);
  if (!lines.length) return null;
  return h('details', { class: 'inspector-section' },
    h('summary', null, h('h3', { text: `History (${lines.length})` })),
    h('ul', { class: 'history-lines' }, lines.slice(0, 50).map((l) =>
      h('li', null, h('span', { class: 'history-when', text: `${shortDate(l.at)}${l.by ? ` · ${l.by}` : ''}` }), h('span', { text: l.text })))),
    lines.length > 50 ? h('p', { class: 'hint', text: `${lines.length - 50} older changes are in History at the bottom of the page.` }) : null);
}

function deviceForm(device, site, config, actions) {
  const { change, warn } = actions;
  const rack = site.racks.find((r) => r.id === device.rack);
  const racked = Boolean(rack) && isRacked(device);
  const zero = Boolean(rack) && isZeroU(device);
  const host = hostOf(site, device);
  const chassisList = site.devices.filter((d) => isChassis(d) && d.id !== device.id);
  const template = site.templates.find((t) => t.id === device.template);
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

  return [
    h(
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
      host
        ? [
            row('Chassis', select('chassis', host.id, [['', 'None (unracked)'], ...chassisList.map((c) => [c.id, c.name])], (id) => {
              if (!id) return edit((d, draft) => removeFromChassis(draft, d.id));
              const target = site.devices.find((d) => d.id === id);
              const bay = freeBays(site, target, device.id)[0];
              if (bay == null) return reject(`${target.name} has no free bay.`);
              edit((d, draft) => { setBay(draft, d.id, id, bay); });
            })),
            row('Bay', select('bay', String(device.bay ?? ''), freeBays(site, host, device.id).map((b) => [String(b), `Bay ${b}`]),
              (bay) => edit((d, draft) => { setBay(draft, d.id, host.id, Number(bay)); }))),
            h('p', { class: 'hint', text: locationText(site, device) }),
          ]
        : null,
      host ? null : row('Rack', select('rack', racked || zero ? rack.id : '', [['', 'Unracked'], ...site.racks.map((r) => [r.id, r.name])], (rackId) => {
        if (!rackId) return edit((d, draft) => unrackDevice(draft, d.id));
        // A zero-U device (or one made to be) stays on the side of whichever rack it goes to.
        if (zero || device.mount) return edit((d, draft) => mountZeroU(draft, d.id, rackId, d.mount));
        const target = site.racks.find((r) => r.id === rackId);
        const size = { height: deviceHeight(device), face: deviceFace(device), ignoreId: device.id };
        const u = firstFit(site, config, target, size);
        if (u == null) return reject(`Rack ${target.name} has no free space for ${device.name}.`);
        move(rackId, u);
      })),
      (racked || zero) && !isChassis(device)
        ? row('Mounting', select('mount', zero ? device.mount : 'u',
            [['u', 'In rack units'], ['left', 'Zero-U, left side'], ['right', 'Zero-U, right side']], (mount) => {
              if (mount !== 'u') return edit((d, draft) => mountZeroU(draft, d.id, rack.id, mount));
              const u = firstFit(site, config, rack, { height: deviceHeight(device), face: deviceFace(device), ignoreId: device.id });
              if (u == null) return reject(`Rack ${rack.name} has no free space for ${device.name}.`);
              move(rack.id, u);
            }, { title: 'Zero-U: fixed to the side of the rack, such as a vertical PDU. It takes no rack units.' }))
        : null,
      racked
        ? row('Position (U)', numberInput('u', device.u, (u) =>
            isWhole(u) ? move(rack.id, u) : reject('Position must be a whole number.'),
            { max: rackHeight(rack, config) }))
        : null,
      !host && !racked && !isChassis(device) && chassisList.length
        ? row('In a chassis', select('into-chassis', '', [['', 'No'], ...chassisList.map((c) => [c.id, c.name])], (id) => {
            const target = site.devices.find((d) => d.id === id);
            const bay = target && freeBays(site, target, device.id)[0];
            if (bay == null) return reject(`${target?.name ?? 'That chassis'} has no free bay.`);
            edit((d, draft) => { setBay(draft, d.id, id, bay); });
          }))
        : null,
      host || zero ? null : row('Height (U)', numberInput('height', deviceHeight(device), (height) => {
        if (!isWhole(height)) return reject('Height must be a whole number of at least 1.');
        if (racked) return move(rack.id, device.u, height);
        edit((d) => setOrDelete(d, 'height', height === 1 ? null : height));
      })),
      host || zero ? null : row('Depth', select('face', deviceFace(device), [['full', 'Full depth'], ['front', 'Front half'], ['rear', 'Rear half']], (face) =>
        edit((d, draft) => {
          setOrDelete(d, 'face', face === 'full' ? null : face);
          // Going back to full depth may collide with a device on the other face.
          if (isRacked(d) && !placeDevice(draft, config, d.id, d.rack, d.u)) return false;
        }) || reject(`${device.name} cannot be full depth here; the other side is occupied.`))),
      ...plannedMoveRows(device, site, actions),
      ...powerRows(device, site, edit, reject),
      row('Notes', h('textarea', { name: 'notes', rows: 3, text: device.notes ?? '', onchange: (e) => set('notes')(e.target.value.trim()) })),
      template ? h('p', { class: 'hint', text: `Made from template “${template.name}”.` }) : null,
      h(
        'div',
        { class: 'form-actions' },
        device.status === 'planned'
          ? h('button', { type: 'button', class: 'primary', text: 'Mark as installed', title: 'This device is now in place: set its status to In service', onclick: () => edit((d) => { d.status = 'in-service'; }) })
          : null,
        h('button', { type: 'button', text: 'Label', title: 'Print a label for this device', onclick: () => actions.deviceLabels([device.id]) }),
        h('button', { type: 'button', text: 'Duplicate', onclick: () => {
          let copy;
          change((draft) => { copy = duplicateDevice(draft, device.id); });
          if (copy) actions.select({ type: 'device', id: copy.id });
        } }),
        h('button', { type: 'button', text: 'Save as template', title: 'Reuse this model for new devices', onclick: () => {
          let made;
          change((draft) => { made = saveAsTemplate(draft, device.id); });
          if (made) actions.select({ type: 'template', id: made.id });
        } }),
        racked ? h('button', { type: 'button', text: 'Unrack', onclick: () => edit((d, draft) => unrackDevice(draft, d.id)) }) : null,
        h('button', { type: 'button', class: 'danger', text: 'Delete', onclick: () => actions.deleteDevice(device.id) })
      )
    ),
    h(
      'form',
      { class: 'form', onsubmit: (e) => e.preventDefault() },
      host || (!isChassis(device) && ['pdu', 'switch', 'patch-panel', 'blank'].includes(device.kind)) ? null : baysSection(device, site, actions, reject),
      assetSection(device, edit, false, () => actions.modelChanged(device.id)),
      hardwareSection(device, edit, config, false),
      portsSection(device, edit, { site, config, actions, isTemplate: false }),
      linksSection(device, edit, config)
    ),
    h('div', { class: 'form' }, connectionsSection(device, site, config, actions, true)),
  ];
}

// ---- template ------------------------------------------------------------

function templateForm(template, site, config, actions) {
  const { change, warn } = actions;
  const edit = (fn) => change((draft) => fn(draft.templates.find((t) => t.id === template.id), draft));
  const set = (key) => (value) => edit((t) => setOrDelete(t, key, value));
  const reject = (message) => {
    warn(message);
    actions.refresh();
  };
  const linked = site.devices.filter((d) => d.template === template.id);

  return [
    h(
      'form',
      { class: 'form', onsubmit: (e) => e.preventDefault() },
      row('Name', textInput('template-name', template.name, (v) => (v ? set('name')(v) : reject('A template needs a name.')))),
      row('Kind', select('template-kind', template.kind || 'other', config.kinds.map((k) => [k.id, k.label]), set('kind'))),
      row('Height (U)', numberInput('template-height', deviceHeight(template), (height) =>
        isWhole(height) ? edit((t) => setOrDelete(t, 'height', height === 1 ? null : height)) : reject('Height must be a whole number of at least 1.'))),
      actions.library ? null : h('p', { class: 'hint', text: `${linked.length} device${linked.length === 1 ? ' was' : 's were'} made from this template. Editing the template does not change them until you apply it.` }),
      h(
        'div',
        { class: 'form-actions' },
        actions.library ? h('button', { type: 'button', text: 'Duplicate', onclick: () => actions.duplicateTemplate(template.id) })
        : h('button', { type: 'button', text: 'Apply to devices…', disabled: linked.length === 0, onclick: async () => {
          const ids = await checkDialog({
            title: `Apply “${template.name}” to which devices?`,
            text: 'Kind, height, model and hardware on the ticked devices will be replaced by the template’s, and its port blocks added or updated. Port blocks added to a device, ports in use, names, serials, addresses and notes are kept.',
            items: linked.map((d) => ({ id: d.id, label: d.name, detail: locationText(site, d) })),
          });
          if (!ids?.length) return;
          let result;
          change((draft) => { result = applyTemplate(draft, config, template.id, ids); });
          if (result.heightSkipped.length) warn(`Height was not changed where the device would no longer fit: ${result.heightSkipped.join(', ')}.`);
          if (result.portsKept.length) warn(`${result.portsKept.slice(0, 3).join('. ')}${result.portsKept.length > 3 ? ` and ${result.portsKept.length - 3} more` : ''}.`);
        } }),
        h('button', { type: 'button', class: 'danger', text: 'Delete template', onclick: async () => {
          const ok = linked.length === 0 || await confirmAction(
            `Delete template “${template.name}”?`, `The ${linked.length} device${linked.length === 1 ? '' : 's'} made from it will be kept unchanged.`, 'Delete template');
          if (ok) change((draft) => removeTemplate(draft, template.id));
        } })
      )
    ),
    h(
      'form',
      { class: 'form', onsubmit: (e) => e.preventDefault() },
      assetSection(template, edit, true),
      hardwareSection(template, edit, config, true),
      portsSection(template, edit, { site, config, actions, isTemplate: true })
    ),
  ];
}

// ---- rack ----------------------------------------------------------------

/** Totals for a rack: recorded weight, power draw and the heat that goes with it. */
function rackLoadHint(site, rack) {
  const watts = rackWatts(site, rack.id);
  const weight = rackWeight(site, rack.id);
  const parts = [
    weight ? `${weight} kg${rack.maxWeightKg ? ` of ${rack.maxWeightKg} kg` : ''}` : null,
    watts ? `${formatWatts(watts)}, about ${btuPerHour(watts).toLocaleString()} BTU/h of heat` : null,
  ].filter(Boolean);
  return parts.length ? h('p', { class: `hint${rack.maxWeightKg && weight > rack.maxWeightKg ? ' over' : ''}`, text: `Recorded for this rack: ${parts.join('; ')}.` }) : null;
}

function rackForm(rack, site, config, actions) {
  const { change, warn } = actions;
  const edit = (fn) => change((draft) => fn(draft.racks.find((r) => r.id === rack.id), draft));
  const reject = (message) => {
    warn(message);
    actions.refresh();
  };
  const count = site.devices.filter((d) => d.rack === rack.id).length;
  const rows = rowList(site);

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
    row('Row', select('rack-row', rows.some((e) => e.row.id === rack.row) ? rack.row : '',
      [['', rows.length ? 'Unassigned' : 'No rooms yet — add one in the Floor view'], ...rows.map((e) => [e.row.id, rowName(e)])],
      (v) => change((draft) => moveRack(draft, rack.id, v || null)), { disabled: rows.length === 0 })),
    row('Front faces', select('rack-facing', rack.facing ?? '', [['', 'Not recorded'], ['up', 'Top of the floor plan'], ['down', 'Bottom of the floor plan'], ['left', 'Left'], ['right', 'Right']],
      (v) => edit((r) => setOrDelete(r, 'facing', v || null)), { title: 'Which way the front of the rack points on the Floor view; its front edge is marked there' })),
    row('Weight limit (kg)', h('input', {
      type: 'number', name: 'rack-max-weight', min: 0, step: 'any', value: rack.maxWeightKg ?? '', placeholder: 'Optional', title: 'The most this rack may hold; going over is listed under Issues',
      onchange: (e) => edit((r) => setOrDelete(r, 'maxWeightKg', Number(e.target.value) > 0 ? Number(e.target.value) : null)),
    })),
    rackLoadHint(site, rack),
    row('Notes', h('textarea', { name: 'rack-notes', rows: 3, text: rack.notes ?? '', onchange: (e) => edit((r) => setOrDelete(r, 'notes', e.target.value.trim())) })),
    h(
      'div',
      { class: 'form-actions' },
      h('button', { type: 'button', text: 'Save as SVG', title: 'Save a picture of this rack as it is shown', onclick: () => actions.saveRackSvg(rack.id) }),
      h('button', { type: 'button', text: 'Labels', title: 'Print a label for every device in this rack', onclick: () => actions.rackLabels(rack.id) }),
      h('button', { type: 'button', text: 'Duplicate rack', title: 'A second rack with copies of these devices at the same positions, and the cables among them', onclick: () => actions.duplicateRack(rack.id) }),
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
/** Changes applied to every device of a multi-selection at once. */
function bulkForm(devices, site, config, actions) {
  const ids = devices.map((d) => d.id);
  const each = (fn) => actions.change((draft) => { for (const d of draft.devices) if (ids.includes(d.id)) fn(d, draft); });
  const common = (key) => (devices.every((d) => (d[key] ?? '') === (devices[0][key] ?? '')) ? devices[0][key] ?? '' : null);
  const mixed = [['\u0000', '(mixed — leave as they are)']];
  const pick = (name, key, options) => {
    const value = common(key);
    return select(name, value ?? '\u0000', [...(value === null ? mixed : []), ...options], (v) => v !== '\u0000' && each((d) => setOrDelete(d, key, v || null)));
  };
  const tags = [...new Set(devices.flatMap((d) => d.tags || []))].sort();
  return h(
    'form',
    { class: 'form', onsubmit: (e) => e.preventDefault() },
    h('p', { class: 'hint', text: 'Changes here apply to every selected device. Ctrl+click or Shift+click a device to add or remove it.' }),
    row('Status', pick('bulk-status', 'status', [['', '—'], ...config.statuses.map((x) => [x.id, x.label])])),
    row('Kind', pick('bulk-kind', 'kind', config.kinds.map((k) => [k.id, k.label]))),
    row('Owner', textInput('bulk-owner', common('owner') ?? '', (v) => each((d) => setOrDelete(d, 'owner', v)), { placeholder: common('owner') === null ? '(mixed)' : '' })),
    row('Add tag', textInput('bulk-tag', '', (v) => v && each((d) => { d.tags = [...new Set([...(d.tags || []), ...v.split(',').map((t) => t.trim()).filter(Boolean)])]; }), { placeholder: 'Type a tag, press Enter' })),
    tags.length
      ? row('Remove tag', select('bulk-untag', '', [['', 'Choose…'], ...tags.map((t) => [t, t])], (tag) => tag && each((d) => {
          const left = (d.tags || []).filter((t) => t !== tag);
          setOrDelete(d, 'tags', left.length ? left : null);
        })))
      : null,
    row('Warranty ends', textInput('bulk-warranty', common('warrantyEnds') ?? '', (v) => each((d) => setOrDelete(d, 'warrantyEnds', v)), { type: 'date' })),
    h(
      'div',
      { class: 'form-actions' },
      h('button', { type: 'button', text: 'Copy', title: 'Copy these devices and the cables between them (Ctrl+C), then paste with Ctrl+V', onclick: () => actions.copy(ids) }),
      h('button', { type: 'button', text: 'Cut', title: 'Cut these devices (Ctrl+X), then select a rack and press Ctrl+V to move them there', onclick: () => actions.cut(ids) }),
      h('button', { type: 'button', text: 'Print labels', onclick: () => actions.deviceLabels(ids) }),
      h('button', { type: 'button', text: 'Unrack', onclick: () => each((d, draft) => unrackDevice(draft, d.id)) }),
      h('button', { type: 'button', class: 'danger', text: `Delete ${devices.length}`, onclick: () => actions.deleteDevices(ids) })
    ),
    h('ul', { class: 'bulk-list' }, devices.slice(0, 40).map((d) =>
      h('li', null, h('button', { type: 'button', class: 'link', text: d.name, title: 'Select only this device', onclick: () => actions.select({ type: 'device', id: d.id }) }),
        h('span', { class: 'hint', text: ` ${locationText(site, d)}` }))),
      devices.length > 40 ? h('li', { class: 'hint', text: `…and ${devices.length - 40} more` }) : null)
  );
}

export function renderInspector(container, { site, config, selected, multi = [], editable, actions }) {
  const many = multi.map((id) => site.devices.find((d) => d.id === id)).filter(Boolean);
  if (many.length > 1) {
    container.hidden = false;
    return container.replaceChildren(
      h('button', { class: 'icon-button close', type: 'button', 'aria-label': 'Close details', onclick: () => actions.select(null), text: '×' }),
      h('h2', { class: 'inspector-title', text: `${many.length} devices selected` }),
      editable ? bulkForm(many, site, config, actions)
        : h('ul', { class: 'bulk-list' }, many.map((d) => h('li', { text: d.name })))
    );
  }
  const pick = (type, list) => selected?.type === type && list.find((x) => x.id === selected.id);
  const device = pick('device', site.devices);
  const rack = pick('rack', site.racks);
  const template = pick('template', site.templates);
  const cable = pick('cable', site.cables);
  container.hidden = !device && !rack && !template && !cable;
  if (container.hidden) return container.replaceChildren();

  const key = `${selected.type}:${selected.id}`;
  if (key !== userOpenFor) {
    userOpen.clear();
    userOpenFor = key;
  }

  const close = h('button', { class: 'icon-button close', type: 'button', 'aria-label': 'Close details', onclick: () => actions.select(null), text: '×' });
  let body;
  if (device) {
    const rackOfDevice = site.racks.find((r) => r.id === device.rack);
    body = [
      h('h2', { class: 'inspector-title', text: device.name }),
      h('p', { class: 'inspector-subtitle', text: locationText(site, device) }),
      linkBar(device, config),
      editable
        ? deviceForm(device, site, config, actions)
        : [summarySections(device, site, config), detailSections(device, site, config, actions)],
      historySection(site, device.id),
    ];
  } else if (cable) {
    const run = traceCable(site, cable);
    body = [
      h('h2', { class: 'inspector-title', text: cable.label ? `Cable ${cable.label}` : 'Cable' }),
      h('p', { class: 'inspector-subtitle', text: describeTrace(site, cable) }),
      run.length > 1 ? h('p', { class: 'hint', text: `Part of a run of ${run.length} cables through patch panels; the whole run is highlighted.` }) : null,
      editable ? cableForm(cable, site, config, actions) : cableSummary(cable, site, config),
    ];
  } else if (template) {
    body = [
      h('h2', { class: 'inspector-title', text: template.name }),
      h('p', { class: 'inspector-subtitle', text: 'Template' }),
      editable ? templateForm(template, site, config, actions) : null,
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

  if (pendingFocus) {
    container.querySelector(`[name="${CSS.escape(pendingFocus)}"]`)?.focus();
    pendingFocus = null;
  }
}
