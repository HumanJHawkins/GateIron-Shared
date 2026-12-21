# Layout and Density

The company standard for every GateIron site: width by the window, density by the person and their
pointer. Every site supports it; the checklist at the end is what a site's pages are reviewed against.

## Width by window

Every GateIron page uses the window it is given. A page that leaves most of a wide window empty
does so because of what it holds, not by default.

- Running text keeps a reading measure: `.prose` and `main.narrow`, `--gi-measure` (42rem).
- Tables, grids, boards and lists of records take the width there is: `main` runs to `--shell`,
  `clamp(96rem, 48rem + 50vw, 112.5rem)`: the whole window to 1536px, 1728px of a 1920px window, and
  1800px from a 2160px window up, as Amazon's search results do. A page that needs more sets its own
  `main { max-width: none }`.
- A form is a column `--gi-form-width` wide: `clamp(36rem, 28.8rem + 24vw, 75rem)`, about 60% of a
  1280px window, 48% of 1920px and 42% of 2560px, by the window, never the screen. Fields that are
  one thing (first and last name; city, state and ZIP) go in a `.field-pair`, which sets them side by
  side as the form widens; unrelated fields never share a line. Wider than a phone, a short field (a
  date, time, number, select, or an input given a `size`, as a code is) is as wide as what it holds.
  A phone keeps one column.
- A dialog or a settings page is as wide as its content needs.
- A breakpoint is the window's width (`min-width` in rem) or, for a component placed in different
  columns, its container's (`container-type: inline-size` and `@container`). Never the screen's size,
  which a browser cannot know (a CSS inch is always 96px).

## The Density setting

Density is a person's GateIron preference, one value per account across every GateIron site, kept
separately for each kind of pointer so a change on a phone never changes the desktop:

| Key | Label | Default |
|---|---|---|
| `ui.densityTouch` | Density on Touch Screens | `cozy` |
| `ui.densityMouse` | Density with a Mouse | `compact` |

Each is `cozy`, `medium` or `compact` (Cozy, Medium, Compact), scope `person`, no per-site value.
GateIron.com holds them (Preferences > Display); a site reads them with the
person's other preferences (`prefs.get(sub)` in `gateiron-shared/prefs` or `sync`: `values['ui.densityTouch'].value`)
and writes them with `prefs.set(sub, { set: { 'ui.densityMouse': 'medium' } })`, never with `here`.
Signed out there is no value and no control, and nothing is stored in the browser: each pointer's
default applies.

The pointer is a mouse where the primary pointer is fine and hovers and no pointer is coarse
(`(pointer: fine) and (hover: hover)`, not `(any-pointer: coarse)`); everything else, a touchscreen
laptop and a tablet with a mouse included, is touch (SAP Fiori: touch is Cozy, mouse Compact). The
browser decides it, never the server.

## Reading it on a page

The server writes the person's two values on `<html>`; `assets/density.js`, loaded in `<head>`
without `defer`, picks the one for the pointer in use before the first paint, writes it as
`data-gi-density`, and follows the device when its pointer changes.

```html
<html lang="en" data-gi-density-touch="cozy" data-gi-density-mouse="medium">
<script src="/brand/density.js?v=0.44.0"></script>
<!-- density.js adds data-gi-density="medium" data-gi-layout="rows" data-gi-pointer="mouse" -->
```

- `page({ densityTouch, densityMouse })` writes both and loads the script. A site with its own shell
  writes `densityAttrs({ densityTouch, densityMouse })` (`require('gateiron-shared')`) into its
  `<html>` tag and loads `density.js` itself. Leave a value off for a signed-out page.
- A page drawn before the person is known (a cached page filled by `/api/me`) calls
  `GateIronDensity.use({ touch, mouse })` once it knows them.
- `GateIronDensity.get()` is the density shown, `pointer()` is `touch` or `mouse`, and
  `set(value, pointer)` changes it live (a site's own Preferences page calls it after a save).
- Without the script, `chrome.css` falls back to Compact for a mouse and Cozy otherwise.

## The tokens

`chrome.css` sets these on `:root` for each density; `brand.css`'s rules read them, and a site's own
control or layout that should follow the density reads them too.

| Token | Cozy | Medium | Compact | Used for |
|---|---|---|---|---|
| `--gi-field-pad-y` / `-x` | 0.55rem / 0.7rem | 0.375rem / 0.6rem | 0.2rem / 0.5rem | an input's, select's or textarea's padding |
| `--gi-field-line` | 1.55 | 1.45 | 1.35 | a field's line height (about 44, 37 and 30px tall) |
| `--gi-label-space` | 1.1rem | 0.8rem | 0.5rem | above a label, from the field before it |
| `--gi-label-gap` | 0.3rem | 0.22rem | 0.15rem | between a label and its field |
| `--gi-cell-pad-y` / `-x` | 0.55rem / 0.7rem | 0.42rem / 0.65rem | 0.3rem / 0.6rem | a table cell |
| `--gi-btn-pad-y` / `-x` | 0.55em / 1.2em | 0.45em / 1.1em | 0.35em / 1em | a button |
| `--gi-row-pad-y` | 0.9rem | 0.65rem | 0.4rem | a list's or settings page's row |
| `--gi-card-pad` | 1.1rem 1.2rem | 0.9rem 1rem | 0.7rem 0.85rem | a `.card` or `.gi-record` |
| `--gi-page-pad-top` | 2rem | 1.6rem | 1.25rem | above `main`'s content |
| `--gi-pair-min` | 14rem | 12rem | 10rem | the least width of a field in a `.field-pair` |
| `--gi-target-min` | 24px; 44px wherever any pointer is coarse | | | a target's least height, at every density |
| `--gi-control-h` | 0 | 0 | 0 | a button's or field's least height above `--gi-target-min`; `--gi-control-min` is the larger of the two |
| `--gi-control-text` | 1rem | 1rem | 1rem | a field's text; a button's is 0.95 of it, a label's 0.93, `.btn-small`'s 0.85 |
| `--gi-line` | 1.55 | 1.55 | 1.55 | body text's line height |
| `--gi-gap` | 0.5rem | 0.5rem | 0.5rem | between controls on a row (`.row-actions`) |
| `--gi-btn-radius` / `--gi-field-radius` | pill / `--radius` | | | a button's and a one-line field's corners |
| `--gi-column` | `--shell` | | | `main`'s widest |

A site that changes one sets it under `:root[data-gi-density="..."]`, so the other densities keep theirs.

## Layout by density

Density changes layout, not only spacing. density.js names the layout for the density on
`<html data-gi-layout>`: `cards` at Cozy, `rows` at Medium, `tight` at Compact (and the lab's steps:
`tight` at 1 and 2, `rows` at 3, `cards` from 4). Each pattern below keys on it; a site's own follows
the same shape.

- **A record's second line** (`.gi-sub`): an address under a name, a date under a title. Under it at
  Cozy, beside it at Medium and Compact, so a row is one line and a screen holds more rows.

  ```html
  <td>Ada Lovelace <span class="gi-sub">ada@example.com</span></td>
  ```
- **Fields that are one thing** (`.field-pair`) share a line from `--gi-pair-min` each, so Compact
  puts three or four on a line where Cozy puts two.
- **Table rows** take `--gi-cell-pad-*`; a row's own actions (`.row-actions`) sit in its last cell,
  never revealed by hover alone, and at Compact stay on the row's line. One or two actions show as
  buttons in the row; more go in a menu (IBM Carbon).
- **A list of records** (`ul.gi-records` of `li.gi-record`): a card each at Cozy, ruled rows at Medium
  and Compact.
- **A list and its detail** (`.gi-split` holding `.gi-split-list` then `.gi-split-detail`): the detail
  opens under the list at Cozy and on a narrow window, beside it from a 64rem window at Medium and
  Compact and from 80rem at Cozy, so picking a row never hides the list.

  ```html
  <div class="gi-split"><section class="gi-split-list">...</section><aside class="gi-split-detail">...</aside></div>
  ```
- **Settings rows** (gateiron-shared `settings`) take `--gi-row-pad-y`: label beside control wider than
  48rem, label over control narrower.
- **Your own**: with a container query where the component sits in different columns.

  ```css
  .orders { container-type: inline-size; }
  @container (min-width: 50rem) {
    :root[data-gi-layout="tight"] .order { display: grid; grid-template-columns: 1fr 8rem 8rem auto; }
  }
  ```

Labels stay above their fields at every density on a form a person fills in; beside the field only on a
settings row, which sets one value.

## The Density Lab

Seven steps from far too tight (`lab1`) to far too loose (`lab7`), for choosing where Compact,
Medium and Cozy sit. `GateIronDensity.lab('lab3')` shows a step in this browser alone, on every page
and in place of the person's density, until `lab(null)`; it is kept in `localStorage` under
`gi-density-lab`, and `lab()` answers the step shown. A site gives it to its admins only.

| Step | Control | Control text | Line | Gap | Corners (button, field, card) | Column |
|---|---|---|---|---|---|---|
| 1 | 24px | 0.75rem | 1.25 | 0.2rem | 3px, 2px, 2px | `--shell` |
| 2 | 30px | 0.85rem | 1.35 | 0.35rem | 6px, 4px, 5px | `--shell` |
| 3 | 36px | 0.94rem | 1.45 | 0.5rem | 10px, 6px, 8px | `--shell` |
| 4 | 44px | 1rem | 1.55 | 0.75rem | 16px, 10px, 10px | 90rem |
| 5 | 50px | 1.08rem | 1.65 | 1rem | pill, 16px, 14px | 70rem |
| 6 | 56px | 1.16rem | 1.75 | 1.3rem | pill, pill, 18px | 54rem |
| 7 | 64px | 1.25rem | 1.85 | 1.7rem | pill, pill, 24px | 40rem |

Every other token in the table above moves with them (`chrome.css`). Compact is nearest step 2,
Medium step 3 and Cozy step 4. The lab moves control text; on a coarse pointer a field's text stays
16px or more.

## What never changes

- Text size. Body text is 16px at every density, and an input's text never drops below 16px on a
  touch screen (iOS Safari zooms the page on focusing smaller text). Compact, Medium and Cozy move
  space, never type; the lab's steps move control text too.
- The target floor: 24 by 24 CSS px for anything clickable (WCAG 2.2, 2.5.8), and 44px wherever any
  pointer is coarse (WCAG 2.5.5; Apple's 44pt), whatever the person chose. `--gi-target-min` holds it
  for every `.btn` outside the bar, `main`'s bare buttons, every field and the account menu's items; a site's own control reads it too.
  On a touch screen Compact tightens the space between controls, not the controls.
- Anything shown on hover also shows on focus, and is always shown on a touch screen.
- A dialog, a picker or a menu that pops up keeps its own size (Angular Material).
- One density per page: never a Compact table inside a Cozy page.

## Checklist for a site's pages

1. Signed in, the page's `<html>` carries `data-gi-density-touch` and `data-gi-density-mouse` from
   the person's preferences, and loads `density.js` in `<head>`; signed out it carries neither.
2. The site's Preferences page, if it has its own, follows a change at once (`GateIronDensity.set`).
3. Every hard-coded padding, gap or row height on a form, table, list or toolbar reads a token above.
4. At Compact on a 1440px window, the page's main list or table shows a row per line, with its second
   line beside (`.gi-sub`) and its actions in the row.
5. At Cozy on a 390px window under touch, every button, field and menu item is at least 44px tall.
6. No text changes size between densities; no input's text is under 16px.
7. Nothing needs hover to be found.
8. Screenshot each main page at 1440 and 390 wide at Cozy and at Compact, and compare.
