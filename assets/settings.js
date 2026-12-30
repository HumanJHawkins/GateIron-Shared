// A SETTINGS PAGE, one implementation for both sides: settingsHtml(opts) draws it (require it on the
// server as gateiron-shared/settings, or serve it and call window.GateIronSettings.settingsHtml), and
// in a page it wires every [data-gi-settings] on load (wire(el) for one added later): the category
// sidebar, search, the phone's drill-down, each row's modified mark and Reset, and the announcements.
// It holds no settings and saves nothing. A change fires 'gi-settings-change' on the root with
// detail { id, value, reset, done }; the site saves and calls done(true) or done(false), and a
// failed save puts the control back. An action row's button fires it with { id, action: true, done },
// and a resettable controlHtml row's Reset with { id, reset: true, done }.
// done(true, update) may carry what the save made of the row: { value, source, modified, mode }.
// layout: 'list' draws the categories one under another with no sidebar, for a page with its own
// navigation (gateiron-shared/prefsNav); fromPrefs(answer, opts) turns GateIron's preferences API
// answer into categories.
(function (/** @type {any} */ root, api) {
  if (typeof module === 'object' && module.exports) { module.exports = api; } else { root.GateIronSettings = api; }
  if (typeof document !== 'undefined' && typeof module === 'undefined') {
    var start = function () { Array.prototype.forEach.call(document.querySelectorAll('[data-gi-settings]'), api.wire); };
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', start); } else { start(); }
  }
})(typeof self !== 'undefined' ? self : this, (function () {
  'use strict';

  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ESC[c]; }); }

  /**
   * @typedef {{ id: string, label: string, type?: 'switch' | 'radio' | 'select' | 'number' | 'range' | 'text' | 'action', controlHtml?: string,
   *   description?: string, keywords?: string[], value?: any, default?: any, options?: { value: string | number, label: string }[],
   *   min?: number, max?: number, step?: number, maxLength?: number, multiline?: boolean, locked?: string, source?: string,
   *   modified?: boolean, resettable?: boolean, modes?: { value: string, label: string }[], mode?: string, actionLabel?: string,
   *   href?: string }} SettingsRow
   */
  /** @typedef {{ id: string, label: string, description?: string, rows: SettingsRow[] }} SettingsCategory */
  /**
   * @typedef {{ categories?: SettingsCategory[], layout?: 'list', start?: string | null, query?: string, accountHref?: string, from?: string,
   *   backLabel?: string, title?: string, searchLabel?: string, navLabel?: string, emptyText?: string, resetLabel?: string,
   *   modifiedLabel?: string, savedText?: string, failedText?: string, failedRowText?: string, accountLabel?: string,
   *   modeLabel?: string }} SettingsOptions
   */
  /**
   * A key as GateIron's preferences API answers it (api/prefs/values, or an organization's).
   * @typedef {{ key: string, type: 'bool' | 'choice' | 'int' | 'text', label?: string, help?: string, search?: string[], value: any, default: any,
   *   choices?: (string | number)[], min?: number, max?: number, control?: 'slider', maxLength?: number, multiline?: boolean, section?: string, order?: number,
   *   source?: string, lockedBy?: { orgId?: string, name: string } | null, from?: { orgId?: string, name: string } | null,
   *   scope?: string, enforceable?: boolean, mode?: string }} PrefKey
   */
  /**
   * @typedef {{ org?: boolean, here?: boolean, words?: Partial<Record<string, string>>,
   *   choiceLabels?: Record<string, Record<string, string>> }} PrefRowOptions
   */

  var WORDS = {
    title: 'Preferences',
    searchLabel: 'Search preferences',
    navLabel: 'Categories',
    emptyText: 'No preferences match.',
    resetLabel: 'Reset',
    modifiedLabel: 'Modified',
    savedText: 'Saved',
    failedText: 'Could not save',
    failedRowText: 'Could not save. Try again.',
    accountLabel: 'GateIron Account',
    modeLabel: 'Applies as'
  };
  var TYPES = ['switch', 'radio', 'select', 'number', 'range', 'text', 'action'];

  // A value as the DOM holds it, and back: switches are booleans, numbers numbers, and a radio or
  // select whose options are all numbers gives numbers.
  function str(v) { return v === true ? 'true' : v === false ? 'false' : String(v == null ? '' : v); }

  // A whole address's origin, else null.
  function originOf(href) { try { return new URL(href).origin; } catch (e) { return null; } }

  // gi: { from, origin }, for a row's link to a GateIron page (data-gi-from, wayBack.js).
  function control(row, fid, labelId, describedBy, gi) {
    var described = describedBy ? ' aria-describedby="' + describedBy + '"' : '';
    var dis = (row.locked ? ' disabled' : '') + described;
    var v = str(row.value);
    if (row.type === 'switch') {
      return '<input type="checkbox" role="switch" id="' + fid + '"' + (row.value === true ? ' checked' : '') + dis + '>';
    }
    if (row.type === 'action') {
      // The button's name is its own words; the row's label and description say what it acts on.
      var about = ' aria-describedby="' + [labelId].concat(describedBy ? [describedBy] : []).join(' ') + '"';
      return row.href && !row.locked
        ? '<a class="btn btn-secondary btn-small gi-settings-action" id="' + fid + '" href="' + esc(row.href) + '"' + (gi.from && originOf(row.href) === gi.origin ? ' data-gi-from="' + esc(gi.from) + '"' : '') + about + '>' + esc(row.actionLabel) + '</a>'
        : '<button type="button" class="btn btn-secondary btn-small gi-settings-action" id="' + fid + '"' + (row.locked ? ' disabled' : '') + about + '>' + esc(row.actionLabel) + '</button>';
    }
    if (row.type === 'text') {
      var max = row.maxLength != null ? ' maxlength="' + esc(row.maxLength) + '"' : '';
      return row.multiline
        ? '<textarea id="' + fid + '" rows="3"' + max + dis + '>' + esc(v) + '</textarea>'
        : '<input type="text" id="' + fid + '" value="' + esc(v) + '"' + max + dis + '>';
    }
    if (row.type === 'number' || row.type === 'range') {
      var input = '<input type="' + row.type + '" id="' + fid + '" value="' + esc(v) + '"'
        + (row.min != null ? ' min="' + esc(row.min) + '"' : '') + (row.max != null ? ' max="' + esc(row.max) + '"' : '')
        + (row.step != null ? ' step="' + esc(row.step) + '"' : '') + dis + '>';
      // A slider shows its value beside it; a screen reader hears it from the slider itself.
      return row.type === 'number' ? input
        : '<span class="gi-settings-range">' + input + '<output class="gi-settings-range-value" for="' + fid + '" aria-hidden="true">' + esc(v) + '</output></span>';
    }
    var opts = row.options || [];
    if (row.type === 'select') {
      return '<select id="' + fid + '"' + dis + '>' + opts.map(function (o) {
        return '<option value="' + esc(str(o.value)) + '"' + (str(o.value) === v ? ' selected' : '') + '>' + esc(o.label) + '</option>';
      }).join('') + '</select>';
    }
    return '<div class="gi-settings-choices" role="radiogroup" aria-labelledby="' + labelId + '"' + described + '>' + opts.map(function (o, i) {
      return '<label class="gi-settings-choice"><input type="radio" name="' + fid + '" id="' + fid + '-' + i + '" value="' + esc(str(o.value)) + '"'
        + (str(o.value) === v ? ' checked' : '') + (row.locked ? ' disabled' : '') + '> <span>' + esc(o.label) + '</span></label>';
    }).join('') + '</div>';
  }

  function rowHtml(row, w, prefix, modified) {
    var fid = prefix + '-' + esc(row.id);
    var labelId = fid + '-label';
    var own = row.controlHtml != null;
    if (!own && TYPES.indexOf(row.type) < 0) { throw new Error('gateiron-shared settings: row ' + row.id + ' has type ' + row.type + '; one of ' + TYPES.join(', ') + ', or controlHtml'); }
    if (row.type === 'action' && !row.actionLabel) { throw new Error('gateiron-shared settings: action row ' + row.id + ' needs an actionLabel'); }
    var numeric = (row.type === 'radio' || row.type === 'select') && (row.options || []).length
      && (row.options || []).every(function (o) { return typeof o.value === 'number'; });
    var action = !own && row.type === 'action';
    var kind = own ? 'own' : action ? 'action' : row.type === 'switch' ? 'boolean' : row.type === 'number' || row.type === 'range' || numeric ? 'number' : 'string';
    var labelTag = own || action || row.type === 'radio' ? 'span' : 'label';
    // The description and a locked row's reason are read with the control.
    var describedBy = [row.description ? fid + '-desc' : '', row.locked ? fid + '-lock' : ''].filter(Boolean).join(' ');
    var valued = !own && !action;
    var resettable = valued || (own && row.resettable);
    var modes = valued && row.modes && row.modes.length > 1 ? row.modes : null;
    var modeSelect = !modes ? '' : '<select class="gi-settings-mode" id="' + fid + '-mode" aria-label="' + esc(w.modeLabel + ': ' + row.label) + '"' + (row.locked ? ' disabled' : '') + '>'
      + modes.map(function (m) { return '<option value="' + esc(m.value) + '"' + (m.value === row.mode ? ' selected' : '') + '>' + esc(m.label) + '</option>'; }).join('') + '</select>';
    return '<div class="gi-settings-row' + (own ? '' : ' gi-settings-row-' + row.type) + (modified ? ' gi-settings-is-modified' : '') + (row.locked ? ' gi-settings-is-locked' : '') + '"'
      + (w.listIds ? ' id="' + esc(row.id) + '"' : '') + ' data-gi-row="' + esc(row.id) + '" data-kind="' + kind + '"'
      + (valued ? ' data-default="' + esc(str(row.default)) + '"' : '')
      + (valued && typeof row.modified === 'boolean' ? ' data-gi-modified-by-site' : '')
      + (row.keywords && row.keywords.length ? ' data-keywords="' + esc(row.keywords.join(' ')) + '"' : '') + '>'
      + '<div class="gi-settings-text">'
      + '<' + labelTag + ' class="gi-settings-label" id="' + labelId + '"' + (labelTag === 'label' ? ' for="' + fid + '"' : '') + '>' + esc(row.label) + '</' + labelTag + '>'
      + (row.description ? '<p class="gi-settings-desc" id="' + fid + '-desc">' + esc(row.description) + '</p>' : '')
      + (row.locked ? '<p class="gi-settings-lock" id="' + fid + '-lock">' + esc(row.locked) + '</p>' : '')
      + (valued && row.source != null ? '<p class="gi-settings-source" data-gi-row-source' + (row.source ? '' : ' hidden') + '>' + esc(row.source) + '</p>' : '')
      + '<p class="gi-settings-failed" data-gi-row-failed hidden>' + esc(w.failedRowText) + '</p>'
      + '</div>'
      + '<div class="gi-settings-control">' + (own ? String(row.controlHtml) : control(row, fid, labelId, describedBy, w.gi)) + modeSelect + '</div>'
      + (!resettable || row.locked ? '' : '<div class="gi-settings-state"><span class="gi-settings-modified">' + esc(w.modifiedLabel) + '</span>'
        + '<button type="button" class="btn btn-quiet btn-small gi-settings-reset" aria-label="' + esc(w.resetLabel + ' ' + row.label) + '">' + esc(w.resetLabel) + '</button></div>')
      + '</div>';
  }

  /** The whole page: plain data in, escaped HTML out. Every word is an option (WORDS). @param {SettingsOptions} [opts] @returns {string} */
  function settingsHtml(opts) {
    var o = opts || /** @type {SettingsOptions} */ ({});
    var w = {};
    Object.keys(WORDS).forEach(function (k) { w[k] = o[k] != null ? o[k] : WORDS[k]; });
    var back = o.backLabel != null ? o.backLabel : w.title;
    var prefix = 'gi-set';
    var cats = o.categories || [];
    var list = o.layout === 'list';
    w.listIds = list;
    w.gi = { from: o.from, origin: originOf(o.accountHref) || 'https://gateiron.com' };
    var modified = function (r) {
      if (r.locked) { return false; }
      if (r.controlHtml == null && r.type !== 'action' && typeof r.modified === 'boolean') { return r.modified; }
      return r.controlHtml != null ? !!(r.resettable && r.modified) : r.type !== 'action' && str(r.value) !== str(r.default);
    };
    var sections = cats.map(function (c) {
      return '<section class="gi-settings-cat" id="' + esc(c.id) + '" data-gi-cat="' + esc(c.id) + '" aria-labelledby="' + prefix + '-h-' + esc(c.id) + '">'
        + '<h2 id="' + prefix + '-h-' + esc(c.id) + '" tabindex="-1">' + esc(c.label) + '</h2>'
        + (c.description ? '<p class="gi-settings-cat-desc">' + esc(c.description) + '</p>' : '')
        + (c.rows || []).map(function (r) {
          return rowHtml(r, w, prefix, modified(r));
        }).join('')
        + '</section>';
    }).join('');
    if (list) {
      return '<div class="gi-settings gi-settings-list" data-gi-settings data-gi-list data-saved="' + esc(w.savedText) + '" data-failed="' + esc(w.failedText) + '">'
        + '<div class="gi-settings-pane">' + (o.title ? '<h1 class="gi-settings-title">' + esc(o.title) + '</h1>' : '')
        + (cats.length ? '' : '<p class="gi-settings-empty">' + esc(w.emptyText) + '</p>') + sections + '</div>'
        + '<p class="gi-sr-only" role="status" aria-live="polite" data-gi-settings-status></p>'
        + '</div>';
    }
    return '<div class="gi-settings" data-gi-settings data-saved="' + esc(w.savedText) + '" data-failed="' + esc(w.failedText) + '"'
      + (o.start != null ? ' data-gi-start="' + esc(o.start) + '"' : '') + '>'
      + '<div class="gi-settings-side">'
      + '<h1 class="gi-settings-title">' + esc(w.title) + '</h1>'
      + '<label class="gi-settings-search"><span class="gi-sr-only">' + esc(w.searchLabel) + '</span>'
      + '<input type="search" placeholder="' + esc(w.searchLabel) + '" autocomplete="off"' + (o.query ? ' value="' + esc(o.query) + '"' : '') + ' data-gi-settings-search></label>'
      + '<nav class="gi-settings-nav" aria-label="' + esc(w.navLabel) + '"><ul>' + cats.map(function (c) {
        return '<li><a href="#' + esc(c.id) + '" data-gi-cat="' + esc(c.id) + '">' + esc(c.label) + '</a></li>';
      }).join('') + '</ul></nav>'
      + (o.accountHref ? '<a class="gi-settings-account" href="' + esc(o.accountHref) + '"' + (o.from ? ' data-gi-from="' + esc(o.from) + '"' : '') + '>' + esc(w.accountLabel) + '</a>' : '')
      + '</div>'
      + '<div class="gi-settings-pane">'
      + '<a class="gi-settings-back" href="#" data-gi-settings-back>' + esc(back) + '</a>'
      + '<p class="gi-settings-empty" hidden>' + esc(w.emptyText) + '</p>'
      + sections
      + '</div>'
      + '<p class="gi-sr-only" role="status" aria-live="polite" data-gi-settings-status></p>'
      + '</div>';
  }

  // ---------------- the page's half ----------------

  var PHONE = '(max-width: 48rem)';
  // The control holding a row's value (a mode select beside it is not one).
  var VALUE = '.gi-settings-control input:checked, .gi-settings-control select:not(.gi-settings-mode), .gi-settings-control input:not([type=radio]), .gi-settings-control textarea';

  function read(row) {
    var kind = row.getAttribute('data-kind');
    var el = row.querySelector(VALUE);
    if (!el) { return kind === 'boolean' ? false : null; }
    if (kind === 'boolean') { return el.checked; }
    return kind === 'number' ? Number(el.value) : el.value;
  }
  function put(row, v) {
    var s = str(v);
    Array.prototype.forEach.call(row.querySelectorAll('.gi-settings-control input, .gi-settings-control select:not(.gi-settings-mode), .gi-settings-control textarea'), function (el) {
      if (el.type === 'checkbox') { el.checked = s === 'true'; } else if (el.type === 'radio') { el.checked = el.value === s; } else { el.value = s; }
    });
    shows(row);
  }
  // A slider's value beside it.
  function shows(row) {
    var out = row.querySelector('.gi-settings-range-value');
    if (out) { out.textContent = row.querySelector('.gi-settings-control input[type=range]').value; }
  }
  function fromDefault(row) {
    var d = row.getAttribute('data-default');
    var kind = row.getAttribute('data-kind');
    return kind === 'boolean' ? d === 'true' : kind === 'number' ? Number(d) : d;
  }
  // A row whose site says what Modified means (a value of the person's own) keeps the site's word,
  // given as own; otherwise Modified is a value other than the default.
  function mark(row, own) {
    var on = row.hasAttribute('data-gi-modified-by-site') ? own : str(read(row)) !== row.getAttribute('data-default');
    if (on != null) { row.classList.toggle('gi-settings-is-modified', !!on); }
  }
  function modeOf(row) {
    var m = row.querySelector('.gi-settings-mode');
    return m ? m.value : undefined;
  }
  // What the site made of a save: the value, the source line, Modified and the mode.
  function apply(row, update) {
    if (!update) { return; }
    if (update.value !== undefined) { put(row, update.value); }
    var line = row.querySelector('[data-gi-row-source]');
    if (line && update.source !== undefined) { line.textContent = update.source || ''; line.hidden = !update.source; }
    var m = row.querySelector('.gi-settings-mode');
    if (m && update.mode != null) { m.value = update.mode; }
    if (typeof update.modified === 'boolean') { row.classList.toggle('gi-settings-is-modified', update.modified); }
  }

  // The words a row is found by, and its text put back with each match marked.
  function highlight(el, words) {
    if (!el) { return; }
    var text = el.getAttribute('data-text');
    if (text == null) { text = el.textContent; el.setAttribute('data-text', text); }
    el.textContent = '';
    var lower = text.toLowerCase();
    var at = 0;
    while (words) {
      var i = lower.indexOf(words, at);
      if (i < 0) { break; }
      el.appendChild(document.createTextNode(text.slice(at, i)));
      var m = document.createElement('mark');
      m.className = 'gi-settings-hit';
      m.textContent = text.slice(i, i + words.length);
      el.appendChild(m);
      at = i + words.length;
    }
    el.appendChild(document.createTextNode(text.slice(at)));
  }

  function announce(rootEl, text) {
    var status = rootEl.querySelector('[data-gi-settings-status]');
    status.textContent = '';
    window.setTimeout(function () { status.textContent = text; }, 50);
  }

  // A row's failed save shows under it until the row next saves (GN-2542); the status line above
  // already tells a screen reader.
  function rowSaved(row, ok) {
    var line = row && row.querySelector('[data-gi-row-failed]');
    if (line) { line.hidden = !!ok; }
  }

  /** Saved, or Could not save, announced and shown on the row, for a save the site made itself (a controlHtml row). @param {Element} el @param {boolean} ok */
  function say(el, ok) {
    var rootEl = el.closest('[data-gi-settings]');
    rowSaved(el.closest('.gi-settings-row'), ok);
    announce(rootEl, rootEl.getAttribute(ok ? 'data-saved' : 'data-failed'));
  }

  /** Shows or clears a controlHtml row's Modified mark and Reset, after the site's own control changed it. @param {Element} el @param {boolean} on */
  function markModified(el, on) {
    el.closest('.gi-settings-row').classList.toggle('gi-settings-is-modified', !!on);
  }

  /** The category open by choice (a # or start): a redrawn page passes it as start. A panel (opened
      with start) with none open gives '', which redraws a panel at its overview; a page gives null.
      @param {Element} el @returns {string | null} */
  function openCategory(el) {
    var rootEl = el.closest('[data-gi-settings]');
    return rootEl.getAttribute('data-gi-open') || (rootEl.hasAttribute('data-gi-start') ? '' : null);
  }

  /** Wires a page drawn by settingsHtml, once. @param {Element} rootEl */
  function wire(rootEl) {
    if (!rootEl || rootEl.getAttribute('data-gi-wired')) { return; }
    rootEl.setAttribute('data-gi-wired', '1');
    var search = /** @type {HTMLInputElement} */ (rootEl.querySelector('[data-gi-settings-search]'));
    var empty = /** @type {HTMLElement} */ (rootEl.querySelector('.gi-settings-empty'));
    var cats = Array.prototype.slice.call(rootEl.querySelectorAll('section.gi-settings-cat'));
    var links = Array.prototype.slice.call(rootEl.querySelectorAll('.gi-settings-nav a'));
    var phone = /** @type {MediaQueryList} */ (window.matchMedia ? window.matchMedia(PHONE) : { matches: false });
    var say = function (text) { announce(rootEl, text); };
    // A list has no sidebar, search or categories to open: its rows, and the # naming one.
    var list = rootEl.hasAttribute('data-gi-list');
    var show = function () {};
    if (!list) {
    // The category the address's # names, if any.
    function named() {
      var id = window.location.hash.slice(1);
      try { id = decodeURIComponent(id); } catch (e) { /* as written */ }
      return cats.filter(function (c) { return c.getAttribute('data-gi-cat') === id; })[0] || null;
    }
    // A page opened with start is a panel over another page: its category and search live in the
    // panel, never in that page's address or history. A page's live in its # and ?q=.
    var panel = rootEl.hasAttribute('data-gi-start');
    var chosen = cats.filter(function (c) { return c.getAttribute('data-gi-cat') === rootEl.getAttribute('data-gi-start'); })[0] || null;
    // A # naming no category (the skip link's #main, a site's own anchor) keeps the open one.
    var last = null;
    function current() {
      if (panel) { return chosen; }
      var c = named();
      if (c) { last = c; return c; }
      return window.location.hash.length > 1 ? last : null;
    }
    show = function () {
      var q = search.value.trim().toLowerCase();
      var picked = current();
      var open = picked || (phone.matches ? null : cats[0]);
      rootEl.classList.toggle('gi-settings-searching', !!q);
      rootEl.classList.toggle('gi-settings-in-cat', !!picked);
      rootEl.setAttribute('data-gi-open', picked ? picked.getAttribute('data-gi-cat') : '');
      var found = 0;
      cats.forEach(function (c) {
        var any = 0;
        Array.prototype.forEach.call(c.querySelectorAll('.gi-settings-row'), function (row) {
          var label = row.querySelector('.gi-settings-label');
          var desc = row.querySelector('.gi-settings-desc');
          var hay = [label && (label.getAttribute('data-text') || label.textContent), desc && (desc.getAttribute('data-text') || desc.textContent),
            row.getAttribute('data-keywords')].join(' ').toLowerCase();
          var hit = !q || hay.indexOf(q) >= 0;
          row.hidden = !hit;
          highlight(label, q);
          highlight(desc, q);
          if (hit) { any++; }
        });
        found += any;
        c.hidden = q ? !any : c !== open;
      });
      empty.hidden = !q || found > 0;
      links.forEach(function (a) {
        if (open && a.getAttribute('data-gi-cat') === open.getAttribute('data-gi-cat') && !q) { a.setAttribute('aria-current', 'true'); } else { a.removeAttribute('aria-current'); }
      });
    };
    function address() {
      if (panel) { return; }
      var u = new URL(window.location.href);
      if (search.value.trim()) { u.searchParams.set('q', search.value.trim()); } else { u.searchParams.delete('q'); }
      window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
    }

    if (!panel) { search.value = new URL(window.location.href).searchParams.get('q') || ''; }
    search.addEventListener('input', function () { address(); show(); });
    // A page redrawn by the site (a new settingsHtml in its place, wired again) keeps its category
    // and search, which live in the address; the old one's window listeners go with it.
    var onHash = function () {
      if (!rootEl.isConnected) { window.removeEventListener('hashchange', onHash); return; }
      if (window.location.hash.length > 1 && !named()) { return; }
      show();
      var c = current();
      if (c) { /** @type {HTMLElement} */ (c.querySelector('h2')).focus(); } else if (!search.contains(document.activeElement)) { search.focus(); }
    };
    var onPhone = function () {
      if (!rootEl.isConnected) { phone.removeEventListener('change', onPhone); return; }
      show();
    };
    if (panel) {
      links.forEach(function (a) {
        a.addEventListener('click', function (e) {
          e.preventDefault();
          chosen = cats.filter(function (c) { return c.getAttribute('data-gi-cat') === a.getAttribute('data-gi-cat'); })[0] || null;
          show();
          if (chosen) { chosen.querySelector('h2').focus(); }
        });
      });
    } else {
      window.addEventListener('hashchange', onHash);
    }
    if (phone.addEventListener) { phone.addEventListener('change', onPhone); }
    rootEl.querySelector('[data-gi-settings-back]').addEventListener('click', function (e) {
      e.preventDefault();
      chosen = null;
      last = null;
      if (!panel && named()) { window.history.pushState(window.history.state, '', window.location.pathname + window.location.search); }
      show();
      search.focus();
    });
    }

    function change(row, reset) {
      var before = row.getAttribute('data-saved-value');
      var beforeMode = row.getAttribute('data-saved-mode');
      var wasModified = row.classList.contains('gi-settings-is-modified');
      var back = function () {
        put(row, before);
        var m = row.querySelector('.gi-settings-mode');
        if (m && beforeMode != null) { m.value = beforeMode; }
        mark(row, wasModified);
      };
      // An empty number, or one outside its min, max or step, is not sent: the saved one comes back.
      var num = row.querySelector('.gi-settings-control input[type=number]');
      if (num && (num.value === '' || !num.validity.valid)) {
        back();
        rowSaved(row, false);
        say(rootEl.getAttribute('data-failed'));
        return;
      }
      var value = read(row);
      var answered = false;
      mark(row, !reset);
      var detail = {
        id: row.getAttribute('data-gi-row'), value: value, reset: !!reset,
        done: function (ok, update) {
          if (answered) { return; }
          answered = true;
          if (ok) {
            apply(row, update);
            row.setAttribute('data-saved-value', str(read(row)));
            if (modeOf(row) !== undefined) { row.setAttribute('data-saved-mode', modeOf(row)); }
            mark(row, update && typeof update.modified === 'boolean' ? update.modified : !reset);
          } else { back(); }
          rowSaved(row, ok);
          say(rootEl.getAttribute(ok ? 'data-saved' : 'data-failed'));
        }
      };
      if (modeOf(row) !== undefined) { detail.mode = modeOf(row); }
      rootEl.dispatchEvent(new CustomEvent('gi-settings-change', { bubbles: true, detail: detail }));
    }
    function act(row) {
      rootEl.dispatchEvent(new CustomEvent('gi-settings-change', { bubbles: true, detail: {
        id: row.getAttribute('data-gi-row'), action: true,
        done: function (ok) { rowSaved(row, ok); say(rootEl.getAttribute(ok ? 'data-saved' : 'data-failed')); }
      } }));
    }
    // The site puts its own control back to its default, then calls done; the mark clears on done(true).
    function resetOwn(row) {
      var answered = false;
      rootEl.dispatchEvent(new CustomEvent('gi-settings-change', { bubbles: true, detail: {
        id: row.getAttribute('data-gi-row'), reset: true,
        done: function (ok) {
          if (answered) { return; }
          answered = true;
          if (ok) { markModified(row, false); }
          rowSaved(row, ok);
          say(rootEl.getAttribute(ok ? 'data-saved' : 'data-failed'));
        }
      } }));
    }
    Array.prototype.forEach.call(rootEl.querySelectorAll('.gi-settings-row'), function (row) {
      var kind = row.getAttribute('data-kind');
      if (kind === 'own') {
        var resetOwnButton = row.querySelector('.gi-settings-reset');
        if (resetOwnButton) {
          resetOwnButton.addEventListener('click', function () {
            var first = row.querySelector('.gi-settings-control').querySelector('input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])');
            resetOwn(row);
            if (first) { first.focus(); }
          });
        }
        return;
      }
      if (kind === 'action') {
        var button = row.querySelector('button.gi-settings-action');
        if (button) { button.addEventListener('click', function () { act(row); }); }
        return;
      }
      row.setAttribute('data-saved-value', str(read(row)));
      if (modeOf(row) !== undefined) { row.setAttribute('data-saved-mode', modeOf(row)); }
      row.querySelector('.gi-settings-control').addEventListener('change', function () { change(row, false); });
      row.querySelector('.gi-settings-control').addEventListener('input', function () { shows(row); });
      var reset = row.querySelector('.gi-settings-reset');
      if (reset) {
        reset.addEventListener('click', function () {
          put(row, fromDefault(row));
          change(row, true);
          // Reset hides itself; the focus goes to what it changed.
          row.querySelector(VALUE).focus();
        });
      }
    });
    show();
    if (list) { target(rootEl); }
  }

  // A list's # naming a row or a category: scrolled to, and its control or heading focused.
  function target(rootEl) {
    var id = window.location.hash.slice(1);
    try { id = decodeURIComponent(id); } catch (e) { /* as written */ }
    if (!id) { return; }
    var el = Array.prototype.filter.call(rootEl.querySelectorAll('[data-gi-row], section.gi-settings-cat'), function (x) {
      return x.getAttribute('data-gi-row') === id || x.getAttribute('data-gi-cat') === id;
    })[0];
    if (!el) { return; }
    el.classList.add('gi-settings-is-target');
    var focus = el.matches('section') ? el.querySelector('h2') : el.querySelector(VALUE + ', .gi-settings-action');
    if (el.scrollIntoView) { el.scrollIntoView({ block: 'center' }); }
    if (focus) { focus.focus({ preventScroll: true }); }
  }

  // ---------------- GateIron's preferences API, as rows ----------------

  var PREF_WORDS = {
    sourceDefault: 'Default',
    sourceHere: 'This site only',
    sourceAllSites: 'Same as all sites',
    sourceOrgDefault: 'From {org}’s default',
    sourceInherited: 'From {org}',
    sourceLocked: 'Set by {org} and locked',
    someOrg: 'your organization',
    modeDefault: 'Default for people',
    modeEnforced: 'Locked for people',
    otherLabel: 'Other'
  };
  function fill(text, org, some) { return String(text).replace('{org}', org && org.name ? org.name : some); }
  function choiceLabel(c) { return String(c).charAt(0).toUpperCase() + String(c).slice(1); }

  /**
   * One key of GET api/prefs/values (or, with org, api/prefs/org/:id/values) as a settings row. here:
   * the per-site view of a ui key, where only a value for this site is the person's own. words and
   * choiceLabels ({ key: { choice: label } }) are options.
   * @param {PrefKey} k @param {PrefRowOptions} [opts] @returns {SettingsRow}
   */
  function prefRow(k, opts) {
    var o = opts || /** @type {PrefRowOptions} */ ({});
    var w = {};
    Object.keys(PREF_WORDS).forEach(function (n) { w[n] = o.words && o.words[n] != null ? o.words[n] : PREF_WORDS[n]; });
    var labels = (o.choiceLabels && o.choiceLabels[k.key]) || {};
    /** @type {SettingsRow} */
    var row = { id: k.key, label: k.label || k.key, description: k.help || '', keywords: k.search || [], value: k.value, default: k.default };
    if (k.type === 'bool') { row.type = 'switch'; } else if (k.type === 'choice') {
      row.type = (k.choices || []).length <= 4 ? 'radio' : 'select';
      row.options = (k.choices || []).map(function (c) { return { value: c, label: labels[c] || choiceLabel(c) }; });
    } else if (k.type === 'int') {
      // The manifest's control: 'slider' draws a slider, which needs both ends.
      row.type = k.control === 'slider' && k.min != null && k.max != null ? 'range' : 'number'; row.min = k.min; row.max = k.max; row.step = 1;
    } else {
      row.type = 'text'; row.maxLength = k.maxLength; row.multiline = !!k.multiline;
    }
    if (o.org) {
      row.modified = k.source === 'set-here';
      row.source = k.source === 'inherited' ? fill(w.sourceInherited, k.from, w.someOrg) : k.source === 'default' ? w.sourceDefault : '';
      if (k.scope === 'person+org') {
        row.modes = [{ value: 'default', label: w.modeDefault }].concat(k.enforceable ? [{ value: 'enforced', label: w.modeEnforced }] : []);
        row.mode = k.mode === 'enforced' ? 'enforced' : 'default';
      }
      return row;
    }
    if (k.source === 'enforced') { row.locked = fill(w.sourceLocked, k.lockedBy, w.someOrg); row.source = ''; return row; }
    row.modified = o.here ? k.source === 'yours-here' : k.source === 'yours' || k.source === 'yours-here';
    row.source = k.source === 'default' ? w.sourceDefault
      : k.source === 'yours-here' ? (o.here ? '' : w.sourceHere)
        : k.source === 'yours' && o.here ? w.sourceAllSites
          : k.source === 'org-default' ? fill(w.sourceOrgDefault, k.from || k.lockedBy, w.someOrg) : '';
    return row;
  }

  /** What done(true, update) needs from a key of a save's answer.
   * @param {PrefKey} k @param {PrefRowOptions} [opts] @returns {{ value: any, source: string, modified: boolean, mode: string | undefined }} */
  function prefUpdate(k, opts) {
    var r = prefRow(k, opts);
    return { value: r.value, source: r.source || '', modified: !!r.modified, mode: r.mode };
  }

  /** A whole answer of the preferences API as categories: its sections in order, each with its keys in order.
   * @param {{ sections?: { id: string, label: string, order?: number }[], keys?: PrefKey[] } | null | undefined} answer
   * @param {PrefRowOptions} [opts] @returns {SettingsCategory[]} */
  function fromPrefs(answer, opts) {
    var a = answer || {};
    var sections = (a.sections || []).slice().sort(function (x, y) { return (x.order || 0) - (y.order || 0); });
    var keys = (a.keys || []).slice().sort(function (x, y) { return (x.order || 0) - (y.order || 0); });
    var known = {};
    sections.forEach(function (s) { known[s.id] = true; });
    var cats = sections.map(function (s) {
      return { id: s.id, label: s.label, rows: keys.filter(function (k) { return k.section === s.id; }).map(function (k) { return prefRow(k, opts); }) };
    });
    var rest = keys.filter(function (k) { return !known[k.section]; });
    if (rest.length) {
      var label = opts && opts.words && opts.words.otherLabel != null ? opts.words.otherLabel : PREF_WORDS.otherLabel;
      cats.push({ id: 'other', label: label, rows: rest.map(function (k) { return prefRow(k, opts); }) });
    }
    return cats.filter(function (c) { return c.rows.length; });
  }

  return { settingsHtml: settingsHtml, wire: wire, say: say, markModified: markModified, openCategory: openCategory, esc: esc,
    fromPrefs: fromPrefs, prefRow: prefRow, prefUpdate: prefUpdate, PREF_WORDS: PREF_WORDS };
})());
