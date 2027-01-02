# Changelog

Semver. Changing a token's value is a minor. Removing a token, renaming a
class, or changing what a function returns is a major.

## 0.58.0 — 2027-01-02

- New `gateiron-shared/testing/browser` (GN-1710, docs/testing.md): `firefox()` drives a page as a person would, with a wait for
  every change, and `connect()` is the wire to Firefox or Chromium for a driver of a site's own.
- New `contactHandler` in `gateiron-shared/contact` (docs/components.md): the contact form's route, for a site that gives it a way to send mail.
- **Security:** `readContact` refuses an over-long field before reading it. One message of 60,000 `<` held a site's process for 5 seconds.
  Every site with a contact form should update.
- `readContact` gives what was typed, `1 < 2 and 3 > 2` included; it took out whatever looked like a tag. A site that puts a field in HTML
  escapes it.
- `literalTyping`, `asTyped` and the agents' `read_doc` take a time in step with the length of a hostile text. A code fence nobody closed is
  code to the end of the text, as Markdown draws it.
- The package carries its types (`.d.ts`), so a TypeScript site needs no `allowJs`.
- An account menu's entry that is a form has no gap above it.
- A setting's name with no spaces wraps on a narrow screen.
- `initials` keeps an emoji in a name whole.

## 0.57.0 — 2026-12-30

- New `gateiron-shared/testing` (GN-3261, docs/testing.md): `launch('firefox' | 'chromium', { pointer, memory, args, prefs })`
  starts a headless browser for a site's tests, under a memory limit where there is systemd, and ends it with its profile
  on close, exit or a signal. What a killed run left goes at the next launch in any project. Each site keeps its own driver
  for what a test does in the page.

## 0.56.2 — 2026-12-30

- The gate is fetched only when it shows (GN-3620): a browser skips the one the theme hides, and the footer's until it is
  near. A site gets this in `topBar`, `siteFooter` and `page` with nothing to change; one that writes the gate's `<img>`
  itself adds `loading="lazy"`.

## 0.56.1 — 2026-12-30

- `access.js`: a control that lets go of the focus itself (`blur()`, a phone's Done) is not given it back at the next
  change to the page.

## 0.56.0 — 2026-12-30

- New `assets/access.js` (GN-3587, docs/access.md): the focus is given back when a page's script disables, hides or
  removes the control that had it; `GateIronAccess.refuse(field, note)` ties a refusal to its field and
  `GateIronAccess.say(text)` has a screen reader say a change. `page()` includes it; a site with its own shell adds
  `<script src="/brand/access.js" defer></script>`.
- The contact form's focused field has an outline where forced colors take its ring away, and the editor's box has the
  edge every other field has.

## 0.55.0 — 2026-12-30

- New `wayBack` (GN-3128): a link to a GateIron.com page carries the page it was opened from, and GateIron shows Back
  to the site there. `settingsHtml` and `prefsNavHtml` take `from`, the site's ns, and mark their GateIron links; the
  page loads `assets/wayBack.js`. A link the site draws itself takes `data-gi-from`, and one a script opens
  `GateIronWayBack.withBack(href, ns)`.

## 0.54.0 — 2026-12-30

- New `html` and `raw`: a tagged template that escapes every value unless it is its own kind, on the server and, from
  `account.js`, in a page as `GateIronChrome.html` (GN-1724).

## 0.53.1 — 2026-12-26

- `agents`, `mcp`: `maxBody` sets the largest request, 4 MiB unless given (GN-3448).

## 0.53.0 — 2026-12-26

- `agents` (GN-3441): a tool call ends within `callMs` (30 seconds); `run` gets `{ signal }`, which fires at the
  deadline and when the client leaves; at most `maxAtOnce` (8) calls run at once and `maxPerAgent` (4) for one agent,
  the rest waiting up to `waitMs` (5 seconds) and then getting 503. A site with a tool that takes longer raises
  `callMs`. Clients may keep `server/discover` and `tools/list` for five minutes.
- A tool's schema is compiled once. 0.52.3 compiled and kept one at every request for each tool with no `input` or
  whose schema the site builds per request, about 2.5 KB each.
- New `gateiron-shared/mcp`: the endpoint itself, for a site that serves MCP to callers of its own.

## 0.52.3 — 2026-12-26

- `agents`: the MCP endpoint no longer offers `tools.listChanged`, and answers `subscriptions/*` with -32601, so
  clients hold no stream open (GN-3435).

## 0.52.2 — 2026-12-22

- `prefs`: `get` marks the defaults it answers for a person GateIron does not answer for with `unknown: true`; `set`
  for one throws with `.status` 404. Docs: the feed cursor's 410, and the token `agents.check` sees on a REST route.

## 0.52.1 — 2026-12-21

- `prefs` and `sync`: a change kept while an earlier one is being sent is no longer lost; one whose version keeps
  moving stays kept rather than dropped; a set for a person GateIron will not answer for throws again; a 401 keeps the
  change whether or not the person was cached; an unsent change no longer shows over a lock, an age limit or a
  site's own value, nor a default where an organization may set one.

## 0.52.0 — 2026-12-21

- `prefs` and `sync` (GN-3238): `set` while GateIron is unreachable keeps the change with when it was made, answers
  with it (`pending: true`), and sends it at the next poll or set; GateIron keeps whichever change of a key was made
  later. It no longer throws for an outage.
- `agents.check(req, scope?)` (GN-3239): the caller of a site's own REST route, for the same keys and tokens as the
  MCP endpoint, counted toward Last Used.
- `settings`: an `int` preference with `control: 'slider'` draws as a slider (GN-3236).

## 0.51.1 — 2026-12-21

- On a narrow screen the page no longer jumps down a line as the account chip fills in: the empty slot holds the chip's
  width, so the bar is measured as it will be, and a click made as the page loads lands where it was aimed.

## 0.51.0 — 2026-12-21

- `agents`: every caller gets `search_docs` and `read_doc` over the product's public docs (the new `docs` option,
  the product's section key on GateIron.com/docs), then `shared/` and `legal/`, and a line in the instructions
  naming them. `docs: false` turns them off.

## 0.50.0 — 2026-12-21

- `agents` (GN-3197): `tools` may be `async (caller) => Tool[]`, called for each request, and the new `instructions`
  a string or `async (caller) => string`, sent in `initialize` and `server/discover`. The array form works as before.
- `agents`: a caller that sees no tools gets an empty `tools/list`, where it used to get Method not found.

## 0.49.0 — 2026-12-21

- `settings`: the account link reads GateIron Account (`accountLabel`), and the docs give its address as
  `https://GateIron.com/prefs/account?as=<sub>`; GateIron.com's old `/profile?as=` answers 301 there (GN-3167).
- The contracts moved from README into `docs/`, published at https://GateIron.com/docs/gateiron-shared (GN-3136).

## 0.48.1 — 2026-12-20

- `agents`: a response streams, and a stream the client leaves ends, so `subscriptions/listen` never holds a place
  for good (a client that listens for tool changes had stalled, and 1,024 abandoned ones refused every later one).
- `agents`: while GateIron cannot be reached, a call answers 503 with Retry-After, never 401 `invalid_token`, so an
  app keeps a good token.
- `agents`: a resync that finds an agent gone calls `onChange` with `removedAt` set; a feed that answers 410 again
  after a resync stops with an error.
- `agents`: the MCP and metadata paths are matched as the site's router sees them, never normalized.

## 0.48.0 — 2026-12-20

- `gateiron-shared/agents` (GN-3180): a site's whole side of AI agents (GateIron.com's docs/shared/AGENTS-FOR-PRODUCTS.md)
  in one install. It checks `gia_` keys and GateIron's agent JWTs, keeps the agents in memory from the change feed,
  answers `agents/grantable`, reports Last Used, and serves MCP at each scope's address through the official SDK
  (`@modelcontextprotocol/server` 2.6.0, both protocol eras). The site gives its tools and its grantable scopes.

## 0.47.0 — 2026-12-20

- The account menu no longer has a Density control (GN-3165): density is set in Preferences alone. `account.density`
  is ignored, and density.js no longer handles `[data-gi-density-choice]` buttons or fires `gi-density`. A site that
  passed `account.density` can drop it and the save route behind it.

## 0.46.0 — 2026-12-20

- `watchAccount({ onChange(me) })`: called in place of the reload when the tab's account signs out (`me` null) or
  changes, so a site can send a signed-out tab to its own front door (GN-3169). Without it the page reloads, as before.

## 0.45.0 — 2026-12-19

- `.btn-pill`: a small pill button drawn at its own height at every density, its tap target grown to 44px on a touch
  screen by an invisible `::after` (GateIron.com GN-2777). Use it for chips and tags that `.btn-small` made tall.

## 0.44.0 — 2026-12-18

- `theme.js` with no stored choice and none remembered by the browser is Light, not System; an unknown value is
  Light too. System follows the computer only when chosen (GateIron.com GN-2660).

## 0.43.0 — 2026-12-11

- The Density Lab (GateIron.com GN-2806): `data-gi-density="lab1"` to `"lab7"`, far too tight to far too loose, set in one
  browser by `GateIronDensity.lab(step)` (kept in `localStorage` as `gi-density-lab`) in place of the person's density.
  Each step moves control height (24px to 64px), control text (0.75rem to 1.25rem), line height, padding, gaps, corners
  (toward pill) and `main`'s column (the shell to 40rem). README, The Density Lab.
- New tokens, at today's values for Compact, Medium and Cozy: `--gi-control-h` and `--gi-control-min`,
  `--gi-control-text`, `--gi-line`, `--gi-gap`, `--gi-btn-radius`, `--gi-field-radius`, `--gi-column`. `.btn`,
  `main`'s bare buttons, `.btn-small`, fields, labels, `.row-actions`, settings rows' controls and prefsNav's rows read
  them; `main` and the body's line height too.
- density.js puts the layout on `<html data-gi-layout>`: `cards` (Cozy), `rows` (Medium), `tight` (Compact); brand.css's
  layout rules key on it, so the lab's steps follow them. A site's rules on `data-gi-density` still work.
- A field's text may be under 16px with a mouse at a lab step; on a coarse pointer it stays 16px or more.

## 0.42.0 — 2026-12-11

- `sync`'s `gi_role_grant` keeps no `starts_on` or `ends_on`, and drops them from a table 0.41.0 made: a role holds
  until it is removed (GateIron.com GN-2805).

## 0.41.0 — 2026-12-11

- `sync` keeps `gi_role_grant`: a person's roles on a node from the `role_grant` topic and the snapshot's `roleGrants`
  (GateIron.com GN-2799), only those the site's manifest reads; `ns` is `gi` for GateIron's own roles.

## 0.40.1 — 2026-12-11

- `possessive(name)` (`gateiron-shared/possessive`, `/brand/possessive.js` as `GateIronPossessive`): ’s, an apostrophe alone
  after a final s, nothing after a name already possessive.
- The account menu's Density buttons are one Tab stop, on the chosen button; Left and Right move within it.

## 0.40.0 — 2026-12-11

- Density (GN-1880): Cozy, Medium or Compact, a person's GateIron preference for each kind of pointer
  (`ui.densityTouch`, default Cozy; `ui.densityMouse`, default Compact), read from `<html data-gi-density-touch
  data-gi-density-mouse>` by the new `assets/density.js` (in `<head>`, no `defer`), which writes the one in use as
  `data-gi-density` and the pointer as `data-gi-pointer`. `GateIronDensity` `get`, `pointer`, `set`, `use`.
  `page({ densityTouch, densityMouse })` writes them and loads the script; `densityAttrs()` is the same for a site
  with its own shell. README, Layout and Density, is the guide every site follows, with its checklist.
- Account menu: `account.density` (`{ saveUrl }`) shows Cozy, Medium and Compact for the pointer in use; a press
  changes the page, `PATCH`es `{ ns: 'ui', set }` to `saveUrl` and fires `gi-density` on `document`.
- Tokens: a Medium set between Cozy and Compact on `:root[data-gi-density]`, and new `--gi-row-pad-y`,
  `--gi-card-pad`, `--gi-page-pad-top`, `--gi-pair-min` and `--gi-target-min`. Without density.js the pointer
  decides, as before.
- Targets: `--gi-target-min` is 24px, and 44px wherever any pointer is coarse, at every density: `.btn` outside the bar, `main`'s
  bare buttons, fields and selects, the account menu's items and the settings page's choices are at least that tall.
  On a touch screen a `.btn-small` outside the bar is now 44px tall.
- Layout by density: `.gi-sub` (a record's second line, under it at Cozy and beside it at Medium and Compact),
  `.gi-records`/`.gi-record` (cards at Cozy, ruled rows denser), `.gi-split` (a list's detail beside it from 64rem
  at Medium and Compact, 80rem at Cozy), `.row-actions` on one line in a Compact table, `.field-pair` columns from
  `--gi-pair-min`, `.card` and settings rows from the tokens.

## 0.39.1 — 2026-12-11

- Types (GN-2658): JSDoc types on every export (`Tab` from `readTab`, the bar's, footer's and page's options,
  settings rows and categories, the preferences client's answers), checked by `npm run check:types` (TypeScript
  7.0.2, as GateIron.com) in the test workflow. No behavior changes.

## 0.39.0 — 2026-12-11

- Preferences (GN-2741): `gateiron-shared/prefs`, a person's GateIron preferences for a site with no database.
  `createPrefs({ gateiron, clientId, clientSecret, ns, store })` with `start()`, `stop()`, `poll()`,
  `pingHandler`, `prefs.get` and `prefs.set`, as `sync`'s. The cache lives in the site's key-value `store`
  (`get`/`set` of JSON), or in memory. README, Preferences.
- Sync: `prefs` is now `gateiron-shared/prefs` over `gi_pref_cache` and `gi_sync_state`; its calls and tables are
  unchanged. An organization's default or lock, and a resync, no longer mark every cached entry stale: each is
  checked again (`If-None-Match`) at its next read.

## 0.38.1 — 2026-12-10

- Confirmation dialog: centered under a site's universal `margin: 0` reset, which left it at the window's top.
  Use 0.38.1, not 0.38.0.

## 0.38.0 — 2026-12-10

- Confirmation dialog (GN-2715): `assets/confirm.js` and `confirm.css`. `GateIronConfirm({ title, action, cancel, text })`
  opens a native `<dialog>` naming the thing with its action as the button, and answers a Promise of `true` for the
  action, `false` for Cancel, Escape or a click outside. It opens on Cancel and puts the focus back where it was.
  README, Confirmation dialog.

## 0.37.0 — 2026-12-10

- prefsNav: a phone drill-down. `prefsNavHtml(nav, { list })` names the list's own address; on a phone that address
  shows the list alone and every other page a back link (`backLabel`, default "Preferences") in place of the menu
  button. A site marks its own elements `[data-gi-prefs-page]` (hidden on the list screen) and `[data-gi-prefs-list]`
  (hidden on a page). `focusHeading(h1)` focuses a page's heading on a phone. Sites that pass no `list` are unchanged.
- settings: the empty search reads "No preferences match."

## 0.36.2 — 2026-12-10

- Sync: a membership event marks that person's cached preferences stale, so an organization's locks and defaults
  follow them in and out at the next poll.

## 0.36.1 — 2026-12-10

- Sync: a root linked in the feed whose snapshot failed is kept in `gi_sync_state` (`awaiting`) with the cursor
  and snapshotted at the start of the next poll. A 403 for a person's preferences, like a 404, answers the
  defaults and drops that cached entry. Refreshing stale preferences drops an entry GateIron refuses with a 4xx
  and goes on, stopping only when GateIron is unreachable or answers 401 or 429.

## 0.36.0 — 2026-12-10

- Sync (GN-2626, GN-2634): `gateiron-shared/sync`, a site's copy of GateIron's organizations and preferences.
  `createSync({ gateiron, clientId, clientSecret, ns, db })` with `migrate()`, `start()`, `stop()`,
  `pingHandler`, `reconcile()`, `prefs.get` and `prefs.set`. README, The site's copy of organizations and
  preferences.
- Preferences navigation (GN-2706): `assets/prefsNav.js` and `prefsNav.css`, exported as
  `gateiron-shared/prefsNav`, draw GateIron's preferences navigation; a menu button below 48rem.
- Settings (GN-2632): `text` rows, a `source` line, `modified` given by the site, `modes` beside the
  control, `done(true, update)`, `layout: 'list'`, and `fromPrefs`, `prefRow` and `prefUpdate` over
  GateIron's preferences API. Existing pages draw and behave as before.
- `page({ reduceMotion })`, and `data-reduce-motion="on"` in brand.css reducing motion on any device.

## 0.35.1 — 2026-12-06

- brand.css imports `chrome.css?v=0.35.1`; v0.35.0's tag still named 0.34.0 there. Use 0.35.1, not 0.35.0.

## 0.35.0 — 2026-12-06

- Highlights (GN-2654): `--hl-yellow`, `--hl-green`, `--hl-blue`, `--hl-pink` and `--hl-text` have dark-mode
  values (deep colors under light text, each at least 5.9:1) wherever `.gi-dark` or `data-gi-theme="dark"`
  is on the root. Light values are unchanged; the classes stay `hl-*`.

## 0.34.0 — 2026-12-06

- Minify (GN-2649): `gateiron-minify` (`minify.js`, a bin) minifies the scripts and stylesheets a site serves,
  and this package's assets, at Docker build time, in place or into a copy for the site's tests. Each file on
  its own, never bundled; `vendor/`, `*.min.*` and `--skip` paths are left as they are. esbuild 0.28.2 is now a
  dependency. README, Minify at build.
- Editor (GN-2597): the link box is `type="text" inputmode="url"`, so an address typed without `https://` no
  longer leaves the form holding the editor unable to send.
- README: Layout and Density (GN-1878), one section stating the company standard, width by window and density
  by pointer, as the CSS does it today.
- `brand.css` imports this release's `chrome.css`.

## 0.33.0 — 2026-12-05

- Editor and Markdown (GN-2594): NotUserError's editor, for any site. `assets/editor.js` (a module) turns a
  `textarea[data-editor]` into the editor with its row of buttons, writing Markdown to the textarea; the Tiptap
  bundle it loads is `assets/vendor/tiptap/tiptap.min.js`, with `LICENSES.txt`. `configureEditors` takes a site's
  own words and extensions, `mountEditors` wires boxes added later. `markdown.js` (`gateiron-shared/markdown`) draws
  the same dialect on the server: `renderMarkdown`, `createMarkdown`, `literalTyping`, `asTyped`, `taskLines`,
  `shapeOf`, `HIGHLIGHTS`. `markdown.css` and `editor.css` draw them. markdown-it, markdown-it-ins and
  markdown-it-mark are now dependencies.

## 0.32.0 — 2026-12-05

- Reduce Motion Off (GN-2585): every `prefers-reduced-motion: reduce` rule in `brand.css`, `chrome.css` and
  `contact.css` skips a root with `data-reduce-motion="off"`. A site whose person chose Off sets that attribute on
  `<html>` and keeps its motion on a device that asks for less.

## 0.31.0 — 2026-12-03

- Settings (GN-2542): a row whose save fails shows "Could not save. Try again." under its label until that row next
  saves, besides the status a screen reader hears. The word is `failedRowText`; the line is `.gi-settings-failed`.
  `GateIronSettings.say(el, false)` shows it on a `controlHtml` row too.
- `brand.css` imports this release's `chrome.css` (0.30.0's still named 0.29.0).

## 0.30.0 — 2026-12-03

- One rule for a tab naming none (GN-1726): the default is the account signed in or chosen last, and once it signs
  out there is none until another signs in or is chosen; such a tab is signed out, and no tab falls to another
  account. **Breaking:** `readTab` requires `default` (the site's, or `null`) and throws without it; the order of
  `keys` no longer names it. The keys cookie's leading `.` is gone: `assets/tabs.js` reads no default from it, and
  keeps a tab under its prefix while another account is signed in or while its own is signed out.
- **Breaking:** the browser's `mode: 'param'` is gone (every site is on the path); `start` throws for it, and
  `header`, `goneCookie`, `param`, `skipSelector` and `observe` are no longer options. `readTab` still reads `au` and a
  site's header from tabs made before a site moved.

## 0.29.0 — 2026-12-03

- Page width (GN-2453): `--shell` is `clamp(96rem, 48rem + 50vw, 112.5rem)` (was 96rem): the whole
  window to 1536px, 1728px of a 1920px window, 1800px from a 2160px window up, by the window.
  Running text keeps `--gi-measure`.

## 0.28.0 — 2026-12-02

- Density (GN-1881): tokens on `:root` in `chrome.css` for field padding and line height, the space
  above a label and below it, table cell padding and button padding, read by `brand.css`'s fields,
  labels, `th`/`td`, `.btn` and bare buttons. Cozy (the sizes until now) by default and wherever a
  pointer is coarse; Compact where the only pointer is fine and hovers (a mouse): fields about 1.9
  times the text height, a label 0.5rem below the field above it, tighter rows and buttons.
- Form width (GN-1879): `--gi-form-width` is `clamp(36rem, 28.8rem + 24vw, 75rem)` (was 48rem), set
  by the window. Wider than a phone, a date, time, number, select or sized input in a form takes its
  content's width (not in a table cell). `.field-pair` is the mark for fields that are one thing.

## 0.27.0 — 2026-11-16

- Under 13 (GN-2092): `fillAccount` with `account.under13: true` sets `<html data-gi-under13>`, and
  `chrome.css` hides every `[data-gi-adults]` under it. `siteFooter` links take `adults: true`. A site
  marks its shop, prices and sales with `data-gi-adults`.

## 0.26.0 — 2026-11-14

- Settings page (GN-2066): a `controlHtml` row with `resettable: true` gets Modified and Reset.
  `modified: true` draws it marked, `markModified(el, on)` sets the mark after the site's control
  changes, and Reset fires `gi-settings-change` with `{ id, reset: true, done }`; `done(true)` clears
  the mark.

## 0.25.2 — 2026-11-14

- Settings page (GN-2059): a panel (opened with `start`) moves between categories in the panel, with
  no `#` written and no history entry, so a page that routes on `popstate` or `hashchange` is left
  alone; it no longer reads the page's `#`. A page without `start` keeps `#category`.

## 0.25.1 — 2026-11-14

- Settings page (GN-2056 QA): `openCategory()` of a panel with no category open is `''`, not `null`,
  so a redraw after Back stays a panel and keeps its search out of the address.

## 0.25.0 — 2026-11-14

- Contact (GN-2055): `contact.css` draws in role tokens only, so it follows Dark. Text meets 4.5:1 and
  field edges 3:1 (`--field-border`) in both schemes. The fade over the backdrop is the page's `--bg`
  through a mask, and in Dark it never drops below `--image-scrim` (new token: 0 in light, 0.9 in
  Dark), so light text reads over any photo. **Breaking:** `--gi-contact-overlay` (a gradient of fixed
  colours) is gone; `--gi-contact-fade` is the mask in its place. Field labels default to `--text`
  with no shadow; a site whose photo is dark behind them sets `--gi-contact-field-label` and
  `--gi-contact-field-shadow`.
- Settings page (GN-2056): a page opened with `start` keeps its search out of `?q=` and ignores the
  page's own `?q=`; `query` carries a search into a redraw.

## 0.24.1 — 2026-11-14

- Settings page (GN-2054 QA): an action row's button and link are solid (`btn-secondary`); Back from a
  `start` category keeps a site's own `#` and adds no history entry; an action row without an
  `actionLabel` is refused.

## 0.24.0 — 2026-11-14

- Settings page (GN-2052): each row carries `gi-settings-row-<type>`, and the phone's switch layout keys
  on `gi-settings-row-switch`, so a `controlHtml` row holding a switch keeps the stacked layout.
- Settings page (GN-2053): `GateIronSettings.say(el, ok)` announces Saved or Could not save for a
  `controlHtml` row's own save.
- Settings page (GN-2054): `start` opens a category without the address; `openCategory(el)` names the
  open one for a redraw; `range` rows (a slider with its value) and `action` rows (a button firing
  `gi-settings-change` with `action: true`, or a link with `href`).

## 0.23.2 — 2026-11-14

- Settings page (GN-2045 QA): a `#` naming no category, such as the skip link's `#main` or a site's own
  anchor, leaves the open category and the focus alone; it switched to the first category, or to the
  overview on a phone.

## 0.23.1 — 2026-11-14

- Settings page (GN-2045 QA): a row's id is escaped in every attribute it reaches; the description and
  a locked row's reason are the control's `aria-describedby`; a number left empty or outside its
  `min`, `max` or `step` is not sent, and the saved value comes back with Could not save; the browser's
  Back to the overview puts focus in the search box.
- A stored `data-gi-theme="dark"` shows dark without theme.js too.

## 0.23.0 — 2026-11-14

- Theme (GN-2045): `assets/theme.js` gives a site System, Light or Dark, kept per site: the stored choice
  as `<html data-gi-theme>`, else the browser's last choice there; `GateIronTheme.set()` and `get()`.
  **Breaking:** the dark tokens moved from `:root.gi-dark-auto` under `prefers-color-scheme` to
  `:root.gi-dark`, which theme.js sets, and `page({ darkMode })` throws, naming `theme`. The bar's gate
  turns light on a dark bar.
- Settings page (GN-2045): `assets/settings.js` (`gateiron-shared/settings`) and `settings.css`. The
  category sidebar and search, the phone's drill-down, each row's Modified and Reset, locked rows, and
  Saved or Could not save announced; the site keeps and saves the settings.

## 0.22.5 — 2026-11-09

- Path mode: `GateIronTab.adopt(key)` on a tab whose address names an ended key, once that account is the only
  one and the default, drops the old prefix instead of keeping the tab signed out at it (GN-1933).

## 0.22.4 — 2026-11-09

- `brand.css` imports `chrome.css?v=0.22.4`; 0.22.3 still named 0.22.2, so a browser holding that cached copy kept
  the 22rem menu.

## 0.22.3 — 2026-11-09

- The account menu widens to 28rem, so a signed-out row with its Remove keeps a long address on one line
  (GN-1930).

## 0.22.2 — 2026-11-07

- The last tab's `gone=1` beacon is sent when the tab closes, not only when it navigates: Firefox stops
  a closing tab's pagehide listener at its first call into page code, so the listener now makes only
  native calls, and whether another tab of the account is open is worked out as the tabs' messages
  arrive (GN-1817).

## 0.22.1 — 2026-11-07

- The last tab's `gone=1` beacon goes before the tabs' channel is told, so a page torn down as it closes
  still sends it (GN-1817).

## 0.22.0 — 2026-11-07

- `watchAccount({ presenceUrl })`: each tab of the account pings it on load and each minute, hidden or
  not, and the last tab of the account on the site sends a `gone=1` beacon as it goes, for GateIron's
  auto sign-out (GN-1817). Tabs of one account count each other on `<channel>-tabs`.

## 0.21.0 — 2026-11-07

- The account menu lists signed-out accounts too (GN-1814): an entry of `account.accounts` with
  `signedIn: false` is dimmed and says Signed out (`stateLabel`), its href, form or button signing it
  in again, and its `remove` (`{ label?, button }` or `{ label?, form }`) draws a quiet Remove beside
  it. The first two accounts show; More Accounts (`account.moreLabel`) shows the rest in place, the
  list scrolling past a set height. Every row is wrapped in `.gi-account-row`.

## 0.20.7 — 2026-11-07

- `watchAccount`'s `meUrl` defaults to `api/me` on a page with a `<base href>`, so on the path the ask
  goes out as the tab; `/api/me` on a page without one (GN-1799).
- The lint and `rootRelative` pass a file of a static type (`.css`, `.js`, images, fonts, sounds) in
  any folder, not only the STATIC folders and `'/*.css'` entries at the root.
- The README says `GateIronTab`'s address functions take relative addresses too.

## 0.20.6 — 2026-11-07

- The account menu is as wide as its widest account row, up to 22rem, instead of the chip's width
  or 13rem: a narrow bar (a zoomed window) shrinks the chip to its avatar, and each other account's
  name and address wrapped onto three lines.

## 0.20.5 — 2026-11-06

- On the path, the tab's record is the account it last had at each address, prefix or not (GN-1790
  QA). 0.20.4 recorded only addresses without a prefix, so a tab that became B under `/u/<B>/` kept
  an older record of A there, and once A signed out a Reload went to A's prefix, signed out.
- The lint suggests `./` for a root-relative `/`.

## 0.20.4 — 2026-11-06

- On the path, tabs.js keeps each bare address's account in sessionStorage (`<storageKey>.paths`)
  instead of in history state, and calls no `replaceState` as a page loads. 0.20.3's load-time
  `replaceState` broke keyboard use of a select after a navigation in Firefox, and two form-state
  reload tests (NotUserError). Back and Reload behave as in 0.20.3; `history.state` is the site's
  again.
- `pathTab` puts the `<base>` on a plain `res.send(html)`: Express sets the type after it looks.
- The lint follows both branches of `?:`, `||` and `??`; `rootRelative` and the lint skip the page's
  own `<base href="/">`; `rel`, `rootRelative`, `rules` and `STATIC` import by name from an ES module.

## 0.20.3 — 2026-11-06

- On the path, Back or Reload to an entry from before a tab moved under its prefix opens as the tab's
  account, signed in or out, not as the default (GN-1789). tabs.js keeps the account in each history
  entry's state (`gateironTab`, merged into the site's own state) and replaces a bare entry stamped
  with another account with its address under that prefix. A site that kept the tab's key in its own
  sessionStorage for this drops that code.

## 0.20.2 — 2026-11-06

- On the path, `readTab` reads no key from a page's Referer: a page with no prefix is the default's.
  A redirect keeps the Referer of the page before it, and after an account signed out and in again
  that named the ended key, so a Reload showed the tab signed out (GN-1785 QA). Pictures and frames
  still take their page's key from it.

## 0.20.1 — 2026-11-06

- The lint reports a root-relative `meUrl` (watchAccount's), and the README's samples are relative: a
  site on the path passes `meUrl: 'api/me'`.

## 0.20.0 — 2026-11-06

- A tab's account in the path, `/u/<key>/` (GN-1785, NUE-1734). Server: `pathTab({ bare })` takes the
  prefix off before routing, keeps it on every redirect and gives every page `<base href>`;
  `keepPath`, `pathFor`, `withPath`, `stripPath`; `readTab` reads the path first, then `au`, the
  header and the Referer while sites move. Browser: `tabs.js` `mode: 'path'` wraps no request; it
  carries sign-outs between tabs, moves a tab whose account stops being the default under its prefix,
  and keeps `""`, `?…` and `#…` links and history entries on the page.
- `gateiron-shared/eslint`: the rule `gateiron/relative-urls` (`allow`, `calls`), `rootRelative(html)`
  for HTML files, and `rel(path)`.
- The default sign-out form selector is `form[action*="logout"]`, which matches a relative action.

## 0.19.0 — 2026-11-06

- One account per tab, for every site: `assets/tabs.js` (the browser half, `window.GateIronTab`) and
  `gateiron-shared/tabs` (`readTab`, `stripParam`, `withParam`, `keepOnRedirect`, `readList`,
  `cookieName`, `addGone`), from GateIron.com's, NotUserError's and NotHangman's own copies (GN-1677).
  Script navigations go through the Navigation API; `form.submit()`, `window.open`, fetch of a URL
  object, EventSource and sendBeacon carry the key; a background request naming a key not signed in
  here is signed out, never the default.

## 0.18.1 — 2026-11-06

- Each other account in the menu reads "Switch to <name> <address>" to a screen reader (GN-1683).

## 0.18.0 — 2026-11-06

- The account menu draws the other accounts signed in on the browser: `account.accounts`, each with its
  avatar, name and address, as a link, a form or a button, then `account.add` (Add another account)
  and a rule, under the address and above the site's items. The `.gi-account-switch` and
  `.gi-account-rule` styles move here from GateIron.com, so every site draws one menu (GN-1677).

## 0.17.1 — 2026-11-06

- `watchAccount` compares account ids as strings, so an id read from a meta tag matches the number
  `/api/me` answers instead of reloading the page over and over. The README names the CSP
  `connect-src` the ask needs (NUC-1658).

## 0.17.0 — 2026-11-06

- `GateIronChrome.watchAccount({ id, meUrl, channel })` (`assets/account.js`): a page notices a
  sign-out made in another tab, of the site or of any product, and reloads (GN-1654, from
  NotHangman's own copy).

## 0.16.1 — 2026-10-29

- On a screen 30rem wide or less, the account menu spans the window under the bar instead of hanging
  off its left edge (GN-1079, WCAG 2.1 1.4.10 Reflow).

## 0.16.0 — 2026-10-24

- `gateiron-shared/returnTo`: `safeReturnTo(value, fallback = '/')`, the one check of where a sign-in
  sends the browser back to, for the server (`require` or `import`) and the page
  (`assets/returnTo.js`, `GateIronReturnTo.safeReturnTo`). Four sites had four string checks, and
  three let a different trick through (GN-1115, NH-1143, NH-1144, NUC-1145).

## 0.15.1 — 2026-10-14

- The busy spinner turns on a page that loads `chrome.css` alone; its keyframes moved there from
  `brand.css`.

## 0.15.0 — 2026-10-14

- A form marked `data-busy` shows it was sent the moment it is: the pressed submit button reads its
  `data-busy-label` (or the form's, or "Processing…") beside a spinner, every submit button is
  held so it is sent once, and a page the browser brings back is restored (Jeff: a 4-second
  Send Invoice looked like nothing was clicked). A form a page sends by its own script is left alone.
- A pressed button moves down and darkens, quickly; with reduced motion it only darkens.

## 0.14.0 — 2026-10-12

- Every button is solid. `.btn-secondary` now draws as `.btn-primary`, and a bare `<button>` in
  `main` is the solid pill, not an outline (Jeff: consistency, and solid is preferred). Markup
  needs no change; a page that wants a quieter action uses `.btn-quiet`.

## 0.13.4 — 2026-10-09

- A bar nav item may carry `title`, drawn as its link's `title` attribute (a tooltip).

## 0.13.3 — 2026-10-06

- On a narrow screen the nav or a site's own bar buttons stay on the first line, between the
  brand and the account chip, whenever all three fit; they take the second line only when they
  don't. `menu.js` measures and sets `html.gi-bar-fits`, and `--bar-h` follows. Bar padding,
  gaps and the buttons' padding are a little tighter there, so GateIron.com's Software and Shop
  fit from about 375px.

## 0.13.2 — 2026-10-05

- `body.gi-bar-inline` keeps a site's own bar buttons on the first line on a narrow screen, with
  no second row in `--bar-h`. For a site that knows its buttons fit (NotHangman's compact game
  pages); without it, a bar with buttons and no nav puts them on a second line, which the package
  can count.

## 0.13.1 — 2026-10-05

- A site's own bar buttons (`actionsHtml`) sit in `.gi-bar-actions`. On a narrow screen a bar with
  no nav puts them on the second line, as it does a nav, so `--bar-h` is the bar's drawn height
  there too; before, the buttons wrapped wherever they fell and `--bar-h` was a row short.
  Site rules that select `.gi-bar .btn` still match.

## 0.13.0 — 2026-10-05

**Breaking.** `.error` is gone, and the bar and the footer change size with the window's height.

- `.error` is removed; it drew the same box as `.notice notice-error`, which replaces it.
- The bar's height and the footer's mark follow the window's height in straight lines with no
  steps: minimum up to 400px tall, standard from 1024px to 1200px, maximum from 1600px. Bar
  2.5rem / 3.75rem / 4.5rem, footer mark 1.5rem / 2.25rem / 2.75rem; padding, the marks, the
  avatar and buttons in the bar follow, and text keeps rem floors. Tokens `--gi-bar-size-min`,
  `-std`, `-max`, `--gi-footer-size-min`, `-std`, `-max` and the heights `--gi-scale-min-at`,
  `--gi-scale-std-from`, `--gi-scale-std-to`, `--gi-scale-max-at` (README, Bar and footer sizes).
- `--bar-h` is now the bar's height as drawn, nav row included on a narrow screen, for
  `calc(100svh - var(--bar-h))`. It was the bar's minimum height; setting it no longer sizes the bar.
- `gi-compact` holds the bar at its minimum and the classroom footer holds the footer at its
  minimum, in place of their own fixed sizes. `gi-compact` no longer shrinks the footer's mark.
- Wider measures (README, Layout): `main` runs to `--shell`, now 96rem (was 1140px), and a form to
  `--gi-form-width`, 48rem (was 36rem). `.prose` and `main.narrow` stay at 42rem, now
  `--gi-measure`. Running text outside `.prose` runs the page's width.

## 0.12.1 — 2026-10-05

- The contact form's email field turns `--urgent` when `forms.js` flags it; `contact.css`'s field
  rule had outranked `brand.css`'s.

## 0.12.0 — 2026-10-05

The form rules (README, Forms) are in the package. Nothing a site uses changes; GateIron.com's own
copies retire.

- `assets/forms.js`, one file for both sides: in a page, a form marked `data-submit-gate` keeps its
  submit disabled until every required field is valid, and a bad email address is flagged when its
  field is left, in a live region a screen reader announces. On the server,
  `require('gateiron-shared/forms').validEmail` is the same rule (254 characters at most).
- `brand.css` styles `.required-mark`, `.required-note`, `.field-error`, an `aria-invalid` field and
  a `.field-hint` inside a label, all from `--urgent` and `--text-muted`. `.label-hint` is not a
  class here: a hint is `.field-hint`.
- `contactForm()` marks its form `data-submit-gate`, and `readContact()` checks the address with
  `validEmail`. The contact form's Send stays disabled until its fields are valid when the page
  loads `forms.js`, and again after a message is sent.

## 0.11.0 — 2026-10-05

**Breaking.** Every chrome class is renamed to a `gi-` name, raw-HTML options end in `Html`, and
the accent and muted text are darker. A site upgrading changes the names below; an old option name
throws, naming its replacement.

| was | is |
|---|---|
| `skip-link` | `gi-skip-link` (or call `skipLink()`) |
| `topbar` | `gi-bar` |
| `topbar-inner` | `gi-bar-inner` |
| `topbar-spacer` | `gi-bar-spacer` |
| `brand` (bar and footer) | `gi-brand` |
| `wordmark` | `gi-wordmark` |
| `topnav` | `gi-nav` |
| `gate` (the gate's `<img>`) | no class |
| `account-slot` | `gi-account-slot` |
| `account` (`<details>`) | `gi-account` |
| `account is-accent` | `gi-account gi-accent` |
| `who` | `gi-account-who` |
| `role` | `gi-account-role` |
| `avatar` | `gi-avatar` |
| `avatar is-accent` | `gi-avatar gi-accent` |
| `avatar has-img` | `gi-avatar gi-avatar-img` |
| `account-menu` | `gi-account-menu` |
| `meta` (in the menu) | `gi-account-meta` |
| `site-footer` | `gi-footer` |
| `site-footer is-classroom` | `gi-footer gi-footer-classroom` |
| `inner` (in the footer) | `gi-footer-inner` |
| `grid` (in the footer) | `gi-footer-grid` |
| `footer-links` (a `<div>`) | `gi-footer-links` (a `<nav aria-label="Footer">`) |
| `fine-print` | `gi-fine-print` |
| `topBar({ actions })`, `page({ actions })` | `actionsHtml` |
| `topBar({ mark: '<svg…>' })`, footer `brand.mark` raw | `markHtml` (`mark: 'gate'` is unchanged) |
| `page({ body, head })` | `bodyHtml`, `headHtml` |
| menu `form: { hidden }` | `form: { hiddenHtml }` |
| `nav.label` | `navLabel` |

- `assets/account.js` draws the account chip. `chrome.js` renders with it on the server, and a page
  filling the slot after load calls `GateIronChrome.fillAccount(slot, { account } | { signIn })`
  instead of building the markup itself. A menu entry `{ label, button }` is a
  `<button data-gi-action>` the page binds; an entry with the `hidden` attribute stays hidden.
- The account chip has no `aria-label`: a screen reader hears its name and role, then "Account
  menu" (`account.menuLabel`). On a narrow screen the name is hidden from sight, not from the
  reader.
- `menu.js`: ArrowDown and ArrowUp open the menu from the chip and move through it, Home and End
  jump to the ends, and Tab leaving it closes it. Escape returns focus to the chip only from inside
  the menu.
- A bar with a mark and no product name labels its home link (`homeLabel`, default "Home").
- `skipLink({ label, target })`; `page({ skipLabel })`.
- `page({ density: 'compact', bodyClass })` keeps both classes; before, `bodyClass` was dropped.
- Contrast, computed in both schemes by `test/contrast.test.js`: `--accent` is `--clay-dark` and
  `--accent-hover` `--clay-darker` (clay was 4.0:1 as a link and 4.4:1 under white);
  `--ink-lighter`, so `--text-muted`, is `#6b6255` (was 3.9:1 on `--surface-2`); the accented
  avatar is `--clay-dark`; the footer's locality and fine print are 62% cream (were 50% and 45%).
- `--field-border` (default `--text-muted`) edges inputs, selects and textareas in `brand.css`; the
  old edge was 1.8:1.
- The footer is reskinned through `--gi-footer-bg`, `-text`, `-strong`, `-muted` and `-rule`, the
  initials through `--gi-avatar-bg`, `--gi-avatar-accent-bg` and `--gi-avatar-text`; the top of
  `chrome.css` lists every token a site may set.
- `brand.css`'s bare-button and form-submit rules are at zero specificity, so a site's own button
  rule wins without outranking them. A disabled `.btn` or bare button is faded and inert.
- `assets/google-signin.svg`: Google's light pill "Sign in with Google" button, unchanged, under
  Google's terms (`NOTICE`, README).
- The company block's link reads `https://GateIron.com`.

## 0.10.0 — 2026-09-26

- The top bar and the footer span the whole window (28px side padding), so the logo and the
  account menu sit at the window's edges on a wide screen instead of 1140px apart in the middle.
  `--bar-max` restores a cap (`--bar-max: var(--shell)` aligns them with the content column).
  Narrower than about 1200px nothing moves.

## 0.9.1 — 2026-09-25

- The bar and footer set their own text alignment and zero their images' margins, so a page that
  centres its body text or images (Not Hangman) no longer moves them. GateIron.com renders the
  same.

## 0.9.0 — 2026-09-25

- The contact form is a component: `require('gateiron-shared/contact')` gives `contactForm(opts)`
  (the section as HTML), `readContact(body)` (spam, incomplete, too long, or clean fields) and
  `verifyTurnstile(secret, token, ip)`. `assets/contact.css` is scoped to `.gi-contact` and
  reskinned through custom properties; `assets/contact.js` sends in the background, shows the
  answer and keeps a draft. GateIron.com renders it exactly as its own page did.
- README: the rules every shared component meets.

## 0.8.0 — 2026-09-25

- `assets/chrome.css`: the tokens, faces, top bar, account menu, `.btn`, footer and compact rules,
  every rule scoped to a chrome class, for a page with its own layout. `brand.css` imports it
  (versioned) and keeps the element rules, so a page that loads `brand.css` renders as before.
- Generic chrome names (`.brand`, `.account`, `.avatar`, `.topnav`) match only inside the bar or
  the footer, through `:where()`, so their specificity is unchanged.

## 0.7.0 — 2026-09-25

- `assets/menu.js` closes an open account menu on a click outside it or Escape, and returns focus
  to its summary. `page()` includes it; a site with its own shell adds the script tag (README).

## 0.6.0 — 2026-09-24

- `siteFooter` with no `brand`, no `links` and no `finePrint` returns an empty
  string, and with only fine print it draws no empty grid. Before, a site that
  upgraded to 0.5.0 without passing `brand` could get a blank page-wide band
  and not notice. `page()` with no `footer` therefore draws no footer.

## 0.5.0 — 2026-09-24

**Breaking.** Nothing of GateIron's renders unless a site asks for it. The
names and the mark are GateIron, LLC's trademarks and are not under MIT, so
installing the package must not put them on someone else's page.

- `topBar` shows no mark unless passed one; `mark: 'gate'` is GateIron's. With
  no `product` there is no wordmark, and with neither there is no brand link.
- `siteFooter` shows no company block unless passed `brand`. `brand: 'gateiron'`
  is GateIron's; an object `{ href, name, locality, mark }` is anyone's, and
  shows the gate only if its `mark` is `'gate'`.

## 0.4.0 — 2026-09-20

- The line under the name in the account chip is a `<span class="role">`, and
  `account.accent` now puts `.is-accent` on the chip as well as the avatar, so
  an unusual way of being signed in is visible rather than inferred.

## 0.3.0 — 2026-09-20

- The bar wears GateIron.com's own translucent paper tone over a blur, not a
  flat surface colour. `--bar-bg` overrides it.
- The footer is pinned to the end of the page: `body` is a flex column,
  `main` grows, so a short page still ends with the footer at the bottom of
  the window and a long one pushes it below the fold.
- `h1` is 2rem, and `.subtitle` is the large secondary line under it.
- `.field-pair` puts two fields on one line and drops to one when narrow.

## 0.2.0 — 2026-09-20

**Breaking.** The dark theme is now opt-in, the bar and footer changed shape,
and a site that is not GateIron.com must say so.

- `topBar({ mark })` — raw HTML for the product's own mark, `'gate'` for
  GateIron's, `null` for none. Defaults to `'gate'`, so GateIron needs no
  argument and every other site must pass one.
- `siteFooter` now renders GateIron's own footer: the company block with the
  light mark, name and locality on the left, links on the right, fine print
  under a rule. `brand` overrides it, `brand: null` omits it. `byline` is gone;
  `finePrint` takes an array.
- Light unless asked. `page({ darkMode: 'auto' })` adds `.gi-dark-auto` to
  `<html>` and honours the system preference. Anything relying on dark by
  default loses it.
- Bar and footer metrics are GateIron's: 1140px shell, 28px gutters, 40px mark,
  39px avatar, 14px bar padding.

## 0.1.1 — 2026-09-20

Editorial pass over every comment and document in the repository.

## 0.1.0 — 2026-09-20

First release, extracted from NotUserError.

- Palette (paper, ink, clay, pine, ochre), light and dark.
- Fraunces and Hanken Grotesk, self-hosted, with their OFL texts.
- `topBar`, `siteFooter`, `page`, `initials`, `assetUrl`, `esc`.
- Buttons, forms, cards, notices, tables, status and priority badges, the
  account menu.
- Two densities: the default and `gi-compact`.
- Classroom footer variant.

Changed from the NotUserError original:

- Functions take plain data, never an Express `req`.
- CommonJS, with a statically analysable `module.exports`.
- `avatar.is-admin` became `avatar.is-accent`. A role is the consumer's
  vocabulary.
- The stylesheet moved in beside the fonts it references, so one static mount
  serves the package.
