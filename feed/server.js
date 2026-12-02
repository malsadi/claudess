// The local event feed of claudess. No dependencies; works offline; listens on this computer only.
//
//   node feed/server.js [folder-with-session-logs]        (PORT=4777 by default)
//
// Events reach the pages two ways:
//   1. The feed follows the newest Claude Code session log (.jsonl) under the folder, replays it,
//      then reads new lines as they are written. Sub-agent logs beside it are followed too.
//   2. Anything can POST JSON to /hook: Claude Code hook payloads, or {kind,name,detail} from
//      another tool.
//
// As a module:  const { start } = require('./feed/server'); const feed = await start({ root, port })
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync } = require('child_process');
const { StringDecoder } = require('string_decoder');

const WEB = path.join(__dirname, '..', 'web');
const DEFAULT_ROOT = path.join(os.homedir(), '.claude', 'projects');

const clip = (v, n = 110) => {
  const s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
};
function describe(i) {
  if (!i || typeof i !== 'object') return '';
  return clip(i.description || i.command || i.file_path || i.query || i.pattern || i.url || i.prompt || i.skill || '');
}
const fileOf = (i) => (i && typeof i === 'object' && (i.file_path || i.notebook_path || i.path)) || undefined;

/** The folder where Claude Code keeps the session logs of one working folder. */
function projectDir(cwd, root = DEFAULT_ROOT) {
  return path.join(root, String(cwd).replace(/[^A-Za-z0-9]/g, '-'));
}

// ---- settings: one small file, so they outlast the window -----------------------------------
// the first value of each is the default; design rows are named "<design>.<key>" so designs cannot clash
const SPAN = ['auto', '1m', '5m'];
const ALLOWED = { layout: ['side', 'top', 'full'], pace: ['fast', 'normal', 'slow', 'live'], labels: ['full', 'short', 'off'],
  numbers: ['on', 'off'], sound: ['off', 'on'],
  failures: ['fade', 'fixed', 'turn'], legend: ['off', 'on'], text: ['normal', 'large'], motion: ['full', 'reduced'],
  history: ['session', 'last3', 'turn'], agents: ['full', 'list', 'hidden'],
  'nebula.span': SPAN, 'radar.span': SPAN, 'orchestra.span': SPAN, 'timeline.span': SPAN,
  'metro.board': ['on', 'compact', 'off'], 'control.scope': ['session', 'turn'], 'control.sections': ['all', 'essentials'],
  'river.width': ['time', 'count'], 'matrix.text': ['vertical', 'horizontal'], 'tree.withering': ['fall', 'stay'] };
function cleanSettings(o) {            // only known names and values are ever written
  const out = {};
  for (const k in ALLOWED) if (o && ALLOWED[k].includes(o[k])) out[k] = o[k];
  return out;
}
function defaultSettingsFile() {
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'claudess', 'settings.json');
}

// ---- the terminal's colours: the pages draw with these and no others ---------------------------
// { bg, fg, palette: 16 × #rrggbb }. The claudess window sends the exact colours of its terminal (POST /terminal).
// Run on its own (claudess-web), the feed reads the default GNOME Terminal profile with gsettings, which ships
// with Ubuntu; elsewhere it has none and the pages use the GNOME defaults.
const HEX = /^#[0-9a-f]{6}$/;
function cleanTerminal(o) {
  if (!o || typeof o !== 'object') return null;
  const c = (v) => String(v || '').trim().toLowerCase();
  const t = { bg: c(o.bg), fg: c(o.fg), palette: Array.isArray(o.palette) ? o.palette.map(c) : [] };
  return HEX.test(t.bg) && HEX.test(t.fg) && t.palette.length === 16 && t.palette.every((x) => HEX.test(x)) ? t : null;
}
const toHex = (v) => {                 // '#rrggbb', '#rrrrggggbbbb' or 'rgb(r,g,b)' as gsettings may give them
  v = String(v).trim();
  let m = v.match(/^#([0-9a-f]{6})$/i); if (m) return '#' + m[1].toLowerCase();
  m = v.match(/^#([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})$/i); if (m) return '#' + m.slice(1).map((x) => x.slice(0, 2)).join('').toLowerCase();
  m = v.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  return m ? '#' + m.slice(1, 4).map((x) => Number(x).toString(16).padStart(2, '0')).join('') : '';
};
function gnomeTerminal() {
  if (process.platform !== 'linux') return null;
  try {
    const get = (...a) => execFileSync('gsettings', ['get', ...a], { encoding: 'utf8', timeout: 1500, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const id = get('org.gnome.Terminal.ProfilesList', 'default').replace(/'/g, '');
    const at = `org.gnome.Terminal.Legacy.Profile:/org/gnome/terminal/legacy/profiles:/:${id}/`;
    const palette = (get(at, 'palette').match(/'[^']*'/g) || []).map((x) => toHex(x.slice(1, -1)));
    let bg, fg;
    if (get(at, 'use-theme-colors') === 'true') {
      // the profile follows the desktop: the colours of Ubuntu's theme, light or dark
      const dark = /dark/.test(get('org.gnome.desktop.interface', 'color-scheme') + get('org.gnome.desktop.interface', 'gtk-theme'));
      [bg, fg] = dark ? ['#272727', '#ffffff'] : ['#ffffff', '#000000'];
    } else {
      bg = toHex(get(at, 'background-color').replace(/'/g, '')); fg = toHex(get(at, 'foreground-color').replace(/'/g, ''));
    }
    return cleanTerminal({ bg, fg, palette });
  } catch { return null; }
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

/**
 * Starts a feed. Options: root (folder with session logs), port (0 = any free port),
 * settingsFile, web (folder with the pages). Resolves to { port, url, close() }.
 */
function start(opts = {}) {
  const ROOT = opts.root || DEFAULT_ROOT;
  const SETTINGS = opts.settingsFile || defaultSettingsFile();
  const webDir = opts.web || WEB;
  const clients = new Set();
  let history = [];
  let terminal;                      // the terminal's colours; read on first use when the window has not sent them

  function send(ev) {
    if (!ev.t || isNaN(ev.t)) ev.t = Date.now();
    history.push(ev);
    if (history.length > 4000) history = history.slice(-3000);
    const s = `data: ${JSON.stringify(ev)}\n\n`;
    for (const c of clients) c.write(s);
  }

  // ---- 1. follow session logs ---------------------------------------------------------------
  const seenUsage = new Set();
  let main = null;
  const tails = new Map();           // file -> { pos, partial, decoder, agent }

  // A sub-agent writes its own log, agent-<id>.jsonl, and a small note beside it that names the
  // step that launched it. Each of its steps is sent with its id, after one 'agent_start'.
  const agentInfo = (file) => ({ id: path.basename(file, '.jsonl').replace(/^agent-/, ''), file, started: false });
  function agentNote(A) {
    try {
      const n = JSON.parse(fs.readFileSync(A.file.replace(/\.jsonl$/, '.meta.json'), 'utf8'));
      return { parent: n.toolUseId, label: clip(n.description || n.name || '', 60), type: clip(n.agentType || '', 40), finished: !!n.finished };
    } catch { return {}; }
  }
  // The note says when a sub-agent has finished; its log does not always end with a closing message.
  function checkFinished() {
    for (const [file, T] of tails) {
      const A = T.agent;
      if (!A || !A.started) continue;
      let size = 0, when = 0;
      try { size = fs.statSync(file).size; } catch { continue; }
      if (T.pos < size) continue;                      // its last steps first
      const fin = !!agentNote(A).finished;
      if (fin && !A.done) {
        try { when = fs.statSync(file).mtimeMs; } catch {}
        send({ kind: 'agent_done', agent: A.id, t: when || Date.now() });
      }
      A.done = fin;
    }
  }

  function handleLine(line, A) {
    let o;
    try { o = JSON.parse(line); } catch { return; }
    if (!o || typeof o !== 'object') return;
    const t = o.timestamp ? Date.parse(o.timestamp) : Date.now();
    const sub = A ? A.id : o.isSidechain ? (o.agentId || 'helper') : undefined;
    if (A && !A.started) { A.started = true; const n = agentNote(A); send({ kind: 'agent_start', agent: A.id, parent: n.parent, label: n.label, type: n.type, t }); }

    if (o.type === 'system' && o.subtype === 'turn_duration') return send({ kind: 'turn', ms: o.durationMs, t });
    if (o.type === 'attachment' && o.attachment && /^hook_/.test(o.attachment.type || '')) {
      return send({ kind: 'hook', name: clip(o.attachment.hookEvent || o.attachment.hookName || o.attachment.type, 40), t });
    }
    const m = o.message;
    if (!m) return;
    const content = m.content;

    if (o.type === 'assistant') {
      if (m.usage && m.id && !seenUsage.has(m.id)) {
        seenUsage.add(m.id);
        const u = m.usage;
        send({ kind: 'usage', t, agent: sub, model: m.model,
          ctx: (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0),
          out: u.output_tokens || 0 });
      }
      if (!Array.isArray(content)) return;
      for (const b of content) {
        if (b.type === 'tool_use') send({ kind: 'tool', id: b.id, name: b.name, detail: describe(b.input), file: fileOf(b.input), agent: sub, t });
        else if (b.type === 'thinking' || b.type === 'redacted_thinking') send({ kind: 'thinking', agent: sub, t });
        else if (b.type === 'text' && b.text && b.text.trim()) {
          if (!sub) send({ kind: m.stop_reason === 'end_turn' ? 'done' : 'text', detail: clip(b.text), t });
          else if (m.stop_reason === 'end_turn') send({ kind: 'agent_done', agent: sub, t });
        }
      }
    } else if (o.type === 'user') {
      const prompt = (txt) => {
        if (sub || o.isMeta || !txt || /^\s*<(local-command|command-|system-reminder|task-notification)/.test(txt)) return;
        send({ kind: 'prompt', detail: clip(txt), t });
      };
      if (typeof content === 'string') prompt(content);
      else if (Array.isArray(content)) {
        for (const b of content) {
          if (b.type === 'tool_result') send({ kind: 'tool_done', id: b.tool_use_id, error: !!b.is_error, agent: sub, t });
          else if (b.type === 'text') prompt(b.text);
        }
      }
    }
  }

  function listLogs(dir, depth, out) {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isFile() && e.name.endsWith('.jsonl')) out.push(p);
      else if (e.isDirectory() && depth > 0) listLogs(p, depth - 1, out);
    }
    return out;
  }
  function newestLog() {
    let best = null, bestM = 0;
    for (const f of listLogs(ROOT, 1, [])) {
      try { const st = fs.statSync(f); if (st.mtimeMs > bestM) { best = f; bestM = st.mtimeMs; } } catch {}
    }
    return best;
  }
  function follow(file, agent) {
    if (!tails.has(file)) tails.set(file, { pos: 0, partial: '', decoder: new StringDecoder('utf8'), agent });
  }
  function pickFiles() {
    const f = newestLog();
    if (f && f !== main) {
      main = f; tails.clear(); history = []; seenUsage.clear();
      for (const c of clients) c.write(`data: {"kind":"_reset"}\n\n`);
      follow(f, null);
      send({ kind: 'source', detail: path.basename(f) });
    }
    if (main) {                       // sub-agent logs live in a folder named after the session
      for (const s of listLogs(main.replace(/\.jsonl$/, ''), 3, [])) follow(s, agentInfo(s));
    }
  }
  const CHUNK = 1 << 20;
  function readNew() {
    for (const [file, T] of tails) {
      let size;
      try { size = fs.statSync(file).size; } catch { continue; }
      if (size < T.pos) { T.pos = 0; T.partial = ''; }
      let fd;
      try { fd = fs.openSync(file, 'r'); } catch { continue; }
      try {
        while (T.pos < size) {
          const buf = Buffer.alloc(Math.min(CHUNK, size - T.pos));
          const n = fs.readSync(fd, buf, 0, buf.length, T.pos);
          if (n <= 0) break;
          T.pos += n;
          const lines = (T.partial + T.decoder.write(buf.subarray(0, n))).split('\n');
          T.partial = lines.pop();
          for (const l of lines) if (l.length > 2) handleLine(l, T.agent);
        }
      } catch { /* the log was cut short or removed mid-read: try again on the next tick */ }
      finally { try { fs.closeSync(fd); } catch {} }
    }
  }
  // A tick never throws: an error in one pass must not stop the feed.
  const safely = (fn) => () => { try { fn(); } catch {} };
  const scan = safely(() => { pickFiles(); readNew(); checkFinished(); });
  scan();
  const timers = [
    setInterval(scan, 2000),
    setInterval(safely(readNew), 250),
    setInterval(() => { for (const c of clients) c.write(': ping\n\n'); }, 20000),
  ];

  // ---- 2. hook endpoint -----------------------------------------------------------------------
  function handleHook(o) {
    const n = o.hook_event_name;
    if (n === 'UserPromptSubmit') send({ kind: 'prompt', detail: clip(o.prompt) });
    else if (n === 'PreToolUse') send({ kind: 'tool', id: o.tool_use_id, name: String(o.tool_name), detail: describe(o.tool_input), file: fileOf(o.tool_input) });
    else if (n === 'PostToolUse') send({ kind: 'tool_done', id: o.tool_use_id });
    else if (n === 'Stop') send({ kind: 'done', detail: '' });
    else if (o.kind) send({ kind: String(o.kind), id: o.id, name: clip(o.name, 60), detail: clip(o.detail), file: o.file, error: !!o.error });
  }

  const readSettings = () => { try { return cleanSettings(JSON.parse(fs.readFileSync(SETTINGS, 'utf8'))); } catch { return {}; } };

  // Only this computer's own address is answered. A request named for another host is a web page
  // that rebound its name to 127.0.0.1; a POST from another origin is a web page writing to the
  // feed. Tools that are not browsers (curl, Claude Code hooks) send no Origin and are let in.
  function trusted(req) {
    const port = server.address().port;
    const own = [`127.0.0.1:${port}`, `localhost:${port}`];
    if (!own.includes(String(req.headers.host || '').toLowerCase())) return false;
    const origin = req.headers.origin;
    if (req.method !== 'GET' && origin !== undefined && !own.some((h) => origin.toLowerCase() === `http://${h}`)) return false;
    return true;
  }

  const server = http.createServer((req, res) => {
    if (!trusted(req)) { res.writeHead(403); return res.end('forbidden'); }
    const url = req.url.split('?')[0];
    if (req.method === 'GET' && url === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      for (const ev of history) res.write(`data: ${JSON.stringify(ev)}\n\n`);
      res.write(`data: {"kind":"_live"}\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
    } else if (req.method === 'GET' && url === '/settings') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }); res.end(JSON.stringify(readSettings()));
    } else if (req.method === 'POST' && url === '/settings') {
      let body = '';
      req.on('data', (d) => { body += d; if (body.length > 4096) req.destroy(); });
      req.on('end', () => {
        try { fs.mkdirSync(path.dirname(SETTINGS), { recursive: true }); fs.writeFileSync(SETTINGS, JSON.stringify(cleanSettings(JSON.parse(body)))); } catch {}
        res.writeHead(204); res.end();
      });
    } else if (req.method === 'GET' && url === '/terminal.js') {
      if (terminal === undefined) terminal = opts.terminal !== undefined ? cleanTerminal(opts.terminal) : gnomeTerminal();
      res.writeHead(200, { 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-cache' });
      res.end(`window.CLAUDESS_TERMINAL = ${JSON.stringify(terminal)}\n`);
    } else if (req.method === 'POST' && url === '/terminal') {
      let body = '';
      req.on('data', (d) => { body += d; if (body.length > 4096) req.destroy(); });
      req.on('end', () => {
        let t = null; try { t = cleanTerminal(JSON.parse(body)); } catch {}
        if (t) terminal = t;
        res.writeHead(t ? 204 : 400); res.end();
      });
    } else if (req.method === 'POST' && url === '/hook') {
      let body = '';
      req.on('data', (d) => { body += d; if (body.length > 1e6) req.destroy(); });
      req.on('end', () => { try { handleHook(JSON.parse(body)); } catch {} res.writeHead(204); res.end(); });
    } else if (req.method === 'GET') {
      const name = path.basename(url === '/' ? 'index.html' : url);     // basename only: no path tricks
      const file = path.join(webDir, name);
      const type = TYPES[path.extname(name)];
      if (!type || !fs.existsSync(file)) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
      fs.createReadStream(file).pipe(res);
    } else { res.writeHead(405); res.end(); }
  });

  return new Promise((resolve, reject) => {
    server.once('error', (err) => { for (const t of timers) clearInterval(t); reject(err); });
    // 127.0.0.1 only: the feed is never reachable from another computer
    server.listen(opts.port == null ? 4777 : opts.port, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({
        port, root: ROOT, url: `http://127.0.0.1:${port}/`,
        close() {
          for (const t of timers) clearInterval(t);
          for (const c of clients) c.destroy();
          return new Promise((done) => server.close(() => done()));
        },
      });
    });
  });
}

module.exports = { start, projectDir, cleanSettings, cleanTerminal, DEFAULT_ROOT };

if (require.main === module) {
  const port = process.env.PORT ? Number(process.env.PORT) : 4777;
  start({ root: process.argv[2], port }).then(
    (feed) => console.log(`Running at ${feed.url}  (following ${feed.root})`),
    (err) => { console.error(`claudess feed: ${err.message}`); process.exit(1); },
  );
}
