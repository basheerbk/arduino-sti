// Modal dialogs, confirm boxes and toasts.

/** Tiny element helper: h('div', 'cls', child, 'text', ...) */
export function h(tag, cls, ...children) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

let openModal = null;

/**
 * Opens a modal. content: element(s). Returns { close, el }.
 * opts: { title, wide, onClose, className }
 */
export function modal(content, { title, wide = false, onClose, className = '' } = {}) {
  openModal?.close();
  const root = document.getElementById('modalRoot');
  const backdrop = h('div', 'modal-backdrop');
  const box = h('div', `modal ${wide ? 'wide' : ''} ${className}`);
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  if (title) {
    const close = h('button', 'icon-btn modal-close', '✕');
    close.title = 'Close (Esc)';
    close.onclick = () => api.close();
    box.append(h('div', 'modal-head', h('h2', null, title), close));
  }
  const body = h('div', 'modal-body');
  for (const c of [].concat(content)) body.append(c);
  box.append(body);
  backdrop.append(box);
  root.append(backdrop);
  requestAnimationFrame(() => backdrop.classList.add('open'));

  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      api.close();
    }
  };
  window.addEventListener('keydown', onKey, true);
  backdrop.addEventListener('pointerdown', (e) => {
    if (e.target === backdrop) api.close();
  });

  const api = {
    el: box,
    close() {
      if (openModal !== api) return;
      openModal = null;
      window.removeEventListener('keydown', onKey, true);
      backdrop.classList.remove('open');
      setTimeout(() => backdrop.remove(), 160);
      onClose?.();
    },
  };
  openModal = api;
  setTimeout(() => box.querySelector('[autofocus], .btn.primary, button')?.focus(), 30);
  return api;
}

/** Promise-based confirm: resolves true/false. */
export function confirmBox(message, { title = 'Are you sure?', ok = 'OK', cancel = 'Cancel', danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      resolve(v);
      m.close();
    };
    const okBtn = h('button', `btn ${danger ? 'danger-solid' : 'primary'}`, ok);
    const cancelBtn = h('button', 'btn', cancel);
    okBtn.onclick = () => finish(true);
    cancelBtn.onclick = () => finish(false);
    okBtn.setAttribute('autofocus', '');
    const m = modal([h('p', 'confirm-text', message), h('div', 'modal-actions', cancelBtn, okBtn)], {
      title,
      className: 'small',
      onClose: () => finish(false),
    });
  });
}

/** Short message at the bottom of the screen. kind: '' | 'ok' | 'error' | 'warn' */
export function toast(text, kind = '', ms = 2600) {
  const root = document.getElementById('toasts');
  const el = h('div', `toast ${kind}`, text);
  root.append(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 250);
  }, ms);
}

// ---------------------------------------------------------------- share links

function toBase64Url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const b = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

/** Project → compact URL-safe text (deflate + base64url). */
export async function encodeProject(project) {
  const stream = new Blob([JSON.stringify(project)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return toBase64Url(new Uint8Array(await new Response(stream).arrayBuffer()));
}

export async function decodeProject(text) {
  const stream = new Blob([fromBase64Url(text)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return JSON.parse(await new Response(stream).text());
}
