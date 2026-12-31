---
title: Browsers for Tests
description: How a site's tests start a headless Firefox or Chromium that is limited in memory and gone afterwards.
group: Building
order: 98
---

# Browsers for Tests

`gateiron-shared/testing` starts a headless Firefox or Chromium for a site's tests. The site's own driver connects to it and
does what a test does in a page.

```js
const { launch } = require('gateiron-shared/testing');
const b = await launch('chromium', { pointer: 'mouse' });   // null where it is not installed: skip the test
const ws = new WebSocket(b.url);
await b.close();
```

| Option | |
|---|---|
| `pointer` | `'mouse'` or `'touch'`, for a page's `(pointer)` and `(hover)` rules; headless has neither |
| `memory` | the browser's limit, `'2G'` unless given; `null` for none. A test already under a limit shares that one. Needs systemd; elsewhere there is no limit |
| `args` | more arguments for the browser |
| `prefs` | Firefox's preferences |

`url` is the first page's DevTools address in Chromium, and the WebDriver BiDi address in Firefox: add `/session`.
`FIREFOX` and `TEST_BROWSER` name another program.

The browser and its profile go on `close()`, when the test's process exits, and on Ctrl-C. What a killed process left goes at
the next `launch` on the computer, in any project that uses this; a running test's browser is never touched. `sweep()` does
that alone.

At its limit a browser loses a page (Chromium's `Inspector.targetCrashed`), or ends and its WebSocket closes: have the driver
fail the test then, rather than wait.
