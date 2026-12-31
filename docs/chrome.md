---
title: The Bar, Footer and Page
description: The functions that draw the top bar, account menu, footer and whole page, and the scripts beside them.
group: Building
order: 10
---
# The Bar, Footer and Page

Plain data in, HTML strings out.

```js
const { page, skipLink, topBar, siteFooter, initials, assetUrl, esc, html, raw } = require('gateiron-shared');
```

## `topBar(opts)`

| Option | Meaning |
|---|---|
| `home` | where the mark and wordmark link |
| `product` | the name in the bar |
| `context` | the smaller line beneath it: a district, a class |
| `mark: 'gate'` | GateIron's gate beside the name |
| `markHtml` | the site's own mark instead, an `<img>` or inline `<svg>` |
| `homeLabel` | the home link's name when there is a mark and no `product` (default "Home") |
| `nav` | `[{ href, label, current?, external?, title? }]`; `title` is the link's tooltip |
| `navLabel` | the nav's name for a screen reader (default "Sections") |
| `account` | who is signed in (below) |
| `signIn` | `{ href, label }` for the signed-out state |
| `accountSlot: false` | with neither `account` nor `signIn`, leaves out the empty slot `account.js` fills |
| `actionsHtml` | the site's own buttons, before the account chip. On a narrow screen they take a second line when they don't fit; `gi-bar-inline` on `<body>` keeps them on the first |
| `assets` | `{ base, version }` |

`account` is `{ name, email, role?, avatarSrc?, accent?, menuLabel?, under13?, accounts?, moreLabel?, add?, menu }`:

- `avatarSrc` is the picture from the person's sign-in. Pass it whenever there is one; initials are for an account
  without.
- `menu` is a list of `{ href, label }`; `{ label, form: { action, method, hiddenHtml } }` for anything that changes
  state (sign-out is a POST, which no prefetcher follows); or `{ label, button }` for a button the page's own script
  binds. An entry a script gives the `hidden`
  attribute stays hidden.
- `accounts` are the other accounts this browser has used: `{ name, email, avatarSrc, key }` with `href`, `form` or
  `button` as in `menu`. `signedIn: false` draws one as signed out (`stateLabel` its words), its link signing it in
  again, and `remove`, `{ label?, button }` or `{ label?, form }`, gives it a Remove. The first two show, and More
  Accounts (`moreLabel`) the rest. With one account, pass none.
- `add` is `{ href, label? }` for Add another account.
- A screen reader hears the chip as what it shows, then `menuLabel` (default "Account menu").

A page that redraws the other accounts after load replaces their one `.gi-account-list` block whole, inserting it after
`.gi-account-meta` when new. Replacing its rows one by one duplicates or loses them. Redraw when the keys cookie
changes, and on `visibilitychange` while more than one account is held or a list is drawn.

## `siteFooter(opts)`

| Option | Meaning |
|---|---|
| `brand` | `'gateiron'` for GateIron, LLC's block with the gate, or `{ href, name, locality, mark: 'gate' }` or `{ href, name, locality, markHtml }` for another company. Omit it for none |
| `links` | `[{ href, label, external?, adults? }]`; `adults: true` hides one from an account under 13 |
| `linksLabel` | their name for a screen reader (default "Footer") |
| `finePrint` | lines of text |
| `variant: 'classroom'` | holds the footer at its smallest, for pages a child may be reading |
| `assets` | `{ base, version }` |

## `page(opts)`

A whole document, for a site without its own shell. It takes everything `topBar` takes, and:

| Option | Meaning |
|---|---|
| `title`, `bodyHtml` | |
| `headHtml` | after the stylesheet, so the site's own CSS wins |
| `lang` | default `en` |
| `bodyClass`, `skipLabel` | |
| `density: 'compact'` | the bar at its minimum |
| `theme`, `reduceMotion` | [Theme](theme.md) |
| `densityTouch`, `densityMouse` | [Layout and Density](density.md) |
| `footer` | `siteFooter`'s options |

It links `brand.css`, `density.js`, `menu.js` and `access.js`, puts the skip link first and the body in
`<main id="main" tabindex="-1">`.

The site serves `assets/` at `assets.base`, under a policy allowing `'self'` for `style-src`, `font-src`, `img-src` and
`script-src`, and `https://gateiron.com` for `img-src`, where every account's picture is. With `default-src 'none'`
and no `script-src` the scripts are blocked without a word, and the menu stays open on a click outside.

A site with its own shell writes `skipLink()` first in `<body>`, then `topBar(...)`, and gives its main content
`id="main"`. `skipLink({ label, target })` defaults to "Skip to content" and `main`.

## `` html`...` `` and `raw(markup)`

```js
html`<p title="${title}">${name}</p>${rows.map((r) => html`<li>${r.label}</li>`)}`
```

- Every value is escaped unless it is itself `` html`...` `` or `raw(...)`, which places trusted markup as it is.
- An array prints its items one after another. `null`, `undefined` and booleans print nothing, so write `String(flag)`
  in a data attribute.
- The result is an object. Write `String(it)` for `innerHTML` or a response; adding it to a string makes text, which the
  next `html` escapes.
- Put an attribute's value in quotes. Escaping does not make a value safe inside a `<script>` or `<style>`, nor check an
  address's scheme (`javascript:`).

In a page, `account.js` offers the same as `GateIronChrome.html` and `GateIronChrome.raw`.

## Sizes

The bar's height and the footer's mark follow the window's height, from a minimum at 400px tall, to a standard from
1024px to 1200px, to a maximum at 1600px. The sizes and heights are tokens at the top of `chrome.css`.

`--bar-h` is the bar's height, for content sized as `calc(100svh - var(--bar-h))`. It counts the nav's second row on a
narrow screen; a bar whose content wraps further is taller than it says.

## A Page with Its Own Layout

A page with its own look (a game board, an editor) loads `chrome.css` instead of `brand.css`. It holds only the tokens,
the two faces, the skip link, the bar, the account menu, `.btn` and the footer, and every class it styles but `.btn` starts
with `gi-`. `brand.css` adds the whole page: headings, links, bare buttons, fields, tables, and classes such as
`.card`, `.notice`, `.badge`, `.prose`, `.linkish`, `.field-pair` and `.row-actions`.

## The Account Menu's Script

`page()` includes `menu.js`; a site with its own shell adds it once, with `defer`. It closes the menu on a click outside,
Escape, or Tab leaving it, and moves through it with the arrows, Home and End.

## Filling the Account After Load

A site that learns who is signed in only after the page loads calls `topBar` with neither `account` nor `signIn`, which
leaves a slot, and fills it with `account.js`:

```html
<script src="/brand/account.js" defer></script>
```

```js
const chip = GateIronChrome.fillAccount(document.querySelector('.gi-account-slot'),
  user ? { account: { name, email, role, avatarSrc, accent, menu } }
       : { signIn: { href: 'signin?returnTo=' + here, label: 'Sign in' } });
chip.querySelector('[data-gi-action="sign-out"]')?.addEventListener('click', signOut);
```

`account` and `signIn` take exactly what `topBar` takes. A menu entry `{ label, button: 'sign-out' }` is a
`<button data-gi-action="sign-out">` the site binds itself.

An account under 13 sees nothing that sells. Mark every element that does with `data-gi-adults` (`siteFooter` links take
`adults: true`) and pass `account.under13: true`: `fillAccount` sets `<html data-gi-under13>`, which hides them all. When
the server already knows, it writes that attribute itself, so nothing shows before the script runs.

## Noticing a Sign-Out Elsewhere

Every page calls this once it knows whom it shows, signed in or not:

```js
GateIronChrome.watchAccount({ id: user ? user.id : null, meUrl: 'api/me', channel: 'mysite-account' });
```

- A signed-in page asks `meUrl` again when it is shown or focused, each minute while in view, and at once when another
  tab of the site loads as someone else. A 401 or a different `id` reloads the page or, given `onChange(me)`, calls that
  with the new account or null.
- `meUrl` defaults to `api/me` on a page with a `<base href>` and `/api/me` on one without. Under
  [one account per tab](tabs.md), one you pass yourself must be relative, or the page asks as the default account and
  reloads each time.
- A sign-out at GateIron.com or in another product reaches the site as GateIron's back-channel logout, which must end
  the site's session so that the next ask is the 401.
- The policy must allow the ask: `connect-src 'self'`. A `default-src 'none'` with no `connect-src` blocks it without a
  word.
- `presenceUrl` tells GateIron's auto sign-out ("sign me out when no tab on this computer is open as me") that the
  account still has a tab open: a product passes its gateiron-signin presence route (`'auth/presence'` under one account
  per tab). The page POSTs to it on load and each minute, and sends `gone=1` as the account's last tab on the site
  closes. GateIron signs the account out five minutes after the last ping from any site, or half a minute after a
  `gone=1` that no new page follows.
