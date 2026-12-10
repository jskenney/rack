// Left panel: the palette of generic devices and the unracked list
// (DESIGN.md 5.4). Items in both lists can be dragged into a rack.

import { kindOf } from '../config.js';
import { isRacked } from '../model/placement.js';
import { h } from './dom.js';

const swatch = (config, device) =>
  h('span', { class: 'swatch', style: `background:${kindOf(config, device).color}` });

/**
 * @param {{site: object, config: object, selected: object|null, editable: boolean,
 *          generics: {label: string, proto: object}[],
 *          onSelect: (selection: object) => void, onAdd: (proto: object) => void}} ctx
 */
export function renderInventory(container, { site, config, selected, editable, generics, onSelect, onAdd }) {
  const unracked = site.devices.filter((d) => !isRacked(d));
  container.hidden = !editable && unracked.length === 0;

  const palette = editable
    ? [
        h('h2', { text: 'Add device' }),
        h('p', { class: 'hint', text: 'Drag into a rack, or click to add as unracked.' }),
        h(
          'ul',
          { class: 'plain-list' },
          generics.map((g, i) =>
            h('li', null, h('button', {
              type: 'button', class: 'chip', 'data-drag-generic': i, onclick: () => onAdd(g.proto),
            }, swatch(config, g.proto), g.label))
          )
        ),
      ]
    : [];

  container.replaceChildren(
    ...palette,
    h('h2', { text: `Unracked${unracked.length ? ` (${unracked.length})` : ''}` }),
    unracked.length
      ? h(
          'ul',
          { class: 'plain-list' },
          unracked.map((d) =>
            h('li', null, h('button', {
              type: 'button',
              class: `chip${selected?.type === 'device' && selected.id === d.id ? ' selected' : ''}`,
              'data-drag-device': editable ? d.id : null,
              onclick: () => onSelect({ type: 'device', id: d.id }),
            }, swatch(config, d), d.name))
          )
        )
      : h('p', { class: 'hint', text: editable ? 'Drag a device here to take it out of its rack without deleting it.' : '' })
  );
}
