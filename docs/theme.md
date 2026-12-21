# Theme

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
