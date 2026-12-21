# What belongs here

The presentation layer: colour, type, spacing, the bar, the footer, buttons,
forms, tables, badges, notices, dialogs, the editor and its Markdown, and the
helpers those need. And what
the bar's account menu stands on, which every site must do alike: one account
per tab (`tabs`, both halves) and its lint (`eslint`). And the site's copy of
GateIron's organizations and preferences (`sync`, and `prefs` for a site that keeps only
preferences), which every site keeps alike.

Not here:

- **A product's vocabulary.** NotUserError maps ticket statuses to badge tones
  in its own `src/ui.js`. This package knows badges; it does not know what
  "Waiting" means.
- **Any school-, district- or class-specific value.**
- **Anything requiring a build step.** The Tiptap bundle is built here and
  committed; a site serves it as it is.
- **Business logic, database helpers, auth, date maths,** except the two checks a sign-in page
  shares with its server, `validEmail` and `safeReturnTo`, and the tab rules ([One account per tab](tabs.md)), which hold no
  accounts and read no database: where accounts are kept stays each site's. A second kind of
  shared code gets a second package, so a site can upgrade one without taking
  the others. A component's check of its own fields (`readContact`) is part of
  the component; sending, storing and throttling are not.
