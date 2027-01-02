---
title: Buttons, Forms and Dialogs
description: Buttons, tables, form rules, the confirmation dialog, keyboard help, the contact form and the Google button.
group: Building
order: 20
was: buttons-and-tables, forms#forms, confirm#confirmation-dialog, access#keyboard-and-screen-reader-help, contact#contact-form, google-signin#sign-in-with-google
---
# Buttons, Forms and Dialogs

## Buttons

Every button is solid: `.btn` with `.btn-primary` or `.btn-quiet`, and `.btn-small`. `.btn-secondary` draws the same as
`.btn-primary`. `.btn-pill` is a small chip or tag at its own height, with a 44px target on a touch screen.

`brand.css` draws a bare `<button>` inside `main` as the solid pill, at zero specificity, so any rule of the site's own
wins; `.btn` and `.linkish` opt out. `chrome.css` alone leaves bare buttons as the browser draws them.

## Tables

A `.table-wrap` scrolls sideways inside its own box. Make it reachable by keyboard:
`<div class="table-wrap" tabindex="0" role="region" aria-label="Requests">`.

## Forms

Every GateIron form follows these, whether or not it is a shared component.

- No label says "optional". A form with both required and optional fields marks each required label with
  `<span class="required-mark" aria-hidden="true">*</span>`, and puts
  `<p class="required-note"><span class="required-mark" aria-hidden="true">*</span> Required field</p>`
  directly above the first field. A form whose fields are all required shows neither.
- Each required input carries `required`, which is what a screen reader announces.
- The submit button is disabled until every required field is filled and valid.
- A bad email address is flagged under its field ("Enter a valid email address.") when the person leaves the field, not
  while they type, by the same rule the server applies.
- A hint is `class="field-hint"`: a `<span>` inside the label, or a `<p>` under the field.
- A form that takes more than a moment to answer shows at once that it was sent: its button reads what it is doing
  beside a spinner ("Sending Invoice…"), and no button can send it twice.

`assets/forms.js`, loaded with `defer`, does this for a form marked:

| Attribute | |
|---|---|
| `data-submit-gate` | the disabled button and the email check |
| `data-msg-email` | other words for a bad address |
| `data-busy` | the busy button |
| `data-busy-label`, on the form or a button | words other than "Processing…" |

On the server, `require('gateiron-shared/forms').validEmail` is the same check.

## Confirmation Dialog

Every Remove, Delete and Cancel that loses something asks once: a question naming the thing, its action as the button,
and Cancel. Serve `confirm.css` and `confirm.js`.

```js
GateIronConfirm({ title: 'Remove Pat from Mosier Schools?', action: 'Remove' })
  .then(function (yes) { if (yes) { remove(); } });
```

- `title` is the question, `action` its button (default "Continue"), `cancel` the other (default "Cancel"), `text` an
  optional line under the title. All are text, never HTML.
- It answers `true` for the action, and `false` for Cancel, Escape or a click outside.
- Cancel has the focus when it opens, so Enter alone loses nothing.
- A form's submit handler calls `preventDefault()` first, then sends the form itself on `true`.

## Keyboard and Screen Reader Help

`assets/access.js` keeps the place of someone working by keyboard. `page()` includes it; a site with its own shell adds
it to every page, with `defer`.

- When a page's script disables, hides, removes or redraws the control that has the focus, the focus goes back to it
  once it is usable, else to the same button in the next row, the row before, or the heading above. A script that
  sets the focus itself within 60 ms is left alone.
- `GateIronAccess.refuse(field, note)` marks a refused field invalid, describes it with `note` (the element holding the
  words) and focuses it. Changing the field clears that. Fill `note` first.
- `GateIronAccess.say('Copied')` has a screen reader say a change that nothing on screen announces. A message already in
  a `role="status"` element needs no `say`.

## Contact Form

Four fields, a hidden field for bots, optional Cloudflare Turnstile, and a status line. The site keeps its route, its
rate limit and how it sends the mail.

```js
const { contactForm, contactHandler } = require('gateiron-shared/contact');

// the page
html = contactForm({ action: '/contact', title: 'What can we do for you?', turnstileSiteKey: '...' });

// the route
app.all('/contact', express.urlencoded({ extended: false, limit: '256kb' }), limit, contactHandler({
  site: 'Example.com', turnstileSecret,
  send: ({ fields, text }, req) => mail.send({ to: us, subject: fields.subject, text, replyTo: { address: fields.email, name: fields.name } }),
}));
```

`send` throws, or answers `false` where mail is off, and the visitor is told that the message could not be sent. `sent` is the words
for one that was. `readContact` and `verifyTurnstile` are the checks alone, for a route that answers otherwise.

Load `contact.css`, and `contact.js` and `forms.js` with `defer`. Every option is listed above `contactForm` in
`contact.js`, and every custom property at the top of `assets/contact.css`. `backdrop` is an inline style: a site whose
policy forbids those sets `--gi-contact-backdrop` in its own CSS.

## Sign In with Google

`assets/google-signin.svg` is Google's own light pill button. Every GateIron site showing a Google sign-in uses this
file, from the package.

- Use it only on a control that starts Sign in with Google, with `alt="Sign in with Google"`.
- Never edit, recolour, crop or redraw it. Scale it whole.
- Show it at least as prominently as any other third-party sign-in on the page.
- Another wording or theme Google offers is a new file from Google's signin-assets, added here unchanged.

It is Google's trademark, under Google's branding guidelines (developers.google.com/identity/branding-guidelines).
