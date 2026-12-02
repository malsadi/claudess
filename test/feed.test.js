// Tests of the event feed, run against the made-up sample session.   node --test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { start, projectDir, cleanSettings, cleanTerminal } = require('../feed/server');
const sample = require('../samples/sample');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'claudess-test-'));

/** Reads the replayed events: everything the feed sends up to its "_live" marker. */
function events(feed) {
  return new Promise((resolve, reject) => {
    const req = http.get(feed.url + 'events', (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (d) => {
        text += d;
        if (text.includes('"kind":"_live"')) {
          req.destroy();
          resolve(text.split('\n').filter((l) => l.startsWith('data: ')).map((l) => JSON.parse(l.slice(6))));
        }
      });
    });
    req.on('error', (err) => { if (err.code !== 'ECONNRESET') reject(err); });
  });
}
function request(feed, method, url, body) {
  return new Promise((resolve, reject) => {
    const req = http.request(feed.url.replace(/\/$/, '') + url, { method, headers: body ? { 'Content-Type': 'application/json' } : {} }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { text += d; });
      res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'], text }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

test('the sample session is replayed in full', async (t) => {
  const dir = tmp();
  sample.build(dir);
  const feed = await start({ root: dir, port: 0, settingsFile: path.join(dir, 'settings.json') });
  t.after(() => feed.close().then(() => fs.rmSync(dir, { recursive: true, force: true })));

  const evs = await events(feed);
  const main = evs.filter((e) => !e.agent);
  assert.equal(main.filter((e) => e.kind === 'prompt').length, 2, 'two requests');
  assert.equal(main.filter((e) => e.kind === 'done').length, 2, 'two finished turns');
  assert.equal(main.filter((e) => e.kind === 'tool').length, 14, 'fourteen main actions');
  assert.equal(main.filter((e) => e.kind === 'tool_done' && e.error).length, 1, 'one failed main action');
  assert.ok(main.some((e) => e.kind === 'usage' && e.ctx > 0 && e.model === 'claude-sample'), 'context use is reported');
  assert.equal(evs.find((e) => e.kind === 'source').detail, 'sample-session.jsonl');
  const read = main.find((e) => e.kind === 'tool' && e.name === 'Read');
  assert.equal(read.file, 'app/importer/reader.ts', 'a file action carries its file');
});

test('each sub-agent is linked to the step that launched it, and ended', async (t) => {
  const dir = tmp();
  sample.build(dir);
  const feed = await start({ root: dir, port: 0, settingsFile: path.join(dir, 'settings.json') });
  t.after(() => feed.close().then(() => fs.rmSync(dir, { recursive: true, force: true })));

  const evs = await events(feed);
  const starts = evs.filter((e) => e.kind === 'agent_start');
  assert.deepEqual(starts.map((e) => [e.agent, e.parent, e.label]).sort(), [
    ['helperA', 'tA', 'Survey the importer'],
    ['helperB', 'tB', 'Profile the slow path'],
  ]);
  const launches = evs.filter((e) => e.kind === 'tool' && e.name === 'Agent' && !e.agent).map((e) => e.id).sort();
  assert.deepEqual(launches, ['tA', 'tB'], 'the launch steps are in the main session');

  const a = evs.filter((e) => e.agent === 'helperA'), b = evs.filter((e) => e.agent === 'helperB');
  assert.equal(a.filter((e) => e.kind === 'tool').length, 14);
  assert.equal(a.filter((e) => e.kind === 'tool_done' && e.error).length, 1, 'its one failed step is reported');
  assert.equal(b.filter((e) => e.kind === 'tool').length, 6);
  assert.equal(a.filter((e) => e.kind === 'agent_done').length, 1);
  assert.equal(b.filter((e) => e.kind === 'agent_done').length, 1);
  assert.ok(!evs.some((e) => e.agent && (e.kind === 'prompt' || e.kind === 'done')), 'a sub-agent never opens or closes a main turn');
  for (const list of [a, b]) assert.equal(list[0].kind, 'agent_start', 'agent_start comes before its steps');
});

test('a sub-agent that is still working is not ended', async (t) => {
  const dir = tmp();
  const p = sample.build(dir);
  const note = p.B.replace(/\.jsonl$/, '.meta.json');
  fs.writeFileSync(note, JSON.stringify({ ...JSON.parse(fs.readFileSync(note, 'utf8')), finished: false }));
  const feed = await start({ root: dir, port: 0, settingsFile: path.join(dir, 'settings.json') });
  t.after(() => feed.close().then(() => fs.rmSync(dir, { recursive: true, force: true })));

  const evs = await events(feed);
  assert.equal(evs.filter((e) => e.kind === 'agent_done' && e.agent === 'helperB').length, 0);
  assert.equal(evs.filter((e) => e.kind === 'agent_done' && e.agent === 'helperA').length, 1);
});

test('new lines are picked up while the feed runs', async (t) => {
  const dir = tmp();
  const p = sample.build(dir);
  const feed = await start({ root: dir, port: 0, settingsFile: path.join(dir, 'settings.json') });
  t.after(() => feed.close().then(() => fs.rmSync(dir, { recursive: true, force: true })));

  const before = (await events(feed)).filter((e) => e.kind === 'prompt').length;
  fs.appendFileSync(p.main, JSON.stringify({ type: 'user', timestamp: new Date().toISOString(), message: { content: 'One more thing' } }) + '\n');
  await new Promise((r) => setTimeout(r, 600));
  const after = (await events(feed)).filter((e) => e.kind === 'prompt');
  assert.equal(after.length, before + 1);
  assert.equal(after[after.length - 1].detail, 'One more thing');
});

test('the hook endpoint accepts Claude Code hooks and plain events', async (t) => {
  const dir = tmp();
  const feed = await start({ root: dir, port: 0, settingsFile: path.join(dir, 'settings.json') });
  t.after(() => feed.close().then(() => fs.rmSync(dir, { recursive: true, force: true })));

  assert.equal((await request(feed, 'POST', '/hook', JSON.stringify({ hook_event_name: 'PreToolUse', tool_use_id: 'h1', tool_name: 'Read', tool_input: { file_path: 'a.txt' } }))).status, 204);
  assert.equal((await request(feed, 'POST', '/hook', JSON.stringify({ kind: 'tool', id: 'x1', name: 'Bash', detail: 'make' }))).status, 204);
  assert.equal((await request(feed, 'POST', '/hook', 'not json')).status, 204, 'bad input is ignored, not an error');
  const evs = await events(feed);
  assert.deepEqual(evs.filter((e) => e.kind === 'tool').map((e) => [e.id, e.name, e.file || e.detail]), [['h1', 'Read', 'a.txt'], ['x1', 'Bash', 'make']]);
});

test('only the pages are served, and nothing outside their folder', async (t) => {
  const dir = tmp();
  const feed = await start({ root: dir, port: 0, settingsFile: path.join(dir, 'settings.json') });
  t.after(() => feed.close().then(() => fs.rmSync(dir, { recursive: true, force: true })));

  const home = await request(feed, 'GET', '/');
  assert.equal(home.status, 200);
  assert.match(home.type, /text\/html/);
  assert.equal((await request(feed, 'GET', '/nebula.html')).status, 200);
  assert.equal((await request(feed, 'GET', '/stage.js')).status, 200);
  const icon = await request(feed, 'GET', '/icon.svg');
  assert.equal(icon.status, 200);
  assert.equal(icon.type, 'image/svg+xml');
  for (const url of ['/../feed/server.js', '/..%2Ffeed%2Fserver.js', '/server.js', '/../package.json', '/package.json', '/nope.html', '/%2e%2e/README.md'])
    assert.equal((await request(feed, 'GET', url)).status, 404, url);
  assert.equal((await request(feed, 'DELETE', '/nebula.html')).status, 405);
});

test('settings keep only known names and values', async (t) => {
  const dir = tmp(), file = path.join(dir, 'conf', 'settings.json');
  const feed = await start({ root: dir, port: 0, settingsFile: file });
  t.after(() => feed.close().then(() => fs.rmSync(dir, { recursive: true, force: true })));

  assert.deepEqual(JSON.parse((await request(feed, 'GET', '/settings')).text), {}, 'no file yet');
  await request(feed, 'POST', '/settings', JSON.stringify({ pace: 'slow', legend: 'on', theme: 'black', layout: 'sideways', evil: '../../x', sound: 1 }));
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { pace: 'slow', legend: 'on' }, 'the old Background setting is dropped too');
  assert.deepEqual(JSON.parse((await request(feed, 'GET', '/settings')).text), { pace: 'slow', legend: 'on' });
  assert.deepEqual(cleanSettings(null), {});
});

test('settings keep the new global rows, with their exact values', () => {
  const all = { failures: 'turn', pace: 'live', legend: 'on', text: 'large', motion: 'reduced' };
  assert.deepEqual(cleanSettings(all), all);
  for (const [k, v] of [['failures', 'fade'], ['failures', 'fixed'], ['legend', 'off'], ['text', 'normal'], ['motion', 'full'], ['pace', 'fast']])
    assert.deepEqual(cleanSettings({ [k]: v }), { [k]: v }, `${k}=${v}`);
  assert.deepEqual(cleanSettings({ failures: 'forever', pace: 'turbo', legend: true, text: 'huge', motion: 'none' }), {}, 'unknown values are dropped');
});

test('settings keep the history and sub-agents rows, with their exact values', () => {
  const all = { history: 'last3', agents: 'list' };
  assert.deepEqual(cleanSettings(all), all);
  for (const [k, v] of [['history', 'session'], ['history', 'last3'], ['history', 'turn'], ['agents', 'full'], ['agents', 'list'], ['agents', 'hidden']])
    assert.deepEqual(cleanSettings({ [k]: v }), { [k]: v }, `${k}=${v}`);
  assert.deepEqual(cleanSettings({ history: 'all', agents: 'on' }), {}, 'unknown values are dropped');
  assert.deepEqual(cleanSettings({ history: 'TURN', agents: 'hidden ' }), {}, 'exact values only');
});

test('settings keep namespaced design rows, and drop unknown designs, keys and values', () => {
  const design = {
    'nebula.span': '1m', 'radar.span': '5m', 'orchestra.span': 'auto', 'timeline.span': '5m',
    'metro.board': 'compact', 'control.scope': 'turn', 'control.sections': 'essentials',
    'river.width': 'count', 'matrix.text': 'horizontal', 'tree.withering': 'stay',
  };
  assert.deepEqual(cleanSettings(design), design);
  for (const [k, v] of [['metro.board', 'off'], ['metro.board', 'on'], ['control.scope', 'session'], ['control.sections', 'all'],
    ['river.width', 'time'], ['matrix.text', 'vertical'], ['tree.withering', 'fall'], ['nebula.span', 'auto']])
    assert.deepEqual(cleanSettings({ [k]: v }), { [k]: v }, `${k}=${v}`);
  assert.deepEqual(cleanSettings({
    'galaxy.span': '1m', 'timeline.board': 'on', 'metro.span': '1m', 'timeline.span': '15s', 'tree.withering': 'fall ',
    'river.width': 'COUNT', span: '1m', '__proto__.span': '1m', 'nebula.': '1m',
  }), {}, 'a key belongs to one design, with its own values');
});

test('an own __proto__ key in the settings is dropped, and pollutes nothing', () => {
  const o = JSON.parse('{"__proto__":{"pace":"slow"},"pace":"fast"}');
  assert.ok(Object.prototype.hasOwnProperty.call(o, '__proto__'), 'a real own key');
  const out = cleanSettings(o);
  assert.deepEqual(out, { pace: 'fast' });
  assert.deepEqual(Object.keys(out), ['pace']);
  assert.equal(Object.getPrototypeOf(out), Object.prototype);
  assert.equal({}.pace, undefined, 'Object.prototype is not polluted');
});

test('a full settings object, with every row at its longest value, is saved', async (t) => {
  const dir = tmp(), file = path.join(dir, 'settings.json');
  const feed = await start({ root: dir, port: 0, settingsFile: file });
  t.after(() => feed.close().then(() => fs.rmSync(dir, { recursive: true, force: true })));
  const full = {
    layout: 'full', pace: 'normal', labels: 'short', numbers: 'off', sound: 'off',
    failures: 'fixed', legend: 'off', text: 'normal', motion: 'reduced', history: 'last3', agents: 'hidden',
    'nebula.span': 'auto', 'radar.span': 'auto', 'orchestra.span': 'auto', 'timeline.span': 'auto',
    'metro.board': 'compact', 'control.scope': 'session', 'control.sections': 'essentials',
    'river.width': 'count', 'matrix.text': 'horizontal', 'tree.withering': 'stay',
  };
  // pretty-printed and padded with rows the feed drops, as a later page might send
  const body = JSON.stringify({ ...full, pad: 'everything-for-now', other: 'all-of-them-shown' }, null, 2);
  assert.ok(body.length < 4096 / 2, `the whole object (${body.length} bytes) uses under half the 4096-byte cap, leaving room for more rows`);
  assert.equal((await request(feed, 'POST', '/settings', body)).status, 204);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), full);
  assert.deepEqual(JSON.parse((await request(feed, 'GET', '/settings')).text), full);
});

test('a settings body over the size cap is refused and nothing is written', async (t) => {
  const dir = tmp(), file = path.join(dir, 'settings.json');
  const feed = await start({ root: dir, port: 0, settingsFile: file });
  t.after(() => feed.close().then(() => fs.rmSync(dir, { recursive: true, force: true })));
  const body = JSON.stringify({ legend: 'on', pad: 'x'.repeat(20000) });
  await request(feed, 'POST', '/settings', body).catch(() => {});
  assert.ok(!fs.existsSync(file), 'not written');
});

test('the feed listens on this computer only', async (t) => {
  const dir = tmp();
  const feed = await start({ root: dir, port: 0, settingsFile: path.join(dir, 'settings.json') });
  t.after(() => feed.close().then(() => fs.rmSync(dir, { recursive: true, force: true })));
  assert.match(feed.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
});

test('a working folder maps to its Claude Code log folder', () => {
  assert.equal(projectDir('/home/me/my app', '/logs'), path.join('/logs', '-home-me-my-app'));
  assert.equal(projectDir('C:\\Users\\me\\work', '/logs'), path.join('/logs', 'C--Users-me-work'));
});

/** Sends a request with chosen Host and Origin headers, as a web page in a browser would. */
function raw(feed, method, url, headers, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: feed.port, method, path: url, headers }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end(body);
  });
}

test('only requests addressed to this computer, from its own pages, are answered', async (t) => {
  const dir = tmp();
  const settingsFile = path.join(dir, 'settings.json');
  const feed = await start({ root: dir, port: 0, settingsFile });
  t.after(() => feed.close().then(() => fs.rmSync(dir, { recursive: true, force: true })));
  const own = `127.0.0.1:${feed.port}`;
  const hook = JSON.stringify({ kind: 'tool', name: 'X' });

  assert.equal(await raw(feed, 'GET', '/events', { Host: 'evil.example' }), 403, 'a rebound name cannot read the feed');
  assert.equal(await raw(feed, 'GET', '/', { Host: 'evil.example' }), 403, 'nor the pages');
  assert.equal(await raw(feed, 'POST', '/hook', { Host: own, Origin: 'http://evil.example', 'Content-Type': 'text/plain' }, hook), 403, 'another site cannot post events');
  assert.equal(await raw(feed, 'POST', '/settings', { Host: own, Origin: 'null' }, '{"legend":"on"}'), 403, 'nor change the settings');
  assert.ok(!fs.existsSync(settingsFile), 'the settings were not written');

  assert.equal(await raw(feed, 'GET', '/', { Host: `localhost:${feed.port}` }), 200, 'localhost is fine');
  assert.equal(await raw(feed, 'POST', '/hook', { Host: own }, hook), 204, 'a tool with no Origin can post');
  assert.equal(await raw(feed, 'POST', '/settings', { Host: own, Origin: `http://${own}` }, '{"legend":"on"}'), 204, 'its own pages can save settings');
  assert.equal(JSON.parse(fs.readFileSync(settingsFile, 'utf8')).legend, 'on');
  const colors = JSON.stringify({ bg: '#000000', fg: '#ffffff', palette: Array(16).fill('#123456') });
  assert.equal(await raw(feed, 'POST', '/terminal', { Host: own, Origin: 'http://evil.example' }, colors), 403, 'another site cannot set the colours');
});

test('the pages get the terminal\'s colours, and only well-formed ones', async (t) => {
  const dir = tmp();
  const given = { bg: '#FFFFFF', fg: '#000000', palette: ['#171421', '#c01c28', '#26a269', '#a2734c', '#12488b', '#a347ba', '#2aa1b3', '#d0cfcc',
    '#5e5c64', '#f66151', '#33da7a', '#e9ad0c', '#2a7bde', '#c061cb', '#33c7de', '#ffffff'] };
  const feed = await start({ root: dir, port: 0, settingsFile: path.join(dir, 's.json'), terminal: given });
  t.after(() => feed.close().then(() => fs.rmSync(dir, { recursive: true, force: true })));
  const read = async () => {
    const r = await request(feed, 'GET', '/terminal.js');
    assert.match(r.text, /^window\.CLAUDESS_TERMINAL = /);
    return JSON.parse(r.text.replace(/^window\.CLAUDESS_TERMINAL = /, ''));
  };
  assert.deepEqual(await read(), { ...given, bg: '#ffffff' }, 'served as given, in lower case');
  const dark = { bg: '#272727', fg: '#ffffff', palette: given.palette };
  assert.equal((await request(feed, 'POST', '/terminal', JSON.stringify(dark))).status, 204);
  assert.deepEqual(await read(), dark, 'the window can change them');
  for (const bad of [{ bg: 'red', fg: '#fff', palette: given.palette }, { ...dark, palette: given.palette.slice(1) },
    { ...dark, fg: '</script><script>alert(1)' }, 'not json']) {
    assert.equal((await request(feed, 'POST', '/terminal', typeof bad === 'string' ? bad : JSON.stringify(bad))).status, 400);
  }
  assert.deepEqual(await read(), dark, 'nothing malformed was kept');
  assert.equal(cleanTerminal(null), null);
});
