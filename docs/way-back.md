# Back from GateIron

A site's link to a GateIron.com page (Account, Display and Accessibility, its own Preferences section) opens in the
same tab. With the way back on the link, GateIron shows Back to the site, by the name in its manifest, at the top of
Preferences and the account pages while the person moves between them, and the link returns to the page they left.

```html
<script src="/brand/wayBack.js" defer></script>
<a href="https://GateIron.com/prefs/ui?as=<sub>" data-gi-from="nue">Display and Accessibility</a>
```

- Load `wayBack.js` on every page with such a link. As a link marked `data-gi-from` (the site's ns) is used, it adds
  `?from=<ns>&back=<the page's address, its query and # included>`.
- `settingsHtml` and `prefsNavHtml` take `from: '<ns>'` and mark the GateIron links they draw.
- A page a script opens: `location.href = GateIronWayBack.withBack(href, '<ns>')`. On the server,
  `require('gateiron-shared/wayBack').withBack(href, ns, back)`, where `back` is the page's whole address.
- GateIron takes `back` only on the origin of one of the site's sign-in client's redirect URIs, up to 2000
  characters, and shows nothing for any other.
