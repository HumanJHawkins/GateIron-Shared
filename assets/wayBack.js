// THE WAY BACK FROM GATEIRON: a site's link to a GateIron.com page carries ?from=<the site's ns>&back=<the page's
// own address>, and GateIron shows Back to <the site>, returning to that page. withBack(href, from, back) adds the
// two; in a page, served and loaded with defer, it adds them to every link marked data-gi-from="<ns>" as the link is
// used, so back is the address the person left, its query and # included. settings.js and prefsNav.js mark the links
// they draw when given `from`. For a page a script opens: location.href = GateIronWayBack.withBack(href, '<ns>').
(function (/** @type {any} */ root, api) {
  // Named, not assigned whole, so an ES module's import { withBack } finds it.
  if (typeof module === 'object' && module.exports) { module.exports.withBack = api.withBack; return; }
  if (root.GateIronWayBack) { return; }
  root.GateIronWayBack = api;
  // The context menu too: Open in New Tab takes the address as it stands then.
  ['click', 'auxclick', 'contextmenu'].forEach(function (type) {
    document.addEventListener(type, function (e) {
      var t = /** @type {Element} */ (e.target);
      var a = /** @type {HTMLAnchorElement | null} */ (t && t.closest ? t.closest('a[href][data-gi-from]') : null);
      if (a) { a.href = api.withBack(a.href, a.getAttribute('data-gi-from')); }
    }, true);
  });
})(typeof self !== 'undefined' ? self : this, (function () {
  'use strict';

  /**
   * href with from and back set, replacing any it has. back is this page's address by default (in a page). An href
   * that is not a whole http(s) address comes back as it was.
   * @param {string} href @param {string} from the site's ns @param {string} [back] @returns {string}
   */
  function withBack(href, from, back) {
    var here = back != null ? back : typeof location !== 'undefined' ? location.href : '';
    var url;
    try { url = new URL(href); } catch (e) { return href; }
    if (!/^https?:$/.test(url.protocol) || !from || !here) { return href; }
    url.searchParams.set('from', from);
    url.searchParams.set('back', here);
    return url.href;
  }

  return { withBack: withBack };
})());
