// Model layouts (DESIGN.md 4.5.3). A template is the default for its make and
// model: a device given that model takes the template's port blocks, and a
// later change to the template can be applied again without losing what was
// added to the one device (an add-in card, say).
//
// A device's block came from its template when both have a block with the
// same id; any other block is the device's own.

import { portGroupBlockers } from './edit.js';
import { layoutBlocks } from './ports.js';

const norm = (text) => String(text ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** The template that is the default for this device's model (and make, when both record one), if any. */
export function modelTemplate(site, device) {
  const model = norm(device.model);
  if (!model) return null;
  const matches = (site.templates || []).filter((t) => norm(t.model) === model &&
    (!norm(t.manufacturer) || !norm(device.manufacturer) || norm(t.manufacturer) === norm(device.manufacturer)));
  // The one that also names the make wins over one that only names the model.
  return matches.find((t) => norm(t.manufacturer) && norm(t.manufacturer) === norm(device.manufacturer)) ?? matches[0] ?? null;
}

/** Whether each of a device's blocks came from its template or is its own: Map of group id → boolean. */
export function modelBlocks(site, device) {
  const template = (site.templates || []).find((t) => t.id === device.template);
  const ids = new Set((template?.portGroups || []).map((g) => g.id));
  return new Map((device.portGroups || []).map((g) => [g.id, ids.has(g.id)]));
}

/** How a device's blocks differ from its model's: {added, changed, missing} as counts. */
export function layoutDifference(site, device) {
  const template = (site.templates || []).find((t) => t.id === device.template);
  if (!template) return null;
  const mine = new Map((device.portGroups || []).map((g) => [g.id, g]));
  const theirs = template.portGroups || [];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  return {
    added: [...mine.keys()].filter((id) => !theirs.some((g) => g.id === id)).length,
    changed: theirs.filter((g) => mine.has(g.id) && !same(g, mine.get(g.id))).length,
    missing: theirs.filter((g) => !mine.has(g.id)).length,
  };
}

const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Bring a template's port blocks onto a device. The template's blocks are
 * added or updated; the device's own blocks, its cables, addresses and
 * transceivers stay. A block is not shrunk below a port that has a cable or
 * details. An own block the new layout would cover is unplaced, so it is
 * drawn after the others.
 * @returns {{added: number, updated: number, kept: string[]}} `kept` describes what was not shrunk
 */
export function mergeModelPorts(site, device, template) {
  const result = { added: 0, updated: 0, kept: [] };
  const wanted = template.portGroups || [];
  if (!wanted.length) return result;
  device.portGroups ??= [];
  const fromModel = new Set(wanted.map((g) => g.id));
  let after = -1; // where the previous template block sits on the device
  for (const group of wanted) {
    const at = device.portGroups.findIndex((g) => g.id === group.id);
    if (at < 0) {
      device.portGroups.splice(after + 1, 0, structuredClone(group));
      after += 1;
      result.added += 1;
      continue;
    }
    const mine = device.portGroups[at];
    const next = structuredClone(group);
    if (group.count < mine.count && site && portGroupBlockers(site, device, group.id, group.count).length) {
      next.count = mine.count;
      result.kept.push(`${device.name}: a block keeps ${mine.count} ports, because the ones the model drops are in use`);
    }
    if (JSON.stringify(mine) !== JSON.stringify(next)) result.updated += 1;
    device.portGroups[at] = next;
    after = at;
  }
  // An own block now under a model block gives way.
  for (const face of ['front', 'rear']) {
    const blocks = layoutBlocks(device, face);
    for (const block of blocks) {
      if (fromModel.has(block.group.id)) continue;
      if (blocks.some((b) => fromModel.has(b.group.id) && overlap(block, b))) {
        delete block.group.x;
        delete block.group.y;
      }
    }
  }
  return result;
}

/**
 * Make a device follow a model: record the template and take its port blocks.
 * With `replace`, the device's existing blocks that nothing depends on (no
 * cable, no per-port details) are removed first; the others stay as its own.
 */
export function adoptModel(site, device, template, { replace = false } = {}) {
  if (replace) {
    const keep = new Set((template.portGroups || []).map((g) => g.id));
    device.portGroups = (device.portGroups || []).filter((g) => keep.has(g.id) || portGroupBlockers(site, device, g.id, 0).length > 0);
    if (!device.portGroups.length) delete device.portGroups;
  }
  device.template = template.id;
  return mergeModelPorts(site, device, template);
}
