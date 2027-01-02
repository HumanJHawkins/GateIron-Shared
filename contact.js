'use strict';
// THE CONTACT FORM, for any GateIron site: contactForm() writes the section (plain data in, escaped
// HTML out), and contactHandler() answers its posts, with readContact() and verifyTurnstile() for a route
// of the site's own. The site keeps its route, rate limit and mail transport. Styles are
// assets/contact.css, behaviour assets/contact.js; both are scoped to .gi-contact.
const { esc } = require('./chrome.js');
const { validEmail } = require('./assets/forms.js');

// The same limits the fields carry as maxlength, so the browser and the server agree.
const LIMITS = Object.freeze({ name: 200, email: 254, subject: 200, message: 50000 });

const DEFAULT_MESSAGES = Object.freeze({
  sending: 'Sending…',
  sent: 'Thanks — your message has been sent.',
  network: 'Network error — please check your connection and try again.',
  unexpected: 'The server returned an unexpected response. Please try again.',
});

// A CSS url() inside an attribute: quotes, backslashes and line breaks escaped for CSS, then the
// whole value escaped for HTML.
const cssUrl = (u) => 'url("' + String(u).replace(/[\\"]/g, '\\$&').replace(/[\n\r\f]/g, '') + '")';

function field(id, label, control) {
  return '<div class="gi-contact-field"><label for="' + id + '">' + esc(label) + '</label>' + control + '</div>';
}

/**
 * The contact section. Every option but `action` has a default.
 *   action        where the form posts (the site's own route)
 *   label         the small line above the heading
 *   title         the heading, an <h1>
 *   lead          a paragraph under the heading
 *   placeholder   example text in the message box
 *   submitLabel   the button's words
 *   note          a line beside the button
 *   backdrop      an image address for the section's background (sets --gi-contact-backdrop inline;
 *                 a site whose policy forbids inline styles sets that property in its own CSS)
 *   turnstileSiteKey  renders Cloudflare Turnstile; the site loads its script and allows it
 *   draftKey      localStorage key for the unsent draft
 *   messages      { sending, sent, network, unexpected } for the page script
 *   afterHtml     trusted HTML placed after the form, unescaped
 *   idPrefix      prefix for the field ids, for two forms on one page
 * @param {{ action: string, label?: string, title?: string, lead?: string, placeholder?: string, submitLabel?: string,
 *   note?: string, backdrop?: string, turnstileSiteKey?: string, draftKey?: string,
 *   messages?: Partial<Record<'sending' | 'sent' | 'network' | 'unexpected', string>>, afterHtml?: string, idPrefix?: string }} opts
 * @returns {string}
 */
function contactForm(opts) {
  const o = opts || /** @type {typeof opts} */ ({});
  if (!o.action) { throw new Error('contactForm: action is required'); }
  const p = o.idPrefix || 'gi-contact';
  const m = Object.assign({}, DEFAULT_MESSAGES, o.messages);
  const style = o.backdrop ? ' style="' + esc('--gi-contact-backdrop: ' + cssUrl(o.backdrop)) + '"' : '';
  const data = ' data-draft-key="' + esc(o.draftKey || 'gi-contact-draft') + '"'
    + Object.entries(m).map(([k, v]) => ' data-msg-' + k + '="' + esc(v) + '"').join('');
  return '<section class="gi-contact"' + style + '>'
    + '<div class="gi-contact-inner">'
    + '<div class="gi-contact-head">'
    + '<span class="gi-contact-label">' + esc(o.label || 'Get in touch') + '</span>'
    + '<h1 class="gi-contact-title">' + esc(o.title || 'What can we do for you?') + '</h1>'
    + (o.lead ? '<p class="gi-contact-lead">' + esc(o.lead) + '</p>' : '')
    + '</div>'
    // Every field is required, so there are no required marks (docs/components.md).
    + '<form class="gi-contact-form" action="' + esc(o.action) + '" method="POST" data-submit-gate' + data + '>'
    + field(p + '-name', 'Name', '<input type="text" id="' + p + '-name" name="name" maxlength="' + LIMITS.name + '" required autocomplete="name">')
    + field(p + '-email', 'Email address', '<input type="email" id="' + p + '-email" name="email" maxlength="' + LIMITS.email + '" required autocomplete="email">')
    + field(p + '-subject', 'Subject', '<input type="text" id="' + p + '-subject" name="subject" maxlength="' + LIMITS.subject + '" required>')
    + field(p + '-message', 'Message', '<textarea id="' + p + '-message" name="message" maxlength="' + LIMITS.message + '" required'
      + (o.placeholder ? ' placeholder="' + esc(o.placeholder) + '"' : '') + '></textarea>')
    // Hidden from people, filled by bots; a submission that fills it is answered as sent and dropped.
    + '<div class="gi-contact-extra" aria-hidden="true"><label for="' + p + '-homepage">Website</label>'
    + '<input type="text" id="' + p + '-homepage" name="homepage" tabindex="-1" autocomplete="off"></div>'
    + (o.turnstileSiteKey ? '<div class="gi-contact-field"><div class="cf-turnstile" data-sitekey="' + esc(o.turnstileSiteKey) + '" data-theme="auto"></div></div>' : '')
    + '<div class="gi-contact-actions">'
    + '<button type="submit" class="btn btn-primary gi-contact-submit"><span class="gi-contact-submit-label">'
    + esc(o.submitLabel || 'Send message') + '</span> <span class="gi-contact-arrow" aria-hidden="true">→</span></button>'
    + (o.note ? '<span class="gi-contact-note">' + esc(o.note) + '</span>' : '')
    + '</div>'
    + '<div class="gi-contact-status" role="status" aria-live="polite"></div>'
    + '</form>'
    + (o.afterHtml || '')
    + '</div></section>';
}


/**
 * A posted form, checked. One of:
 *   { spam: true }                      the hidden field was filled: answer as sent, send nothing
 *   { problem: 'too-long' }             a field is over its limit, as it came
 *   { problem: 'incomplete' }           a field is empty or the address is not one
 *   { fields: { name, email, subject, message } }   as typed, name and subject on one line: escape them in HTML
 * @param {Record<string, any> | null | undefined} body
 * @returns {{ spam: true, problem?: undefined, fields?: undefined } | { problem: 'incomplete' | 'too-long', spam?: undefined, fields?: undefined }
 *   | { fields: { name: string, email: string, subject: string, message: string }, spam?: undefined, problem?: undefined }}
 */
function readContact(body) {
  const b = body || {};
  if (b.homepage) { return { spam: true }; }
  const typed = (k) => (typeof b[k] === 'string' ? b[k] : '');
  // Before anything reads them: a parser lets in far more than a field may hold.
  if (Object.keys(LIMITS).some((k) => typed(k).length > LIMITS[k])) { return { problem: 'too-long' }; }
  const oneLine = (k) => typed(k).replace(/[\r\n]+/g, ' ').trim();
  const f = { name: oneLine('name'), email: typed('email').trim(), subject: oneLine('subject'), message: typed('message').trim() };
  if (!f.name || !f.subject || !f.message || !validEmail(f.email)) { return { problem: 'incomplete' }; }
  return { fields: f };
}

// Cloudflare Turnstile. True with no secret configured; false on a missing or forged token; true
// when Cloudflare itself cannot be reached, so its outage does not take the form down.
/** @param {string | null | undefined} secret @param {string | null | undefined} token @param {string} [ip] @returns {Promise<boolean>} */
async function verifyTurnstile(secret, token, ip) {
  if (!secret) { return true; }
  if (!token) { return false; }
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response: token, remoteip: ip || '' }), signal: AbortSignal.timeout(10000),
    });
    const data = await res.json();
    return !!data && data.success === true;
  } catch { return true; }
}

const COULD_NOT = 'Sorry — the message could not be sent right now. Please try again later.';

/**
 * The form's route, after a parser of urlencoded bodies and the site's rate limit: every answer is { message } or { error }.
 * `send` mails the message and throws, or answers false where mail is off; `text` is the whole mail, naming `site`, and `sent` what
 * the visitor reads.
 * @param {{ site: string, send: (mail: { fields: { name: string, email: string, subject: string, message: string }, text: string }, req: any) => any,
 *   turnstileSecret?: string | null, sent?: string }} opts
 * @returns {(req: any, res: import('node:http').ServerResponse) => Promise<void>}
 */
function contactHandler({ site, send, turnstileSecret, sent = DEFAULT_MESSAGES.sent }) {
  const answer = (res, status, body) => {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(body));
  };
  return async (req, res) => {
    if (req.method !== 'POST') { res.setHeader('allow', 'POST'); return answer(res, 405, { error: 'Method not allowed.' }); }
    const got = readContact(req.body);
    if (got.spam) { return answer(res, 200, { message: sent }); }
    if (got.problem) {
      return answer(res, 400, { error: got.problem === 'too-long' ? 'One or more fields is too long. Please shorten it a little.'
        : 'Please complete every field with a valid email address.' });
    }
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    if (!await verifyTurnstile(turnstileSecret, String(req.body['cf-turnstile-response'] || ''), ip)) {
      return answer(res, 400, { error: 'Human verification failed. Please reload the page and try again.' });
    }
    const { name, email, subject, message } = got.fields;
    const text = 'New message from the ' + site + ' contact form.\n\n' + `Name:    ${name}\nEmail:   ${email}\nSubject: ${subject}\n`
      + `Sent:    ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC\nIP:      ${ip}\n` + '-'.repeat(48) + '\n\n' + message + '\n';
    try {
      if (await send({ fields: got.fields, text }, req) === false) { throw new Error('mail is not configured'); }
    } catch (e) {
      // EAUTH and ETIMEDOUT need different fixes, so the log names the SMTP answer.
      console.error('contact: ' + ['code', 'command', 'response', 'message'].filter((k) => e?.[k]).map((k) => k + '=' + e[k]).join(' '));
      return answer(res, 500, { error: COULD_NOT });
    }
    answer(res, 200, { message: sent });
  };
}

module.exports = { contactForm, contactHandler, readContact, verifyTurnstile, LIMITS, DEFAULT_MESSAGES };
