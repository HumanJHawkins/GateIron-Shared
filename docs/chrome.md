# The Bar, Footer and Page

## API

Plain data in, HTML strings out.

```js
const { page, skipLink, topBar, siteFooter, initials, assetUrl, esc, html, raw } = require('gateiron-shared');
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
minimum), `bodyClass`, `theme` ([Theme](theme.md)), `reduceMotion`, `densityTouch` and `densityMouse` ([Layout and
Density](density.md)), `skipLabel`, `footer` (`siteFooter`'s options), plus everything `topBar` takes.
It writes the charset and viewport, links `brand.css`, `density.js`, `menu.js` and `access.js`, puts the skip link first and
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

### `` html`...` ``, `raw(markup)`

```js
html`<p title="${title}">${name}</p>${rows.map((r) => html`<li>${r.label}</li>`)}`
```

Every value is escaped unless it is itself `` html`...` `` or `raw(...)`, which places trusted markup as it is. An array
prints its items one after another; `null`, `undefined` and booleans print nothing, so write `String(flag)` in a data
attribute. The result is an object: `String(it)` for `innerHTML` or a response, since adding it to a string makes
text, which the next `html` escapes. Put an attribute's value in quotes. Escaping does not make a value safe inside a
`<script>` or `<style>`, nor check an address's scheme (`javascript:`).

In a page, `account.js` offers the same as `GateIronChrome.html` and `GateIronChrome.raw`.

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
