// THE EDITOR: formatting as you type, as Markdown. A textarea marked data-editor gets a Tiptap editor and one row of
// buttons; the textarea stays in its form, out of sight, and holds what the editor says as Markdown, so the form
// posts, saves its draft and redraws as it did. data-editor is the address of the Tiptap bundle, or empty for the one
// beside this file (vendor/tiptap), fetched only by a page that has a box. markdown.js draws the Markdown on the page;
// the two agree on the formats, ++underline++ and ==highlight== with =={green}…== for the other colors.
//
// Without this script the textarea is the box, and Markdown typed in it is formatted on the page all the same.
//
// A page loads it as a module and may configure it before the page has loaded (configureEditors): its own words, and
// extensions of its own for each box. mountEditors(root) wires boxes added later.
import './markdownDialect.js';

const { HIGHLIGHTS: EDITOR_HIGHLIGHTS, literalTyping } = globalThis.GateIronMarkdown;
export { literalTyping };

// Every word the editor shows, by name; configureEditors({ words }) replaces any of them.
const WORDS = {
  formatting: 'Formatting', format: 'Format', paragraph: 'Paragraph', heading: 'Heading', bold: 'Bold', italic: 'Italic',
  underline: 'Underline', strike: 'Strikethrough', code: 'Code', codeBlock: 'Code Block', highlight: 'Highlight',
  highlightColor: 'Highlight Color', yellow: 'Yellow', green: 'Green', blue: 'Blue', pink: 'Pink', noHighlight: 'No Highlight',
  link: 'Link', webAddress: 'Web Address', apply: 'Apply', removeLink: 'Remove Link', numbered: 'Numbered List',
  bulleted: 'Bulleted List', checklist: 'Checklist', outdent: 'Outdent', indent: 'Indent', clear: 'Remove Formatting',
  text: 'Text', tooLong: (n) => `Too long by ${n.toLocaleString('en-US')} character${n === 1 ? '' : 's'}, formatting included.`,
};
const options = { words: WORDS, extensions: null, bundle: null };

/**
 * Before the page loads, or before mountEditors: words ({ name: text }, WORDS above), extensions ((textarea, Tiptap)
 * => [extension], added to each box's editor), bundle (the Tiptap bundle's address, where a box names none).
 */
export function configureEditors({ words, extensions, bundle } = {}) {
  if (words) { options.words = { ...WORDS, ...words }; }
  if (extensions !== undefined) { options.extensions = extensions; }
  if (bundle !== undefined) { options.bundle = bundle; }
}
const W = (name) => options.words[name];
// Beside this file, with this file's own cache marker (?v=), so a new release fetches a new bundle.
const besideMe = () => {
  const here = new URL(import.meta.url);
  const url = new URL('vendor/tiptap/tiptap.min.js', here);
  url.search = here.search;
  return url.href;
};

const EDITOR_ICON = {
  highlight: '<path d="M5.5 12.5l6.5-6.5 3 3-6.5 6.5H5.5z"/><path d="M12 6l1.5-1.5 3 3L15 9"/>',
  caret: '<path d="M6 8l4 4 4-4"/>',
  link: '<path d="M8.6 11.4a3 3 0 0 0 4.2 0l2.6-2.6a3 3 0 0 0-4.2-4.2l-1.1 1.1"/>'
    + '<path d="M11.4 8.6a3 3 0 0 0-4.2 0l-2.6 2.6a3 3 0 0 0 4.2 4.2l1.1-1.1"/>',
  numbered: '<path d="M8 5h9M8 10h9M8 15h9"/><path d="M3 3.5l1.2-.5v4M2.8 9.3c.4-.6 2-.7 1.9.5-.1.8-1.9 1.6-2 2.7h2.2'
    + 'M2.8 14c.6-.5 2-.4 2 .5 0 .7-.8.8-1.2.8.5 0 1.3.2 1.3 1 0 1-1.6 1.1-2.2.5"/>',
  bulleted: '<path d="M8 5h9M8 10h9M8 15h9"/><circle cx="3.6" cy="5" r="1.2"/><circle cx="3.6" cy="10" r="1.2"/>'
    + '<circle cx="3.6" cy="15" r="1.2"/>',
  checklist: '<path d="M9 5h8M9 10h8M9 15h8"/><rect x="2" y="3" width="4" height="4" rx=".6"/>'
    + '<path d="M2.5 10.2l1.2 1.2 2.3-2.6"/><rect x="2" y="13" width="4" height="4" rx=".6"/>',
  outdent: '<path d="M3 4h14M9 8h8M9 12h8M3 16h14"/><path d="M6 7.5L3 10l3 2.5"/>',
  indent: '<path d="M3 4h14M9 8h8M9 12h8M3 16h14"/><path d="M3 7.5L6 10l-3 2.5"/>',
  clear: '<path d="M4 4.5h9M8.5 4.5V16"/><path d="M12.5 12.5l4 4M16.5 12.5l-4 4"/>',
};
const editorSvg = (name) => `<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor"
  stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${EDITOR_ICON[name]}</svg>`;

// --- Paste from Word and Google Docs ------------------------------------------
// The clipboard's HTML is read for what it means and written again as plain
// tags the editor knows: headings, bold, italic, underline, strikethrough,
// highlight, lists, links and tables. Word's list paragraphs become real
// lists, a line in large type a heading, and fonts, colors, sizes and layout
// are dropped. Nothing is copied from the source but text and a link's address.

const PASTE_JUNK = 'style, script, meta, link, title, xml, colgroup, img, svg, o\\:p, v\\:shape';
const PASTE_INLINE = new Set(['span', 'font', 'b', 'strong', 'i', 'em', 'u', 'ins', 's', 'strike', 'del', 'mark', 'a', 'sup', 'sub', 'small', 'big', 'code']);
const PASTE_BLOCK = { p: 'p', h1: 'h1', h2: 'h2', h3: 'h3', h4: 'h3', h5: 'h3', h6: 'h3', li: 'li', ul: 'ul', ol: 'ol',
  table: 'table', tr: 'tr', td: 'td', th: 'th', blockquote: 'p', pre: 'p' };
// Type at least this large (pt), across a whole line, makes it a heading.
const PASTE_SIZES = [[20, 'h1'], [16, 'h2'], [14, 'h3']];
const PASTE_NAMED = { yellow: 'yellow', gold: 'yellow', orange: 'yellow', darkyellow: 'yellow', lime: 'green',
  green: 'green', brightgreen: 'green', darkgreen: 'green', olive: 'green', cyan: 'blue', aqua: 'blue',
  turquoise: 'blue', teal: 'blue', blue: 'blue', darkblue: 'blue', darkcyan: 'blue', magenta: 'pink',
  fuchsia: 'pink', pink: 'pink', red: 'pink', darkred: 'pink', darkmagenta: 'pink', violet: 'pink' };

const pasteStyles = (el) => Object.fromEntries([...(el.getAttribute('style') ?? '').matchAll(/([\w-]+)\s*:\s*([^;]+)/g)]
  .map((m) => [m[1].toLowerCase(), m[2].trim().toLowerCase().replace(/\s*!important$/, '')]));

function pastePoints(value) {
  const m = /^([\d.]+)\s*(pt|px)$/.exec(value ?? '');
  if (m) return Number(m[1]) * (m[2] === 'px' ? 0.75 : 1);
  return { 'x-large': 18, 'xx-large': 24, 'xxx-large': 36 }[value] ?? null;
}

// Which of the fixed colors a background is nearest, null for none, undefined for not said.
function pasteColor(value) {
  if (value == null) return undefined;
  const v = value.replace(/\s+/g, '');
  if (/^(transparent|none|inherit|initial|white|#fff(fff)?|rgba?\(255,255,255(,1)?\)|windowtext|auto)$/.test(v)) return null;
  if (PASTE_NAMED[v]) return PASTE_NAMED[v];
  let r; let g; let b;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v);
  const rgb = /^rgba?\((\d+),(\d+),(\d+)(?:,([\d.]+))?\)$/.exec(v);
  if (hex) [r, g, b] = (hex[1].length === 3 ? [...hex[1]].map((c) => c + c) : hex[1].match(/../g)).map((x) => parseInt(x, 16));
  else if (rgb && rgb[4] !== '0') [r, g, b] = rgb.slice(1, 4).map(Number);
  else return null;
  const max = Math.max(r, g, b); const min = Math.min(r, g, b);
  const d = max - min;
  // Grey is shading, not a highlight; a pale tint (Docs' light green) still counts.
  if (d < 12 || d / (255 - Math.abs(max + min - 255) || 1) < 0.25) return null;
  const hue = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  return hue < 15 || hue >= 280 ? 'pink' : hue < 75 ? 'yellow' : hue < 165 ? 'green' : 'blue';
}

function pasteHighlightOf(el, st) {
  if (el.localName === 'mark') {
    const named = el.getAttribute('data-color') ?? /\bhl-(\w+)/.exec(el.className)?.[1];
    return EDITOR_HIGHLIGHTS.includes(named) ? named : 'yellow';
  }
  return pasteColor(st['mso-highlight'] ?? st['background-color'] ?? st.background?.split(/\s+/)[0]);
}

// Word writes a list as paragraphs marked mso-list, with the bullet or number
// as text in a span marked mso-list:Ignore. Each run of them becomes a list,
// nested by level, numbered when its marker is a number or a letter.
function pasteWordLists(doc) {
  const items = [...doc.querySelectorAll('p, h1, h2, h3, h4, h5, h6')]
    .map((p) => ({ p, m: /\blevel(\d+)/.exec(pasteStyles(p)['mso-list'] ?? '') }))
    .filter((x) => x.m);
  let stack = [];
  let last = null;
  for (const { p, m } of items) {
    const level = Number(m[1]);
    const marker = p.querySelector('[style*="mso-list"]');
    const ordered = /^[\s\u00a0]*(\d+|[a-z]|[ivxlcdm]+)[.)]/i.test(marker?.textContent ?? '');
    let prev = p.previousSibling;
    while (prev && prev.nodeType !== 1 && !prev.textContent.trim()) prev = prev.previousSibling;
    if (prev !== last) stack = [];
    while (stack.length && stack.at(-1).level > level) stack.pop();
    let top = stack.at(-1);
    const kind = ordered ? 'ol' : 'ul';
    if (top && top.level === level && top.list.localName !== kind) { stack.pop(); top = stack.at(-1); }
    if (!top || top.level < level) {
      const list = doc.createElement(kind);
      if (top?.li) top.li.append(list);
      else if (top) top.list.append(list);
      else p.before(list);
      top = { level, list, li: null };
      stack.push(top);
    }
    const li = doc.createElement('li');
    const para = doc.createElement('p');
    para.append(...p.childNodes);
    li.append(para);
    top.list.append(li);
    top.li = li;
    last = stack[0].list;
    p.remove();
  }
}

/**
 * Files pasted or dropped into a text box go to the first file field shown in its form, which sends or holds them as
 * it does a chosen file. True when there were files, so the editor leaves them.
 */
function attachDropped(ta, list) {
  const files = [...(list ?? [])];
  if (!files.length) return false;
  const input = [...document.querySelectorAll('input[type="file"]')]
    .find((i) => !i.hidden && ta.form && (ta.form.contains(i) || i.form === ta.form));
  if (!input) return false;
  const box = new DataTransfer();
  for (const f of files) box.items.add(f);
  input.files = box.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

/** Pasted HTML as the editor's own plain tags. */
export function pasteClean(html) {
  // Copied inside an editor: already ours, and its slice information matters.
  if (/data-pm-slice/.test(html)) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_COMMENT);
  const comments = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  for (const c of comments) c.remove();
  for (const el of doc.querySelectorAll(PASTE_JUNK)) el.remove();
  pasteWordLists(doc);
  for (const el of doc.querySelectorAll('[style*="mso-list"]')) {
    if (/ignore/.test(pasteStyles(el)['mso-list'] ?? '')) el.remove();
  }

  const out = document.implementation.createHTMLDocument('');
  const text = (dst, data, c) => {
    if (c.sizes && data.trim()) c.sizes.push(c.size ?? 0);
    let node = out.createTextNode(data);
    const wrap = (tag, attrs = {}) => {
      const el = out.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      el.append(node);
      node = el;
    };
    if (c.highlight) wrap('mark', { 'data-color': c.highlight });
    if (c.strike) wrap('s');
    if (c.underline) wrap('u');
    if (c.italic) wrap('em');
    if (c.bold && !c.heading) wrap('strong');
    if (c.href) wrap('a', { href: c.href });
    dst.append(node);
  };
  const walk = (src, dst, ctx) => {
    for (const n of src.childNodes) {
      if (n.nodeType === Node.TEXT_NODE) { text(dst, n.data, ctx); continue; }
      if (n.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = n.localName;
      const st = pasteStyles(n);
      const c = { ...ctx };
      if (tag === 'b' || tag === 'strong') c.bold = true;
      if (tag === 'i' || tag === 'em') c.italic = true;
      if (tag === 'u' || tag === 'ins') c.underline = !c.href;
      if (tag === 's' || tag === 'strike' || tag === 'del') c.strike = true;
      if (st['font-weight']) c.bold = /bold/.test(st['font-weight']) || Number(st['font-weight']) >= 600;
      if (st['font-style']) c.italic = /italic|oblique/.test(st['font-style']);
      const deco = st['text-decoration-line'] ?? st['text-decoration'];
      if (deco) {
        c.underline = /underline/.test(deco) && !c.href;
        c.strike = /line-through/.test(deco);
      }
      if (PASTE_INLINE.has(tag)) {
        const hl = pasteHighlightOf(n, st);
        if (hl !== undefined) c.highlight = hl;
      }
      const size = pastePoints(st['font-size']);
      if (size) c.size = size;
      if (tag === 'a') {
        const href = n.getAttribute('href') ?? '';
        if (/^(https?:|mailto:)/i.test(href)) { c.href = href; c.underline = false; }
      }
      if (tag === 'br') {
        if (!n.classList.contains('Apple-interchange-newline')) dst.append(out.createElement('br'));
        continue;
      }
      const blockTag = PASTE_BLOCK[tag] ?? (tag === 'div' && !n.querySelector('p, div, h1, h2, h3, h4, h5, h6, ul, ol, table, li')
        ? 'p' : null);
      if (!blockTag) { walk(n, dst, c); continue; }
      let el = out.createElement(blockTag);
      dst.append(el);
      const heading = /^h\d$/.test(blockTag)
        || /^Mso(Title|Subtitle)$/.test(n.getAttribute('class') ?? '');
      if (blockTag === 'p' && /^MsoTitle$/.test(n.getAttribute('class') ?? '')) el = pasteRetag(out, el, 'h1');
      if (blockTag === 'p' && /^MsoSubtitle$/.test(n.getAttribute('class') ?? '')) el = pasteRetag(out, el, 'h2');
      const sizes = blockTag === 'p' && !heading && !c.nested ? [] : null;
      walk(n, el, { ...c, heading: heading || c.heading, sizes, nested: c.nested || /^(li|td|th)$/.test(blockTag) });
      if (sizes?.length) {
        const smallest = Math.min(...sizes);
        const level = PASTE_SIZES.find(([pt]) => smallest >= pt)?.[1];
        if (level) {
          el = pasteRetag(out, el, level);
          for (const b of el.querySelectorAll('strong')) b.replaceWith(...b.childNodes);
        }
      }
      // A paragraph Word or Docs left empty to make space.
      if (/^(p|h\d)$/.test(el.localName) && !el.textContent.replace(/\u00a0/g, ' ').trim() && !el.querySelector('br')) el.remove();
    }
  };
  walk(doc.body, out.body, {});
  // Docs puts a line break between blocks for space.
  for (const br of out.body.querySelectorAll(':scope > br')) br.remove();
  // A Markdown table's first row is its heading.
  for (const row of out.body.querySelectorAll('table > tr:first-child')) {
    for (const td of row.querySelectorAll(':scope > td')) {
      const th = pasteRetag(out, td, 'th');
      for (const b of th.querySelectorAll('strong')) b.replaceWith(...b.childNodes);
    }
  }
  // Google Docs puts a nested list straight inside its parent list; it belongs in the item before it.
  for (const list of out.body.querySelectorAll('ul > ul, ul > ol, ol > ul, ol > ol')) {
    let li = list.previousElementSibling;
    if (li?.localName !== 'li') {
      li = out.createElement('li');
      list.before(li);
    }
    li.append(list);
  }
  return out.body.innerHTML;
}

function pasteRetag(doc, el, tag) {
  const next = doc.createElement(tag);
  next.append(...el.childNodes);
  el.replaceWith(next);
  return next;
}

// --- The editor ---------------------------------------------------------------

let editorLoading = null;
const editors = new Set();

// The Markdown reader the editor uses, with what src/markdown.js leaves out
// switched off too, so text from before the editor keeps every character.
// Inline code and fenced blocks are on, as there.
function editorMarked() {
  const md = new window.Tiptap.Marked({ gfm: true, breaks: true });
  const off = () => undefined;
  md.use({ tokenizer: { code: off, blockquote: off, hr: off, html: off, lheading: off, def: off, tag: off,
    // Fences of backticks only, as src/markdown.js: a line of tildes is a divider.
    fences: (src) => (/^ {0,3}~/.test(src) ? undefined : false),
    del: (src) => (src.startsWith('~~') ? false : undefined),
    link: (src) => (src.startsWith('!') ? undefined : false) } });
  return md;
}

// ++underline++ and ==highlight== open and close as emphasis does: an opening
// mark before text, a closing one after it, so "C++ and C++" stays text.
const editorPairs = (open, color) => new RegExp(`^${open}${color ? `(?:\\{(${EDITOR_HIGHLIGHTS.join('|')})\\})?` : ''}`
  + `(?=[^\\s${open[1]}])([^${open[1]}]*?[^\\s${open[1]}\\\\])${open}`);
const EDITOR_UNDERLINE_RE = editorPairs('\\+\\+', false);
const EDITOR_HIGHLIGHT_RE = editorPairs('==', true);

function editorExtensions(placeholder, ta) {
  const { StarterKit, Underline, Highlight, TableKit, Markdown, Placeholder, TaskList, TaskItem } = window.Tiptap;
  return [
    StarterKit.configure({ blockquote: false, horizontalRule: false, underline: false,
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: false, autolink: true, defaultProtocol: 'https',
        protocols: ['mailto'], HTMLAttributes: { rel: 'noopener noreferrer', target: null } } }),
    Underline.extend({
      addInputRules() {
        return [window.Tiptap.markInputRule({ find: /(?:^|\s)(\+\+(?!\s)([^+]*[^\s+])\+\+)$/, type: this.type })];
      },
      markdownTokenizer: { name: 'underline', level: 'inline', start: (src) => src.indexOf('++'),
        tokenize(src, _tokens, lexer) {
          const m = EDITOR_UNDERLINE_RE.exec(src);
          return m ? { type: 'underline', raw: m[0], text: m[1], tokens: lexer.inlineTokens(m[1]) } : undefined;
        } },
    }),
    Highlight.extend({
      addAttributes() {
        return { color: { default: 'yellow',
          parseHTML: (el) => {
            const c = el.getAttribute('data-color') ?? /\bhl-(\w+)/.exec(el.className)?.[1];
            return EDITOR_HIGHLIGHTS.includes(c) ? c : 'yellow';
          },
          renderHTML: (a) => ({ class: `hl-${a.color}`, 'data-color': a.color }) } };
      },
      renderMarkdown: (node, h) => `==${node.attrs?.color && node.attrs.color !== 'yellow'
        ? `{${node.attrs.color}}` : ''}${h.renderChildren(node)}==`,
      parseMarkdown: (token, h) => h.applyMark('highlight', h.parseInline(token.tokens ?? []),
        { color: token.color ?? 'yellow' }),
      markdownTokenizer: { name: 'highlight', level: 'inline', start: (src) => src.indexOf('=='),
        tokenize(src, _tokens, lexer) {
          const m = EDITOR_HIGHLIGHT_RE.exec(src);
          return m ? { type: 'highlight', raw: m[0], text: m[2], color: m[1], tokens: lexer.inlineTokens(m[2]) } : undefined;
        } },
    }),
    // A checklist: - [ ] and - [x]. Typed as "- [ ] ", the
    // "- " has already made a bullet (or joined the list above), so "[ ] " at the start of a bullet splits the list
    // there and makes that bullet a checklist.
    TaskList, TaskItem.configure({ nested: true }),
    window.Tiptap.Extension.create({
      name: 'bulletToChecklist',
      addInputRules() {
        return [new window.Tiptap.InputRule({ find: /^\[([ xX])\]\s$/, handler: ({ state, range, match, commands }) => {
          const $at = state.doc.resolve(range.from);
          if ($at.parentOffset !== 0 || $at.node(-1)?.type.name !== 'listItem' || $at.node(-2)?.type.name !== 'bulletList') return null;
          const { schema, tr } = state;
          const list = $at.node(-2);
          const at = $at.index($at.depth - 2);
          const from = $at.before($at.depth - 2);
          const items = [];
          list.forEach((n) => items.push(n));
          const item = items[at];
          const kids = [];
          item.forEach((n, _, i) => kids.push(i === 0 ? n.cut(range.to - range.from) : n));
          const parts = [];
          if (at > 0) parts.push(list.type.create(list.attrs, items.slice(0, at)));
          parts.push(schema.nodes.taskList.create(null, schema.nodes.taskItem.create({ checked: match[1] !== ' ' }, kids)));
          if (at < items.length - 1) parts.push(list.type.create(list.attrs, items.slice(at + 1)));
          tr.replaceWith(from, from + list.nodeSize, parts);
          commands.setTextSelection(from + (at > 0 ? parts[0].nodeSize : 0) + 3);
          return undefined;
        } })];
      },
    }),
    // Lists typed the plain-text way: Enter has already made the next item, so a marker typed at its start
    // ("- ", "2. ", or "[ ] " in a checklist) is dropped rather than nesting a new list there.
    window.Tiptap.Extension.create({
      name: 'listMarkerInItem',
      priority: 1000,
      addInputRules() {
        const inItem = (state, range) => {
          const $at = state.doc.resolve(range.from);
          return $at.parentOffset === 0 && $at.index($at.depth - 1) === 0 ? $at.node(-1) : null;
        };
        return [
          new window.Tiptap.InputRule({ find: /^\s*(?:[-+*]|\d+[.)])\s$/, handler: ({ state, range }) => {
            const item = inItem(state, range);
            if (!['listItem', 'taskItem'].includes(item?.type.name)) return null;
            state.tr.delete(range.from, range.to);
            return undefined;
          } }),
          new window.Tiptap.InputRule({ find: /^\[([ xX])\]\s$/, handler: ({ state, range, match }) => {
            if (inItem(state, range)?.type.name !== 'taskItem') return null;
            const $at = state.doc.resolve(range.from);
            state.tr.delete(range.from, range.to).setNodeAttribute($at.before($at.depth - 1), 'checked', match[1] !== ' ');
            return undefined;
          } }),
        ];
      },
    }),
    TableKit.configure({ table: { resizable: false } }),
    Markdown.configure({ marked: editorMarked() }),
    Placeholder.configure({ placeholder }),
    ...(ta && options.extensions ? options.extensions(ta, window.Tiptap) : []),
  ];
}

const editorEsc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const editorButton = (cmd, word, inner, extra = '') => `<button type="button" class="editor-btn" data-cmd="${cmd}"
  title="${editorEsc(W(word))}" aria-label="${editorEsc(W(word))}"${extra}>${inner}</button>`;

function editorToolbar(id) {
  const bar = document.createElement('div');
  bar.className = 'editor-bar';
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', W('formatting'));
  bar.setAttribute('aria-controls', id);
  const t = (word) => editorEsc(W(word));
  bar.innerHTML = `<select class="editor-format" data-cmd="format" title="${t('format')}" aria-label="${t('format')}">
      <option value="0">${t('paragraph')}</option><option value="1">${t('heading')} 1</option>
      <option value="2">${t('heading')} 2</option><option value="3">${t('heading')} 3</option></select>
    <span class="editor-sep" aria-hidden="true"></span>
    ${editorButton('bold', 'bold', '<span class="editor-glyph is-bold">B</span>', ' aria-pressed="false"')}
    ${editorButton('italic', 'italic', '<span class="editor-glyph is-italic">I</span>', ' aria-pressed="false"')}
    ${editorButton('underline', 'underline', '<span class="editor-glyph is-underline">U</span>', ' aria-pressed="false"')}
    ${editorButton('strike', 'strike', '<span class="editor-glyph is-strike">S</span>', ' aria-pressed="false"')}
    ${editorButton('code', 'code', '<span class="editor-glyph is-code">&lt;/&gt;</span>', ' aria-pressed="false"')}
    ${editorButton('codeblock', 'codeBlock', '<span class="editor-glyph is-code">{ }</span>', ' aria-pressed="false"')}
    <span class="editor-split">
      ${editorButton('highlight', 'highlight', `${editorSvg('highlight')}<span class="editor-swatch hl-yellow"></span>`, ' aria-pressed="false"')}
      ${editorButton('colors', 'highlightColor', editorSvg('caret'), ' aria-haspopup="true" aria-expanded="false"')}
      <span class="editor-pop editor-colors" role="group" aria-label="${t('highlightColor')}" hidden>
        ${EDITOR_HIGHLIGHTS.map((c) => `<button type="button" class="editor-color" data-color="${c}" tabindex="-1"><span
          class="editor-swatch hl-${c}"></span>${t(c)}</button>`).join('')}
        <button type="button" class="editor-color" data-color="" tabindex="-1"><span class="editor-swatch"></span>${t('noHighlight')}</button>
      </span>
    </span>
    <span class="editor-sep" aria-hidden="true"></span>
    <span class="editor-split">
      ${editorButton('link', 'link', editorSvg('link'), ' aria-haspopup="true" aria-expanded="false" aria-pressed="false"')}
      <span class="editor-pop editor-link" hidden>
        <input type="text" inputmode="url" class="editor-url" aria-label="${t('webAddress')}" placeholder="https://">
        <button type="button" class="btn btn-primary btn-small" data-link="apply">${t('apply')}</button>
        <button type="button" class="btn btn-quiet btn-small" data-link="remove">${t('removeLink')}</button>
      </span>
    </span>
    <span class="editor-sep" aria-hidden="true"></span>
    ${editorButton('ordered', 'numbered', editorSvg('numbered'), ' aria-pressed="false"')}
    ${editorButton('bullet', 'bulleted', editorSvg('bulleted'), ' aria-pressed="false"')}
    ${editorButton('checklist', 'checklist', editorSvg('checklist'), ' aria-pressed="false"')}
    ${editorButton('outdent', 'outdent', editorSvg('outdent'))}
    ${editorButton('indent', 'indent', editorSvg('indent'))}
    <span class="editor-sep" aria-hidden="true"></span>
    ${editorButton('clear', 'clear', editorSvg('clear'))}`;
  return bar;
}

// What the textarea is to hold: the Markdown, without the empty lines the editor keeps at its end.
export const editorMarkdown = (editor) => (editor.isEmpty ? ''
  : editor.getMarkdown().replace(/^\n+|(\s|&nbsp;)+$/g, '').replace(/\n{3,}/g, '\n\n'));

function editorWire(ta) {
  ta.dataset.wired = '';
  const { Editor } = window.Tiptap;
  const wrap = document.createElement('div');
  wrap.className = 'editor';
  const area = document.createElement('div');
  area.className = 'editor-area';
  area.id = `${ta.id || 'editor'}-editor`;
  const bar = editorToolbar(area.id);
  const say = document.createElement('p');
  say.className = 'editor-say';
  say.setAttribute('role', 'alert');
  say.hidden = true;
  ta.before(wrap);
  wrap.append(bar, area, say, ta);
  ta.classList.add('editor-source');
  ta.tabIndex = -1;
  ta.setAttribute('aria-hidden', 'true');
  const label = ta.id ? document.querySelector(`label[for="${CSS.escape(ta.id)}"]`) : null;

  const editor = new Editor({
    element: area,
    extensions: editorExtensions(ta.getAttribute('placeholder') ?? '', ta),
    content: literalTyping(ta.value),
    contentType: 'markdown',
    injectCSS: false,
    editorProps: {
      attributes: { role: 'textbox', 'aria-multiline': 'true', class: 'md',
        'aria-label': ta.getAttribute('aria-label') || label?.textContent.replace(/\s+/g, ' ').trim() || W('text') },
      transformPastedHTML: pasteClean,
      // A file pasted or dropped into the text is attached, as the form's file field would, never lost.
      handlePaste: (view, event) => attachDropped(ta, event.clipboardData?.files),
      handleDrop: (view, event) => attachDropped(ta, event.dataTransfer?.files),
    },
  });
  // Tiptap writes every &, < and > as an entity, which anything reading the Markdown then shows. Escaped here only
  // where the reader would take it for one: & before an entity's name, < before a tag, an address or a mention.
  editor.markdown.encodeTextForMarkdown = function encodeText(text, node, parent) {
    const coded = (t) => this.codeTypes.has(typeof t === 'string' ? t : t?.type);
    if ((parent?.type != null && coded(parent)) || (node.marks || []).some(coded)) return text;
    return this.escapeMarkdownSyntax(text).replace(/&(?=#?[A-Za-z0-9]+;)/g, '&amp;').replace(/<(?=[A-Za-z/!?@])/g, '\\<');
  };
  wrap.editor = editor;
  editors.add(editor);
  const mirror = () => {
    for (const name of ['aria-required', 'aria-describedby']) {
      const value = ta.getAttribute(name);
      if (value == null) editor.view.dom.removeAttribute(name);
      else editor.view.dom.setAttribute(name, value);
    }
  };
  mirror();
  new MutationObserver(mirror).observe(ta, { attributes: true, attributeFilter: ['aria-required', 'aria-describedby'] });

  const max = Number(ta.getAttribute('maxlength')) || 0;
  const sync = () => {
    const md = editorMarkdown(editor);
    if (md === ta.value) return;
    ta.value = md;
    ta.setCustomValidity(max && md.length > max
      ? W('tooLong')(md.length - max)
      : '');
    if (ta.validity.valid) say.hidden = true;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  };
  editor.on('update', sync);
  // The browser would point at a box nobody can see; the line under the editor says it instead.
  ta.addEventListener('invalid', (e) => {
    e.preventDefault();
    say.textContent = ta.validationMessage;
    say.hidden = false;
    editor.commands.focus();
  });
  ta.addEventListener('focus', () => editor.commands.focus('end'));
  ta.form?.addEventListener('reset', () => setTimeout(() => {
    editor.commands.setContent(literalTyping(ta.value), { contentType: 'markdown' });
  }));

  // The buttons.
  const pick = (sel) => bar.querySelector(sel);
  const format = pick('[data-cmd="format"]');
  const colorsBtn = pick('[data-cmd="colors"]');
  const colors = pick('.editor-colors');
  const linkBtn = pick('[data-cmd="link"]');
  const linkPop = pick('.editor-link');
  const url = pick('.editor-url');
  const run = () => editor.chain().focus();
  const close = (except) => {
    for (const [btn, pop] of [[colorsBtn, colors], [linkBtn, linkPop]]) {
      if (pop === except) continue;
      pop.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    }
  };
  const open = (btn, pop, first) => {
    close(pop);
    pop.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    first.focus();
  };
  const COMMANDS = {
    bold: () => run().toggleBold().run(),
    italic: () => run().toggleItalic().run(),
    underline: () => run().toggleUnderline().run(),
    strike: () => run().toggleStrike().run(),
    code: () => run().toggleCode().run(),
    codeblock: () => run().toggleCodeBlock().run(),
    highlight: () => (editor.isActive('highlight') ? run().unsetHighlight().run()
      : run().setHighlight({ color: 'yellow' }).run()),
    colors: () => (colors.hidden ? open(colorsBtn, colors, colors.querySelector('button')) : close()),
    link: () => {
      if (!linkPop.hidden) { close(); return; }
      url.value = editor.getAttributes('link').href ?? '';
      open(linkBtn, linkPop, url);
    },
    ordered: () => run().toggleOrderedList().run(),
    bullet: () => run().toggleBulletList().run(),
    checklist: () => run().toggleTaskList().run(),
    outdent: () => run().liftListItem('listItem').run(),
    indent: () => run().sinkListItem('listItem').run(),
    clear: () => run().unsetAllMarks().clearNodes().run(),
  };
  bar.addEventListener('click', (e) => {
    const color = e.target.closest('[data-color]');
    if (color) {
      close();
      if (color.dataset.color) run().setHighlight({ color: color.dataset.color }).run();
      else run().unsetHighlight().run();
      return;
    }
    const link = e.target.closest('[data-link]');
    if (link) { applyLink(link.dataset.link === 'remove'); return; }
    const cmd = e.target.closest('button[data-cmd]')?.dataset.cmd;
    if (cmd) COMMANDS[cmd]();
  });
  // A button keeps the editor's selection: pressing one does not take the focus from the text.
  bar.addEventListener('mousedown', (e) => {
    if (e.target.closest('button') && !e.target.closest('.editor-link')) e.preventDefault();
  });
  format.addEventListener('change', () => {
    const level = Number(format.value);
    if (level) run().setHeading({ level }).run();
    else run().setParagraph().run();
  });
  function applyLink(remove) {
    let href = url.value.trim();
    close();
    if (remove || !href) { run().extendMarkRange('link').unsetLink().run(); return; }
    if (!/^(https?:|mailto:)/i.test(href)) href = /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(href) ? `mailto:${href}` : `https://${href}`;
    if (editor.state.selection.empty && !editor.isActive('link')) {
      run().insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run();
    } else run().extendMarkRange('link').setLink({ href }).run();
  }
  url.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); applyLink(false); }
  });
  bar.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (!colors.hidden || !linkPop.hidden)) {
      e.preventDefault();
      const back = !colors.hidden ? colorsBtn : linkBtn;
      close();
      back.focus();
      return;
    }
    // One stop on the way through the page; the arrows move along the row.
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || e.target === url) return;
    const stops = [...bar.querySelectorAll(':scope > select, :scope > button, :scope > .editor-split > button')]
      .filter((el) => !el.disabled);
    const pop = e.target.closest('.editor-pop');
    const row = pop ? [...pop.querySelectorAll('button')] : stops;
    const i = row.indexOf(e.target);
    if (i < 0) return;
    e.preventDefault();
    const next = row[e.key === 'Home' ? 0 : e.key === 'End' ? row.length - 1
      : (i + (e.key === 'ArrowRight' ? 1 : -1) + row.length) % row.length];
    if (!pop) for (const el of stops) el.tabIndex = el === next ? 0 : -1;
    next.focus();
  });
  document.addEventListener('pointerdown', (e) => { if (!wrap.contains(e.target)) close(); });
  const stops = [...bar.querySelectorAll(':scope > select, :scope > button, :scope > .editor-split > button')];
  stops.forEach((el, i) => { el.tabIndex = i ? -1 : 0; });

  const refresh = () => {
    const press = (cmd, on) => pick(`[data-cmd="${cmd}"]`).setAttribute('aria-pressed', String(on));
    for (const mark of ['bold', 'italic', 'underline', 'strike', 'code', 'highlight', 'link']) press(mark, editor.isActive(mark));
    press('codeblock', editor.isActive('codeBlock'));
    press('ordered', editor.isActive('orderedList'));
    press('bullet', editor.isActive('bulletList'));
    press('checklist', editor.isActive('taskList'));
    const level = [1, 2, 3].find((n) => editor.isActive('heading', { level: n })) ?? 0;
    format.value = String(level);
    pick('[data-cmd="outdent"]').disabled = !editor.can().liftListItem('listItem');
    pick('[data-cmd="indent"]').disabled = !editor.can().sinkListItem('listItem');
  };
  editor.on('transaction', refresh);
  refresh();
}

/** Wires every textarea[data-editor] in root not yet wired; resolves once they are. */
export function mountEditors(root = document) {
  for (const editor of editors) {
    if (!editor.view.dom.isConnected) { editor.destroy(); editors.delete(editor); }
  }
  const boxes = [...root.querySelectorAll('textarea[data-editor]:not([data-wired])')];
  if (!boxes.length) return Promise.resolve();
  editorLoading ??= window.Tiptap ? Promise.resolve() : new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = boxes[0].dataset.editor || options.bundle || besideMe();
    s.onload = resolve;
    s.onerror = reject;
    document.head.append(s);
  });
  return editorLoading.then(() => {
    for (const ta of boxes) if (!ta.hasAttribute('data-wired') && ta.isConnected) editorWire(ta);
  }, () => { editorLoading = null; });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => mountEditors());
else mountEditors();
