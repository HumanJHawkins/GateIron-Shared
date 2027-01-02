// The Markdown dialect's two rules that both halves need: the highlight colors, and what people type that Markdown
// would swallow. One file for the server (require: markdown.js) and the browser (import: editor.js, which finds it
// on globalThis.GateIronMarkdown). markdown.css's --hl-* and mark.hl-* hold the same colors, one rule each.
(function () {
  /** The highlight colors, the first being plain ==text==; =={green}…== names another. */
  const HIGHLIGHTS = ['yellow', 'green', 'blue', 'pink'];

  // What people type that Markdown would swallow is read as typed, outside code and web addresses, which stay
  // exactly as typed: a line of tildes (a divider, never a fence), a line of only * - or _ (never an empty list),
  // an asterisk between two letters or digits or beside a slash (5*3, src/**/*.ts), and a backtick between two
  // letters (can`t ... won`t is never code). A fence nobody closed runs to the end, as Markdown draws it, and that and
  // (?!`) keep a page of backticks from being read again from each one.
  const KEEP_BLOCKS = /(^ {0,3}(`{3,})(?!`)[^`\n]*\n(?:[\s\S]*?^ {0,3}\2`*[ \t]*$|[\s\S]*)|(?:https?:\/\/|www\.|mailto:)\S+)/gm;
  const KEEP_SPANS = /(`+)[^`]*?\1/g;
  const around = (text, re, fn) => {
    let out = '';
    let last = 0;
    for (const m of text.matchAll(re)) { out += fn(text.slice(last, m.index)) + m[0]; last = m.index + m[0].length; }
    return out + fn(text.slice(last));
  };
  const plainTyping = (t) => t.replace(/^( {0,3})(~{3,})/gm, '$1\\$2')
    .replace(/^( {0,3})([*_-])((?: *\2){2,} *)$/gm, '$1\\$2$3')
    .replace(/(?<=[\p{L}\p{N}])\*(?=[\p{L}\p{N}])|(?<=\/)\*|\*(?=\/)/gu, '\\*');
  const literalTyping = (source) => around(String(source ?? ''), KEEP_BLOCKS, (text) =>
    around(text.replace(/(?<=\p{L})`(?=\p{L})/gu, '\\`'), KEEP_SPANS, plainTyping));

  const dialect = { HIGHLIGHTS, literalTyping };
  if (typeof module === 'object' && module.exports) { module.exports = dialect; } else { globalThis.GateIronMarkdown = dialect; }
})();
