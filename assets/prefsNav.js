// THE PREFERENCES NAVIGATION: GateIron's Preferences sections and each site's own settings screens in
// one left navigation, so a person moves between them without hunting. prefsNavHtml(nav, opts) draws
// the answer of GateIron's GET api/prefs/nav or GET /prefs/v1/nav/user/:sub (require it on the server
// as gateiron-shared/prefsNav, or serve it and call window.GateIronPrefsNav.prefsNavHtml); in a page
// it wires every [data-gi-prefs-nav] on load (wire(el) for one added later). Below 48rem the list
// folds behind a button naming the open item. With opts.list, the address of the list itself, it is a
// drill-down instead, as a phone's settings are: at that address the list is the whole screen, and every
// other page has a back link to it in place of the button (prefsNav.css hides the site's
// [data-gi-prefs-page] on the list and its [data-gi-prefs-list] on a page). Above 48rem nothing changes.
//
//   nav:  { groups: [{ id, label, items: [{ id, label, href, current?, external?, sections?: [{ id, label, href }] }] }] }
//   opts: { current: an item's id or href (else each item's own current), list, from, navLabel, menuLabel, backLabel }
//   from: the site's ns, on a site's own page: its links to GateIron carry the way back (wayBack.js).
(function (/** @type {any} */ root, api) {
  if (typeof module === 'object' && module.exports) { module.exports = api; } else { root.GateIronPrefsNav = api; }
  if (typeof document !== 'undefined' && typeof module === 'undefined') {
    var start = function () { Array.prototype.forEach.call(document.querySelectorAll('[data-gi-prefs-nav]'), api.wire); };
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', start); } else { start(); }
  }
})(typeof self !== 'undefined' ? self : this, (function () {
  'use strict';

  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }

  var WORDS = { navLabel: 'Preferences', menuLabel: 'Preferences', backLabel: 'Preferences' };
  var PHONE = '(max-width: 48rem)';
  var count = 0;

  /**
   * GateIron's answer to GET /prefs/v1/nav/user/:sub (or api/prefs/nav).
   * @typedef {{ id: string, label: string, href: string, external?: boolean, current?: boolean,
   *   sections?: { id: string, label: string, href: string }[] }} PrefsNavItem
   * @typedef {{ groups?: { id: string, label: string, items?: PrefsNavItem[] }[] }} PrefsNav
   * @typedef {{ current?: string | null, list?: string | null, from?: string, navLabel?: string, menuLabel?: string, backLabel?: string }} PrefsNavOptions
   */
  /** @param {PrefsNav | null | undefined} nav @param {PrefsNavOptions} [opts] @returns {string} */
  function prefsNavHtml(nav, opts) {
    var o = opts || /** @type {PrefsNavOptions} */ ({});
    var w = {};
    Object.keys(WORDS).forEach(function (k) { w[k] = o[k] != null ? o[k] : WORDS[k]; });
    var groups = (nav && nav.groups) || [];
    var isCurrent = function (item) { return o.current != null ? item.id === o.current || item.href === o.current : !!item.current; };
    var open = null;
    groups.forEach(function (g) { (g.items || []).forEach(function (i) { if (!open && isCurrent(i)) { open = i; } }); });
    var id = 'gi-prefs-nav-' + (++count);
    // An external item is a site's own screen; any other whole address is GateIron's.
    var mark = function (item, href) { return o.from && !item.external && /^https?:/i.test(href) ? ' data-gi-from="' + esc(o.from) + '"' : ''; };
    var list = o.list != null && o.list !== '';
    // The list's own screen: its address is current, or nothing is.
    var home = list && (o.current === o.list || (!open && o.current == null));
    var top = !list ? '<button type="button" class="gi-prefs-nav-toggle" aria-expanded="false" aria-controls="' + id + '">'
      + '<span class="gi-prefs-nav-toggle-text">' + esc(open ? open.label : w.menuLabel) + '</span></button>'
      : home ? '' : '<a class="gi-prefs-nav-back" href="' + esc(o.list) + '"><span aria-hidden="true">\u2039\u00a0</span>' + esc(w.backLabel) + '</a>';
    return '<nav class="gi-prefs-nav' + (home ? ' gi-prefs-nav-home' : '') + '" data-gi-prefs-nav' + (list ? ' data-gi-list' : '')
      + ' aria-label="' + esc(w.navLabel) + '">' + top
      + '<div class="gi-prefs-nav-list" id="' + id + '">'
      + groups.map(function (g, gi) {
        var hid = id + '-g' + gi;
        return '<div class="gi-prefs-nav-group" data-gi-group="' + esc(g.id) + '">'
          + '<p class="gi-prefs-nav-heading" id="' + hid + '">' + esc(g.label) + '</p>'
          + '<ul aria-labelledby="' + hid + '">' + (g.items || []).map(function (i) {
            var cur = isCurrent(i);
            return '<li><a href="' + esc(i.href) + '" data-gi-item="' + esc(i.id) + '"'
              + mark(i, i.href) + (i.external ? ' class="gi-prefs-nav-external"' : '') + (cur ? ' aria-current="page"' : '') + '>' + esc(i.label) + '</a>'
              + (cur && i.sections && i.sections.length ? '<ul class="gi-prefs-nav-sections">' + i.sections.map(function (s) {
                return '<li><a href="' + esc(s.href) + '" data-gi-section="' + esc(s.id) + '"' + mark(i, s.href) + '>' + esc(s.label) + '</a></li>';
              }).join('') + '</ul>' : '')
              + '</li>';
          }).join('') + '</ul></div>';
      }).join('')
      + '</div></nav>';
  }

  /** @param {HTMLElement} el */
  function wire(el) {
    // A drill-down has no button: its links do it all.
    var toggle = /** @type {HTMLElement} */ (el && el.querySelector('.gi-prefs-nav-toggle'));
    if (!toggle || el.getAttribute('data-gi-wired')) { return; }
    el.setAttribute('data-gi-wired', '1');
    var phone = window.matchMedia ? window.matchMedia(PHONE) : { matches: false };
    /** @param {boolean} open */
    function set(open) {
      el.classList.toggle('gi-prefs-nav-open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    toggle.addEventListener('click', function () { set(!el.classList.contains('gi-prefs-nav-open')); });
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && phone.matches && el.classList.contains('gi-prefs-nav-open')) { set(false); toggle.focus(); }
    });
    // A section of this page (a # link) closes the menu; another page replaces it anyway.
    el.addEventListener('click', function (e) {
      var t = /** @type {Element} */ (e.target);
      var a = t.closest && t.closest('a[href]');
      if (a && phone.matches) { set(false); }
    });
  }

  // A page of the drill-down, drawn on a phone: its heading takes the focus.
  /** @param {HTMLElement | null | undefined} heading */
  function focusHeading(heading) {
    if (!heading || !window.matchMedia || !window.matchMedia(PHONE).matches) { return; }
    if (!heading.hasAttribute('tabindex')) { heading.setAttribute('tabindex', '-1'); }
    heading.focus();
  }

  return { prefsNavHtml: prefsNavHtml, wire: wire, focusHeading: focusHeading, esc: esc, PHONE: PHONE };
})());
