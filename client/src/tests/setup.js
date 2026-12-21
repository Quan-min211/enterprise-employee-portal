import '@testing-library/jest-dom';

// Polyfill native HTML5 <dialog> modal methods missing in jsdom
if (typeof window !== 'undefined' && window.HTMLDialogElement) {
  if (!window.HTMLDialogElement.prototype.showModal) {
    window.HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
      this.open = true;
    };
  }
  if (!window.HTMLDialogElement.prototype.close) {
    window.HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
      this.open = false;
    };
  }
}
