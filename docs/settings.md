---
title: Settings Page and Preferences Navigation
description: The settings page every site draws alike, and the navigation it shares with GateIron.
group: Building
order: 60
was: prefs-nav#preferences-navigation
---
# Settings Page

Every GateIron site's preferences look and work alike: a sidebar of categories with a search box, one
category beside it, and below 48rem the categories as a list that opens one at a time with a back link.
`assets/settings.js` draws it and runs it; it holds no settings and saves nothing.

```js
const { settingsHtml } = require('gateiron-shared/settings');   // in a page: GateIronSettings.settingsHtml
settingsHtml({
  accountHref: 'https://GateIron.com/prefs/account?as=' + encodeURIComponent(sub),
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
- `accountHref` adds "GateIron Account": GateIron.com's Account page, as the tab's account
  (`?as=<sub>`), for everything about the account itself. A site's page holds only its own settings.
- `from`, the site's ns, gives that link and any `action` row's link to GateIron the way back
  ([Back from GateIron](links.md#back-from-gateiron)).
- The words are options, with these defaults: `title` Preferences, `searchLabel` Search preferences,
  `navLabel` Categories, `emptyText` "No preferences match.", `resetLabel` Reset, `modifiedLabel` Modified,
  `savedText` Saved, `failedText` Could not save, `failedRowText` "Could not save. Try again." (shown under a row whose
  save failed), `modeLabel` Applies as, `accountLabel` GateIron Account, `backLabel` the title.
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
  with its own navigation ([below](#preferences-navigation)). Each row's element has its `id` as its id, and a
  `#` naming a row or a category is scrolled to and focused.
- `fromPrefs(answer, opts)` turns an answer of GateIron's preferences API (`GET api/prefs/values`, or with
  `org: true` an organization's) into categories; `here: true` is the per-site view of a `ui` key.
  An `int` key with `control: 'slider'` and both ends is a `range` row. `prefRow(key, opts)` is one row, and `prefUpdate(key, opts)` the update for `done`. The source lines,
  modes and Other are `words` (`PREF_WORDS` lists them); `choiceLabels: { key: { choice: label } }`
  names choices, which otherwise show capitalized.

## Preferences Navigation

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

A site passes `from`, its ns, so its links to GateIron carry the way back ([Back from GateIron](links.md#back-from-gateiron)).

A page that has an address of its own for the list opens it on a phone as a phone's settings do, the list
first and then each page:

```js
prefsNavHtml(nav, { list: 'prefs', current: 'prefs' });      // the list's own address: the list is the screen
prefsNavHtml(nav, { list: 'prefs', current: 'prefs/ui' });   // any other page: "‹ Preferences" back to it
```

Below 48rem the list's address shows the list alone, in large rows, and hides the page's
`[data-gi-prefs-page]`; every other page shows a back link (`backLabel`, Preferences) in place of the
button and hides its `[data-gi-prefs-list]`, such as a search box kept with the list. Above 48rem nothing changes.
`focusHeading(h1)`, called once a page is drawn, gives its heading the focus on a phone.
