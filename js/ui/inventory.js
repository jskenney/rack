// Left panel: the palette of generic devices and templates, and the unracked
// list (DESIGN.md 5.4). Items in all three lists can be dragged into a rack.

import { kindOf } from '../config.js';
import { isLoose } from '../model/chassis.js';
import { cableColor } from './cables.js';
import { h } from './dom.js';

const swatch = (config, device) =>
  h('span', { class: 'swatch', style: `background:${kindOf(config, device).color}` });

/** What hovering a template shows: its name, then its make and model. */
const templateTip = (item) =>
  [item.label, `Manufacturer: ${item.proto.manufacturer || '—'}`, `Model: ${item.proto.model || '—'}`].join('\n');

/**
 * @param {{site: object, config: object, selected: object|null, editable: boolean,
 *          palette: {label: string, proto: object, templateId?: string}[],
 *          cableKinds: object[], activeKind: object|null, onCable: (kind: object|null) => void,
 *          onSelect: (selection: object) => void, onAdd: (proto: object) => void}} ctx
 */
export function renderInventory(container, {
  site, config, selected, editable, palette, cableKinds, activeKind, onCable, onSelect, onAdd,
}) {
  const unracked = site.devices.filter((d) => isLoose(site, d));
  container.hidden = !editable && unracked.length === 0;

  // The index into `palette` is what a drag carries.
  const entry = (item, i) =>
    h(
      'li',
      { class: item.templateId ? 'with-action' : '' },
      h('button', { type: 'button', class: 'chip', 'data-drag-generic': i, title: item.templateId ? templateTip(item) : item.label, onclick: () => onAdd(item.proto) },
        swatch(config, item.proto), h('span', { class: 'chip-label', text: item.label })),
      item.library
        ? h('span', { class: 'hint chip-tag', text: 'library', title: 'From the template library. It is copied into this layout when you first use it.' })
        : item.templateId
        ? h('button', {
            type: 'button',
            class: `small${selected?.type === 'template' && selected.id === item.templateId ? ' selected' : ''}`,
            text: 'Edit', 'aria-label': `Edit template ${item.label}`,
            onclick: () => onSelect({ type: 'template', id: item.templateId }),
          })
        : null
    );
  const generics = palette.map(entry).filter((_, i) => !palette[i].templateId);
  const templates = palette.map(entry).filter((_, i) => palette[i].templateId);

  const adding = editable
    ? [
        h('h2', { text: 'Add device' }),
        h('p', { class: 'hint', text: 'Drag into a rack, or click to add as unracked.' }),
        h('ul', { class: 'plain-list' }, generics),
        h('h2', { text: 'Add cable' }),
        h('p', { class: 'hint', text: 'Pick a cable, then click one device after another to connect them.' }),
        h('ul', { class: 'plain-list' }, cableKinds.map((kind) => {
          const active = activeKind === kind;
          return h('li', null, h('button', {
            type: 'button', class: `chip${active ? ' active' : ''}`, 'aria-pressed': String(active), title: kind.label,
            onclick: () => onCable(active ? null : kind),
          }, h('span', { class: 'swatch line', style: `background:${cableColor(kind)}` }), h('span', { class: 'chip-label', text: kind.label })));
        })),
        h('h2', { text: 'Templates' }),
        templates.length
          ? h('ul', { class: 'plain-list' }, templates)
          : h('p', { class: 'hint', text: 'Select a device and choose “Save as template” to reuse its model.' }),
        h('p', { class: 'hint templates-link' }, h('a', { href: 'template.html', text: 'Template designer' }), ' builds a library of templates for every layout.'),
      ]
    : [];

  container.replaceChildren(
    ...adding,
    h('h2', { text: `Unracked${unracked.length ? ` (${unracked.length})` : ''}` }),
    unracked.length
      ? h(
          'ul',
          { class: 'plain-list' },
          unracked.map((d) =>
            h('li', null, h('button', {
              type: 'button',
              class: `chip${selected?.type === 'device' && selected.id === d.id ? ' selected' : ''}`,
              'data-drag-device': editable ? d.id : null, title: d.name,
              onclick: () => onSelect({ type: 'device', id: d.id }),
            }, swatch(config, d), h('span', { class: 'chip-label', text: d.name })))
          )
        )
      : h('p', { class: 'hint', text: editable ? 'Drag a device here to take it out of its rack without deleting it.' : '' })
  );
}
