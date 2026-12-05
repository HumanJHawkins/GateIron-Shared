'use strict';
// What the editor (assets/editor.js) writes for each of its formats, and what markdown.js draws for it.
const FORMATS = [
  ['# One', '<h1>One</h1>'],
  ['## Two', '<h2>Two</h2>'],
  ['### Three', '<h3>Three</h3>'],
  ['**bold**', '<strong>bold</strong>'],
  ['*italic*', '<em>italic</em>'],
  ['++under++', '<u>under</u>'],
  ['~~struck~~', '<s>struck</s>'],
  ['==marked==', '<mark class="hl-yellow">marked</mark>'],
  ['=={green}greened==', '<mark class="hl-green">greened</mark>'],
  ['=={blue}blued==', '<mark class="hl-blue">blued</mark>'],
  ['=={pink}pinked==', '<mark class="hl-pink">pinked</mark>'],
  ['[the doc](https://example.com/a_b)', '<a href="https://example.com/a_b" rel="noopener noreferrer" target="_blank">the doc</a>'],
  ['1. first\n2. second', '<ol>\n<li>first</li>\n<li>second</li>\n</ol>'],
  ['- dot\n  - nested', '<ul>\n<li>dot\n<ul>\n<li>nested</li>\n</ul>\n</li>\n</ul>'],
  ['| A   | B   |\n| --- | --- |\n| 1   | 2   |', '<th>A</th>'],
  ['1. first\n   1. inner', '<ol>\n<li>first\n<ol>\n<li>inner</li>'],
  ['***both*** and **bold *it***', '<em><strong>both</strong></em> and <strong>bold <em>it</em></strong>'],
  ['one  \ntwo', '<p>one<br>\ntwo</p>'],
  ['AT&T \\<b> \\*not\\*', '<p>AT&amp;T &lt;b&gt; *not*</p>'],
  ['`tick`', '<code>tick</code>'],
  ['```\nfenced **not bold**\n```', '<pre><code>fenced **not bold**\n</code></pre>'],
  ['- [ ] to do\n- [x] done', '<li class="task-item"><input type="checkbox" class="task-box" data-task="0"'],
];

module.exports = { FORMATS };
