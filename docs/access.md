# Keyboard and Screen Reader Help

`assets/access.js`, on every page, keeps the place of someone working by keyboard and speaks for a page's scripts.
`page()` includes it. A site with its own shell adds it once:

```html
<script src="/brand/access.js" defer></script>
```

- When a page's script disables, hides, removes or redraws the control that has the focus, the focus goes back to it
  once it is usable, else to the same button in the next row, the row before, or the heading above. A script that
  sets the focus itself within 60 ms is left alone.
- `GateIronAccess.refuse(field, note)` marks a refused field invalid, describes it with `note` (the element holding the
  words) and focuses it. Changing the field clears that. Fill `note` first.
- `GateIronAccess.say('Copied')` has a screen reader say a change that nothing on screen announces. A message already in
  a `role="status"` element needs no `say`.
