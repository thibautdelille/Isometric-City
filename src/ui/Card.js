/**
 * Floating card pinned to a point on screen, with a title, a list of fields
 * and a row of action buttons. Content comes from a definition object (see
 * src/game/cards.js); live fields are refreshed with updateLive().
 */
export class Card {
  constructor(root, { onClose } = {}) {
    this.root = root;
    this.onClose = onClose;
    this.liveFields = []; // [{ element, read }]
    this.root.hidden = true;
  }

  get isOpen() {
    return !this.root.hidden;
  }

  /** Builds the card's DOM from a definition: { title, subtitle, fields, actions }. */
  render({ title, subtitle, fields = [], actions = [] }) {
    this.liveFields = [];
    const el = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    const header = el('header', 'card-header');
    const heading = el('div');
    heading.append(el('div', 'card-title', title));
    if (subtitle) heading.append(el('div', 'card-subtitle', subtitle));
    const close = el('button', 'card-close', '×');
    close.title = 'Close (Esc)';
    close.addEventListener('click', () => this.onClose?.());
    header.append(heading, close);

    const list = el('dl', 'card-fields');
    for (const field of fields.filter(Boolean)) {
      const value = el('dd');
      if (typeof field.value === 'function') {
        this.liveFields.push({ element: value, read: field.value });
      } else {
        value.textContent = field.value;
      }
      list.append(el('dt', null, field.label), value);
    }

    const buttons = el('div', 'card-actions');
    for (const action of actions.filter(Boolean)) {
      const button = el('button', action.variant ? `card-action ${action.variant}` : 'card-action', action.label);
      button.addEventListener('click', () => action.onClick?.());
      buttons.append(button);
    }

    this.root.replaceChildren(header);
    if (list.children.length) this.root.append(list);
    if (buttons.children.length) this.root.append(buttons);
    this.root.hidden = false;
    this.updateLive();
  }

  /** Re-reads fields whose value is a function. */
  updateLive() {
    for (const { element, read } of this.liveFields) {
      const text = String(read() ?? '');
      if (element.textContent !== text) element.textContent = text;
    }
  }

  /**
   * Places the card above a screen point (its arrow points at it), or below
   * it when there is no room above, keeping it inside the window.
   */
  pinTo({ x, y }) {
    const margin = 8;
    const gap = 14;
    const { offsetWidth: w, offsetHeight: h } = this.root;
    const left = Math.min(Math.max(x - w / 2, margin), window.innerWidth - w - margin);
    const below = y - h - gap < margin;
    const top = below ? y + gap : y - h - gap;
    this.root.style.left = `${left}px`;
    this.root.style.top = `${top}px`;
    this.root.classList.toggle('below', below);
    // Keep the arrow on the anchor even when the card is pushed sideways.
    this.root.style.setProperty('--arrow-x', `${Math.min(Math.max(x - left, 16), w - 16)}px`);
  }

  hide() {
    this.root.hidden = true;
    this.liveFields = [];
  }
}
