/**
 * fx.js — көмекші интерфейс функциялары: хабарлар, модаль терезе, конфетти, серверге сұраныс.
 */
(function (root) {
  'use strict';
  const SJ = (root.SJ = root.SJ || {});
  const $ = (sel) => document.querySelector(sel);

  let toastTimer = null;
  function toast(text, ms) {
    const el = $('#toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), ms || 2200);
  }

  /** Модаль терезе. actions: [{label, primary, onClick, keepOpen}], opts: {onClose, wide} */
  let lastFocus = null;
  let onCloseCb = null;
  function modal(title, body, actions, opts) {
    const m = $('#modal');
    if (onCloseCb) { const cb = onCloseCb; onCloseCb = null; cb(); }
    onCloseCb = (opts && opts.onClose) || null;
    m.classList.toggle('wide', !!(opts && opts.wide));
    if (m.classList.contains('hidden')) lastFocus = document.activeElement;
    $('#modalTitle').textContent = title;
    const bodyEl = $('#modalBody');
    bodyEl.textContent = '';
    if (typeof body === 'string') {
      const p = document.createElement('p');
      p.textContent = body;
      bodyEl.appendChild(p);
    } else if (body) {
      bodyEl.appendChild(body);
    }
    const act = $('#modalActions');
    act.textContent = '';
    (actions || [{ label: 'Жабу', primary: true }]).forEach((a) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn' + (a.primary ? ' primary' : '');
      b.textContent = a.label;
      b.addEventListener('click', () => {
        if (!a.keepOpen) closeModal();
        if (a.onClick) a.onClick();
      });
      act.appendChild(b);
    });
    m.classList.remove('hidden');
    const first = act.querySelector('.primary') || act.querySelector('button');
    if (first) first.focus();
  }
  function closeModal() {
    $('#modal').classList.add('hidden');
    if (onCloseCb) { const cb = onCloseCb; onCloseCb = null; cb(); }
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  // Esc модаль терезені жабады
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#modal').classList.contains('hidden')) { e.preventDefault(); closeModal(); }
  });

  function busy(on, text) {
    $('#busyText').textContent = text || 'Сөзжұмбақ құрастырылып жатыр…';
    $('#busy').classList.toggle('hidden', !on);
  }

  function confetti() {
    if (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const colors = ['#0f4c5c', '#1f7a80', '#c98b12', '#f5d98b', '#e74c3c', '#2ecc71'];
    for (let i = 0; i < 80; i++) {
      const d = document.createElement('div');
      d.className = 'confetti';
      d.style.left = Math.random() * 100 + 'vw';
      d.style.background = colors[i % colors.length];
      d.style.animationDuration = 1.8 + Math.random() * 1.8 + 's';
      d.style.animationDelay = Math.random() * 0.4 + 's';
      document.body.appendChild(d);
      setTimeout(() => d.remove(), 4200);
    }
  }

  function fmtTime(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const mm = String(m).padStart(2, '0');
    const ss = String(sec).padStart(2, '0');
    return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function el(tag, attrs, children) {
    const e = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const ch of [].concat(children || [])) {
      if (ch === null || ch === undefined || ch === false) continue;
      e.appendChild(typeof ch === 'string' || typeof ch === 'number' ? document.createTextNode(String(ch)) : ch);
    }
    return e;
  }

  /** Серверге сұраныс (уақыт шегімен). Сервер жоқ болса — null. */
  async function api(path, options) {
    if (!/^https?:$/.test(root.location.protocol)) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), (options && options.timeoutMs) || 8000);
    try {
      const init = { signal: ctrl.signal, headers: {} };
      if (options && options.body !== undefined) {
        init.method = 'POST';
        init.headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(options.body);
      }
      const res = await fetch(path, init);
      const data = await res.json().catch(() => null);
      if (!res.ok) return { error: (data && data.error) || `HTTP ${res.status}`, status: res.status };
      return data;
    } catch (e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  const DIFF_NAMES = { easy: 'Жеңіл', medium: 'Орта', hard: 'Қиын' };

  SJ.Fx = { toast, modal, closeModal, busy, confetti, fmtTime, el, api, DIFF_NAMES, $ };
})(typeof self !== 'undefined' ? self : this);
