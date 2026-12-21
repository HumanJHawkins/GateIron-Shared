// ONE ACCOUNT PER TAB, the browser half (GateIron.com docs/shared/SIGN-IN-FOR-PRODUCTS.md, "Several accounts on one browser";
// the server half is gateiron-shared/tabs).
//
// The tab's account is in its address, /u/<key>/, and the page's <base href> (the server's pathTab) makes every
// relative address it uses carry it, so nothing here touches a request. This half tells the other tabs of a sign-out,
// moves a tab under its prefix once the browser holds another account (and back under it on Back or Reload to an entry
// from before the move), and keeps links and history entries that mean this page ("", "?page=2", "#main"), which the
// base would send to the site's front page, on it.
//
// A classic script, the first on the page. Started by its own tag's data-gateiron-tabs attributes, or by
// GateIronTabs.start(options) from the site's first script.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  root.GateIronTabs = api;
  const tag = root.document && root.document.currentScript;
  if (tag && tag.hasAttribute('data-gateiron-tabs')) { api.start(api.fromAttributes(tag)); }
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';

  const DEFAULTS = {
    storageKey: 'gateiron.tab', meta: 'gateiron-tab', keyPattern: /^[A-Za-z0-9_-]{6,16}$/,
    signOutSelector: 'form[action*="logout"]', onSignedOut: null,
  };
  const REQUIRED = ['keysCookie', 'channel'];

  /** The options a script tag's data- attributes give: data-keys-cookie, data-channel, data-meta... */
  function fromAttributes(tag) {
    const d = tag.dataset;
    return {
      mode: d.mode, keysCookie: d.keysCookie, channel: d.channel, storageKey: d.storageKey, meta: d.meta,
      signOutSelector: d.signOutSelector, keyPattern: d.keyPattern ? new RegExp(d.keyPattern) : undefined,
    };
  }

  function start(options, win) {
    const w = win || window;
    const o = Object.assign({}, DEFAULTS);
    for (const [k, v] of Object.entries(options || {})) { if (v !== undefined && v !== '') { o[k] = v; } }
    if (o.mode && o.mode !== 'path') { throw new Error(`gateiron-shared tabs: mode '${o.mode}' left in 0.30.0; the path is the only one`); }
    for (const k of REQUIRED) { if (!o[k]) { throw new Error(`gateiron-shared tabs: ${k} is required`); } }
    if (w.GateIronTab) { return w.GateIronTab; }
    return startPath(o, w);
  }

  function startPath(o, w) {
    const d = w.document;
    const loc = w.location;
    const PREFIX = /^\/u\/([A-Za-z0-9_-]{6,16})(?=[/?#]|$)/;
    const valid = (k) => (typeof k === 'string' && o.keyPattern.test(k) ? k : null);
    const raw = () => {
      for (const c of String(d.cookie || '').split('; ')) {
        const i = c.indexOf('=');
        const n = c.slice(0, i);
        if (n === o.keysCookie || n === `__Host-${o.keysCookie}`) { try { return decodeURIComponent(c.slice(i + 1)).split('.'); } catch { return []; } }
      }
      return [];
    };
    // The keys signed in here.
    const keys = () => raw().filter((k) => o.keyPattern.test(k));
    const inPath = (p) => { const m = PREFIX.exec(p); return m ? m[1] : null; };
    const metaTag = d.querySelector(`meta[name="${o.meta}"]`);
    // The account the page was drawn as, else the one its address names (a page drawn signed out).
    let key = valid(metaTag ? metaTag.content : null) || inPath(loc.pathname);
    let listed = Boolean(key) && keys().includes(key);

    const bare = (p) => { const m = PREFIX.exec(p); return m ? (p.slice(m[0].length) || '/') : p; };
    const under = (url, k) => {
      let u;
      try { u = new URL(String(url), d.baseURI); } catch { return url; }
      if (u.origin !== loc.origin) { return u.href; }
      const rest = bare(u.pathname);
      return (k ? `/u/${k}${rest.startsWith('/') ? rest : `/${rest}`}` : rest) + u.search + u.hash;
    };
    const baseTag = () => d.querySelector('base[href]') || d.head.appendChild(Object.assign(d.createElement('base'), { href: '/' }));
    // The address and the base name this tab's account while another account is signed in here, or while it is
    // signed out; a page drawn signed out keeps the key it names, until the tab's account is signed in here under
    // another key (GN-1933). With one account here, the server's pathFor puts its page under none once it is the default.
    const settle = () => {
      const named = inPath(loc.pathname);
      const k = keys();
      const mine = key && k.includes(key) && named !== key ? null : named;
      const want = key && (k.length > 1 || !k.includes(key)) ? key : mine;
      if (want === named) { return; }
      w.history.replaceState(w.history.state, '', under(loc.href, want));
      baseTag().setAttribute('href', want ? `/u/${want}/` : '/');
    };
    // A link of "", "?..." or "#..." means this page, not the base: it goes there.
    const onPage = (h) => h === '' || h.startsWith('?') || h.startsWith('#');
    const here = (a) => {
      const h = a.getAttribute('href');
      if (h != null && onPage(h)) { a.setAttribute('href', loc.pathname + (h.startsWith('?') ? h : loc.search + h)); }
    };
    // The account this tab last had at each address, prefix or not, so Back or Reload to one from before the tab moved
    // under its prefix opens as that account, signed in or out, not as the default. In sessionStorage, not history
    // state, which would take a replaceState as each page loads: in Firefox that broke a select's keyboard use.
    const PATHS = `${o.storageKey}.paths`;
    const seen = () => { try { return JSON.parse(w.sessionStorage.getItem(PATHS)) || {}; } catch { return {}; } };
    const remember = () => {
      const all = seen();
      const at = bare(loc.pathname) + loc.search;
      delete all[at];
      if (key) { all[at] = key; }
      const last = Object.entries(all).slice(-100);
      try { w.sessionStorage.setItem(PATHS, JSON.stringify(Object.fromEntries(last))); } catch { /* blocked */ }
    };
    for (const name of ['pushState', 'replaceState']) {
      const was = w.history[name].bind(w.history);
      w.history[name] = (state, title, url) => {
        was(state, title, typeof url === 'string' && onPage(url) ? loc.pathname + (url.startsWith('?') ? url : loc.search + url) : url);
        remember();
      };
    }
    for (const type of ['pointerdown', 'click', 'auxclick', 'contextmenu', 'focusin', 'dragstart']) {
      w.addEventListener(type, (e) => {
        const a = e.target && e.target.closest && e.target.closest('a[href], area[href]');
        if (a) { here(a); }
      }, true);
    }

    const channel = w.BroadcastChannel ? new w.BroadcastChannel(o.channel) : null;
    const leaving = () => { if (key && channel) { channel.postMessage({ type: 'leaving', key }); } };
    w.addEventListener('submit', (e) => { if (e.target.matches && e.target.matches(o.signOutSelector)) { leaving(); } }, true);
    let ended = false;
    const recheck = () => {
      settle();
      if (key && listed && !ended && !keys().includes(key)) {
        ended = true;
        if (o.onSignedOut) { o.onSignedOut(key); } else { loc.reload(); }
      }
    };
    if (channel) {
      channel.addEventListener('message', (e) => {
        const m = e.data || {};
        if (m.type === 'leaving' && m.key === key) { d.dispatchEvent(new w.CustomEvent('gateiron:leaving', { detail: { key } })); }
        if (m.type === 'keys') { recheck(); }
      });
      channel.postMessage({ type: 'keys' });
    }
    d.addEventListener('visibilitychange', () => { if (d.visibilityState === 'visible') { recheck(); } });
    w.addEventListener('pageshow', (e) => { if (e.persisted) { recheck(); } });

    const api = {
      /** This tab's account key, or null. */
      key: () => key,
      /** The account the server says this tab is, when that arrives after load (a popup sign-in's key). */
      adopt(k) {
        const v = valid(k);
        if (!v || v === key) { return; }
        key = v; ended = false; listed = keys().includes(v);
        settle();
        remember();
        if (channel) { channel.postMessage({ type: 'keys' }); }
      },
      /** The tab names no account: it is the default's, or signed out when there is none. */
      forget() {
        key = null; listed = false;
        w.history.replaceState(w.history.state, '', under(loc.href, null));
        baseTag().setAttribute('href', '/');
      },
      /** A URL of this site as this tab goes to it. */
      address: (url) => under(url, inPath(loc.pathname)),
      /** The same URL as the account `k`. */
      as: (url, k) => under(url, k),
      /** A URL without this tab's key. */
      unmarked: (url) => under(url, null),
      /** Before a sign-out made by fetch: the tabs of this account fire gateiron:leaving (to keep drafts). */
      leaving,
    };
    w.GateIronTab = api;
    const how = w.performance && w.performance.getEntriesByType ? (w.performance.getEntriesByType('navigation')[0] || {}).type : null;
    const before = valid(seen()[loc.pathname + loc.search]);
    if ((how === 'reload' || how === 'back_forward') && before && before !== key && !inPath(loc.pathname)) {
      loc.replace(under(loc.href, before));
      return api;
    }
    settle();
    remember();
    return api;
  }

  return { start, fromAttributes };
});
