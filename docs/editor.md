# Editor and Markdown

One editor and one Markdown dialect for whatever a person writes on a site: `assets/editor.js` in the page,
`markdown.js` on the server. The editor writes Markdown, and the page draws it.

```html
<link rel="stylesheet" href="/brand/markdown.css?v=0.33.0">
<link rel="stylesheet" href="/brand/editor.css?v=0.33.0">
<script type="module" src="/brand/editor.js?v=0.33.0"></script>
<textarea name="body" data-editor="" aria-label="Page Text">**Some** text</textarea>
```

```js
const { renderMarkdown } = require('gateiron-shared/markdown');
renderMarkdown(source);                    // HTML, safe to put on a page; links open in a new tab
renderMarkdown(source, { newTab: false });
```

- A `textarea[data-editor]` becomes the editor once the page has loaded: a row of buttons (paragraph or heading,
  bold, italic, underline, strikethrough, code, code block, highlight and its colors, link, numbered and bulleted
  lists, checklist, outdent, indent, remove formatting) over the text, with the textarea kept in its form, out of
  sight, holding the Markdown and firing `input` as it changes. `data-editor` names the Tiptap bundle; empty, it is
  `vendor/tiptap/tiptap.min.js` beside `editor.js`, with `editor.js`'s own `?v=`. The bundle loads only on a page
  with a box. `mountEditors(root)` wires boxes added later and resolves once they are wired; the wrapper
  (`.editor`) holds the Tiptap editor as `.editor`.
- `configureEditors({ words, extensions, bundle })`, from a module that runs before the page has loaded:
  `words` replaces any of the editor's words by name (`WORDS` in `editor.js`), `extensions(textarea, Tiptap)`
  returns Tiptap extensions to add to each box (the bundle carries `Mention`, `Suggestion`, `Plugin` and
  `PluginKey` for them), and `bundle` is the address a box without one uses.
- Pasted Word and Google Docs text keeps its headings, emphasis, lists, links and tables and loses its fonts and
  colors. A file pasted or dropped goes to the first file field shown in the box's form.
- The dialect: standard Markdown with raw HTML off, plus `++underline++`, `==highlight==` and `=={green}…==` (the
  colors are `HIGHLIGHTS`), `- [ ]` and `- [x]` checklist boxes, and a single line break kept. Indented code,
  quotes, rules, images and underlined headings are off. What people type that Markdown would swallow (`5*3`, a
  line of tildes, `can`t`) is read as typed (`literalTyping`, which both halves apply).
- `createMarkdown({ newTab })` is the dialect's markdown-it, for a site that adds rules of its own; render
  `literalTyping(source)` with it. `asTyped(words)` makes any words Markdown that draws them as written.
  `taskLines(source)` and `shapeOf(source)` read a text's checklist boxes.
- `markdown.css` draws a page's own text under `.md` as the editor shows it, and the highlight colors
  (`--hl-*`) wherever a `mark.hl-*` is; `editor.css` draws the editor. The editor's classes (`.editor`,
  `.editor-*`, `.md`, `.tiptap`, `.hl-*`, `.task-*`) are NotUserError's, which wrote it.
- `tools/build-tiptap.sh` rebuilds the bundle and its `LICENSES.txt` after a change to a `@tiptap/*`, `marked`
  or `esbuild` version; `test/editor.browser.test.js` drives the editor in Firefox.
