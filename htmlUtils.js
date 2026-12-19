/**
 * Escapes HTML special characters including quotes to prevent XSS in innerHTML templates.
 */
export function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Validates a CSS hex color string, falling back to a safe neutral hex.
 */
export function safeColor(color, fallback = '#9aa7b8') {
  const s = String(color ?? '').trim();
  return /^#[0-9a-f]{3,8}$/i.test(s) ? s : fallback;
}

/**
 * Tracks pointer press on a panel so periodic re-renders do not cancel in-progress clicks.
 */
export function bindPointerGuard(panel) {
  panel._pointerDown = false;
  panel._lastHtml = null;
  panel.container.addEventListener('mousedown', () => {
    panel._pointerDown = true;
  });
  window.addEventListener('mouseup', () => {
    panel._pointerDown = false;
  });
}

/**
 * Applies panel HTML only when content changed and pointer is not held, preserving scroll offsets.
 */
export function applyPanelHtml(panel, html, scrollSelectors = []) {
  if (html === panel._lastHtml || panel._pointerDown) return;
  const container = panel.container;
  const rootScroll = typeof container.scrollTop === 'number' ? container.scrollTop : 0;
  const saved = [];
  for (const sel of scrollSelectors) {
    const el = container.querySelector(sel);
    if (el && typeof el.scrollTop === 'number') {
      saved.push([sel, el.scrollTop]);
    }
  }
  container.innerHTML = html;
  panel._lastHtml = html;
  if (typeof container.scrollTop === 'number') {
    container.scrollTop = rootScroll;
  }
  for (const [sel, top] of saved) {
    const el = container.querySelector(sel);
    if (el && typeof el.scrollTop === 'number') {
      el.scrollTop = top;
    }
  }
}
