# Confirmation dialog

Every Remove, Delete and Cancel that loses something asks once, in one dialog: a question naming the
thing, its action as the button, and Cancel. `assets/confirm.js` builds it on the native `<dialog>`;
`confirm.css` draws it over `chrome.css` or `brand.css`.

```html
<link rel="stylesheet" href="/brand/confirm.css?v=0.38.1">
<script src="/brand/confirm.js?v=0.38.1" defer></script>
```

```js
GateIronConfirm({ title: 'Remove Pat from Mosier Schools?', action: 'Remove' })
  .then(function (yes) { if (yes) { remove(); } });
```

- `title` is the question, `action` its button (default "Continue"), `cancel` the other (default
  "Cancel"), `text` an optional line under the title. All are text, never HTML.
- It answers `true` for the action, `false` for Cancel, Escape or a click outside.
- Cancel has the focus when it opens, so Enter alone loses nothing. Tab stays inside it, the page
  beneath is inert, and the focus goes back where it was when it closes.
- A form's submit handler calls `preventDefault()` first, then sends the form itself on `true`.
