// CardBananza — shared UI kit: DOM helper, popups (bottom sheets), toasts, screen mounting.
// Every game page includes shared/style.css + shared/ui.css and imports from here.
import { sfx } from './sfx.js';

// ---------------------------------------------------------------- DOM helper
// h('div', { class: 'x', onclick: fn, style: {...} }, ...children)
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [prop, val] of Object.entries(v)) {
        if (prop.startsWith('--')) el.style.setProperty(prop, val); // CSS variables need setProperty
        else el.style[prop] = val;
      }
    }
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export const fmt = (n) => (Number.isInteger(n) ? n.toLocaleString() : n.toFixed(2).replace(/\.?0+$/, ''));

// ---------------------------------------------------------------- overlay elements
function ensure(id, cls) {
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('div');
    el.id = id;
    el.className = cls + ' hidden';
    document.body.append(el);
  }
  return el;
}
const sheetBg = () => ensure('sheet-bg', 'sheet-bg');
const sheetEl = () => ensure('sheet', 'sheet');
const toastEl = () => ensure('toast', 'toast');

let bgBound = false;
function bindBg() {
  if (bgBound) return;
  bgBound = true;
  sheetBg().addEventListener('click', closeSheet);
}

// ---------------------------------------------------------------- toasts
// kind: '' | 'good' | 'bad' | 'gold'
export function toast(msg, { kind = '', ms = 1500 } = {}) {
  const t = toastEl();
  t.textContent = msg;
  t.className = 'toast' + (kind ? ' ' + kind : '');
  t.style.animation = 'none';
  void t.offsetWidth;
  t.style.animation = '';
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add('hidden'), ms);
}

// ---------------------------------------------------------------- bottom sheets
export function openSheet(title, ...content) {
  bindBg();
  toastEl().classList.add('hidden');
  const s = sheetEl();
  s.innerHTML = '';
  s.append(
    h('div', { class: 'sheet-head' },
      h('div', { class: 'sheet-title' }, title),
      h('button', { class: 'icon-btn sheet-x', 'aria-label': 'Close', onclick: () => { sfx.click(); closeSheet(); } }, '✕'),
    ),
    ...content.flat().filter(Boolean),
  );
  s.classList.remove('hidden');
  sheetBg().classList.remove('hidden');
}
export function closeSheet() {
  sheetEl().classList.add('hidden');
  sheetBg().classList.add('hidden');
}
export const sheetOpen = () => !sheetEl().classList.contains('hidden');

export function confirmSheet(title, text, yesLabel, onYes, yesClass = 'red') {
  openSheet(title,
    h('p', {}, text),
    h('div', { class: 'btns' },
      h('button', { class: 'btn', onclick: closeSheet }, 'Cancel'),
      h('button', { class: 'btn ' + yesClass, onclick: () => { closeSheet(); onYes(); } }, yesLabel),
    ),
  );
}

// ---------------------------------------------------------------- screens
// Mounts a screen into #app. Fades in only when the screen key changes; in-place refreshes
// keep scroll position and don't animate (avoids flicker on mobile).
let lastKey = null;
export function mountScreen(app, key, build) {
  const changed = key !== lastKey;
  lastKey = key;
  const y = window.scrollY;
  app.innerHTML = '';
  build();
  const screen = app.firstElementChild;
  if (changed) {
    screen?.classList.add('enter');
    window.scrollTo(0, 0);
  } else {
    window.scrollTo(0, y);
  }
}

// Re-layout only when the width changes. On phones the address bar showing/hiding fires
// height-only resizes; re-rendering on those causes visible flicker.
export function onWidthChange(fn) {
  let w = window.innerWidth;
  let t;
  window.addEventListener('resize', () => {
    if (window.innerWidth === w) return;
    w = window.innerWidth;
    clearTimeout(t);
    t = setTimeout(fn, 150);
  });
}

export function buzz(pattern) {
  try { navigator.vibrate?.(pattern); } catch (e) {}
}

export function store(key, fallback) {
  return {
    get() { try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; } },
    set(v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} },
    clear() { try { localStorage.removeItem(key); } catch (e) {} },
  };
}

// ---------------------------------------------------------------- common widgets
export function muteButton() {
  return h('button', {
    class: 'icon-btn' + (sfx.muted ? ' dim' : ''), 'aria-label': 'Toggle sound',
    onclick: (e) => { const m = sfx.toggle(); e.currentTarget.classList.toggle('dim', m); e.currentTarget.textContent = m ? 'SFX OFF' : 'SFX'; },
  }, sfx.muted ? 'SFX OFF' : 'SFX');
}

// Top bar for an in-game screen: menu button, title, sound toggle, optional extra element.
export function gameTopbar(title, onMenu, extra) {
  return h('div', { class: 'topbar' },
    h('button', { class: 'icon-btn menu-btn', 'aria-label': 'Menu', onclick: () => { sfx.click(); onMenu(); } }, '≡'),
    h('div', { class: 'title' }, title),
    muteButton(),
    extra,
  );
}

// Top bar for a setup/title screen: back to the launcher, help button.
export function setupTopbar(home, onHelp) {
  return h('div', { class: 'topbar' },
    h('a', { class: 'icon-btn', href: home, style: { textDecoration: 'none' } }, '← Games'),
    h('div', { class: 'title' }),
    onHelp && h('button', { class: 'icon-btn', 'aria-label': 'How to play', onclick: onHelp }, '?'),
  );
}

// Segmented choice: entries = [[id, label, sub?], ...]. Calls onPick(id).
export function choiceRow(entries, value, onPick) {
  return h('div', { class: 'choice', style: { gridTemplateColumns: `repeat(${entries.length}, 1fr)` } },
    entries.map(([id, label, sub]) => h('button', {
      class: 'opt' + (value === id ? ' on' : ''),
      onclick: () => { sfx.select(); onPick(id); },
    }, label, sub && h('small', {}, sub))),
  );
}

export function howToSheet(sections, done = 'Got it') {
  const body = [];
  for (const [title, items] of sections) {
    if (title) body.push(h('div', { class: 'howto-h' }, title));
    body.push(h('ul', { class: 'howto' }, items.map((i) => h('li', {}, i))));
  }
  openSheet('How to play', body, h('div', { class: 'btns' }, h('button', { class: 'btn gold', onclick: closeSheet }, done)));
}
