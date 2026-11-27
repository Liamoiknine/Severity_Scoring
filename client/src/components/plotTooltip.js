/**
 * A single hover tooltip shared by every chart.
 *
 * The violin plot used to build its own tooltip imperatively, appending a div
 * to document.body with eight inline `.style()` calls and removing it on
 * unmount; the scatter and box plots had no hover layer at all, so reading a
 * value there meant clicking. This gives all three the same tooltip, styled by
 * `.plot-tooltip` in Plots.css.
 *
 * One node is created lazily and reused, so charts swapping in and out cannot
 * leave orphans behind in the body.
 */

let node = null;

function escape(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function element() {
  if (node && node.isConnected) return node;
  node = document.createElement('div');
  node.className = 'plot-tooltip';
  node.setAttribute('role', 'tooltip');
  document.body.appendChild(node);
  return node;
}

/**
 * Show the tooltip near the pointer.
 *
 * @param {MouseEvent} event
 * @param {{title?: string, rows?: Array<[string, string|number]>}} content
 */
export function showTooltip(event, { title, rows = [] } = {}) {
  const tip = element();
  // Everything here is registry text rather than anything a visitor typed, but
  // it is still interpolated into markup, so escape it rather than relying on
  // the data staying tame.
  const body = [
    title ? `<div class="plot-tooltip__title">${escape(title)}</div>` : '',
    ...rows.map(
      ([label, value]) =>
        `<div class="plot-tooltip__row"><span>${escape(label)}</span>` +
        `<span>${escape(value)}</span></div>`
    ),
  ].join('');

  tip.innerHTML = body;
  tip.style.visibility = 'visible';
  moveTooltip(event);
}

/** Reposition, flipping away from the viewport edges. */
export function moveTooltip(event) {
  if (!node) return;
  const offset = 12;
  const { width, height } = node.getBoundingClientRect();

  let left = event.clientX + offset;
  let top = event.clientY + offset;

  if (left + width > window.innerWidth - 8) left = event.clientX - width - offset;
  if (top + height > window.innerHeight - 8) top = event.clientY - height - offset;

  node.style.left = `${Math.max(8, left)}px`;
  node.style.top = `${Math.max(8, top)}px`;
}

export function hideTooltip() {
  if (node) node.style.visibility = 'hidden';
}

/** Remove the node entirely — for a full unmount. */
export function destroyTooltip() {
  if (node && node.isConnected) node.remove();
  node = null;
}
