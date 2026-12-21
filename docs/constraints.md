# Constraints

**GateIron has no build step and uses `require()`.** Plain files, CommonJS, no
compile. `eslint` is a dev dependency for the lint's own tests; a site brings its own. The `module.exports` object is statically analysable, so ESM consumers
get named imports.

**Types are JSDoc.** `npm run check:types` runs tsc over every export (`tsconfig.json`), and
`test/types.check.js` holds the mistakes it must catch.

**GateIron builds its chrome by string substitution at serve time, with no
request in scope.** The functions take plain data — never an Express `req`.

**GateIron's CSP sets `script-src-attr 'none'` and forbids inline `<script>`.**
Nothing here emits either. The account menu is a `<details>` element.
`menu.js`, `account.js`, `density.js` and `contact.js` are files served beside the stylesheets, so a site's
policy needs `script-src 'self'`; with `default-src 'none'` and no `script-src`
they are blocked silently and the menu stays open on an outside click.

**Game pages hold the bar at its minimum.** `body.gi-compact`, or
`page({ density: 'compact' })`.

**No asset address is hard-coded.** `assetUrl({ base, version }, name)` builds
them all from the base and version the site passes.

**GateIron fills the account slot client-side from `/api/me`; NotUserError
renders it server-side.** Both draw it with the same code (`account.js`).

**Districts and classrooms allow-list domains, and children's browsers should
not reach third parties.** Fraunces and Hanken Grotesk are in `assets/fonts`
under the SIL Open Font License 1.1, with both licence texts; neither declares a
Reserved Font Name, so the Latin subsets keep their names. Nothing the package
serves fetches from another origin. The one cross-origin request is the
sign-in's picture when a site passes `avatarSrc`, sent without a referrer.

**Colour is never the only carrier of meaning.** Badges state their value in
words; the priority ramp is ordered by weight as well as hue. A skip link
precedes the bar, the active nav item carries `aria-current`, and focus is
visible.

**Every interpolated value is escaped.** Passing a user's name into the bar is
safe.
