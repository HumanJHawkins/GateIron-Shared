# GateIron Shared

The presentation layer GateIron's sites share: palette, type, the gate mark,
the top bar, the footer, and the components pages are built from — buttons,
forms, tables, badges, notices, the account menu. With it, the browser contract
every site applies alike: one account per tab, and the lint that keeps a site's
addresses in step with it.

## Install

```json
"gateiron-shared": "https://gateiron.com/packages/gateiron-shared-0.52.1.tgz"
```

GateIron.com serves each version as a file at `https://gateiron.com/packages/gateiron-shared-<version>.tgz`; a
site installs the newest by its address. npm 12 installs an address only with `allow-remote=root` in the site's
`.npmrc` (copied into the image before `npm ci`), which allows the addresses in the site's own package.json alone.
npm 12 also reports esbuild's install script as blocked: leave it so. esbuild is a dependency because
`gateiron-minify` runs at the site's build, and it works without that script.
`node scripts/packages.js status` in GateIron.com names the newest and each site's version.

## Serve the assets

Everything the chrome references lives under `assets/`, including the
stylesheet, whose `@font-face` rules resolve relative to itself. One mount:

```js
const path = require('path');
const ASSETS = path.join(path.dirname(require.resolve('gateiron-shared/package.json')), 'assets');
app.use('/brand', express.static(ASSETS, { maxAge: '365d', immutable: true }));
```

Pass the package version as `assets.version` and cache hard. A new release is a
new address.

## Minify at build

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
esbuild is pinned in this package's dependencies.

## Test

```bash
npm test
npm run check:types
```

## Docs

Each contract a site builds against has its own page, published at https://GateIron.com/docs/gateiron-shared.

- [The Bar, Footer and Page](docs/chrome.md): `topBar`, `siteFooter`, `page`, the account menu and its slot, bar and footer sizes
- [One account per tab](docs/tabs.md): `gateiron-shared/tabs`, `assets/tabs.js` and the lint
- [Contact form](docs/contact.md)
- [Theme](docs/theme.md)
- [Settings page](docs/settings.md)
- [Preferences navigation](docs/prefs-nav.md)
- [Back from GateIron](docs/way-back.md): the site's links to GateIron.com pages, and Back to the site there
- [Confirmation dialog](docs/confirm.md)
- [Editor and Markdown](docs/editor.md)
- [Reskinning](docs/reskinning.md)
- [Layout and Density](docs/density.md)
- [Buttons and Tables](docs/buttons-and-tables.md)
- [Sign in with Google](docs/google-signin.md)
- [Forms](docs/forms.md)
- [Keyboard and Screen Reader Help](docs/access.md)
- [Where a sign-in returns to](docs/return-to.md)
- [Preferences](docs/prefs.md): `gateiron-shared/prefs`
- [The site's copy of organizations and preferences](docs/sync.md): `gateiron-shared/sync`
- [AI agents](docs/agents.md): `gateiron-shared/agents`
- [Rules for a shared component](docs/component-rules.md)
- [Constraints](docs/constraints.md)
- [What belongs here](docs/scope.md)
- [Versioning](docs/versioning.md)

## AI Statement

I use AI where it makes sense, directing it to avoid common AI issues and fixing any that remain.

## License

MIT for the code and its documentation. `NOTICE` says what it does not cover:
GateIron's names and marks wherever they appear, Google's sign-in button, and
any file carrying its own licence or none. Fraunces and Hanken Grotesk ship under the SIL Open Font
License 1.1; both licence texts are in `assets/fonts`.
