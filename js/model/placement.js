// U-space arithmetic: which positions a device occupies and whether it fits.

export function deviceHeight(device) {
  return Number.isInteger(device.height) && device.height > 0 ? device.height : 1;
}

export function deviceFace(device) {
  return device.face === 'front' || device.face === 'rear' ? device.face : 'full';
}

export function rackHeight(rack, config) {
  return Number.isInteger(rack.height) && rack.height > 0 ? rack.height : config.defaultRackHeight;
}

export function isRacked(device) {
  return device.rack != null && Number.isInteger(device.u);
}

/**
 * Zero-U: fixed to the side of a rack (a vertical PDU, say), taking no rack
 * units. Recorded as a rack, a `mount` side and no `u`.
 */
export function isZeroU(device) {
  return device.rack != null && !Number.isInteger(device.u) && (device.mount === 'left' || device.mount === 'right');
}

function facesClash(a, b) {
  return a === 'full' || b === 'full' || a === b;
}

function rangesOverlap(aStart, aHeight, bStart, bHeight) {
  return aStart < bStart + bHeight && bStart < aStart + aHeight;
}

/** True when two racked devices claim the same U on the same face. */
export function devicesOverlap(a, b) {
  return (
    a.rack === b.rack &&
    facesClash(deviceFace(a), deviceFace(b)) &&
    rangesOverlap(a.u, deviceHeight(a), b.u, deviceHeight(b))
  );
}

/**
 * Whether a device of the given height and face fits at `u` in `rack`.
 * `ignoreId` excludes the device being moved from the collision check.
 */
export function fits(site, config, rack, { u, height = 1, face = 'full', ignoreId }) {
  if (!Number.isInteger(u) || u < 1 || u + height - 1 > rackHeight(rack, config)) return false;
  const probe = { rack: rack.id, u, height, face };
  return !site.devices.some(
    (d) => d.id !== ignoreId && isRacked(d) && d.rack === rack.id && devicesOverlap(probe, d)
  );
}
