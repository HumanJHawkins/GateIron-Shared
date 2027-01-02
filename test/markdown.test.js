'use strict';
// markdown.js: what the page draws for each format the editor writes, what it refuses to draw, and the dialect's
// helpers (literalTyping, asTyped, checklists).
const test = require('node:test');
const assert = require('node:assert/strict');
const { renderMarkdown, createMarkdown, literalTyping, asTyped, taskLines, shapeOf, HIGHLIGHTS } = require('../markdown.js');
const { FORMATS } = require('./lib/formats.js');

test('each format the editor writes draws as its HTML', () => {
  for (const [source, html] of FORMATS) {
    assert.ok(renderMarkdown(source).includes(html), `${JSON.stringify(source)} drew ${renderMarkdown(source)}`);
  }
});

test('raw HTML and unsafe links are text, never markup', () => {
  const out = renderMarkdown('<script>alert(1)</script> <b onclick="x">b</b>\n\n[x](javascript:alert(1)) [y](data:text/html,1)');
  assert.ok(!/<script|<b |href="javascript|href="data/i.test(out), out);
  assert.ok(out.includes('&lt;script&gt;'));
});

test('links: rel always, a new tab unless newTab is false; a bare address is a link', () => {
  assert.equal(renderMarkdown('see https://example.com/a', { newTab: false }),
    '<p>see <a href="https://example.com/a" rel="noopener noreferrer">https://example.com/a</a></p>\n');
  assert.ok(renderMarkdown('[a](/shop/cart)').includes('<a href="/shop/cart" rel="noopener noreferrer" target="_blank">a</a>'));
  assert.ok(!renderMarkdown('example.com').includes('<a'), 'no fuzzy links');
});

test('what people type stays as typed: 5*3, a line of tildes, can`t, C++ and C++', () => {
  assert.equal(renderMarkdown('5*3 and 4*2'), '<p>5*3 and 4*2</p>\n');
  assert.equal(renderMarkdown('~~~\nnot a fence'), '<p>~~~<br>\nnot a fence</p>\n');
  assert.equal(renderMarkdown('can`t won`t'), '<p>can`t won`t</p>\n');
  assert.equal(renderMarkdown('C++ and C++'), '<p>C++ and C++</p>\n');
  assert.equal(literalTyping('a*b `x*y`'), 'a\\*b `x*y`', 'code keeps its asterisk');
});

test('asTyped: any words draw exactly as written', () => {
  for (const words of ['# not a heading', '- not a list', '1. not a list', 'a *b* _c_ [d](e) <f> & g == h ++ i', 'https://x.example/y', '5*3', 'C:\\path']) {
    const html = renderMarkdown(asTyped(words));
    const text = html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
    assert.equal(text, words, `${words} drew ${html}`);
  }
});

test('hostile text takes no time, and a fence nobody closed is kept to the end', () => {
  const started = Date.now();
  for (const c of ['`', '```a\n', '\n', ' \n']) { literalTyping(c.repeat(100000)); asTyped('a' + c.repeat(100000)); }
  assert.ok(Date.now() - started < 2000, (Date.now() - started) + ' ms');
  assert.equal(literalTyping('5*3\n```\n5*3\n'), '5\\*3\n```\n5*3\n');
  assert.equal(literalTyping('```a``` b\n5*3*4\n'), '```a``` b\n5\\*3\\*4\n', 'a line that starts with code is not a fence');
});

test('checklist: boxes numbered with their keys; taskLines and shapeOf agree on them', () => {
  const src = '- [ ] one\n- [x] two\n- [ ] one\n\n1. [ ] not a box';
  const html = renderMarkdown(src);
  assert.equal((html.match(/class="task-box"/g) || []).length, 3);
  assert.ok(html.includes('data-task="1"') && html.includes(' checked disabled aria-label="two"'));
  const lines = taskLines(src);
  assert.deepEqual(lines.map((l) => [l.line, l.done, l.text]), [[0, false, 'one'], [1, true, 'two'], [2, false, 'one']]);
  assert.notEqual(lines[0].key, lines[2].key, 'two items alike are told apart');
  assert.equal(shapeOf('- [x] a'), shapeOf('- [ ] a'));
});

test('createMarkdown is the same dialect, for a site to add its own rules to', () => {
  const md = createMarkdown({ newTab: false });
  md.core.ruler.push('shout', (state) => { state.env.ran = true; });
  const env = {};
  assert.equal(md.render(literalTyping('=={pink}p=='), env), '<p><mark class="hl-pink">p</mark></p>\n');
  assert.equal(env.ran, true);
  assert.deepEqual(HIGHLIGHTS, ['yellow', 'green', 'blue', 'pink']);
});
