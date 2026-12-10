// The change history dialog (DESIGN.md 5.14).

import { h } from './dom.js';

const when = (iso) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? String(iso ?? '') : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};

/**
 * @param {{history: object[], pending: {text: string}[], author: string, editable: boolean,
 *          saveLabel: string, onAuthor: (name: string) => void, onPick: (id: string) => void,
 *          canRestore: (index: number) => boolean, onRestore: (index: number) => void}} options
 */
export function showHistory({ history, pending, author, editable, saveLabel, onAuthor, onPick, canRestore, onRestore }) {
  const entries = history.map((entry, index) => ({ entry, index })).reverse().filter(({ entry }) => entry && Array.isArray(entry.changes));
  const line = (change) => {
    const id = change.ids?.[0];
    return h('li', null, id
      ? h('button', { type: 'button', class: 'link', text: change.text, title: 'Show this in the layout', onclick: () => { dialog.close(); onPick(id); } })
      : h('span', { text: String(change.text ?? '') }));
  };
  const dialog = h(
    'dialog',
    { class: 'dialog history-dialog' },
    h('h2', { text: 'Change history' }),
    editable
      ? h('label', { class: 'history-author' }, h('span', { text: 'Your name, recorded with each save from this browser' }),
          h('input', { type: 'text', value: author, maxlength: 80, placeholder: 'Optional', onchange: (e) => onAuthor(e.target.value.trim()) }))
      : null,
    h('div', { class: 'history-list' },
      pending.length
        ? h('section', { class: 'history-entry pending' },
            h('h3', { text: `Not saved yet — recorded when you choose ${saveLabel}` }),
            h('ul', null, pending.slice(0, 100).map((c) => h('li', null, h('span', { text: c.text })))))
        : null,
      entries.map(({ entry, index }) => h('section', { class: 'history-entry' },
        h('h3', null,
          h('span', { text: [when(entry.at), entry.by, Number.isInteger(entry.revision) ? `revision ${entry.revision}` : null].filter(Boolean).join(' · ') }),
          editable && canRestore?.(index)
            ? h('button', { type: 'button', class: 'history-restore', text: 'Restore to before this save',
                title: 'Put the layout back to how it was before this save, undoing it and every later save',
                onclick: () => { dialog.close(); onRestore(index); } })
            : null),
        h('ul', null, entry.changes.map(line), entry.more ? h('li', { class: 'hint', text: `…and ${entry.more} more changes` }) : null))),
      !entries.length && !pending.length
        ? h('p', { class: 'hint', text: 'Nothing recorded yet. Each save adds an entry listing what changed since the save before.' })
        : null),
    h('div', { class: 'dialog-actions' }, h('button', { type: 'button', class: 'primary', text: 'Close', onclick: () => dialog.close() }))
  );
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
