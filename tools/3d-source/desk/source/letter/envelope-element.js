/**
 * <envelope-opening> custom element — drop-in embed.
 *   <script type="module" src="envelope-experience.js"></script>
 *   <envelope-opening asset-base="./assets/" style="width:100%;height:80vh"></envelope-opening>
 * Attributes: asset-base, autoplay, no-click
 * Methods   : play(), reset(), replay(), seek(t), exportPNGSequence(o), exportWebM(o)
 * Events    : 'statechange' (detail: 'idle' | 'playing' | 'done'), 'ready'
 */
import { EnvelopeExperience } from './EnvelopeExperience.js';

export class EnvelopeOpeningElement extends HTMLElement {
  connectedCallback() {
    if (this.exp) return;
    if (!this.style.display) this.style.display = 'block';
    if (getComputedStyle(this).position === 'static') this.style.position = 'relative';
    this.style.background = 'transparent';
    this.exp = new EnvelopeExperience(this, {
      assetBase: this.getAttribute('asset-base') || './assets/',
      clickToPlay: !this.hasAttribute('no-click'),
      onStateChange: (s) => this.dispatchEvent(new CustomEvent('statechange', { detail: s })),
      ...(this.options || {}),
    });
    this.exp.ready.then(() => {
      this.dispatchEvent(new Event('ready'));
      if (this.hasAttribute('autoplay')) this.exp.play();
    });
  }
  disconnectedCallback() { this.exp && this.exp.dispose(); this.exp = null; }
  play() { return this.exp && this.exp.play(); }
  reset() { this.exp && this.exp.reset(); }
  replay() { this.exp && this.exp.replay(); }
  seek(t) { this.exp && this.exp.seek(t); }
  exportPNGSequence(o) { return this.exp.exportPNGSequence(o); }
  exportWebM(o) { return this.exp.exportWebM(o); }
}
if (!customElements.get('envelope-opening')) customElements.define('envelope-opening', EnvelopeOpeningElement);
export { EnvelopeExperience };
