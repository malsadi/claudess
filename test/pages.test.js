// Tests of the pages: every design exists, is listed, parses, and loads nothing from the internet.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');

const WEB = path.join(__dirname, '..', 'web');
const stage = fs.readFileSync(path.join(WEB, 'stage.js'), 'utf8');
const listed = [...stage.matchAll(/^\s*\['([a-z]+)', '([^']+)', '([^']+)'\],$/gm)].map((m) => m[1]);
const pages = fs.readdirSync(WEB).filter((f) => f.endsWith('.html'));
const scripts = (html) => [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

test('thirteen designs are listed, and each has its page', () => {
  assert.equal(listed.length, 13);
  for (const name of listed) assert.ok(pages.includes(name + '.html'), `${name}.html is missing`);
  assert.deepEqual(pages.filter((p) => p !== 'index.html').map((p) => p.slice(0, -5)).sort(), [...listed].sort(), 'no page without a listing');
});

test('the browser launcher offers the same designs', () => {
  const cli = fs.readFileSync(path.join(__dirname, '..', 'bin', 'claudess-web.js'), 'utf8');
  const offered = cli.match(/const DESIGNS = \[([^\]]+)\]/)[1].replace(/['\s]/g, '').split(',');
  assert.deepEqual(offered, listed);
});

test('every script parses', () => {
  assert.doesNotThrow(() => new vm.Script(stage, { filename: 'stage.js' }));
  for (const page of pages) {
    const found = scripts(fs.readFileSync(path.join(WEB, page), 'utf8'));
    assert.ok(found.length, `${page} has a script`);
    found.forEach((code) => assert.doesNotThrow(() => new vm.Script(code, { filename: page }), `${page} does not parse`));
  }
});

test('every design is built on the shared engine', () => {
  for (const name of listed) {
    const html = fs.readFileSync(path.join(WEB, name + '.html'), 'utf8');
    assert.match(html, /<script src="stage\.js"><\/script>/, `${name} loads stage.js`);
    assert.match(html, /Stage\.connect\(\)/, `${name} connects to the feed`);
    assert.match(html, /S\.agents/, `${name} shows sub-agents`);
  }
});

test('nothing is loaded from the internet', () => {
  for (const file of [...pages, 'stage.js']) {
    const text = fs.readFileSync(path.join(WEB, file), 'utf8');
    assert.doesNotMatch(text, /(src|href)\s*=\s*["'](https?:)?\/\//i, `${file} links to an outside address`);
    assert.doesNotMatch(text, /@import|url\(\s*["']?https?:/i, `${file} imports from an outside address`);
    assert.doesNotMatch(text, /\bfetch\(\s*["'`]https?:/i, `${file} fetches from an outside address`);
  }
});

test('every page draws with the terminal\'s colours', () => {
  for (const page of pages) {
    const html = fs.readFileSync(path.join(WEB, page), 'utf8');
    assert.match(html, /<script src="terminal\.js"><\/script><script src="stage\.js"><\/script>/, `${page} loads the terminal's colours before the engine`);
    const css = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('');
    assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgba?\(/i, `${page} has a colour of its own in its page style`);
  }
  assert.match(stage, /CanvasGradient\.prototype\.addColorStop = /, 'gradient colours are translated');
  for (const key of ['fill', 'stroke', 'shadow', 'blend']) assert.match(stage, new RegExp(`swap\\('${key}'`), `${key} colours are translated`);
});
