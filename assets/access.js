// THE KEYBOARD'S PLACE AND WHAT A SCREEN READER HEARS (docs/components.md). Loaded with defer on every page, it
// 1. gives the focus back when a page's script takes it away: a button turned off while it saves has it again once it
//    is on, and one that went away with its row leaves it on the row that took its place, else on the heading above;
// 2. ties a refusal to its field: GateIronAccess.refuse(field, note), the note being the element that shows the words;
// 3. says what changed without moving anything: GateIronAccess.say('Copied').
(function (/** @type {any} */ root, api) {
  if (typeof document === 'undefined') { module.exports = api; } else { root.GateIronAccess = api; api.start(document); }
})(typeof self !== 'undefined' ? self : this, (function () {
  'use strict';

  var CONTROLS = 'a[href], button, summary, input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])';
  // How long a page's own script has to put the focus somewhere before this does.
  var GRACE = 60;
  /** @typedef {{ next: Element | null, prev: Element | null, parent: Element, at: number }} Step */

  function drawn(/** @type {Element} */ el) { return el.isConnected && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'; }
  function usable(/** @type {any} */ el) { return drawn(el) && !el.disabled && !el.closest('[inert]'); }
  // A field taking text is never the answer: on a phone it would open the keyboard.
  function typed(/** @type {any} */ el) { return /^(TEXTAREA|SELECT)$/.test(el.tagName) || (el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|file|range)$/.test(el.type)); }
  // What makes two controls the same one in two rows, or before and after a redraw.
  function kind(/** @type {Element} */ el) {
    var data = Array.prototype.map.call(el.attributes, function (a) { return a.name; }).filter(function (/** @type {string} */ n) { return n.indexOf('data-') === 0; }).sort();
    return [el.tagName, el.getAttribute('type') || '', el.className, data.join(',')].join('|');
  }
  function controls(/** @type {Element} */ box) {
    /** @type {any[]} */
    var all = Array.prototype.filter.call(box.querySelectorAll(CONTROLS), usable);
    return box.matches(CONTROLS) && usable(box) ? [/** @type {any} */ (box)].concat(all) : all;
  }

  // Where the focus is: the control, and the elements beside it and beside each one round it, from the control out.
  /** @type {{ el: any, id: string, kind: string, trail: Step[] } | null} */
  var place = null;
  var timer = 0;
  var keys = false;   // the last thing pressed was a key

  function remember(/** @type {Element} */ el) {
    place = { el: el, id: el.id, kind: kind(el), trail: [] };
    for (var e = el; e.parentElement && e !== document.body; e = e.parentElement) {
      place.trail.push({ next: e.nextElementSibling, prev: e.previousElementSibling, parent: e.parentElement, at: Array.prototype.indexOf.call(e.parentElement.children, e) });
    }
  }
  // Read on every change to the page, so it asks for no layout.
  function gone(/** @type {any} */ el) {
    if (!el.isConnected || el.closest('[hidden]')) { return true; }
    var shut = el.closest('details:not([open])');
    return !!shut && el.closest('summary') !== shut.querySelector('summary');
  }
  function heading(/** @type {Element | null} */ from) {
    for (var e = from; e && e !== document.body; e = e.parentElement) {
      var h = Array.prototype.filter.call(e.querySelectorAll('h1, h2, h3, h4'), drawn)[0];
      if (h) { return h; }
      if (e.matches('dialog, main')) { return e; }
    }
    return document.querySelector('main');
  }
  /** @returns {any} */
  function successor() {
    var was = /** @type {NonNullable<typeof place>} */ (place);
    var same = was.id && document.getElementById(was.id);
    if (same && usable(same)) { return same; }
    for (var i = 0; i < was.trail.length; i++) {
      var step = was.trail[i];
      if (!drawn(step.parent)) { continue; }
      var beside = [step.next, step.prev].filter(function (x) { return x && x.parentElement === step.parent; });
      // Redrawn: the row now in its place, or the last.
      if (!beside.length) { beside = [step.parent.children[Math.min(step.at, step.parent.children.length - 1)]]; }
      for (var j = 0; j < beside.length; j++) {
        var row = beside[j];
        if (!row) { continue; }
        var all = controls(row);
        var c = all.filter(function (x) { return kind(x) === was.kind; })[0] || all.filter(function (x) { return !typed(x); })[0];
        if (c) { return c; }
      }
      return heading(step.parent);
    }
    return heading(null);
  }
  function settle() {
    timer = 0;
    if (!place || !document.hasFocus()) { return; }
    var a = document.activeElement;
    var el = place.el;
    if (a && a !== document.body && a !== el) { return; }
    // Turned off and still there: what turned it off is at work, and will turn it on or take it away.
    if (el.disabled && !gone(el)) { return; }
    var to = usable(el) ? el : successor();
    if (!to || to === a) { return; }
    if (!to.matches(CONTROLS) && !to.hasAttribute('tabindex')) { to.setAttribute('tabindex', '-1'); }
    to.focus({ preventScroll: !keys });
  }
  function look() {
    if (place && !timer && (document.activeElement !== place.el || place.el.disabled || gone(place.el))) { timer = window.setTimeout(settle, GRACE); }
  }

  /** @type {HTMLElement | null} */
  var voice = null;
  // A modal dialog silences the page beneath it, so the words go inside the one that is open.
  function speaker() {
    var open = document.querySelectorAll('dialog[open]');
    var host = open[open.length - 1] || document.body;
    if (!voice) {
      voice = document.createElement('div');
      voice.className = 'gi-sr-only';
      voice.setAttribute('role', 'status');
    }
    if (voice.parentElement !== host) { host.appendChild(voice); }
    return voice;
  }
  /** Said by a screen reader once it is quiet; the same words again are said again. @param {string} text */
  function say(text) {
    var box = speaker();
    box.textContent = '';
    setTimeout(function () { box.textContent = text; }, 50);
  }

  /** @type {WeakMap<Element, string>} */
  var refused = new WeakMap();   // each refused field's aria-describedby from before
  var count = 0;
  function accept(/** @type {Event} */ e) {
    var field = /** @type {Element} */ (e.currentTarget);
    var before = refused.get(field);
    refused.delete(field);
    field.removeEventListener('input', accept);
    field.removeEventListener('change', accept);
    field.removeAttribute('aria-invalid');
    if (before) { field.setAttribute('aria-describedby', before); } else { field.removeAttribute('aria-describedby'); }
  }
  /**
   * A refused field: marked invalid, described by the element holding the reason, and focused. Changing it ends that.
   * @param {HTMLElement} field @param {Element} note
   */
  function refuse(field, note) {
    if (!note.id) { note.id = 'gi-refusal-' + (++count); }
    if (!refused.has(field)) {
      refused.set(field, field.getAttribute('aria-describedby') || '');
      field.addEventListener('input', accept);
      field.addEventListener('change', accept);
    }
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', [refused.get(field), note.id].filter(Boolean).join(' '));
    field.focus();
  }

  /** @param {Document} doc */
  function start(doc) {
    doc.addEventListener('focusin', function (e) { remember(/** @type {Element} */ (e.target)); });
    // A press on nothing gives the place up; one on the control that has the focus keeps it.
    doc.addEventListener('pointerdown', function (e) {
      keys = false;
      if (place && !place.el.contains(/** @type {Node} */ (e.target))) { place = null; }
    }, true);
    doc.addEventListener('keydown', function () { keys = true; }, true);
    // A control that let go of the focus itself, still there and on (blur(), a phone's Done), gives the place up too.
    doc.addEventListener('focusout', function (e) {
      if (e.relatedTarget || !doc.hasFocus()) { return; }
      setTimeout(function () { if (place && place.el === e.target && doc.activeElement === doc.body && usable(place.el)) { place = null; } }, 0);
    });
    new MutationObserver(look).observe(doc.documentElement, { subtree: true, childList: true, attributeFilter: ['disabled', 'hidden', 'open'] });
    if (doc.body) { speaker(); } else { doc.addEventListener('DOMContentLoaded', speaker); }
  }

  return { say: say, refuse: refuse, start: start };
})());
