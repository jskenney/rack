// Built-in defaults and merging with an optional config.json (DESIGN.md 2.3).

export const DEFAULTS = Object.freeze({
  title: 'Rack',
  readOnly: false,
  defaultRackHeight: 42,
  uNumbering: 'bottom-up', // or 'top-down'
  theme: 'auto', // 'light' | 'dark' | 'auto'
  kinds: [
    { id: 'server', label: 'Server', color: '#3b82c4' },
    { id: 'switch', label: 'Switch', color: '#2e9e6b' },
    { id: 'chassis', label: 'Chassis', color: '#3f6d9c' },
    { id: 'patch-panel', label: 'Patch panel', color: '#8a63d2' },
    { id: 'storage', label: 'Storage', color: '#c77d1e' },
    { id: 'kvm', label: 'KVM', color: '#4aa3a3' },
    { id: 'ups', label: 'UPS', color: '#c2503f' },
    { id: 'pdu', label: 'PDU', color: '#b5548f' },
    { id: 'shelf', label: 'Shelf', color: '#8a8f98' },
    { id: 'cable-manager', label: 'Cable manager', color: '#8a8f98' },
    { id: 'blank', label: 'Blank', color: '#8a8f98' },
    { id: 'other', label: 'Other', color: '#6b7280' },
  ],
  // shape: circle | ring | square | triangle | diamond | none
  statuses: [
    { id: 'in-service', label: 'In service', color: '#2e9e6b', shape: 'none' },
    { id: 'planned', label: 'Planned', color: '#3b82c4', shape: 'ring' },
    { id: 'spare', label: 'Spare', color: '#8a8f98', shape: 'circle' },
    { id: 'degraded', label: 'Degraded', color: '#d99a00', shape: 'triangle' },
    { id: 'failed', label: 'Failed', color: '#d43c2f', shape: 'square' },
    { id: 'to-move', label: 'To move', color: '#3b82c4', shape: 'diamond' },
    { id: 'retired', label: 'Retired', color: '#8a8f98', shape: 'ring' },
  ],
  severities: { info: '#3b82c4', warning: '#d99a00', critical: '#d43c2f' },
  connectors: ['RJ45', 'SFP', 'SFP+', 'SFP28', 'QSFP+', 'QSFP28', 'QSFP-DD', 'LC', 'MPO'],
  // Each group lists connectors that may be cabled to one another.
  connectorCompatibility: [
    ['RJ45'],
    ['SFP', 'SFP+', 'SFP28'],
    ['QSFP+', 'QSFP28', 'QSFP-DD'],
    ['LC'],
    ['MPO'],
  ],
  speeds: ['100M', '1G', '2.5G', '10G', '25G', '40G', '100G', '400G'],
  cableTypes: ['Cat6', 'Cat6a', 'DAC', 'AOC', 'OM4', 'OS2'],
  // Cables offered in the "Add cable" palette. `speed` and `connector` decide
  // which free port is used at each end; `type` and `color` are recorded on
  // the cable. An entry with neither speed nor connector takes any free port.
  cableKinds: [
    { label: '1Gb RJ45', speed: '1G', connector: 'RJ45', type: 'Cat6', color: 'blue' },
    { label: '10Gb RJ45', speed: '10G', connector: 'RJ45', type: 'Cat6a', color: 'green' },
    { label: '10Gb SFP+', speed: '10G', connector: 'SFP+', type: 'DAC', color: 'orange' },
    { label: '25Gb SFP28', speed: '25G', connector: 'SFP28', type: 'DAC', color: 'purple' },
    { label: '100Gb QSFP28', speed: '100G', connector: 'QSFP28', type: 'DAC', color: 'red' },
    {
      label: '100Gb → 4×25Gb breakout', speed: '100G', connector: 'QSFP28', type: 'DAC', color: 'purple',
      breakout: { count: 4, speed: '25G', connector: 'SFP28' },
    },
    { label: 'Other cable' },
  ],
  // Offered in the palette instead of the above while the Power layer is shown.
  powerCableKinds: [
    { label: 'Power cable', type: 'C13–C14', color: 'black', power: true },
    { label: 'Power cable (B feed)', type: 'C13–C14', color: 'red', power: true },
  ],
  powerConnectors: ['C13', 'C14', 'C19', 'C20', 'NEMA 5-15', 'NEMA L6-30'],
  cableColors: ['blue', 'red', 'green', 'yellow', 'orange', 'purple', 'black', 'white', 'grey'],
  customFields: [],
  // For estimating cable lengths from positions: the width of one rack space
  // on the floor, the distance from one row to the next, and the slack added.
  measure: { rackWidthM: 0.6, rowPitchM: 1.2, slackM: 0.5 },
  // Warn under Issues this many days before a warranty ends (0: never warn).
  warrantyWarnDays: 60,
  // How many saves the layout's change history keeps (0 turns history off).
  // What a device label shows unless the user ticks otherwise (see LABEL_FIELDS in js/ui/labels.js).
  labelFields: ['name', 'location', 'serial', 'assetTag'],
  // Extra label stock, listed first: [{ "label": "4 × 2 in", "width": "4in", "height": "2in" }] (in or mm).
  labelSizes: [],
  historyLimit: 200,
  // How many of the newest saves can be undone from the History dialog (0 = none).
  rollbackDepth: 20,
  // Links shown on a device. {ipmi} is the address of its IPMI port; also
  // {ip} (first address), {hostname}, {fqdn}, {name}, {serial}, {assetTag}.
  // A link appears only when the device records everything its address uses.
  links: [{ label: 'IPMI', url: 'https://{ipmi}/' }],
  // Addresses for keeping the layout on a server. `load` returns the layout,
  // `save` takes it back by POST, `logon` is where to send someone who is not
  // logged on. Leave them empty to work with files only. `template_load` and
  // `template_save` do the same for the template library (templates.json).
  api: { load: '', save: '', template_load: '', template_save: '', logon: '' },
  // Whether the page offers "Start over" (clear everything and begin with an empty layout).
  startOver: true,
  // Whether a layout started from nothing says "New layout" beside its name in the top bar.
  showNewLayoutLabel: false,
  // Whether the top bar says where the layout came from: a file name, site.json, an address.
  showSource: false,
  // Start with the left panel closed; the ☰ button opens it. A visitor's own
  // choice, once made, is remembered and wins.
  sidebarClosed: false,
  // Which buttons and controls the layout page shows. `false` hides one. This
  // tidies the page; it is not access control (see `readOnly` for that).
  buttons: {
    sidebar: true, views: true, showCables: true, frontRear: true, search: true, filter: true,
    undoRedo: true, addRack: true, zoom: true, open: true, save: true,
    create: true, example: true,
    layer: true, planned: true, history: true, import: true, export: true,
    templates: true, settings: false, labels: true, reports: true, print: true, issues: true,
  },
});

/**
 * Merge a parsed config.json over the defaults. Lists replace the built-in
 * list of the same name. Keys of the wrong type are ignored and reported.
 * @returns {{config: object, warnings: string[]}}
 */
export function mergeConfig(overrides) {
  const config = structuredClone(DEFAULTS);
  const warnings = [];
  if (overrides == null) return { config, warnings };
  if (typeof overrides !== 'object' || Array.isArray(overrides)) {
    return { config, warnings: ['config.json must contain a JSON object; using defaults.'] };
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (!(key in DEFAULTS)) {
      config[key] = value; // unknown keys are carried, not rejected
      continue;
    }
    const expected = DEFAULTS[key];
    const sameType = Array.isArray(expected)
      ? Array.isArray(value)
      : typeof value === typeof expected && !Array.isArray(value);
    if (!sameType) {
      warnings.push(`config.json: "${key}" has the wrong type and was ignored.`);
      continue;
    }
    config[key] = value;
  }
  const api = config.api && typeof config.api === 'object' ? config.api : {};
  const API_KEYS = ['load', 'save', 'template_load', 'template_save', 'logon'];
  config.api = Object.fromEntries(API_KEYS.map((key) => [key, typeof api[key] === 'string' ? api[key].trim() : '']));
  if (API_KEYS.some((key) => api[key] != null && typeof api[key] !== 'string')) {
    warnings.push('config.json: the addresses in "api" must be text; the others were ignored.');
  }
  // Buttons not named keep their default; only true and false mean anything.
  const given = config.buttons && typeof config.buttons === 'object' ? config.buttons : {};
  const unknown = Object.keys(given).filter((key) => !(key in DEFAULTS.buttons));
  if (unknown.length) warnings.push(`config.json: "buttons" has no button called ${unknown.map((k) => `"${k}"`).join(', ')}.`);
  if (Object.entries(given).some(([key, value]) => key in DEFAULTS.buttons && typeof value !== 'boolean')) {
    warnings.push('config.json: each entry in "buttons" must be true or false; the others were ignored.');
  }
  config.buttons = Object.fromEntries(Object.entries(DEFAULTS.buttons).map(([key, value]) => [key, typeof given[key] === 'boolean' ? given[key] : value]));
  const usable = config.cableKinds.filter((k) => k && typeof k === 'object' && typeof k.label === 'string');
  if (usable.length !== config.cableKinds.length) {
    warnings.push('config.json: entries in "cableKinds" without a "label" were ignored.');
    config.cableKinds = usable;
  }
  const fans = (k) => !k.breakout || (Number.isInteger(k.breakout.count) && k.breakout.count > 1 && k.breakout.count <= 16);
  config.powerCableKinds = (Array.isArray(config.powerCableKinds) ? config.powerCableKinds : [])
    .filter((k) => k && typeof k === 'object' && typeof k.label === 'string')
    .map((k) => ({ ...k, power: true }));
  if (!config.cableKinds.every(fans)) {
    warnings.push('config.json: a "breakout" in "cableKinds" needs a whole "count" from 2 to 16; those entries were ignored.');
    config.cableKinds = config.cableKinds.filter(fans);
  }
  if (!['bottom-up', 'top-down'].includes(config.uNumbering)) {
    warnings.push('config.json: "uNumbering" must be "bottom-up" or "top-down".');
    config.uNumbering = DEFAULTS.uNumbering;
  }
  if (!(Number.isInteger(config.defaultRackHeight) && config.defaultRackHeight > 0)) {
    warnings.push('config.json: "defaultRackHeight" must be a positive whole number.');
    config.defaultRackHeight = DEFAULTS.defaultRackHeight;
  }
  return { config, warnings };
}

export function kindOf(config, device) {
  const id = device.kind || 'other';
  return (
    config.kinds.find((k) => k.id === id) ||
    config.kinds.find((k) => k.id === 'other') || { id, label: id, color: '#6b7280' }
  );
}

export function statusOf(config, device) {
  if (!device.status) return null;
  return (
    config.statuses.find((s) => s.id === device.status) || {
      id: device.status,
      label: device.status,
      color: '#8a8f98',
      shape: 'circle',
    }
  );
}
