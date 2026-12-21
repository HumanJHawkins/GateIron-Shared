# Forms

Every GateIron form follows these, whether or not it is a shared component.

- No label says "optional".
- A form with both required and optional fields marks each required label with a red asterisk,
  `<span class="required-mark" aria-hidden="true">*</span>`, and puts
  `<p class="required-note"><span class="required-mark" aria-hidden="true">*</span> Required field</p>`
  directly above the first field. A form whose fields are all required shows neither.
- Each required input carries `required`; that is what a screen reader announces.
- The submit button is disabled, and looks it, until every required field is filled and valid.
- An email address is checked in the browser by the same rule the server applies. A bad one is
  flagged under its field ("Enter a valid email address.") when the person leaves the field, not
  while they type.
- A hint is `class="field-hint"`: a `<span>` inside the label ("(for age-gated content)"), or a
  `<p>` under the field.

- A form that takes more than a moment to answer shows it was sent at once: its button reads what
  it is doing beside a spinner ("Sending Invoice…"; "Processing…" by default) and no button can
  send it twice.
- A pressed button moves down and darkens, so a click is seen before the page answers.

`assets/forms.js` does the browser half: serve it and load it with `defer`, then mark a form
`data-submit-gate` (and `data-msg-email` for other words), and `data-busy` (with `data-busy-label`
on the form or a button for words other than "Processing…"). The server half is the same file:
`require('gateiron-shared/forms').validEmail`. `brand.css` styles the marks, the hint and the error,
which is announced to a screen reader when it appears. `contactForm()` follows these rules.
