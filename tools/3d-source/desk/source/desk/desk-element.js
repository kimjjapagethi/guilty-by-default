/** <guilty-desk asset-base="./assets/"> — both envelopes on one desk. Methods: open(name), back(), replay(), resetView(). Event: 'change' (detail: 'letter' | 'document' | null), 'ready'. */
import { Desk } from './Desk.js';
export class GuiltyDeskElement extends HTMLElement {
  connectedCallback() {
    if (this.desk) return;
    if (!this.style.display) this.style.display = 'block';
    this.style.background = 'transparent';
    this.desk = new Desk(this, { assetBase: this.getAttribute('asset-base') || './assets/', onChange: (n) => this.dispatchEvent(new CustomEvent('change', { detail: n })), ...(this.options || {}) });
    this.desk.ready.then(() => this.dispatchEvent(new Event('ready')));
  }
  disconnectedCallback() { this.desk && this.desk.dispose(); this.desk = null; }
  open(n) { return this.desk.open(n); }
  back() { return this.desk.back(); }
  replay() { return this.desk.replay(); }
  resetView() { this.desk.resetView(); }
}
if (!customElements.get('guilty-desk')) customElements.define('guilty-desk', GuiltyDeskElement);
export { Desk };
