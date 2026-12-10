// Saving a drawing from the page as a standalone SVG file (DESIGN.md 5.10).

const STYLE = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'opacity', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor', 'dominant-baseline'];

/**
 * Copy an <svg> on the page with its appearance written into each element,
 * so the file looks the same without this app's stylesheet.
 * @returns {string} the SVG document as text
 */
export function standaloneSvg(svg, { title, margin = 12 } = {}) {
  const copy = svg.cloneNode(true);
  const from = [svg, ...svg.querySelectorAll('*')];
  const to = [copy, ...copy.querySelectorAll('*')];
  from.forEach((el, i) => {
    const computed = getComputedStyle(el);
    for (const prop of STYLE) to[i].style.setProperty(prop, computed.getPropertyValue(prop));
    for (const attr of ['class', 'tabindex', 'role', 'aria-pressed', 'data-device', 'data-rack', 'data-units', 'data-filled', 'data-resize']) to[i].removeAttribute(attr);
  });
  copy.querySelectorAll('[data-resize], .resize-handle').forEach((el) => el.remove());
  const [x, y, w, h] = (svg.getAttribute('viewBox') || `0 0 ${svg.clientWidth} ${svg.clientHeight}`).split(/\s+/).map(Number);
  const head = title ? 26 : 0;
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('viewBox', `${x - margin} ${y - margin - head} ${w + margin * 2} ${h + margin * 2 + head}`);
  copy.setAttribute('width', w + margin * 2);
  copy.setAttribute('height', h + margin * 2 + head);
  const ns = 'http://www.w3.org/2000/svg';
  const background = document.createElementNS(ns, 'rect');
  for (const [k, v] of Object.entries({ x: x - margin, y: y - margin - head, width: w + margin * 2, height: h + margin * 2 + head, fill: getComputedStyle(document.body).backgroundColor })) background.setAttribute(k, v);
  copy.prepend(background);
  if (title) {
    const text = document.createElementNS(ns, 'text');
    text.textContent = title;
    for (const [k, v] of Object.entries({ x: x + 28, y: y - 12, 'font-family': 'system-ui, sans-serif', 'font-size': 16, 'font-weight': 700, fill: getComputedStyle(document.body).color })) text.setAttribute(k, v);
    copy.append(text);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(copy)}\n`;
}

export function downloadText(text, filename, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
