// The Cables view's tabs (DESIGN.md 5.18): the cable schedule, addresses by
// network, VLANs, and the path between two devices.

import { endLabel } from '../model/cables.js';
import { newId } from '../model/ids.js';
import { addressGroups, findPath, parseCidr, portRows, vlanGroups } from '../model/network.js';
import { formDialog } from './dialog.js';
import { h } from './dom.js';
import { renderSchedule } from './schedule.js';

const TABS = [['cables', 'Cables'], ['addresses', 'Addresses'], ['vlans', 'VLANs'], ['path', 'Path']];

/** Rows for a CSV of every recorded address. */
export function addressCsv(site) {
  const rows = [['Network', 'IP', 'Device', 'Hostname', 'Port', 'Role', 'MAC', 'VLAN', 'Bond']];
  for (const group of addressGroups(site)) {
    for (const r of group.rows) rows.push([group.other ? '' : group.name, r.ip, r.deviceName, r.hostname, r.portName, r.role, r.mac, r.vlan, r.lag]);
  }
  return rows;
}

async function editNetwork(network, change) {
  const values = await formDialog({
    title: network?.id ? `Network ${network.name || network.cidr}` : 'Add a network',
    text: 'A named range of addresses. Addresses recorded on ports are listed under the network they fall in.',
    fields: [
      { name: 'name', label: 'Name', value: network?.name, placeholder: 'e.g. Servers' },
      { name: 'cidr', label: 'Range', value: network?.cidr, placeholder: 'e.g. 10.0.20.0/24' },
      { name: 'vlan', label: 'VLAN', value: network?.vlan, placeholder: 'Optional' },
      { name: 'notes', label: 'Notes', value: network?.notes, placeholder: 'Gateway, purpose…' },
    ],
  });
  if (!values) return 'cancelled';
  if (!parseCidr(values.cidr)) return 'The range must look like 10.0.20.0/24.';
  change((draft) => {
    draft.networks ??= [];
    const target = network?.id ? draft.networks.find((n) => n.id === network.id) : draft.networks[draft.networks.push({ id: newId('n') }) - 1];
    for (const key of ['name', 'cidr', 'vlan', 'notes']) {
      if (values[key]) target[key] = values[key];
      else delete target[key];
    }
  });
  return null;
}

function addresses(ctx) {
  const { site, editable, actions, words } = ctx;
  const match = (r) => words.every((w) => `${r.ip} ${r.deviceName} ${r.hostname} ${r.portName} ${r.mac} ${r.vlan} ${r.lag}`.toLowerCase().includes(w));
  const groups = addressGroups(site);
  const edit = async (network) => {
    const problem = await editNetwork(network, actions.change);
    if (problem && problem !== 'cancelled') actions.warn(problem);
  };
  const total = groups.reduce((n, g) => n + g.rows.length, 0);
  return [
    h('div', { class: 'schedule-bar' },
      h('span', { class: 'hint', text: `${total} address${total === 1 ? '' : 'es'} recorded on ports${words.length ? ' (filtered by the search)' : ''}` }),
      h('span', { class: 'spacer' }),
      editable ? h('button', { type: 'button', text: 'Add network', title: 'Name a range of addresses, to group them and see what is free', onclick: () => edit(null) }) : null,
      h('button', { type: 'button', text: 'Export CSV', disabled: total === 0, onclick: actions.exportAddresses })),
    total === 0 && !groups.length
      ? h('p', { class: 'hint no-racks', text: 'No addresses yet. Record an IP on a port under a device’s Ports → Per-port details.' })
      : null,
    groups.map((group) => {
      const rows = group.rows.filter(match);
      if (words.length && !rows.length) return null;
      const usage = group.size ? `${group.used} of ${group.size} used${group.nextFree ? ` · next free ${group.nextFree}` : ' · full'}` : `${group.rows.length} used`;
      return h('section', { class: 'net-group' },
        h('h3', null,
          h('span', { text: group.name }),
          group.cidr && group.cidr !== group.name ? h('span', { class: 'hint', text: ` ${group.cidr}` }) : null,
          group.vlan ? h('span', { class: 'hint', text: ` · VLAN ${group.vlan}` }) : null,
          group.other ? null : h('span', { class: 'hint', text: ` · ${usage}` }),
          group.network?.notes ? h('span', { class: 'hint', text: ` · ${group.network.notes}` }) : null,
          group.network && editable ? h('button', { type: 'button', class: 'small', text: 'Edit', onclick: () => edit(group.network) }) : null,
          group.network && editable ? h('button', { type: 'button', class: 'small', text: 'Remove', title: 'Remove this network; the addresses on ports stay', onclick: () => actions.change((draft) => { draft.networks = draft.networks.filter((n) => n.id !== group.network.id); if (!draft.networks.length) delete draft.networks; }) }) : null,
          group.implied && editable ? h('button', { type: 'button', class: 'small', text: 'Name it', title: 'Record this range as a named network', onclick: () => edit({ cidr: group.cidr, id: null }) }) : null),
        rows.length
          ? h('table', { class: 'schedule' },
              h('thead', null, h('tr', null, ['IP', 'Device', 'Port', 'MAC', 'VLAN', 'Bond'].map((t) => h('th', { text: t })))),
              h('tbody', null, rows.map((r) => h('tr', { tabindex: 0, title: 'Show this device', onclick: () => actions.showDevice(r.device), onkeydown: (e) => e.key === 'Enter' && actions.showDevice(r.device) },
                [r.ip, r.hostname ? `${r.deviceName} (${r.hostname})` : r.deviceName, `${r.portName}${r.role && r.role !== 'data' ? ` · ${r.role}` : ''}`, r.mac, r.vlan, r.lag].map((t) => h('td', { text: t }))))))
          : h('p', { class: 'hint', text: 'No addresses in this range yet.' }));
    }),
  ];
}

function vlans(ctx) {
  const { site, actions, words } = ctx;
  const groups = vlanGroups(site, portRows(site)).filter((g) => !words.length || words.every((w) => `${g.vlan} ${g.names.join(' ')} ${g.ports.map((p) => p.deviceName).join(' ')}`.toLowerCase().includes(w)));
  if (!groups.length) return [h('p', { class: 'hint no-racks', text: 'No VLANs yet. Record a VLAN on a port (for example 10, or 10,20-25 for a trunk) under a device’s Ports → Per-port details.' })];
  return [
    h('table', { class: 'schedule' },
      h('thead', null, h('tr', null, ['VLAN', 'Network', 'Ports', 'On'].map((t) => h('th', { text: t })))),
      h('tbody', null, groups.map((g) => h('tr', null,
        h('td', { text: g.vlan }), h('td', { text: g.names.join(', ') }), h('td', { text: g.ports.length }),
        h('td', null, g.ports.map((p, i) => [i ? ', ' : null,
          h('button', { type: 'button', class: 'link', text: `${p.deviceName} · ${p.portName}`, title: p.vlan.trim() === String(g.vlan) ? 'Show this device' : `Carries VLANs ${p.vlan}`, onclick: () => actions.showDevice(p.device) })])))))),
  ];
}

function path(ctx) {
  const { site, actions, state } = ctx;
  const cabled = new Set(site.cables.flatMap((c) => [c.a.device, c.b.device]));
  const names = site.devices.filter((d) => cabled.has(d.id)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const picker = (key, label) => h('label', { class: 'path-pick' }, h('span', { text: label }),
    h('select', { name: `path-${key}`, onchange: (e) => actions.setPath({ ...state, [key]: e.target.value }) },
      h('option', { value: '', text: 'Choose a device…' }), names.map((d) => h('option', { value: d.id, text: d.name, selected: state[key] === d.id }))));
  const steps = state.from && state.to ? findPath(site, state.from, state.to) : undefined;
  return [
    h('div', { class: 'schedule-bar path-bar' }, picker('from', 'From'), picker('to', 'To'),
      h('button', { type: 'button', class: 'small', text: '⇄', title: 'Swap', onclick: () => actions.setPath({ from: state.to, to: state.from }) })),
    names.length === 0 ? h('p', { class: 'hint no-racks', text: 'No cables yet, so there are no paths to find.' }) : null,
    steps === undefined ? h('p', { class: 'hint', text: 'Choose two devices to see the cables that join them. Only devices with a cable are listed.' })
      : steps === null ? h('p', { class: 'hint over', text: 'There is no cabled route between these two devices.' })
      : steps.length === 0 ? h('p', { class: 'hint', text: 'That is the same device.' })
      : [h('p', { class: 'hint', text: `${steps.length} cable${steps.length === 1 ? '' : 's'}, by the shortest route. A patch panel is passed straight through.` }),
         h('ol', { class: 'path-steps' }, steps.map((step) => h('li', null,
           h('button', { type: 'button', class: 'link', title: 'Show this cable', onclick: () => actions.select({ type: 'cable', id: step.cable.id }) },
             h('span', { text: `${endLabel(site, step.from)}  →  ${endLabel(site, step.to)}` })),
           step.cable.label ? h('span', { class: 'hint', text: `  cable ${step.cable.label}` }) : null,
           [step.cable.type, step.cable.length].filter(Boolean).length ? h('span', { class: 'hint', text: `  ${[step.cable.type, step.cable.length].filter(Boolean).join(' ')}` }) : null)))],
  ];
}

/**
 * @param {{site: object, config: object, tab: string, power: boolean, query: string, editable: boolean,
 *          path: {from?: string, to?: string}, schedule: object, actions: object}} ctx
 */
export function renderNetworkView(container, ctx) {
  const tab = ctx.power ? 'cables' : TABS.some(([id]) => id === ctx.tab) ? ctx.tab : 'cables';
  const words = ctx.query.toLowerCase().split(/\s+/).filter(Boolean);
  const body = h('div', { class: 'net-body' });
  container.replaceChildren(
    ctx.power ? '' : h('div', { class: 'button-group segmented net-tabs', role: 'group', 'aria-label': 'Networking lists' },
      TABS.map(([id, label]) => h('button', { type: 'button', text: label, 'aria-pressed': String(tab === id), onclick: () => ctx.actions.setTab(id) }))),
    body
  );
  if (tab === 'cables') return renderSchedule(body, ctx.schedule);
  const inner = { ...ctx, words, state: ctx.path || {} };
  body.replaceChildren(...[tab === 'addresses' ? addresses(inner) : tab === 'vlans' ? vlans(inner) : path(inner)].flat(Infinity).filter(Boolean));
}
