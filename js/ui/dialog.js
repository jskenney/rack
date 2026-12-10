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
