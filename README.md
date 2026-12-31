# GateIron Shared

What GateIron's sites draw and do alike: palette, type, the gate mark, the top bar, the footer, and the components
pages are built from; one account per tab, and the lint for it; and a site's side of GateIron's organizations,
preferences and AI agents.

## Install

```json
"gateiron-shared": "https://gateiron.com/packages/gateiron-shared-<version>.tgz"
```

`node scripts/packages.js status` in GateIron.com names the newest version and each site's. npm 12 installs an address only with `allow-remote=root` in the site's
`.npmrc` (copied into the image before `npm ci`), which allows the addresses in the site's own package.json alone.
npm 12 also reports esbuild's install script as blocked: leave it so. esbuild is a dependency because
`gateiron-minify` runs at the site's build, and it works without that script.

## Serve the Assets

Everything the pages reference is under `assets/`. One mount:

```js
const path = require('path');
const ASSETS = path.join(path.dirname(require.resolve('gateiron-shared/package.json')), 'assets');
app.use('/brand', express.static(ASSETS, { maxAge: '365d', immutable: true }));
```

Pass the package version as `assets.version` and cache hard. A new release is a
new address.

## Minify at Build

`gateiron-minify` minifies a site's served scripts and stylesheets, and this package's assets, in the
Docker build. The step is optional: every file works unminified.

```dockerfile
COPY webroot ./webroot
RUN npx gateiron-minify webroot node_modules/gateiron-shared/assets
```

`<dir>` alone is minified in place; `<dir>=<copy>` minifies a fresh copy and leaves `<dir>` alone,
for running a site's tests against what production serves. Each `.js`, `.mjs` and `.css` is
minified on its own, never bundled, so imports, an import map and a script's globals keep their
names. Left as they are: anything under a `vendor/` folder, `*.min.js`, `*.min.css`, and each
`--skip <path>` (relative to its `<dir>`), for a served file the server also reads or requires.

## Test

```bash
npm test
npm run check:types
```

## Docs

Published at https://GateIron.com/docs/gateiron-shared.

- [The Bar, Footer and Page](docs/chrome.md)
- [Buttons, Forms and Dialogs](docs/components.md): also tables, keyboard help, the contact form, the Google button
- [Theme and Reskinning](docs/theme.md)
- [Layout and Density](docs/density.md)
- [Editor and Markdown](docs/editor.md)
- [Settings Page and Preferences Navigation](docs/settings.md)
- [One Account per Tab](docs/tabs.md)
- [Links To and From GateIron](docs/links.md): the way back, and where a sign-in returns to
- [Preferences](docs/prefs.md)
- [The Site's Copy of Organizations and Preferences](docs/sync.md)
- [AI Agents](docs/agents.md)
- [Browsers for Tests](docs/testing.md)
- [Changing This Package](docs/contributing.md)

## AI Statement

I use AI where it makes sense, directing it to avoid common AI issues and fixing any that remain.

## License

MIT for the code and its documentation. `NOTICE` says what it does not cover:
GateIron's names and marks wherever they appear, Google's sign-in button, and
any file carrying its own licence or none. Fraunces and Hanken Grotesk ship under the SIL Open Font
License 1.1; both licence texts are in `assets/fonts`.
