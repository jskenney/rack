// Short random ids. They carry no meaning and never change once assigned.

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

export function newId(prefix = '') {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let out = prefix;
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return out;
}
