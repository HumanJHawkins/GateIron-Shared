# Contact form

The section GateIron.com's `/contactForm` wears: backdrop, heading, the four fields, a hidden field
for bots, optional Cloudflare Turnstile, and a status line. The site keeps its route, its rate
limit, its mail transport and the words it answers with.

```js
const { contactForm, readContact, verifyTurnstile } = require('gateiron-shared/contact');

// the page, at serve time
html = contactForm({
  action: '/contact',
  title: 'What can we do for you?',
  placeholder: 'If requesting custom colors or a quote, please give as much detail as possible.',
  backdrop: '/image/valley.jpg',
  turnstileSiteKey: '...',
});

// the route
const got = readContact(req.body);          // { spam } | { problem } | { fields }
if (got.spam) return res.json({ message: 'Sent.' });
if (got.problem) return res.status(400).json({ error: myWords[got.problem] });
if (!await verifyTurnstile(secret, req.body['cf-turnstile-response'], req.ip)) ...
// send got.fields your own way; answer { message } or { error }
```

```html
<link rel="stylesheet" href="/brand/contact.css">
<script src="/brand/contact.js" defer></script>
```

The options are listed above `contactForm` in `contact.js`; the look is reskinned through the
custom properties listed at the top of `assets/contact.css`. `backdrop` is set as an inline style;
a site whose policy forbids inline styles sets `--gi-contact-backdrop` in its own CSS instead.
