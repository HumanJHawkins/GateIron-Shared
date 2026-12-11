'use strict';
// The bar, the footer, and the document around them, as strings.
//
// Nothing here may touch a request object. GateIron substitutes its chrome into
// static HTML at serve time, with no request in scope.

const { esc, initials, accountHtml } = require('./assets/account.js');

/** Where the site serves this package's assets, and the cache marker it stamps. @typedef {{ base?: string, version?: string }} Assets */
/** A menu entry: a link, a form that changes state, or a button the page binds.
 * @typedef {{ label: string, href?: string, form?: { action: string, method?: string, hiddenHtml?: string }, button?: string, hidden?: boolean }} MenuItem */
/** Another account this browser has used.
 * @typedef {{ name?: string, email?: string, avatarSrc?: string, key?: string, href?: string, form?: MenuItem['form'], button?: string,
 *   signedIn?: boolean, stateLabel?: string, remove?: { label?: string, button?: string, form?: MenuItem['form'] } }} OtherAccount */
/** The signed-in person's chip.
 * @typedef {{ name?: string, email?: string, role?: string, avatarSrc?: string, accent?: boolean, menuLabel?: string, under13?: boolean,
 *   accounts?: OtherAccount[], moreLabel?: string, add?: { href: string, label?: string }, menu?: MenuItem[], density?: true | DensityControl }} Account */
/** The account menu's Density buttons. @typedef {{ saveUrl?: string, labels?: { touch?: string, mouse?: string },
 *   choices?: { cozy?: string, medium?: string, compact?: string }, failed?: string }} DensityControl */
/** @typedef {'cozy' | 'medium' | 'compact'} Density */
/** @typedef {{ account?: Account | null, signIn?: { href: string, label?: string } | null, accountSlot?: boolean }} AccountOptions */
/** @typedef {{ href: string, label: string, current?: boolean, external?: boolean, title?: string }} NavItem */
/**
 * @typedef {AccountOptions & { home?: string, product?: string, mark?: 'gate', markHtml?: string, homeLabel?: string, context?: string,
 *   nav?: NavItem[], navLabel?: string, actionsHtml?: string, assets?: Assets }} TopBarOptions
 */
/** @typedef {{ href?: string, name: string, locality?: string, mark?: 'gate', markHtml?: string }} Brand */
/**
 * @typedef {{ brand?: 'gateiron' | Brand | null, links?: { href: string, label: string, external?: boolean, adults?: boolean }[],
 *   linksLabel?: string, finePrint?: string[], variant?: 'classroom', assets?: Assets }} FooterOptions
 */
/**
 * @typedef {TopBarOptions & { title?: string, bodyHtml?: string, headHtml?: string, lang?: string, density?: 'compact', bodyClass?: string,
 *   theme?: boolean | 'system' | 'light' | 'dark', reduceMotion?: 'reduce' | 'full' | 'system', densityTouch?: Density, densityMouse?: Density,
 *   skipLabel?: string, footer?: FooterOptions }} PageOptions
 */

// Consumers serve the files from their own path and stamp their own cache
// marker, so no address is hard-coded.
/** @param {Assets | null | undefined} assets @param {string} name @returns {string} */
function assetUrl(assets, name) {
  const base = String((assets && assets.base) || '/brand').replace(/\/+$/, '');
  const v = assets && assets.version;
  return base + '/' + name + (v ? '?v=' + encodeURIComponent(v) : '');
}

// An option renamed in 0.11.0 fails loudly rather than rendering nothing.
/** @param {any} o @param {string} where @param {Record<string, string>} names */
function refuseRenamed(o, where, names) {
  for (const old of Object.keys(names)) {
    if (o[old] !== undefined) { throw new Error('gateiron-shared: ' + where + ' takes ' + names[old] + ' since 0.11.0, not ' + old); }
  }
  if (typeof o.mark === 'string' && o.mark !== 'gate') {
    throw new Error('gateiron-shared: ' + where + ' takes markHtml for its own mark since 0.11.0; mark is only \'gate\'');
  }
}

/**
 * The GateIron gate, in the tone that shows on the given ground: 'light' for a dark ground, 'dark'
 * for a light one, 'bar' for the bar, whose ground follows the theme (both, one hidden by CSS).
 * `alt` is empty - the wordmark beside it already names the company.
 * @param {Assets | null | undefined} assets @param {'light' | 'dark' | 'bar'} tone @returns {string}
 */
function gateMark(assets, tone) {
  const img = (file, cls) => '<img' + (cls ? ' class="' + cls + '"' : '') + ' src="' + esc(assetUrl(assets, file)) + '" alt="" width="148" height="96">';
  if (tone === 'bar') { return img('gate-dark.png', 'gi-gate-on-light') + img('gate-light.png', 'gi-gate-on-dark'); }
  return img(tone === 'light' ? 'gate-light.png' : 'gate-dark.png');
}

/**
 * The image beside a wordmark: `mark: 'gate'` for GateIron's own, or `markHtml`, an <img> or inline
 * <svg> the site supplies. Nothing by default: the gate is GateIron, LLC's trademark, so a site has
 * to ask for it by name.
 * @param {{ mark?: 'gate', markHtml?: string }} o @param {Assets | null | undefined} assets @param {'light' | 'dark' | 'bar'} tone
 */
function productMark(o, assets, tone) {
  if (o.mark === 'gate') return gateMark(assets, tone);
  return o.markHtml ? String(o.markHtml) : '';
}

// The company block a GateIron site's footer asks for with `brand: 'gateiron'`.
/** @type {Brand} */
const GATEIRON = {
  href: 'https://GateIron.com', name: 'GateIron, LLC', locality: 'Hood River, Oregon', mark: 'gate',
};

/** @param {TopBarOptions} o */
function navHtml(o) {
  if (!o.nav || !o.nav.length) return '';
  const items = o.nav.map((item) => {
    const current = item.current ? ' aria-current="page"' : '';
    const rel = item.external ? ' target="_blank" rel="noopener"' : '';
    const title = item.title ? ' title="' + esc(item.title) + '"' : '';
    return '<a href="' + esc(item.href) + '"' + current + rel + title + '>' + esc(item.label) + '</a>';
  }).join('');
  return '<nav class="gi-nav" aria-label="' + esc(o.navLabel || 'Sections') + '">' + items + '</nav>';
}

/** The skip link. It comes before the bar, so it is the first thing a Tab press reaches. @param {{ label?: string, target?: string }} [opts] @returns {string} */
function skipLink(opts) {
  const o = opts || {};
  return '<a class="gi-skip-link" href="#' + esc(o.target || 'main') + '">' + esc(o.label || 'Skip to content') + '</a>';
}

/**
 * `context` is the smaller line under the product name - a district, a class. A mark with no
 * product name is labelled `homeLabel`.
 * @param {TopBarOptions} [opts] @returns {string}
 */
function topBar(opts) {
  const o = opts || /** @type {TopBarOptions} */ ({});
  refuseRenamed(o, 'topBar', { actions: 'actionsHtml' });
  const context = o.context ? '<small>' + esc(o.context) + '</small>' : '';
  const mark = productMark(o, o.assets, 'bar');
  const wordmark = o.product ? '<span class="gi-wordmark">' + esc(o.product) + context + '</span>' : '';
  const label = wordmark ? '' : ' aria-label="' + esc(o.homeLabel || 'Home') + '"';
  return '<header class="gi-bar">'
    + '<div class="gi-bar-inner">'
    + (mark || wordmark ? '<a class="gi-brand" href="' + esc(o.home || '/') + '"' + label + '>' + mark + wordmark + '</a>' : '')
    + navHtml(o)
    + '<span class="gi-bar-spacer"></span>'
    + (o.actionsHtml ? '<div class="gi-bar-actions">' + o.actionsHtml + '</div>' : '')
    + accountHtml(o)
    + '</div>'
    + '</header>';
}

/**
 * The company block on the left, links on the right, fine print underneath.
 * `brand: 'gateiron'` is GateIron's own block, so the bottom of a GateIron
 * product's page says GateIron even where the top says the product. Another
 * company passes `{ href, name, locality, mark: 'gate' | markHtml }`. Omitted, there is none.
 *
 * `variant: 'classroom'` is the quieter footer for pages a child may be
 * reading. It sets the class; the links are still passed in.
 *
 * With no brand, no links and no fine print it returns an empty string.
 * @param {FooterOptions} [opts] @returns {string}
 */
function siteFooter(opts) {
  const o = opts || /** @type {FooterOptions} */ ({});
  const b = o.brand === 'gateiron' ? GATEIRON : /** @type {Brand | null | undefined} */ (o.brand);
  if (b && typeof b === 'object') { refuseRenamed(b, 'siteFooter brand', {}); }
  const brand = !b ? '' : '<a class="gi-brand" href="' + esc(b.href || '/') + '">'
    + productMark(b, o.assets, 'light')
    + '<span class="gi-wordmark">' + esc(b.name)
    + (b.locality ? '<small>' + esc(b.locality) + '</small>' : '') + '</span></a>';
  const links = (o.links || []).map((l) => {
    const rel = l.external ? ' target="_blank" rel="noopener"' : '';
    return '<a href="' + esc(l.href) + '"' + rel + (l.adults ? ' data-gi-adults' : '') + '>' + esc(l.label) + '</a>';
  }).join('');
  const fine = (o.finePrint || []).map((t) => '<span>' + esc(t) + '</span>').join('');
  // Nothing to show is no footer, not an empty band a site would not notice.
  if (!brand && !links && !fine) { return ''; }
  const nav = links ? '<nav class="gi-footer-links" aria-label="' + esc(o.linksLabel || 'Footer') + '">' + links + '</nav>' : '';
  return '<footer class="gi-footer' + (o.variant === 'classroom' ? ' gi-footer-classroom' : '') + '">'
    + '<div class="gi-footer-inner">'
    + (brand || nav ? '<div class="gi-footer-grid">' + brand + nav + '</div>' : '')
    + (fine ? '<div class="gi-fine-print">' + fine + '</div>' : '')
    + '</div>'
    + '</footer>';
}

/** @type {any[]} */
const THEMES = ['system', 'light', 'dark'];
/** @type {Record<string, string>} */
const MOTION = { reduce: 'on', full: 'off' };

const DENSITIES = ['cozy', 'medium', 'compact'];
/**
 * The person's ui.densityTouch and ui.densityMouse as <html>'s data-gi-density-touch and -mouse, which density.js
 * reads; a value missing or unknown is left off, so its pointer's default applies.
 * @param {{ densityTouch?: string, densityMouse?: string }} [o] @returns {string}
 */
function densityAttrs(o) {
  const v = o || {};
  return (DENSITIES.includes(v.densityTouch) ? ' data-gi-density-touch="' + v.densityTouch + '"' : '')
    + (DENSITIES.includes(v.densityMouse) ? ' data-gi-density-mouse="' + v.densityMouse + '"' : '');
}

/** A whole document. Sites with their own shell use skipLink, topBar and siteFooter. @param {PageOptions} [opts] @returns {string} */
function page(opts) {
  const o = opts || /** @type {PageOptions} */ ({});
  refuseRenamed(o, 'page', { body: 'bodyHtml', head: 'headHtml', actions: 'actionsHtml' });
  const classes = [o.density === 'compact' ? 'gi-compact' : '', o.bodyClass || ''].filter(Boolean).join(' ');
  if (/** @type {any} */ (o).darkMode !== undefined) { throw new Error('gateiron-shared: page takes theme since 0.23.0, not darkMode (\'auto\' is theme: true)'); }
  // Light unless the page asks. A product whose users arrive worried - a help
  // desk, a classroom - reads better bright, and GateIron has only ever had
  // paper, so a theme is opt-in. theme: true is this browser's last choice on
  // the site (System until one is made); 'system', 'light' or 'dark' is the
  // site's stored one.
  const stored = THEMES.includes(o.theme) ? o.theme : '';
  const themed = stored || o.theme === true;
  // The person's ui.reduceMotion: reduce or full; system (or none) leaves it to the device.
  const motion = MOTION[o.reduceMotion] || '';
  return '<!doctype html>\n<html lang="' + esc(o.lang || 'en') + '"' + (stored ? ' data-gi-theme="' + stored + '"' : '')
    + (motion ? ' data-reduce-motion="' + motion + '"' : '') + densityAttrs(o) + '>\n<head>\n'
    + '<meta charset="utf-8">\n'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
    + '<title>' + esc(o.title) + '</title>\n'
    + '<link rel="stylesheet" href="' + esc(assetUrl(o.assets, 'brand.css')) + '">\n'
    + (themed ? '<script src="' + esc(assetUrl(o.assets, 'theme.js')) + '"></script>\n' : '')
    + '<script src="' + esc(assetUrl(o.assets, 'density.js')) + '"></script>\n'
    + '<script src="' + esc(assetUrl(o.assets, 'menu.js')) + '" defer></script>\n'
    + (o.headHtml || '')
    + '</head>\n<body' + (classes ? ' class="' + esc(classes) + '"' : '') + '>\n'
    + skipLink({ label: o.skipLabel })
    + '\n' + topBar(o)
    + '\n<main id="main" tabindex="-1">\n' + (o.bodyHtml || '') + '\n</main>\n'
    + siteFooter(o.footer || { assets: o.assets })
    + '\n</body>\n</html>';
}

// Keep every value below a bare identifier. Node reads this object statically
// to find a CommonJS module's named exports, and a call expression here makes
// the package default-only for ESM consumers.
const VERSION = require('./package.json').version;

module.exports = {
  VERSION,
  esc,
  assetUrl,
  initials,
  gateMark,
  skipLink,
  topBar,
  siteFooter,
  page,
  densityAttrs,
};
