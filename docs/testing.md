---
title: Browsers for Tests
description: How a site's tests start a headless Firefox or Chromium that is limited in memory and gone afterwards.
group: Building
order: 98
---

# Browsers for Tests

`gateiron-shared/testing/browser` starts a headless Firefox or Chromium for a site's tests and drives it, with nothing to
install. It needs Node 22 or later; `launch` alone, and the rest of the package, Node 20.

```js
const { firefox, KEY } = require('gateiron-shared/testing/browser');
const page = await firefox({ pointer: 'mouse' });   // null where it is not installed: skip the test
await page.go(base + '/list');
await page.click('#add');
await page.until('document.querySelectorAll("li").length === 3', 'the new row');
await page.keys(KEY.ctrl, 'b');
await page.close();
```

`firefox()` answers the driver of an open tab: `go`, `reload`, `back`, `eval(expression)`, `until(expression, what, ms)`,
`loaded()` (take it before the click that navigates, await it after), `click(selector)`, `type(text)`, `keys(...held)`, `mouse(steps)`,
`size(width, height)`, `shot(file, width)`, `cookie(name, value, domain)`, `errors()` and `preload(fn)`. `tab()` opens another with the
same cookies.

`connect('firefox' | 'chromium')` is the wire alone: `send(method, params)`, which answers the result or rejects, `on(event, fn)` and
`close()`. Firefox speaks WebDriver BiDi. Chromium speaks it only through a driver program of its own, so here it is the DevTools
protocol of its first page. Once the browser or that page is gone every `send` rejects.

`launch`, from `gateiron-shared/testing`, only starts one, for a driver of your own. All three take these options:

| Option | |
|---|---|
| `pointer` | `'mouse'` or `'touch'`, for a page's `(pointer)` and `(hover)` rules; headless has neither |
| `memory` | the browser's limit, `'2G'` unless given; `null` for none. A test already under a limit shares that one. Needs systemd; elsewhere there is no limit |
| `args` | more arguments for the browser |
| `prefs` | Firefox's preferences |

`launch`'s `url` is the first page's DevTools address in Chromium, and the WebDriver BiDi address in Firefox: add `/session`.
`FIREFOX` and `TEST_BROWSER` name another program.

The browser and its profile go on `close()`, when the test's process exits, and on Ctrl-C. What a killed process left goes at
the next `launch` on the computer, in any project that uses this; a running test's browser is never touched. `sweep()` does
that alone.

At its limit a browser loses a page (Chromium's `Inspector.targetCrashed`), or ends and its WebSocket closes: a driver of your
own fails the test then, rather than wait.
