// Modal questions built on <dialog>.

import { h } from './dom.js';

/**
 * Ask the user to choose between actions.
 * @param {{title: string, text?: string, details?: string[],
 *          actions: {label: string, value: any, primary?: boolean, danger?: boolean}[]}} options
 * @returns {Promise<any>} the chosen action's value, or null if dismissed
 */
export function ask({ title, text, details = [], actions }) {
  return new Promise((resolve) => {
    let result = null;
    const dialog = h(
      'dialog',
      { class: 'dialog' },
      h('h2', { text: title }),
      text ? h('p', { text }) : null,
      details.length ? h('ul', null, details.map((d) => h('li', { text: d }))) : null,
      h(
        'div',
        { class: 'dialog-actions' },
        actions.map((a) =>
          h('button', {
            type: 'button',
            class: a.primary ? 'primary' : a.danger ? 'danger' : '',
            text: a.label,
            onclick: () => {
              result = a.value;
              dialog.close();
            },
          })
        )
      )
    );
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(result);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

export const confirmAction = (title, text, label, details) =>
  ask({
    title,
    text,
    details,
    actions: [
      { label: 'Cancel', value: false },
      { label, value: true, danger: true },
    ],
  }).then(Boolean);

/**
 * Ask for several values at once.
 * @param {{title: string, text?: string, submitLabel?: string,
 *          fields: {name: string, label: string, value?: string, placeholder?: string,
 *                   options?: {value: string, label: string, disabled?: boolean}[]}[]}} options
 * @returns {Promise<Record<string, string> | null>} the values, or null if cancelled
 */
export function formDialog({ title, text, fields, submitLabel = 'Save' }) {
  return new Promise((resolve) => {
    let result = null;
    const controls = fields.map((f) => {
      const control = f.options
        ? h('select', { name: f.name }, f.options.map((o) => h('option', { value: o.value, text: o.label, disabled: o.disabled })))
        : h('input', { type: 'text', name: f.name, placeholder: f.placeholder, autocomplete: 'off' });
      control.value = f.value ?? '';
      return control;
    });
    const form = h(
      'form',
      { class: 'form', method: 'dialog' },
      fields.map((f, i) => h('label', { class: 'form-row' }, h('span', { text: f.label }), controls[i])),
      h(
        'div',
        { class: 'dialog-actions' },
        h('button', { type: 'button', text: 'Cancel', onclick: () => dialog.close() }),
        h('button', { type: 'submit', class: 'primary', text: submitLabel })
      )
    );
    const dialog = h('dialog', { class: 'dialog' }, h('h2', { text: title }), text ? h('p', { text }) : null, form);
    form.addEventListener('submit', () => {
      result = Object.fromEntries(controls.map((c) => [c.name, c.value.trim()]));
    });
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(result);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

/**
 * Ask which of a list of things to act on, each with a tick box.
 * @param {{title: string, text?: string, submitLabel?: string,
 *          items: {id: string, label: string, detail?: string, checked?: boolean}[]}} options
 * @returns {Promise<string[]|null>} the ids ticked, or null if cancelled
 */
export function checkDialog({ title, text, items, submitLabel = 'Apply' }) {
  return new Promise((resolve) => {
    let result = null;
    const boxes = items.map((item) => h('input', { type: 'checkbox', name: item.id, checked: item.checked !== false }));
    const submit = h('button', { type: 'submit', class: 'primary', text: submitLabel });
    const count = () => {
      const n = boxes.filter((b) => b.checked).length;
      submit.disabled = n === 0;
      submit.textContent = `${submitLabel} (${n})`;
    };
    const setAll = (on) => { boxes.forEach((b) => { b.checked = on; }); count(); };
    const form = h(
      'form',
      { class: 'form', method: 'dialog' },
      h('p', { class: 'check-all' },
        h('button', { type: 'button', class: 'small', text: 'All', onclick: () => setAll(true) }),
        h('button', { type: 'button', class: 'small', text: 'None', onclick: () => setAll(false) })),
      h('ul', { class: 'plain-list check-list' }, items.map((item, i) =>
        h('li', null, h('label', null, boxes[i], h('span', { text: item.label }), item.detail ? h('span', { class: 'hint', text: item.detail }) : null)))),
      h('div', { class: 'dialog-actions' }, h('button', { type: 'button', text: 'Cancel', onclick: () => dialog.close() }), submit)
    );
    const dialog = h('dialog', { class: 'dialog' }, h('h2', { text: title }), text ? h('p', { text }) : null, form);
    form.addEventListener('change', count);
    form.addEventListener('submit', () => { result = boxes.filter((b) => b.checked).map((b) => b.name); });
    dialog.addEventListener('close', () => { dialog.remove(); resolve(result); });
    document.body.append(dialog);
    count();
    dialog.showModal();
  });
}
