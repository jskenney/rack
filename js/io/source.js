// Choosing what to load from the page's address (DESIGN.md 2.4):
//   ?load=file.json            beside the page
//   ?load=path/to/file.json    relative to the page
//   ?load=/path/to/file.json   from the web root
//   ?load=path/to/directory/   site.json in that directory
//   ?load=https://host/a/b/c   whatever that address returns
// plus ?readonly=1, ?view=, ?device=, ?rack=, ?racks=a,b,c and ?room=.

const DEFAULT_FILE = 'site.json';

/**
 * Work out where a `load` value points, the way a link on the page would.
 * @param {string} value the raw ?load= value
 * @param {string} pageUrl the page's own address
 * @returns {{url: string, fallback: string|null, filename: string, label: string} | null}
 *   `fallback` is tried when `url` does not return JSON: a path with no
 *   trailing slash may be a directory, which holds a site.json.
 */
export function resolveLoad(value, pageUrl) {
  const text = (value || '').trim();
  if (!text) return null;
  let url;
  try {
    url = new URL(text, pageUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const last = url.pathname.split('/').pop();
  if (last === '') {
    url.pathname += DEFAULT_FILE;
    return { url: url.href, fallback: null, filename: DEFAULT_FILE, label: text };
  }
  const inside = new URL(url.href);
  inside.pathname += `/${DEFAULT_FILE}`;
  const isFile = /\.json$/i.test(last);
  return {
    url: url.href,
    fallback: isFile ? null : inside.href,
    filename: isFile ? decodeURIComponent(last) : DEFAULT_FILE,
    label: text,
  };
}

/**
 * Read the options a page address carries.
 * @returns {{load: ReturnType<typeof resolveLoad>, loadGiven: string|null, readOnly: boolean,
 *            view: string|null, device: string|null, rack: string|null}}
 */
export function readAddress(pageUrl) {
  const params = new URL(pageUrl).searchParams;
  const flag = (name) => params.has(name) && !/^(0|false|no|off)$/i.test(params.get(name));
  const view = (params.get('view') || '').toLowerCase();
  const list = (text) => (text || '').split(',').map((x) => x.trim()).filter(Boolean);
  // ?rack= with several names, or with ?room=, means "show these racks"; one
  // name by itself selects that rack among all the others.
  const rackNames = list(params.get('rack'));
  const several = rackNames.length > 1 || (params.has('room') && rackNames.length > 0);
  return {
    load: resolveLoad(params.get('load'), pageUrl),
    loadGiven: params.get('load'),
    readOnly: flag('readonly'),
    view: ['racks', 'cables', 'explorer'].includes(view) ? view : null,
    device: params.get('device'),
    rack: several ? null : params.get('rack'),
    racks: [...list(params.get('racks')), ...(several ? rackNames : [])],
    room: params.get('room'),
  };
}

/** Find a device or rack by what someone would type in a link: its name, hostname or id. */
export function findByName(list, text) {
  const want = (text || '').trim().toLowerCase();
  if (!want) return null;
  const is = (value) => typeof value === 'string' && value.toLowerCase() === want;
  return (
    list.find((item) => is(item.name)) ||
    list.find((item) => is(item.hostname)) ||
    list.find((item) => item.id === text) ||
    null
  );
}
