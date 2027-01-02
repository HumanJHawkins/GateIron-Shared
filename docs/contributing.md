---
title: Changing This Package
description: What belongs in gateiron-shared, the rules a component meets, and how a version is released.
group: Building
order: 100
was: scope#what-belongs-here, component-rules#rules-for-a-component, constraints#rules-for-a-component, versioning#versioning
---
# Changing This Package

## What Belongs Here

What every GateIron site must draw or do alike: colour, type, the bar and footer, components, the editor and its
Markdown, one account per tab and its lint, the site's copy of GateIron's organizations and preferences, and a site's
side of AI agents.

Not here:

- A product's own vocabulary. This package knows badges; it does not know what "Waiting" means.
- Anything particular to one school, district or class.
- Anything a site would have to compile. The Tiptap bundle is built here and committed.
- Business logic, storage, transport and rate limits. A component may check its own fields (`readContact`); sending and
  keeping them is the site's.

## Rules for a Component

1. **Plain data in, escaped HTML out.** Never a request object. Raw HTML only through an option whose name ends in
   `Html`.
2. **Its CSS cannot restyle the page it lands in.** Every selector names the component's own classes, which start with
   `gi-`. No element, universal or `:root` rule outside the tokens. `.btn`, `brand.css`'s page vocabulary and the
   editor's classes predate the prefix.
3. **No inline script and no inline handler.** Behaviour is an asset loaded with `defer`, configured by `data-`
   attributes. Sites' policies refuse anything inline.
4. **Every word a user reads is an option,** with GateIron's words as the default.
5. **Reskinned through custom properties,** listed at the top of its stylesheet.
6. **Accessible:** every control labelled, results announced in a live region, focus visible, usable by keyboard alone,
   and never colour alone for a meaning.
7. **Nothing fetched from another origin.** Schools allow-list domains. The one exception is the sign-in's picture
   (`avatarSrc`), sent without a referrer.
8. **No asset address written out.** `assetUrl({ base, version }, name)` builds them all.

The code is CommonJS with no build step, and its types are JSDoc, checked by `npm run check:types`. Keep
`module.exports` a plain list of names, so ES modules can import them by name. `npm pack` writes each file's `.d.ts` from them, for a
TypeScript site, and removes it again.

## Versioning

Changing a token's value is a minor version. Removing a token, renaming a class or changing what a function returns is
a major; before 1.0 it is a minor marked **Breaking** in `CHANGELOG.md`.

To release: bump `version` and the changelog on `main`, tag it `v<version>` and push the tag. Then in GateIron.com run
`node scripts/packages.js publish ../GateIron-Shared`, commit the file it packs and deploy. Its `status` lists each site
still behind, and `status --prune` removes files no site uses.
