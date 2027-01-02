'use strict';
// THE EDITOR'S MARKDOWN ON A PAGE (assets/editor.js writes it): the editor's formats and nothing else, with raw
// HTML off, so nothing typed becomes markup. Standard Markdown plus ++underline++ and ==highlight==, =={green}…==
// for a highlight's other colors (HIGHLIGHTS). A single line break is kept, and a bare web address is a link.
// `Inline code` and fenced blocks render. Indented code, quotes, rules, images and underlined headings are off:
// in text written before the editor they were ordinary typing. A bullet item that starts [ ] or [x] is a
// checklist box.
const MarkdownIt = require('markdown-it');
const ins = require('markdown-it-ins');
const mark = require('markdown-it-mark');
const { HIGHLIGHTS, literalTyping } = require('./assets/markdownDialect.js');

/** A checklist item: its line (0-based, in source), whether ticked, its key and its words.
 * @typedef {{ line: number | undefined, done: boolean, key: string, text: string }} TaskLine */
/** @typedef {InstanceType<typeof import('markdown-it')>} MarkdownIt */

const COLOR_RE = new RegExp(`^\\{(${HIGHLIGHTS.join('|')})\\}`);

// A checklist item's key: a hash of the item as written (FNV-1a), so a tick changes exactly the box drawn.
const keyOf = (/** @type {string} */ raw) => {
  let h = 0x811c9dc5;
  for (const ch of raw) { h = Math.imul(h ^ ch.codePointAt(0), 0x01000193) >>> 0; }
  return h.toString(36);
};
const plainOf = (children) => children.map((c) => (c.type === 'text' || c.type === 'code_inline' || c.type === 'text_special'
  ? c.content : c.type === 'html_inline' ? (c.meta && c.meta.plain) || c.content.replace(/<[^<>]*>/g, '') : c.type.endsWith('break') ? ' ' : ''))
  .join('').replace(/\s+/g, ' ').trim();

/**
 * A markdown-it with the dialect, for a site to render with (or add its own rules to first). Render
 * literalTyping(source), as renderMarkdown does. newTab (default true): links open in a new tab.
 * @param {{ newTab?: boolean }} [opts] @returns {MarkdownIt}
 */
function createMarkdown({ newTab = true } = {}) {
  const md = new MarkdownIt({ html: false, linkify: true, breaks: true })
    .disable(['code', 'blockquote', 'hr', 'lheading', 'reference', 'image'])
    .use(ins).use(mark);
  md.linkify.set({ fuzzyLink: false, fuzzyEmail: false });
  md.renderer.rules.ins_open = () => '<u>';
  md.renderer.rules.ins_close = () => '</u>';
  md.renderer.rules.link_open = (tokens, i, options, env, self) => {
    tokens[i].attrSet('rel', 'noopener noreferrer');
    if (newTab) { tokens[i].attrSet('target', '_blank'); }
    return self.renderToken(tokens, i, options);
  };
  // =={green}…==: the color names the mark's class, and its braces leave the text.
  md.core.ruler.before('text_join', 'highlight_colors', (state) => {
    for (const block of state.tokens) {
      if (block.type !== 'inline' || !block.children) { continue; }
      block.children.forEach((t, i) => {
        if (t.type !== 'mark_open') { return; }
        const next = block.children[i + 1];
        const color = next && next.type === 'text' && COLOR_RE.exec(next.content);
        if (color) { next.content = next.content.slice(color[0].length); }
        t.attrSet('class', `hl-${color ? color[1] : HIGHLIGHTS[0]}`);
      });
    }
  });
  // A checklist box, numbered in the order it appears, with its key (a hash of the item as written, and which of its
  // like it is). A numbered list's items are not boxes: the editor cannot write one back. An escaped \[ ] stays text.
  md.core.ruler.after('text_join', 'task_items', (state) => {
    let n = 0;
    state.tokens.forEach((tok, i) => {
      const item = state.tokens[i - 2];
      if (tok.type !== 'inline' || (state.tokens[i - 1] || {}).type !== 'paragraph_open' || !item || item.type !== 'list_item_open'
        || !/^[-*+]$/.test(item.markup)) { return; }
      const m = /^\[([ xX])\](?:[ \t]+|$)/.exec(tok.content);
      const first = tok.children && tok.children[0];
      if (!m || !first || first.type !== 'text' || !first.content.startsWith(m[0].trimEnd())) { return; }
      first.content = first.content.slice(m[0].trimEnd().length).replace(/^[ \t]+/, '');
      const raw = tok.content.slice(m[0].length);
      /** @type {any} */
      const box = new state.Token('task_box', '', 0);
      const env = /** @type {{ seenItems?: Map<string, number>, tasks?: TaskLine[] }} */ (state.env);
      const seen = (env.seenItems = env.seenItems || new Map());
      seen.set(raw, (seen.get(raw) || 0) + 1);
      box.meta = { n, done: m[1] !== ' ', key: `${keyOf(raw)}${seen.get(raw) > 1 ? `-${seen.get(raw)}` : ''}`, text: plainOf(tok.children) };
      n += 1;
      tok.children.unshift(box);
      item.attrJoin('class', 'task-item');
      (env.tasks = env.tasks || []).push({ line: tok.map ? tok.map[0] : undefined, done: box.meta.done, key: box.meta.key, text: box.meta.text });
    });
  });
  md.renderer.rules.task_box = (tokens, i) => {
    const meta = /** @type {{ n: number, key: string, done: boolean, text: string }} */ (tokens[i].meta);
    return `<input type="checkbox" class="task-box" data-task="${meta.n}" data-key="${meta.key}"${meta.done ? ' checked' : ''} disabled aria-label="${
      md.utils.escapeHtml(meta.text)}"> `;
  };
  return md;
}

/** @type {Record<string, MarkdownIt>} */
const made = { true: null, false: null };
const standard = (/** @type {boolean} */ newTab) => made[String(newTab)] || (made[String(newTab)] = createMarkdown({ newTab }));

/** Markdown as HTML, safe to put on a page. newTab (default true): links open in a new tab.
 * @type {(source: string, opts?: { newTab?: boolean }) => string} */
const renderMarkdown = (source, { newTab = true } = {}) => standard(newTab !== false).render(literalTyping(source));

/** Words nobody wrote as Markdown (a name, an address, what a stranger typed), as Markdown that draws them as typed:
 *  no link, heading, list, reference or mention. The reader drops each backslash.
 * @type {(words: string | null | undefined) => string} */
const asTyped = (words) => String(words ?? '')
  .replace(/[\\`*_~=+[\]<&#|]|:(?=\S)|\/(?=\/)/g, '\\$&')
  .replace(/^([^\S\n\r\u2028\u2029]*)([-/])|-(?=\d)/gm, (m, lead, mk) => (mk ? `${lead}\\${mk}` : '\\-'))
  .replace(/^([^\S\n\r\u2028\u2029]*\d+)([.)])/gm, '$1\\$2');

/** Its words with every box unticked, hashed: what a tick checks is unchanged since the page was drawn.
 * @type {(source: string | null | undefined) => string} */
const shapeOf = (source) => keyOf(String(source ?? '').replace(/\r\n/g, '\n').replace(/\[[ xX]\]/g, '[ ]'));

/** Its checklist items in order. md: the site's own, if it adds rules.
 * @type {(source: string, md?: MarkdownIt) => TaskLine[]} */
const taskLines = (source, md = standard(true)) => {
  /** @type {{ tasks?: TaskLine[] }} */
  const env = {};
  md.parse(literalTyping(source), env);
  return env.tasks || [];
};

module.exports = { HIGHLIGHTS, literalTyping, createMarkdown, renderMarkdown, asTyped, shapeOf, taskLines };
