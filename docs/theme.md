---
title: Theme and Reskinning
description: Light, Dark and System, reduced motion, and how a site changes the colors.
group: Building
order: 30
was: reskinning#reskinning
---
# Theme and Reskinning

## Theme

System, Light or Dark, chosen on each site and kept by it. `assets/theme.js` goes in `<head>` without `defer`, so the
first paint is in the chosen theme:

```html
<html lang="en" data-gi-theme="dark">
<script src="/brand/theme.js?v=<version>"></script>
```

- `data-gi-theme` (`system`, `light` or `dark`) is the site's stored choice, written by the server. Without it, the
  choice this browser last made on the site; with neither, Light.
- When the person changes it, the site saves the choice where it keeps its settings and calls
  `GateIronTheme.set('dark')`; `GateIronTheme.get()` reads it.
- `page({ theme: true })` loads the script; `page({ theme: 'dark' })` also writes the stored choice. A page that asks for
  neither is Light.
- Dark puts `.gi-dark` on `<html>`, for a site's own dark rules.
- `page({ reduceMotion })` writes the person's motion setting: `reduce` is `data-reduce-motion="on"`
  (motion reduced whatever the device asks), `full` is `"off"` (kept whatever it asks), `system` nothing.

## Reskinning

Set custom properties, never override rules. The top of `assets/chrome.css` lists them: the role tokens (`--bg`,
`--text`, `--accent` and the rest), which restyle everything that uses them, and the ones for a single component
(`--bar-bg`, `--gi-avatar-bg`, `--gi-footer-bg` and the rest). Change a role, not the palette it is drawn from
(`--paper-*`, `--ink-*`, `--clay-*`, `--pine-*`, `--ochre-*`).

A site that changes a role checks its pairings in both schemes: 4.5:1 for text, 3:1 for a focus ring or a field's edge.
The footer's ground is dark in both, and its gate is the light one.
