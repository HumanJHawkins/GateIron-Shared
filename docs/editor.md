---
title: Editor and Markdown
description: The editor for whatever a person writes on a site, and the Markdown it writes.
group: Building
order: 50
---
# Editor and Markdown

For whatever a person writes on a site: the editor in the page writes Markdown, and the server draws it.

```html
<link rel="stylesheet" href="/brand/markdown.css?v=<version>">
<link rel="stylesheet" href="/brand/editor.css?v=<version>">
<script type="module" src="/brand/editor.js?v=<version>"></script>
<textarea name="body" data-editor="" aria-label="Page Text">**Some** text</textarea>
```

```js
const { renderMarkdown } = require('gateiron-shared/markdown');
renderMarkdown(source);                    // HTML, safe to put on a page; links open in a new tab
renderMarkdown(source, { newTab: false });
```

- A `textarea[data-editor]` becomes the editor once the page has loaded: a row of buttons (paragraph or heading,
  bold, italic, underline, strikethrough, code, code block, highlight and its colors, link, numbered and bulleted
  lists, checklist, outdent, indent, remove formatting) over the text. The textarea stays in its form, out of
  sight, holding the Markdown and firing `input` as it changes. `data-editor` names the Tiptap bundle; empty, it is the
  one in this package, loaded only on a page with a box.
- `mountEditors(root)` wires boxes added later and resolves once they are wired. The wrapper element (class `.editor`)
  has the Tiptap editor as its `editor` property.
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
  (`--hl-*`) wherever a `mark.hl-*` is. `editor.css` draws the editor.
- `tools/build-tiptap.sh` rebuilds the bundle and its `LICENSES.txt` after a change to a `@tiptap/*`, `marked`
  or `esbuild` version.
