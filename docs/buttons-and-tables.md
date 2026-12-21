# Buttons and Tables

## Buttons

`.btn` with `.btn-primary` or `.btn-quiet`, and `.btn-small`, is the button everywhere, chrome and
page (`.btn-pill` for a small chip or tag: its own height, a 44px target on a touch screen); a disabled one is faded and inert. Buttons are solid: `.btn-secondary` draws the same as
`.btn-primary`, and no button is an outline. `brand.css` also makes every bare `<button>` inside
`main` the solid pill, at zero specificity, so any rule of the site's own wins; `.btn` and
`.linkish` opt out. `chrome.css` alone
leaves bare buttons as the browser draws them.

## Tables

A `.table-wrap` scrolls sideways inside its own box. Make it reachable by keyboard:
`<div class="table-wrap" tabindex="0" role="region" aria-label="Requests">`.
