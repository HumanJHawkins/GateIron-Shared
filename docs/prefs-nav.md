# Preferences navigation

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

A site passes `from`, its ns, so its links to GateIron carry the way back ([Back from GateIron](way-back.md)).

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
