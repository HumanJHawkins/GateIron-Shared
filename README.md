# GateIron Shared

The presentation layer GateIron's sites share: palette, type, the gate mark,
the top bar, the footer, and the components pages are built from — buttons,
forms, tables, badges, notices, the account menu. With it, the browser contract
every site applies alike: one account per tab, and the lint that keeps a site's
addresses in step with it.

## Install

```json
"gateiron-shared": "https://gateiron.com/packages/gateiron-shared-0.44.0.tgz"
```

GateIron.com serves each version as a file at `https://gateiron.com/packages/gateiron-shared-<version>.tgz`; a
site installs the newest by its address. npm 12 installs an address only with `allow-remote=root` in the site's
`.npmrc` (copied into the image before `npm ci`), which allows the addresses in the site's own package.json alone.
npm 12 also reports esbuild's install script as blocked: leave it so. esbuild is a dependency because
`gateiron-minify` runs at the site's build, and it works without that script.
`node scripts/packages.js status` in GateIron.com names the newest and each site's version.

## Serve the assets

Everything the chrome references lives under `assets/`, including the
stylesheet, whose `@font-face` rules resolve relative to itself. One mount:

```js
const path = require('path');
const ASSETS = path.join(path.dirname(require.resolve('gateiron-shared/package.json')), 'assets');
app.use('/brand', express.static(ASSETS, { maxAge: '365d', immutable: true }));
```

Pass the package version as `assets.version` and cache hard. A new release is a
new address.

## Minify at build

`gateiron-minify` minifies a site's served scripts and stylesheets, and this package's assets, in the
Docker build. The step is optional: every file works unminified.

```dockerfile
COPY webroot ./webroot
RUN npx gateiron-minify webroot node_modules/gateiron-shared/assets
```

`<dir>` alone is minified in place; `<dir>=<copy>` minifies a fresh copy and leaves `<dir>` alone,
for running a site's tests against what production serves. Each `.js`, `.mjs` and `.css` is
minified on its own, never bundled, so imports, an import map and a script's globals keep their
names. Left as they are: anything under a `vendor/` folder, `*.min.js`, `*.min.css`, and each
`--skip <path>` (relative to its `<dir>`), for a served file the server also reads or requires.
esbuild is pinned in this package's dependencies.

## A page with its own layout

`brand.css` styles the whole page: body, headings, links, bare buttons, form fields, tables, and
the page vocabulary (`.card`, `.notice`, `.badge`, `.table-wrap`, `.muted`, `.prose`, `.linkish`,
`.field-pair`, `.row-actions` and the rest of `brand.css`). A page that has its own look (a game board, an editor) loads
`chrome.css` instead. It carries only the tokens, the two faces, the skip link, the bar, the
account menu, `.btn`, the footer and the compact rules. Its classes all start with `gi-` (and
`.btn`), so a site's own `.brand` or `.avatar` never reaches the bar, and the bar's rules never
reach the page.

```html
<link rel="stylesheet" href="/brand/chrome.css?v=0.22.5">
```

## The account menu's script

`page()` includes `menu.js`. A site with its own shell adds it once:

```html
<script src="/brand/menu.js" defer></script>
```

It closes the menu on a click outside it, on Escape (focus returns to the chip) and when Tab leaves
it; ArrowDown and ArrowUp open it from the chip and move through its items, Home and End jump to
the ends. Without it the menu still opens and closes from its chip.

## Filling the account slot after load

A site that learns who is signed in only after the page loads leaves the slot (`topBar` with
neither `account` nor `signIn`) and fills it with `account.js`, which is the same code `topBar`
renders the chip with:

```html
<script src="/brand/account.js" defer></script>
```

```js
const chip = GateIronChrome.fillAccount(document.querySelector('.gi-account-slot'),
  user ? { account: { name, email, role, avatarSrc, accent, menu } }
       : { signIn: { href: 'signin?returnTo=' + here, label: 'Sign in' } });
chip.querySelector('[data-gi-action="sign-out"]')?.addEventListener('click', signOut);
```

`account` and `signIn` take exactly what `topBar` takes. A menu entry `{ label, button: 'sign-out' }`
is a `<button data-gi-action="sign-out">` the site binds itself.

An account under 13 sees nothing that sells. Mark every bar action, footer link or page element that
does with `data-gi-adults` (`siteFooter` links take `adults: true`), and pass `account.under13: true`:
fillAccount sets `<html data-gi-under13>`, and `chrome.css` hides them all. A page the server already
knows is an under-13 account's carries the attribute on its `<html>` from the start, so nothing shows
before the script runs.

Once the page knows who it shows, it watches for a sign-out made in another tab, of this site or of
any GateIron product:

```js
GateIronChrome.watchAccount({ id: user ? user.id : null, meUrl: 'api/me', channel: 'mysite-account' });
```

`meUrl` defaults to `api/me` on a page with a `<base href>` (the path) and `/api/me` on one without; a
site on the path that passes its own passes it relative, or the ask goes out as the default account and
the page reloads each time. A signed-in page asks `meUrl` again when it is shown or focused and each minute while in view, and at
once when another tab of the site loads as someone else; a 401 or a different `id` reloads the page, or,
given `onChange(me)`, calls it instead with the new account or null, for a site whose signed-out tab goes
somewhere of its own (a reload of a page that needs a sign-in would start one).
Call it on every page, signed in or not: a page that loads signed out tells the site's other tabs. A
sign-out made at GateIron.com or in another product reaches the site as GateIron's back-channel
logout, which must end the site's session so the next ask is the 401.
The page's CSP must allow the ask: `connect-src 'self'` (or the origin of `meUrl`). A `default-src
'none'` with no `connect-src` blocks it silently and the watch never fires.

`presenceUrl` keeps GateIron's auto sign-out ("sign me out when no tab on this computer is open as
me") from signing out an account that still has a tab open: the page POSTs to it on load and each
minute, hidden or not, and as it goes, when no other tab of the site shows the same account (they hear
each other on `<channel>-tabs`), it sends a beacon to it with `gone=1`. A product passes its
gateiron-signin presence route (`'auth/presence'` on the path); GateIron.com passes its own while the
account has the setting on. GateIron signs the account out of the browser five minutes after the last
ping from any site, or half a minute after a `gone=1` that no new page follows.

## One account per tab

A browser holds several accounts and each tab acts as its own (GateIron.com
docs/SIGN-IN-FOR-PRODUCTS.md, "Several accounts on one browser"). The site mints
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

### The server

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

### The browser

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

### The lint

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

### Tabs from before the path

The browser's `mode: 'param'` left in 0.30.0. `readTab` still reads `au` and a
site's header, from tabs and addresses made before a site moved, and `pathFor`
moves such a page under its prefix.

## API

Plain data in, HTML strings out.

```js
const { page, skipLink, topBar, siteFooter, initials, assetUrl, esc } = require('gateiron-shared');
```

### `topBar(opts)`

| option | meaning |
|---|---|
| `home` | where the mark and wordmark link |
| `product` | the name in the bar |
| `mark: 'gate'` | GateIron's gate beside it |
| `markHtml` | the site's own mark, an `<img>` or inline `<svg>` |
| `homeLabel` | the home link's name when there is a mark and no `product` (default "Home") |
| `context` | the smaller line beneath it — a district, a class |
| `nav` | `[{ href, label, current?, external?, title? }]`; `title` is the link's tooltip |
| `navLabel` | the nav's name for a screen reader (default "Sections") |
| `account` | `{ name, email, role?, avatarSrc?, accent?, menuLabel?, accounts?, add?, menu }`, or omit. `accounts` are the other accounts this browser has used, `[{ name, email, avatarSrc, key, href \| form \| button, signedIn?, stateLabel?, remove? }]`, drawn under the address with their avatars, the first two shown and More Accounts (`moreLabel?`) for the rest; `signedIn: false` draws one as signed out, its link signing it in again, and `remove` is `{ label?, button }` or `{ label?, form }` for its Remove; `add` is `{ href, label? }` for Add another account. A person with one account gets no `accounts` |
| `signIn` | `{ href, label }` for the signed-out state |
| `actionsHtml` | placed before the account chip, for the site's own buttons; on a narrow screen they take a second line only when they don't fit beside the brand and the account chip (`menu.js` measures; or the page's body has `gi-bar-inline`) |
| `assets` | `{ base, version }` |

The other accounts are one `.gi-account-list` block (0.21.0). A page that redraws them after load
replaces that block whole, inserting it after `.gi-account-meta` when new and removing it when gone;
replacing `.gi-account-switch` rows one by one duplicates or loses them. Redraw when the keys cookie
changes, and on `visibilitychange` while more than one account is held or a list is drawn.

A menu entry is `{ href, label }`; `{ label, form: { action, method, hiddenHtml } }` for anything
that changes state — sign-out is a POST, not a link a prefetcher can follow; or
`{ label, button }` for a button the page's own script binds. An entry the page hides later takes
the `hidden` attribute.

The chip's name for a screen reader is what it shows (name, then role) followed by `menuLabel`
(default "Account menu"). On a narrow screen the name is hidden from sight but still read.

Omitting both `account` and `signIn` emits `<span class="gi-account-slot"></span>` for
`account.js` to fill after load. Pass `accountSlot: false` to leave nothing.

Pass `avatarSrc` with the picture from the person's sign-in whenever there is one
(`~/Projects/CLAUDE.md`, SIGN-IN IDENTITY); initials are for an account without one.

### `siteFooter(opts)`

`brand`, `links`, `linksLabel`, `finePrint`, `variant: 'classroom'`, `assets`. A link is
`{ href, label, external, adults }`; `adults: true` hides it from an account under 13.

`brand: 'gateiron'` is GateIron, LLC's company block with the gate. Another
company passes `{ href, name, locality, mark: 'gate' }` or `{ href, name, locality, markHtml }`.
Omit it for none. The links are a `<nav>` named `linksLabel` (default "Footer").

The classroom variant holds the footer at its smallest, for pages a child may be
reading; the links are yours to pass.

### `page(opts)`

A whole document, for sites without their own shell: `title`, `bodyHtml`, `headHtml` (after the
stylesheet, so the site's own CSS wins), `lang` (default `en`), `density: 'compact'` (the bar at its
minimum), `bodyClass`, `theme` (Theme, below), `reduceMotion`, `densityTouch` and `densityMouse` (Layout and
Density), `skipLabel`, `footer` (`siteFooter`'s options), plus everything `topBar` takes.
It writes the charset and viewport, links `brand.css`, `density.js` and `menu.js`, puts the skip link first and
the body in `<main id="main" tabindex="-1">`.

It asks of the site: serve `assets/` at `assets.base`; a policy allowing `style-src 'self'`,
`font-src 'self'`, `img-src 'self'` and `script-src 'self'`, plus `img-src https://gateiron.com`,
where GateIron serves every account's picture (`/avatar/<id>`).

A site with its own shell writes `skipLink()` first in `<body>`, then `topBar(...)`, and gives its
main content `id="main"`. `skipLink({ label, target })` defaults to "Skip to content" and `main`.

An option renamed in 0.11.0 (`body`, `head`, `actions`, a raw `mark`, a menu form's `hidden`)
throws, naming its replacement.

### `initials(person)`, `assetUrl(assets, name)`, `esc(value)`

For a site rendering part of the bar itself and wanting the same initials,
addresses and escaping.

## Contact form

The section GateIron.com's `/contactForm` wears: backdrop, heading, the four fields, a hidden field
for bots, optional Cloudflare Turnstile, and a status line. The site keeps its route, its rate
limit, its mail transport and the words it answers with.

```js
const { contactForm, readContact, verifyTurnstile } = require('gateiron-shared/contact');

// the page, at serve time
html = contactForm({
  action: '/contact',
  title: 'What can we do for you?',
  placeholder: 'If requesting custom colors or a quote, please give as much detail as possible.',
  backdrop: '/image/valley.jpg',
  turnstileSiteKey: '...',
});

// the route
const got = readContact(req.body);          // { spam } | { problem } | { fields }
if (got.spam) return res.json({ message: 'Sent.' });
if (got.problem) return res.status(400).json({ error: myWords[got.problem] });
if (!await verifyTurnstile(secret, req.body['cf-turnstile-response'], req.ip)) ...
// send got.fields your own way; answer { message } or { error }
```

```html
<link rel="stylesheet" href="/brand/contact.css">
<script src="/brand/contact.js" defer></script>
```

The options are listed above `contactForm` in `contact.js`; the look is reskinned through the
custom properties listed at the top of `assets/contact.css`. `backdrop` is set as an inline style;
a site whose policy forbids inline styles sets `--gi-contact-backdrop` in its own CSS instead.

## Theme

System, Light or Dark, chosen on each site and kept by it. Light unless the site asks.
`assets/theme.js` goes in `<head>` without `defer`, so the first paint is in the chosen theme:

```html
<html lang="en" data-gi-theme="dark">
<script src="/brand/theme.js?v=0.23.2"></script>
```

- `data-gi-theme` (`system`, `light` or `dark`) is the site's stored choice, written by the server. Without
  it, the choice this browser last made on the site (Light until one is made).
- Dark, or System on a computer set to dark, puts `.gi-dark` on `<html>`; System follows the computer as
  it changes. `chrome.css`'s dark tokens are on `:root.gi-dark` and on a stored `dark` (so it shows
  without the script), and the bar's gate turns light with it.
- When the person changes it, the site saves the choice where it keeps its settings and calls
  `GateIronTheme.set('dark')`; `GateIronTheme.get()` reads it.
- `page({ theme: true })` loads the script; `page({ theme: 'dark' })` also writes the stored choice.
- `page({ reduceMotion })` writes the person's motion setting: `reduce` is `data-reduce-motion="on"`
  (motion reduced whatever the device asks), `full` is `"off"` (kept whatever it asks), `system` nothing.

## Settings page

Every GateIron site's preferences look and work alike: a sidebar of categories with a search box, one
category beside it, and below 48rem the categories as a list that opens one at a time with a back link.
`assets/settings.js` draws it and runs it; it holds no settings and saves nothing.

```js
const { settingsHtml } = require('gateiron-shared/settings');   // in a page: GateIronSettings.settingsHtml
settingsHtml({
  accountHref: 'https://GateIron.com/profile?as=' + encodeURIComponent(sub),
  categories: [{ id: 'words', label: 'Words', rows: [
    { id: 'level', label: 'Reading level', description: 'Grade of the words served', type: 'select',
      value: 6, default: 8, options: [{ value: 6, label: 'Grade 6' }, { value: 8, label: 'Grade 8' }],
      keywords: ['difficulty'] },
    { id: 'filter', label: 'Filter', type: 'radio', value: 'strict', default: 'strict', options: [...],
      locked: 'Set by your class: Word Processing' }] }],
});
```

Serve `settings.js` and `settings.css`, load the script with `defer`; it wires every `[data-gi-settings]`
on load, and `GateIronSettings.wire(el)` wires one added later.

- A row's `type` is `switch` (a boolean that takes effect at once), `radio`, `select`, `number`
  (`min`, `max`, `step`; an empty or out-of-range number is not sent, and the saved one comes back) or
  `range` (a slider with its value beside it, `min`, `max`, `step`, sent when it is let go). Radio
  and select values come back as numbers when every option's value is one. A row's description and
  lock reason describe its control to a screen reader.
- An `action` row is a solid button, `actionLabel` (required), that does something rather than holding a value; it
  fires `gi-settings-change` with `detail: { id, action: true, done }`. With `href` it is a link instead
  and fires nothing.
- `controlHtml` puts the site's own control in the row instead, and
  `GateIronSettings.say(el, ok)` announces Saved or Could not save for a save the site made from it
  (`el` is the control or anything else inside the page). Such a row gets Modified and a Reset only
  with `resettable: true`: `modified: true` draws it marked, `GateIronSettings.markModified(el, on)`
  sets the mark after the site's control changes, and Reset fires `gi-settings-change` with
  `detail: { id, reset: true, done }`. The site puts its control back to its default and calls
  `done(true)`, which clears the mark, or `done(false)`.
- A row whose value differs from its `default` shows Modified and a Reset. A `locked` row shows its
  control disabled with the reason on the row, never hidden, and no Reset.
- A change fires `gi-settings-change` on the page's root, `detail: { id, value, reset, done }`. The site
  saves it and calls `done(true)` or `done(false)`: Saved or Could not save is announced, and a failed
  save puts the control back.
- Search filters rows in every category as it is typed, by label, description and `keywords`, marking
  each match. The query is in the address (`?q=`) and the open category is its hash (`#words`).
- `start: 'words'` makes the page a panel over another page (a game) and opens that category. A
  panel's category links, Back and search stay in the panel: they never change the address or add a
  history entry, and the page's own `#` and `?q=` are not read.
- To show different rows after a save (a mode that adds settings), the site draws the page again with
  `settingsHtml`, puts it in place of the old one and wires it; the category and search carry over.
  A page opened with `start` passes `start: GateIronSettings.openCategory(old)` (`''` once Back has
  left the category, which keeps it a panel at its overview) and
  `query: old.querySelector('[data-gi-settings-search]').value` to the new one.
- `accountHref` adds "Manage your GateIron account": GateIron.com's profile, as the tab's account
  (`?as=<sub>`), for everything about the account itself. A site's page holds only its own settings.
- The words are options, with these defaults: `title` Preferences, `searchLabel` Search preferences,
  `navLabel` Categories, `emptyText` No preferences match, `resetLabel` Reset, `modifiedLabel` Modified,
  `savedText` Saved, `failedText` Could not save, `failedRowText` Could not save. Try again. (shown under a row whose save failed), `accountLabel` Manage your GateIron account,
  `backLabel` the title.
- `settings.css` lists its custom properties at its top.
- A `text` row is a text box (`maxLength`), or with `multiline` a text area; it is sent when it loses focus.
- `source` is a line under the row saying where its value comes from (Default, Set by an organization);
  `modified: true` or `false` says whether the row holds the person's own value, in place of comparing it
  with `default`, which is then only what Reset puts in the control until the site answers.
- `modes` (`[{ value, label }]`, two or more) and `mode` put a select beside the control; a change to it,
  and every value change, fire with `detail.mode`.
- `done(true, update)` takes what the save made of the row, `{ value, source, modified, mode }`, each
  optional.
- `layout: 'list'` draws every category one under another with no sidebar, search or back link, for a page
  with its own navigation (Preferences navigation, below). Each row's element has its `id` as its id, and a
  `#` naming a row or a category is scrolled to and focused.
- `fromPrefs(answer, opts)` turns an answer of GateIron's preferences API (`GET api/prefs/values`, or with
  `org: true` an organization's) into categories; `here: true` is the per-site view of a `ui` key.
  `prefRow(key, opts)` is one row, and `prefUpdate(key, opts)` the update for `done`. The source lines,
  modes and Other are `words` (`PREF_WORDS` lists them); `choiceLabels: { key: { choice: label } }`
  names choices, which otherwise show capitalized.

## Preferences navigation

GateIron.com's Preferences page and every site's own settings screens share one left navigation: You
(Account, Display and Accessibility), each site the person has used, and each organization they
administer. `assets/prefsNav.js` draws GateIron's answer to `GET /prefs/v1/nav/user/:sub` (client
credentials), in the site's own style through the shared tokens.

```js
const { prefsNavHtml } = require('gateiron-shared/prefsNav');   // in a page: GateIronPrefsNav.prefsNavHtml
prefsNavHtml(nav, { current: 'groups' });   // the item that is this page, by id or href
```

Serve `prefsNav.js` and `prefsNav.css` and load the script with `defer`; it wires every
`[data-gi-prefs-nav]`. The current item shows its `sections` beneath it, and an `external` item (a site's
own screen) carries an arrow. Below 48rem the list folds behind a button naming the open item. The words
`navLabel` and `menuLabel` (both Preferences) are options; `prefsNav.css` lists its custom properties.

A page that has an address of its own for the list opens it on a phone as a phone's settings do, the list
first and then each page:

```js
prefsNavHtml(nav, { list: 'prefs', current: 'prefs' });      // the list's own address: the list is the screen
prefsNavHtml(nav, { list: 'prefs', current: 'prefs/ui' });   // any other page: "‹ Preferences" back to it
```

Below 48rem the list's address shows the list alone, in large rows, and hides the page's
`[data-gi-prefs-page]`; every other page shows a back link (`backLabel`, Preferences) in place of the
button and hides its `[data-gi-prefs-list]`, such as a search box kept with the list. No script is needed.
`focusHeading(h1)`, called once a page is drawn, gives its heading the focus on a phone. Above 48rem
nothing changes.

## Confirmation dialog

Every Remove, Delete and Cancel that loses something asks once, in one dialog: a question naming the
thing, its action as the button, and Cancel. `assets/confirm.js` builds it on the native `<dialog>`;
`confirm.css` draws it over `chrome.css` or `brand.css`.

```html
<link rel="stylesheet" href="/brand/confirm.css?v=0.38.1">
<script src="/brand/confirm.js?v=0.38.1" defer></script>
```

```js
GateIronConfirm({ title: 'Remove Pat from Mosier Schools?', action: 'Remove' })
  .then(function (yes) { if (yes) { remove(); } });
```

- `title` is the question, `action` its button (default "Continue"), `cancel` the other (default
  "Cancel"), `text` an optional line under the title. All are text, never HTML.
- It answers `true` for the action, `false` for Cancel, Escape or a click outside.
- Cancel has the focus when it opens, so Enter alone loses nothing. Tab stays inside it, the page
  beneath is inert, and the focus goes back where it was when it closes.
- A form's submit handler calls `preventDefault()` first, then sends the form itself on `true`.

## Editor and Markdown

One editor and one Markdown dialect for whatever a person writes on a site: `assets/editor.js` in the page,
`markdown.js` on the server. The editor writes Markdown, and the page draws it.

```html
<link rel="stylesheet" href="/brand/markdown.css?v=0.33.0">
<link rel="stylesheet" href="/brand/editor.css?v=0.33.0">
<script type="module" src="/brand/editor.js?v=0.33.0"></script>
<textarea name="body" data-editor="" aria-label="Page Text">**Some** text</textarea>
```

```js
const { renderMarkdown } = require('gateiron-shared/markdown');
renderMarkdown(source);                    // HTML, safe to put on a page; links open in a new tab
renderMarkdown(source, { newTab: false });
```

- A `textarea[data-editor]` becomes the editor once the page has loaded: a row of buttons (paragraph or heading,
  bold, italic, underline, strikethrough, code, code block, highlight and its colors, link, numbered and bulleted
  lists, checklist, outdent, indent, remove formatting) over the text, with the textarea kept in its form, out of
  sight, holding the Markdown and firing `input` as it changes. `data-editor` names the Tiptap bundle; empty, it is
  `vendor/tiptap/tiptap.min.js` beside `editor.js`, with `editor.js`'s own `?v=`. The bundle loads only on a page
  with a box. `mountEditors(root)` wires boxes added later and resolves once they are wired; the wrapper
  (`.editor`) holds the Tiptap editor as `.editor`.
- `configureEditors({ words, extensions, bundle })`, from a module that runs before the page has loaded:
  `words` replaces any of the editor's words by name (`WORDS` in `editor.js`), `extensions(textarea, Tiptap)`
  returns Tiptap extensions to add to each box (the bundle carries `Mention`, `Suggestion`, `Plugin` and
  `PluginKey` for them), and `bundle` is the address a box without one uses.
- Pasted Word and Google Docs text keeps its headings, emphasis, lists, links and tables and loses its fonts and
  colors. A file pasted or dropped goes to the first file field shown in the box's form.
- The dialect: standard Markdown with raw HTML off, plus `++underline++`, `==highlight==` and `=={green}…==` (the
  colors are `HIGHLIGHTS`), `- [ ]` and `- [x]` checklist boxes, and a single line break kept. Indented code,
  quotes, rules, images and underlined headings are off. What people type that Markdown would swallow (`5*3`, a
  line of tildes, `can`t`) is read as typed (`literalTyping`, which both halves apply).
- `createMarkdown({ newTab })` is the dialect's markdown-it, for a site that adds rules of its own; render
  `literalTyping(source)` with it. `asTyped(words)` makes any words Markdown that draws them as written.
  `taskLines(source)` and `shapeOf(source)` read a text's checklist boxes.
- `markdown.css` draws a page's own text under `.md` as the editor shows it, and the highlight colors
  (`--hl-*`) wherever a `mark.hl-*` is; `editor.css` draws the editor. The editor's classes (`.editor`,
  `.editor-*`, `.md`, `.tiptap`, `.hl-*`, `.task-*`) are NotUserError's, which wrote it.
- `tools/build-tiptap.sh` rebuilds the bundle and its `LICENSES.txt` after a change to a `@tiptap/*`, `marked`
  or `esbuild` version; `test/editor.browser.test.js` drives the editor in Firefox.

## Reskinning

Through custom properties, never by overriding rules. The top of `assets/chrome.css` lists them:
the role tokens (`--bg`, `--text`, `--accent` and the rest), which restyle everything that uses
them, and the per-component ones (`--bar-bg`, `--gi-avatar-bg`, `--gi-footer-bg` and the rest). The
palette (`--paper-*`, `--ink-*`, `--clay-*`, `--pine-*`, `--ochre-*`) is GateIron's: a site changes a
role, not a palette value. `test/contrast.test.js` computes every pairing the stylesheets draw in
both schemes against 4.5:1 for text and 3:1 for a focus ring or a field's edge; a site that
changes a role holds its pairings to the same.

The footer's ground is dark in both schemes, and its gate is the light one.

## Layout and Density

The company standard for every GateIron site: width by the window, density by the person and their
pointer. Every site supports it; the checklist at the end is what a site's pages are reviewed against.

### Width by window

Every GateIron page uses the window it is given. A page that leaves most of a wide window empty
does so because of what it holds, not by default.

- Running text keeps a reading measure: `.prose` and `main.narrow`, `--gi-measure` (42rem).
- Tables, grids, boards and lists of records take the width there is: `main` runs to `--shell`,
  `clamp(96rem, 48rem + 50vw, 112.5rem)`: the whole window to 1536px, 1728px of a 1920px window, and
  1800px from a 2160px window up, as Amazon's search results do. A page that needs more sets its own
  `main { max-width: none }`.
- A form is a column `--gi-form-width` wide: `clamp(36rem, 28.8rem + 24vw, 75rem)`, about 60% of a
  1280px window, 48% of 1920px and 42% of 2560px, by the window, never the screen. Fields that are
  one thing (first and last name; city, state and ZIP) go in a `.field-pair`, which sets them side by
  side as the form widens; unrelated fields never share a line. Wider than a phone, a short field (a
  date, time, number, select, or an input given a `size`, as a code is) is as wide as what it holds.
  A phone keeps one column.
- A dialog or a settings page is as wide as its content needs.
- A breakpoint is the window's width (`min-width` in rem) or, for a component placed in different
  columns, its container's (`container-type: inline-size` and `@container`). Never the screen's size,
  which a browser cannot know (a CSS inch is always 96px).

### The Density setting

Density is a person's GateIron preference, one value per account across every GateIron site, kept
separately for each kind of pointer so a change on a phone never changes the desktop:

| Key | Label | Default |
|---|---|---|
| `ui.densityTouch` | Density on Touch Screens | `cozy` |
| `ui.densityMouse` | Density with a Mouse | `compact` |

Each is `cozy`, `medium` or `compact` (Cozy, Medium, Compact), scope `person`, no per-site value.
GateIron.com holds them (Preferences > Display); a site reads them with the
person's other preferences (`prefs.get(sub)` in `gateiron-shared/prefs` or `sync`: `values['ui.densityTouch'].value`)
and writes them with `prefs.set(sub, { set: { 'ui.densityMouse': 'medium' } })`, never with `here`.
Signed out there is no value and no control, and nothing is stored in the browser: each pointer's
default applies.

The pointer is a mouse where the primary pointer is fine and hovers and no pointer is coarse
(`(pointer: fine) and (hover: hover)`, not `(any-pointer: coarse)`); everything else, a touchscreen
laptop and a tablet with a mouse included, is touch (SAP Fiori: touch is Cozy, mouse Compact). The
browser decides it, never the server.

### Reading it on a page

The server writes the person's two values on `<html>`; `assets/density.js`, loaded in `<head>`
without `defer`, picks the one for the pointer in use before the first paint, writes it as
`data-gi-density`, and follows the device when its pointer changes.

```html
<html lang="en" data-gi-density-touch="cozy" data-gi-density-mouse="medium">
<script src="/brand/density.js?v=0.44.0"></script>
<!-- density.js adds data-gi-density="medium" data-gi-layout="rows" data-gi-pointer="mouse" -->
```

- `page({ densityTouch, densityMouse })` writes both and loads the script. A site with its own shell
  writes `densityAttrs({ densityTouch, densityMouse })` (`require('gateiron-shared')`) into its
  `<html>` tag and loads `density.js` itself. Leave a value off for a signed-out page.
- A page drawn before the person is known (a cached page filled by `/api/me`) calls
  `GateIronDensity.use({ touch, mouse })` once it knows them.
- `GateIronDensity.get()` is the density shown, `pointer()` is `touch` or `mouse`, and
  `set(value, pointer)` changes it live (a site's own Preferences page calls it after a save).
- Without the script, `chrome.css` falls back to Compact for a mouse and Cozy otherwise.

### The tokens

`chrome.css` sets these on `:root` for each density; `brand.css`'s rules read them, and a site's own
control or layout that should follow the density reads them too.

| Token | Cozy | Medium | Compact | Used for |
|---|---|---|---|---|
| `--gi-field-pad-y` / `-x` | 0.55rem / 0.7rem | 0.375rem / 0.6rem | 0.2rem / 0.5rem | an input's, select's or textarea's padding |
| `--gi-field-line` | 1.55 | 1.45 | 1.35 | a field's line height (about 44, 37 and 30px tall) |
| `--gi-label-space` | 1.1rem | 0.8rem | 0.5rem | above a label, from the field before it |
| `--gi-label-gap` | 0.3rem | 0.22rem | 0.15rem | between a label and its field |
| `--gi-cell-pad-y` / `-x` | 0.55rem / 0.7rem | 0.42rem / 0.65rem | 0.3rem / 0.6rem | a table cell |
| `--gi-btn-pad-y` / `-x` | 0.55em / 1.2em | 0.45em / 1.1em | 0.35em / 1em | a button |
| `--gi-row-pad-y` | 0.9rem | 0.65rem | 0.4rem | a list's or settings page's row |
| `--gi-card-pad` | 1.1rem 1.2rem | 0.9rem 1rem | 0.7rem 0.85rem | a `.card` or `.gi-record` |
| `--gi-page-pad-top` | 2rem | 1.6rem | 1.25rem | above `main`'s content |
| `--gi-pair-min` | 14rem | 12rem | 10rem | the least width of a field in a `.field-pair` |
| `--gi-target-min` | 24px; 44px wherever any pointer is coarse | | | a target's least height, at every density |
| `--gi-control-h` | 0 | 0 | 0 | a button's or field's least height above `--gi-target-min`; `--gi-control-min` is the larger of the two |
| `--gi-control-text` | 1rem | 1rem | 1rem | a field's text; a button's is 0.95 of it, a label's 0.93, `.btn-small`'s 0.85 |
| `--gi-line` | 1.55 | 1.55 | 1.55 | body text's line height |
| `--gi-gap` | 0.5rem | 0.5rem | 0.5rem | between controls on a row (`.row-actions`) |
| `--gi-btn-radius` / `--gi-field-radius` | pill / `--radius` | | | a button's and a one-line field's corners |
| `--gi-column` | `--shell` | | | `main`'s widest |

A site that changes one sets it under `:root[data-gi-density="..."]`, so the other densities keep theirs.

### Layout by density

Density changes layout, not only spacing. density.js names the layout for the density on
`<html data-gi-layout>`: `cards` at Cozy, `rows` at Medium, `tight` at Compact (and the lab's steps:
`tight` at 1 and 2, `rows` at 3, `cards` from 4). Each pattern below keys on it; a site's own follows
the same shape.

- **A record's second line** (`.gi-sub`): an address under a name, a date under a title. Under it at
  Cozy, beside it at Medium and Compact, so a row is one line and a screen holds more rows.

  ```html
  <td>Ada Lovelace <span class="gi-sub">ada@example.com</span></td>
  ```
- **Fields that are one thing** (`.field-pair`) share a line from `--gi-pair-min` each, so Compact
  puts three or four on a line where Cozy puts two.
- **Table rows** take `--gi-cell-pad-*`; a row's own actions (`.row-actions`) sit in its last cell,
  never revealed by hover alone, and at Compact stay on the row's line. One or two actions show as
  buttons in the row; more go in a menu (IBM Carbon).
- **A list of records** (`ul.gi-records` of `li.gi-record`): a card each at Cozy, ruled rows at Medium
  and Compact.
- **A list and its detail** (`.gi-split` holding `.gi-split-list` then `.gi-split-detail`): the detail
  opens under the list at Cozy and on a narrow window, beside it from a 64rem window at Medium and
  Compact and from 80rem at Cozy, so picking a row never hides the list.

  ```html
  <div class="gi-split"><section class="gi-split-list">...</section><aside class="gi-split-detail">...</aside></div>
  ```
- **Settings rows** (gateiron-shared `settings`) take `--gi-row-pad-y`: label beside control wider than
  48rem, label over control narrower.
- **Your own**: with a container query where the component sits in different columns.

  ```css
  .orders { container-type: inline-size; }
  @container (min-width: 50rem) {
    :root[data-gi-layout="tight"] .order { display: grid; grid-template-columns: 1fr 8rem 8rem auto; }
  }
  ```

Labels stay above their fields at every density on a form a person fills in; beside the field only on a
settings row, which sets one value.

### The Density Lab

Seven steps from far too tight (`lab1`) to far too loose (`lab7`), for choosing where Compact,
Medium and Cozy sit. `GateIronDensity.lab('lab3')` shows a step in this browser alone, on every page
and in place of the person's density, until `lab(null)`; it is kept in `localStorage` under
`gi-density-lab`, and `lab()` answers the step shown. A site gives it to its admins only.

| Step | Control | Control text | Line | Gap | Corners (button, field, card) | Column |
|---|---|---|---|---|---|---|
| 1 | 24px | 0.75rem | 1.25 | 0.2rem | 3px, 2px, 2px | `--shell` |
| 2 | 30px | 0.85rem | 1.35 | 0.35rem | 6px, 4px, 5px | `--shell` |
| 3 | 36px | 0.94rem | 1.45 | 0.5rem | 10px, 6px, 8px | `--shell` |
| 4 | 44px | 1rem | 1.55 | 0.75rem | 16px, 10px, 10px | 90rem |
| 5 | 50px | 1.08rem | 1.65 | 1rem | pill, 16px, 14px | 70rem |
| 6 | 56px | 1.16rem | 1.75 | 1.3rem | pill, pill, 18px | 54rem |
| 7 | 64px | 1.25rem | 1.85 | 1.7rem | pill, pill, 24px | 40rem |

Every other token in the table above moves with them (`chrome.css`). Compact is nearest step 2,
Medium step 3 and Cozy step 4. The lab moves control text; on a coarse pointer a field's text stays
16px or more.

### What never changes

- Text size. Body text is 16px at every density, and an input's text never drops below 16px on a
  touch screen (iOS Safari zooms the page on focusing smaller text). Compact, Medium and Cozy move
  space, never type; the lab's steps move control text too.
- The target floor: 24 by 24 CSS px for anything clickable (WCAG 2.2, 2.5.8), and 44px wherever any
  pointer is coarse (WCAG 2.5.5; Apple's 44pt), whatever the person chose. `--gi-target-min` holds it
  for every `.btn` outside the bar, `main`'s bare buttons, every field and the account menu's items; a site's own control reads it too.
  On a touch screen Compact tightens the space between controls, not the controls.
- Anything shown on hover also shows on focus, and is always shown on a touch screen.
- A dialog, a picker or a menu that pops up keeps its own size (Angular Material).
- One density per page: never a Compact table inside a Cozy page.

### Checklist for a site's pages

1. Signed in, the page's `<html>` carries `data-gi-density-touch` and `data-gi-density-mouse` from
   the person's preferences, and loads `density.js` in `<head>`; signed out it carries neither.
2. The site's Preferences page, if it has its own, follows a change at once (`GateIronDensity.set`).
3. Every hard-coded padding, gap or row height on a form, table, list or toolbar reads a token above.
4. At Compact on a 1440px window, the page's main list or table shows a row per line, with its second
   line beside (`.gi-sub`) and its actions in the row.
5. At Cozy on a 390px window under touch, every button, field and menu item is at least 44px tall.
6. No text changes size between densities; no input's text is under 16px.
7. Nothing needs hover to be found.
8. Screenshot each main page at 1440 and 390 wide at Cozy and at Compact, and compare.

## Bar and footer sizes

The bar's height and the footer's mark follow the window's height: their minimum up to 400px tall,
a straight rise to their standard at 1024px, the standard to 1200px, and a straight rise to their
maximum at 1600px. The three sizes of each and the four heights are tokens at the top of
`chrome.css`, set on `:root` or on the bar or footer. Padding, marks, buttons and the avatar follow
the size; text has rem floors, so browser zoom still enlarges it, and every control keeps a 24px
target.

`page({ density: 'compact' })` (`body.gi-compact`) holds the bar at its minimum, for a page whose
board needs the height. `siteFooter({ variant: 'classroom' })` holds the footer at its minimum.

`--bar-h` is the bar's height, for content sized as `calc(100svh - var(--bar-h))`. It counts the
nav's second row on a narrow screen; a bar whose content wraps further is taller than it says.

## Buttons

`.btn` with `.btn-primary` or `.btn-quiet`, and `.btn-small`, is the button everywhere, chrome and
page (`.btn-pill` for a small chip or tag: its own height, a 44px target on a touch screen); a disabled one is faded and inert. Buttons are solid: `.btn-secondary` draws the same as
`.btn-primary`, and no button is an outline. `brand.css` also makes every bare `<button>` inside
`main` the solid pill, at zero specificity, so any rule of the site's own wins; `.btn` and
`.linkish` opt out. `chrome.css` alone
leaves bare buttons as the browser draws them.

## Tables

A `.table-wrap` scrolls sideways inside its own box. Make it reachable by keyboard:
`<div class="table-wrap" tabindex="0" role="region" aria-label="Requests">`.

## Sign in with Google

`assets/google-signin.svg` is Google's own light pill button, unchanged from Google's
signin-assets. Every GateIron site showing a Google sign-in uses this file, served from the package
(`assetUrl(assets, 'google-signin.svg')`), not a copy of its own.

- Use it only on a control that starts Sign in with Google, with `alt="Sign in with Google"`.
- Never edit, recolour, crop or redraw it. Scale it whole.
- Show it at least as prominently as any other third-party sign-in on the page.
- Another wording or theme Google offers ("Continue with Google", dark, neutral) is a new file from
  Google's signin-assets, added here unchanged.

It is Google's trademark, not MIT; `NOTICE` says so, and Google's branding guidelines
(developers.google.com/identity/branding-guidelines) govern its use.

## Forms

Every GateIron form follows these, whether or not it is a shared component.

- No label says "optional".
- A form with both required and optional fields marks each required label with a red asterisk,
  `<span class="required-mark" aria-hidden="true">*</span>`, and puts
  `<p class="required-note"><span class="required-mark" aria-hidden="true">*</span> Required field</p>`
  directly above the first field. A form whose fields are all required shows neither.
- Each required input carries `required`; that is what a screen reader announces.
- The submit button is disabled, and looks it, until every required field is filled and valid.
- An email address is checked in the browser by the same rule the server applies. A bad one is
  flagged under its field ("Enter a valid email address.") when the person leaves the field, not
  while they type.
- A hint is `class="field-hint"`: a `<span>` inside the label ("(for age-gated content)"), or a
  `<p>` under the field.

- A form that takes more than a moment to answer shows it was sent at once: its button reads what
  it is doing beside a spinner ("Sending Invoice…"; "Processing…" by default) and no button can
  send it twice.
- A pressed button moves down and darkens, so a click is seen before the page answers.

`assets/forms.js` does the browser half: serve it and load it with `defer`, then mark a form
`data-submit-gate` (and `data-msg-email` for other words), and `data-busy` (with `data-busy-label`
on the form or a button for words other than "Processing…"). The server half is the same file:
`require('gateiron-shared/forms').validEmail`. `brand.css` styles the marks, the hint and the error,
which is announced to a screen reader when it appears. `contactForm()` follows these rules.

## Where a sign-in returns to

Every site that takes a `returnTo` (or any address to send the browser to after a sign-in) passes it
through `safeReturnTo`, on the server and in a page, and through nothing else. It gives back a path
on the site, re-serialised, or `'/'` (or the second argument) for anything that could reach another
host: a backslash, a tab or newline, `/.//host`, a scheme. A site does not write its own check.

```js
const { safeReturnTo } = require('gateiron-shared/returnTo');   // or: import { safeReturnTo } from 'gateiron-shared/returnTo'
res.redirect(safeReturnTo(req.query.returnTo));
```

In a page, serve `assets/returnTo.js` and call `GateIronReturnTo.safeReturnTo(value)`.

## Preferences

`gateiron-shared/prefs` reads and changes a person's GateIron preferences for a site, caches the answers and keeps
answering from the cache while GateIron is unreachable. It needs no database: give it a key-value store to keep the
cache across restarts, or none to keep it in memory. Node's built-ins only. A site that keeps GateIron's
organizations too uses `sync`, whose `prefs` are these.

```js
const { createPrefs } = require('gateiron-shared/prefs');
const p = createPrefs({ gateiron: 'https://GateIron.com', clientId, clientSecret, ns: 'nhs', store });
p.start();                                           // reads the change feed now and every 60 s
app.post('/gateiron/changed', p.pingHandler);        // <site api>/changed: GateIron's ping, answered 204
const prefs = await p.prefs.get(sub, { org });       // { version, ns, values: { key: { value, source, lockedBy } } }
await p.prefs.set(sub, { set: { 'nhs.sound': false }, reset: ['ui.theme'] }, { org });
await p.stop();
```

- `store` is `{ get(key), set(key, value) }`, both async; values are JSON and `get` answers `null` for a key never
  set. One two-column table (a text key, a JSON value) holds it. Without a store, the cache starts empty at each
  restart, so GateIron unreachable right after one answers everyone the registry's defaults.
- `get` answers from the cache while the entry is under 10 minutes old and nothing has changed it, else asks
  GateIron with `If-None-Match`. GateIron unreachable, the cached answer serves; a person never cached gets the
  registry's defaults for `ui` and the site's keys. A person GateIron will not answer for (404, 403) gets the
  defaults and loses the cached entry.
- `set` writes through with `If-Match` and answers the person's new values. It throws when GateIron is unreachable,
  or with `.status` and `.body` (`{ error, key }`): 412 the cached version is stale (the next `get` fetches it
  again), 409 enforced, 403 a key or choice the person is too young for, 400 refused.
- The feed marks a person's entries stale when their preferences or memberships change, and each poll refreshes up
  to 50 of them; an organization's default or lock makes every entry check again at its next read. `poll()` reads
  the feed at once. `opts.fetch`, `opts.pollMs` and `opts.log` replace the defaults.

## The site's copy of organizations and preferences

`gateiron-shared/sync` keeps GateIron's organizations, members, product roles, classes and enrollments for the
organizations linked to a site's product in the site's own Postgres, and caches people's preferences, so the site
reads them locally and keeps working while GateIron is down. GateIron.com's `docs/ORGS-AND-PREFERENCES.md` is the
contract. Node's built-ins only; the site passes its Postgres client.

```js
const { createSync } = require('gateiron-shared/sync');
const sync = createSync({
  gateiron: 'https://GateIron.com', clientId, clientSecret, ns: 'nue',
  db: {
    query: (sql, params) => pool.query(sql, params),
    tx: async (fn) => { const c = await pool.connect(); try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r; }
      catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); } },
  },
});
await sync.migrate();                       // the gi_* tables; safe to run at every start
sync.start();                               // reads the feed now and every 60 s; reconciles every 24 h
app.post('/gateiron/changed', sync.pingHandler);   // <site api>/changed: GateIron's ping, answered 204
const prefs = await sync.prefs.get(sub, { org });  // { version, ns, values: { key: { value, source, lockedBy } } }
await sync.prefs.set(sub, { set: { 'nue.notifications.digest': 'weekly' } }, { org });
await sync.stop();
```

- `query(sql, params)` answers pg's result or an array of rows; `tx(fn)` runs `fn(client)` in one transaction,
  `client.query` the same.
- Tables: `gi_org`, `gi_org_domain` (verified domains only), `gi_membership`, `gi_member_role` (this product's
  roles), `gi_class`, `gi_enrollment`, each with `root_id`, the payload's fields in snake_case and `synced_at`;
  `gi_pref_cache`; `gi_sync_state` (the cursor, the roots awaiting a snapshot, the registry, the last
  reconciliation). A site's own tables point
  at `gi_org.id` without a foreign key: the copy deletes what GateIron deleted.
- Events are applied in seq order, the cursor saved in the same transaction. A first start or a `410` takes every
  linked organization's snapshot and reads on. A newly linked organization is snapshotted, kept as awaiting with
  the cursor until its snapshot is applied and retried at the start of each poll; an ended link drops its rows. `reconcile()` matches every linked organization to its snapshot and drops the rest.
- `prefs` is `gateiron-shared/prefs` (Preferences, above) with its cache in `gi_pref_cache` and `gi_sync_state`.
- `poll()`, `reconcile()` and `resync()` run a step at once. `opts.fetch`, `opts.pollMs` and `opts.log` replace
  the defaults.
- Its test needs a Postgres server it may create a database on: `GI_SYNC_TEST_URL`, else the local devstack's.

## AI agents

`gateiron-shared/agents` is a site's whole side of GateIron.com's `docs/AGENTS-FOR-PRODUCTS.md`: it checks every
agent's key or token, keeps the site's agents in memory from GateIron's change feed, answers GateIron's
who-may-give-what question, reports Last Used, and serves the MCP endpoint at each scope's address through the
official MCP SDK, to clients of the 2026-07-28 revision and of the 2025 revisions alike. The site gives its tools
and says who may give what; it stores nothing. Node 22.2 or later.

An agent acts as its maker, at the level the maker gave it, in one scope: a tool gets `caller.sub` (the maker's
GateIron sub) and runs as that person, never above `caller.level`. `caller.agent` says it is an AI and which one,
for logs and debugging.

```js
const { createAgents, ToolError } = require('gateiron-shared/agents');
const agents = createAgents({
  gateiron: 'https://GateIron.com', clientId, clientSecret,
  mcp: 'https://NotHangman.com/api/mcp/{scope}',     // the manifest's agents.mcp
  siteApi: 'https://NotHangman.com/gateiron',         // the address registered with --site-api
  name: 'NotHangman', version: pkg.version,
  levels: ['read', 'write'],                          // the manifest's levels, least first
  grantable: async (sub) => ({ scopes: [{ key: 'u-' + sub, kind: 'person', short: username, name: 'Just You', levels: ['read', 'write'] }] }),
  tools: [
    { name: 'list_builds', title: 'List Builds', description: 'The person\'s saved builds.', readOnly: true,
      run: async (args, caller) => listBuilds(caller.sub) },
    { name: 'save_build', title: 'Save Build', description: 'Saves a build.', level: 'write',
      input: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
      run: async ({ name }, caller) => {
        if (!name.trim()) { throw new ToolError('A build needs a name.'); }
        return saveBuild(caller.sub, name);
      } },
  ],
});
agents.start();                                       // reads the agents and the feed; reports Last Used each minute
app.use(agents.handler);
app.post('/gateiron/changed', (req, res) => { agents.ping(); res.status(204).end(); });   // beside the site's own reader
```

- `handler` serves `POST` (and the SDK's answers to `GET` and `DELETE`) at every address the `mcp` pattern makes,
  `GET /.well-known/oauth-protected-resource/<that path>`, and `POST <siteApi>/agents/grantable`; anything else goes
  to `next()`. A call with no key or a bad one gets 401 with the metadata's address; a call with an `Origin` other
  than the site's (or `opts.origins`) gets 403.
- A tool: `name` (64 characters at most, `A-Z a-z 0-9 _ . -`), `title`, `description`, `input` and `output` as JSON
  Schema, `level` (the lowest level that sees it; none for every level), `readOnly`, `destructive` (true unless
  `readOnly` or set false), `idempotent`, `openWorld`, and `run(args, caller)`. A string answers as text; anything
  else as JSON, and as `structuredContent` when `output` is given. A `ToolError` answers its message to the agent;
  any other throw is logged and answers "<name> failed."
- `grantable(sub)` answers the scopes GateIron may offer that person, as the contract's What the Site Answers says.
- `onChange(agent)` is called for every agent loaded or changed, for a site that keeps its own record of each one.
- `issuer` is GateIron's token issuer, `<gateiron's origin>/oauth` unless given (a test copy whose address differs).
- `list()` the live agents, `address(scope)` a scope's MCP address, `remove(id)` removes an agent at GateIron (its
  maker left the scope), `poll()` reads the feed now, `stop()` stops and sends the last Last Used.

## Rules for a shared component

Every component here meets these; the tests check escaping, the chrome's scoping, contrast and the
absence of inline script.

1. **Plain data in, escaped HTML out.** No request object. Raw HTML only through an option whose
   name ends in `Html`.
2. **Its CSS cannot restyle the page it lands in.** Every selector names the component's own
   classes, and they start with `gi-`. No element, universal or `:root` rule outside the tokens.
   `.btn`, `brand.css`'s page vocabulary and the editor's classes predate the prefix.
3. **No inline script and no inline handler.** Behaviour is an asset loaded with `defer`,
   configured by `data-` attributes.
4. **Every word a user reads is an option,** with GateIron's words as the default.
5. **Reskinned through custom properties,** listed at the top of its stylesheet with GateIron's
   values as the defaults, rather than by overriding its rules.
6. **Accessible:** every control labelled, results announced in a live region, focus visible,
   usable by keyboard alone.
7. **A server-side part only checks what the component submits.** Transport, storage, rate limits
   and authentication stay with the site.

## Constraints

**GateIron has no build step and uses `require()`.** Plain files, CommonJS, no
compile. `eslint` is a dev dependency for the lint's own tests; a site brings its own. The `module.exports` object is statically analysable, so ESM consumers
get named imports.

**Types are JSDoc.** `npm run check:types` runs tsc over every export (`tsconfig.json`), and
`test/types.check.js` holds the mistakes it must catch.

**GateIron builds its chrome by string substitution at serve time, with no
request in scope.** The functions take plain data — never an Express `req`.

**GateIron's CSP sets `script-src-attr 'none'` and forbids inline `<script>`.**
Nothing here emits either. The account menu is a `<details>` element.
`menu.js`, `account.js`, `density.js` and `contact.js` are files served beside the stylesheets, so a site's
policy needs `script-src 'self'`; with `default-src 'none'` and no `script-src`
they are blocked silently and the menu stays open on an outside click.

**Game pages hold the bar at its minimum.** `body.gi-compact`, or
`page({ density: 'compact' })`.

**No asset address is hard-coded.** `assetUrl({ base, version }, name)` builds
them all from the base and version the site passes.

**GateIron fills the account slot client-side from `/api/me`; NotUserError
renders it server-side.** Both draw it with the same code (`account.js`).

**Districts and classrooms allow-list domains, and children's browsers should
not reach third parties.** Fraunces and Hanken Grotesk are in `assets/fonts`
under the SIL Open Font License 1.1, with both licence texts; neither declares a
Reserved Font Name, so the Latin subsets keep their names. Nothing the package
serves fetches from another origin. The one cross-origin request is the
sign-in's picture when a site passes `avatarSrc`, sent without a referrer.

**Colour is never the only carrier of meaning.** Badges state their value in
words; the priority ramp is ordered by weight as well as hue. A skip link
precedes the bar, the active nav item carries `aria-current`, and focus is
visible.

**Every interpolated value is escaped.** Passing a user's name into the bar is
safe.

## What belongs here

The presentation layer: colour, type, spacing, the bar, the footer, buttons,
forms, tables, badges, notices, dialogs, the editor and its Markdown, and the
helpers those need. And what
the bar's account menu stands on, which every site must do alike: one account
per tab (`tabs`, both halves) and its lint (`eslint`). And the site's copy of
GateIron's organizations and preferences (`sync`, and `prefs` for a site that keeps only
preferences), which every site keeps alike.

Not here:

- **A product's vocabulary.** NotUserError maps ticket statuses to badge tones
  in its own `src/ui.js`. This package knows badges; it does not know what
  "Waiting" means.
- **Any school-, district- or class-specific value.**
- **Anything requiring a build step.** The Tiptap bundle is built here and
  committed; a site serves it as it is.
- **Business logic, database helpers, auth, date maths,** except the two checks a sign-in page
  shares with its server, `validEmail` and `safeReturnTo`, and the tab rules above, which hold no
  accounts and read no database: where accounts are kept stays each site's. A second kind of
  shared code gets a second package, so a site can upgrade one without taking
  the others. A component's check of its own fields (`readContact`) is part of
  the component; sending, storing and throttling are not.

## Versioning

Semver; the published version is the contract. Changing a token's value is a minor. Removing
a token, renaming a class, or changing what a function returns is a major;
before 1.0 it is a minor marked **Breaking** in the changelog.
`CHANGELOG.md` carries the release notes. A release: bump `version` and the changelog on `main`,
tag it `v<version>` and push the tag, then in GateIron.com `node scripts/packages.js publish ../GateIron-Shared`,
commit the file it packs into `packages/dist` and deploy GateIron.com. Its status list shows each site still
behind; `status --prune` removes files no site uses.

## License

MIT for the code and its documentation. `NOTICE` says what it does not cover:
GateIron's names and marks wherever they appear, Google's sign-in button, and
any file carrying its own licence or none. Fraunces and Hanken Grotesk ship under the SIL Open Font
License 1.1; both licence texts are in `assets/fonts`.
