// A NAME'S POSSESSIVE, as GateIron writes it: ’s, an apostrophe alone after a final s, and nothing more after one
// already possessive ("St. Mary’s"). One file for both sides: require('gateiron-shared/possessive').possessive on
// the server; in a page, serve this file and call GateIronPossessive.possessive.
(function (/** @type {any} */ root, api) {
  if (typeof module === 'object' && module.exports) { module.exports.possessive = api.possessive; } else { root.GateIronPossessive = api; }
})(typeof self !== 'undefined' ? self : this, (function () {
  'use strict';
  /** @param {string} name @returns {string} */
  function possessive(name) {
    var n = String(name || '');
    if (/['’]s$/i.test(n)) { return n; }
    return n + (/s$/i.test(n) ? '’' : '’s');
  }
  return { possessive: possessive };
})());
