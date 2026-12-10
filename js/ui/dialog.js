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
