# One account per tab

A browser holds several accounts and each tab acts as its own (GateIron.com
docs/shared/SIGN-IN-FOR-PRODUCTS.md, "Several accounts on one browser"). The site mints
an opaque key per browser and account and keeps the list in two readable cookies
(the keys signed in here; the keys signed out here). Where the accounts are kept,
how many (GateIron's are 5), and what a sign-in or sign-out writes stay the
site's. `gateiron-shared/tabs` is the server half, `assets/tabs.js`
the browser half.

A tab's account is the start of its address: `/u/<key>/shop/cart`. The server
takes the prefix off before any route sees it and gives every page
`<base href="/u/<key>/">` (`"/"` with none), so every relative address the page
uses (link, form, `fetch`, XHR, `location.href = 'next'`, `pushState`) carries the
account with nothing wrapped. A page is under its prefix while the browser holds
more than one account, or its account is not the default; otherwise under none.

The default is the account a tab naming none is: the one signed in or chosen
last. When it signs out, in any tab or any site, there is none until another
signs in or is chosen, and a tab naming none is signed out. No tab falls to
another account: a tab acting as an account that signs out stays signed out,
with its Sign In offering the accounts still here.

## The server

```js
const tabs = require('gateiron-shared/tabs');
app.use(tabs.pathTab({ bare: ['/oauth/'] }));         // first, before any route
// ...after the session:
app.use((req, res, next) => {
  const keys = keysHere(req);
  const def = defaultHere(req);                       // signed in or chosen last; null once it signs out
  req.tab = tabs.readTab(req, { keys, gone: goneHere(req), default: def });
  tabs.keepPath(res, () => req.tab.keep);             // every redirect stays under the tab's key
  const want = tabs.pathFor(req.tab, keys, def);
  if (req.method === 'GET' && want !== req.tabPath && !req.tab.background && req.accepts('html')) {
    tabs.keepPath(res, want);
    return res.redirect(302, req.originalUrl);        // the page under the right prefix, or none
  }
  next();
});
```

- `pathTab({ bare })` strips `/u/<key>` from `req.url` and `req.originalUrl`
  (the key is `req.tabPath`), puts the tab's key on every same-origin redirect,
  and starts every HTML page's `<head>` with its `<base href>`. `bare`: addresses
  no tab names (prefixes or RegExps), served and redirected without one: a
  provider's endpoints, a mail link's token page, a calendar feed, webhooks.
  `bare` is tested against the path with its query. gateiron-signin's
  `POST /auth/presence` is the tab's, never bare: a bare `'/auth/'` strips the
  prefix off it, and it pings as the default account. Use
  `/^\/auth\/(?!presence(?:[?#]|$))/`, or list `/auth/callback` and
  `/auth/backchannel-logout` one by one.
  A response written outside Express's `res.send` (oidc-provider's own pages,
  `res.sendFile`) gets no `<base>`: keep its addresses absolute.
- `readTab(req, { keys, gone, default })` answers `{ asked, source, key,
  signedOut, keep, background }`. `default` is required: the site's default, or
  `null` for none. `key` is the account to serve. A request
  naming none is the default's (with none, signed out), and so is a shared or typed link naming a key
  this browser never held (`pathFor` then moves it to the address with none). On
  the path, a page with no prefix is the default's whatever page it came from (a
  redirect keeps an older page's Referer); a picture or frame with none takes its
  page's key from the Referer. Anything else naming a key not signed in here is signed
  out. A `background` request (fetch, XHR, EventSource, beacon) signed out is
  answered 401, never a redirect to sign in and never the default.
- `withPath(to, key)` is `to` under `key` (or under none); `stripPath(url)` the
  reverse. `pathFor(tab, keys, default)` is the prefix a page belongs under.
- While sites move, `readTab` also reads `au` and the site's `header` (pass it)
  and the Referer's `au`; an old address naming `au` is moved under the prefix by
  `pathFor`'s redirect.

The site's rules:

- Write every page, form and API address relative: `shop/cart`, `api/me`,
  `auth/logout`, the front page `./`. `location.assign` and `replace` resolve against
  the base too, so a fallback is `./` (`x ?? './'`), the front page under the
  tab's prefix. Static files keep their slash (`/css/site.css`,
  `/brand/brand.css`): under each account's prefix they would be fetched and
  cached again. The lint below enforces it; `rel('/x')` from
  `gateiron-shared/eslint` converts one.
- Redirects stay root-relative (`res.redirect('/signin')`): `pathTab` puts the
  tab's key on them.
- An address the server sends to a page (JSON `url`, `next`) is root-relative;
  the page uses it through `GateIronTab.address(url)`, which puts it under the
  tab's key. So does one a script reads from a `data-` attribute and fetches,
  unless the attribute is written relative.
- A page script resolving an address does it against `document.baseURI`, not
  `location.href`. One comparing addresses strips the key first:
  `GateIronTab.unmarked(location.pathname)`.
- The CSP allows the tag: `base-uri 'self'` (`'none'` blocks it).
- A site whose first path segment can be chosen by its users (an organization
  slug) reserves `u`.
- After a sign-in, redirect under the new account's key (`keepPath(res, key)`),
  so the tab that signed in becomes it; with one account here, under none. A popup
  sign-in's last page sends the new key to its opener, which calls `adopt(key)`.
  A sign-in or a choice makes the account the default. A sign-out of the default
  (this site's own, or a back-channel notice) leaves none.
- After a sign-out, redirect under the key that signed out, so the tab stays
  signed out as it.
- The gone list holds what the server ended: the site's own sign-outs, and the
  keys its back-channel logout removed, kept server-side and written into the
  cookie on the browser's next answer. A key the browser names that the server
  never held is signed out, not added. `addGone(list, ...keys)` keeps the last 12.
- Send a Referrer-Policy that gives same-origin requests the full URL:
  `same-origin` or `strict-origin-when-cross-origin`, never `no-referrer`
  (helmet's default).
- Cookie helpers: `readList(req, name)` reads `name` or `__Host-name`;
  `cookieName(name, secure)` is the one to write.

## The browser

```html
<meta name="gateiron-tab" content="<the key this page was drawn as, or empty>">
<script src="/brand/tabs.js?v=0.22.5" data-gateiron-tabs data-mode="path"
  data-keys-cookie="nhKeys" data-channel="nothangman-tabs"></script>
```

Or `GateIronTabs.start({ mode: 'path', keysCookie, channel, meta, keyPattern,
signOutSelector, onSignedOut })` from the site's first script. It touches no
request. It tells the site's other tabs when an account signs out (a form
matching `signOutSelector`, `form[action*="logout"]`, or `leaving()` before a
sign-out made by `fetch`): that account's tabs get a `gateiron:leaving` event on
`document` to save drafts, then `onSignedOut(key)` (the default reloads). It
moves a tab under its prefix (address and `<base>`) once another account signs
in here; sessionStorage keeps the account the tab last had at each address,
prefix or not, so Back or Reload to one from before the move goes under that
prefix too. All of this needs the tab's key: a page drawn without the meta's key
(one served ahead of the session) calls `adopt(key)` once it learns it, or the
tab stays the default's, and signed out while there is none. A site needs no copy of its own. `history.state` is the site's alone. And a
link or history entry meaning this page (`""`, `?page=2`, `#main`), which the
base would send to the front page, stays on the page.

`window.GateIronTab`: `key()`; `adopt(key)`; `forget()`; `address(url)`, an
address under this tab's key; `as(url, key)`, under another account's;
`unmarked(url)`, under none; `leaving()`. Each takes any address of this site,
relative or not, resolved against the page's base.

## The lint

```js
// eslint.config.js
const gateiron = require('gateiron-shared/eslint');   // or: import gateiron from 'gateiron-shared/eslint'
{ files: ['src/**/*.js'], plugins: { gateiron },
  rules: { 'gateiron/relative-urls': ['error', { allow: ['/oauth/'] }] } },
{ files: ['public/**/*.js'], plugins: { gateiron },
  rules: { 'gateiron/relative-urls': ['error', { allow: ['/oauth/'], calls: ['post'] }] } },
```

It reports a root-relative address where a browser goes or sends: `fetch`,
XMLHttpRequest `open`, `EventSource`, `sendBeacon`, `window.open`,
`pushState`/`replaceState`, `location` and its `assign`/`replace`, an assignment
to `.href` or `.action`, a property named `href`, `action`, `home` or `meUrl`, and an
`href`, `action` or `formaction` attribute in any string (HTML built in code),
following both branches of `?:`, `||` and `??`. It cannot see an address that
starts with an expression (`` `${at}/files` ``).
A file of a static type (`.css`, `.js`, an image, a font, a sound) in any
folder keeps its slash without an entry. `allow`: more static folders and bare
addresses (`'/*.json'` is any `.json` file at the root). `calls`: the page scripts' own helpers whose first argument is an
address; not in server code, where `router.post('/x')` is a route. For HTML
files, `rootRelative(html, allow)` returns `[{ attr, url, line }]` for a test;
it skips the page's own `<base href="/">`. Run it over the HTML the site renders
too (each page a test signs in to), which finds what the lint cannot. `rel`,
`rootRelative` and `STATIC` also import by name.

## Tabs from before the path

The browser's `mode: 'param'` left in 0.30.0. `readTab` still reads `au` and a
site's header, from tabs and addresses made before a site moved, and `pathFor`
moves such a page under its prefix.
