# Sign in with Google

`assets/google-signin.svg` is Google's own light pill button, unchanged from Google's
signin-assets. Every GateIron site showing a Google sign-in uses this file, served from the package
(`assetUrl(assets, 'google-signin.svg')`), not a copy of its own.

- Use it only on a control that starts Sign in with Google, with `alt="Sign in with Google"`.
- Never edit, recolour, crop or redraw it. Scale it whole.
- Show it at least as prominently as any other third-party sign-in on the page.
- Another wording or theme Google offers ("Continue with Google", dark, neutral) is a new file from
  Google's signin-assets, added here unchanged.

It is Google's trademark, not MIT; `NOTICE` says so, and Google's branding guidelines
(developers.google.com/identity/branding-guidelines) govern its use.
