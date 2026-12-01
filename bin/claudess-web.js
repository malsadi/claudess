#!/usr/bin/env node
// claudess-web: the live visuals in your own browser. Works on Linux, macOS and Windows.
// It needs only Node. Run Claude Code in any terminal as usual; this follows its session log.
'use strict';
const os = require('os'), path = require('path'), fs = require('fs');
const { spawn } = require('child_process');
const { start, projectDir, DEFAULT_ROOT } = require('../feed/server');
const pkg = require('../package.json');

const HELP = `claudess-web ${pkg.version}: watch a Claude Code session live, in your browser

Usage
  claudess-web                follow the newest Claude Code session on this computer
  claudess-web --here         follow only the sessions of the current folder
  claudess-web --sample       play a made-up session (no Claude Code needed)

Options
  --port <n>     port to listen on (default: any free port)
  --design <n>   design to open: nebula, galaxy, river, metro, city, brain, timeline,
                 matrix, tree, radar, aquarium, orchestra, control (default: the gallery)
  --no-open      do not open the browser; just print the address
  --loop         with --sample: play it again when it ends
  -h, --help     show this help          -v, --version   show the version

The feed listens on 127.0.0.1 only and sends nothing anywhere. Stop it with Ctrl+C.`;

const DESIGNS = ['nebula', 'galaxy', 'river', 'metro', 'city', 'brain', 'timeline', 'matrix', 'tree', 'radar', 'aquarium', 'orchestra', 'control'];

function parse(argv) {
  const o = { open: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') o.help = true;
    else if (a === '-v' || a === '--version') o.version = true;
    else if (a === '--here') o.here = true;
    else if (a === '--sample') o.sample = true;
    else if (a === '--loop') o.loop = true;
    else if (a === '--no-open') o.open = false;
    else if (a === '--port') o.port = Number(argv[++i]);
    else if (a === '--design') o.design = argv[++i];
    else o.bad = a;
  }
  return o;
}

function openBrowser(url) {
  const [cmd, args] = process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : ['xdg-open', [url]];
  try {
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
    child.on('error', () => {});            // no browser opener on this system: the address is printed anyway
    child.unref();
  } catch { /* the address is printed anyway */ }
}

async function main() {
  const o = parse(process.argv.slice(2));
  if (o.help) return console.log(HELP);
  if (o.version) return console.log(pkg.version);
  if (o.bad) { console.error(`claudess-web: unknown option ${o.bad}\n\n${HELP}`); process.exit(2); }
  if (o.port != null && !(Number.isInteger(o.port) && o.port >= 0 && o.port < 65536)) { console.error('claudess-web: --port needs a number between 0 and 65535'); process.exit(2); }
  if (o.design && !DESIGNS.includes(o.design)) { console.error(`claudess-web: no design named ${o.design}. Choose one of: ${DESIGNS.join(', ')}`); process.exit(2); }

  let root = DEFAULT_ROOT, stopSample = null, tmp = null;
  if (o.sample) {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'claudess-sample-'));
    root = tmp;
    stopSample = require('../samples/sample').play(tmp, { loop: o.loop, onEnd: () => console.log('The sample session has ended. Ctrl+C to stop, or run again with --loop.') });
  } else if (o.here) {
    root = projectDir(process.cwd());      // not created here: Claude Code makes it on its first session
  } else if (!fs.existsSync(root)) {
    console.error(`claudess-web: no Claude Code sessions found (${root} does not exist).\nRun Claude Code once, or try: claudess-web --sample`);
    process.exit(1);
  }

  let feed;
  try { feed = await start({ root, port: o.port == null ? 0 : o.port }); }
  catch (err) {
    if (stopSample) stopSample();
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
    console.error(`claudess-web: could not start (${err.code === 'EADDRINUSE' ? `port ${o.port} is in use` : err.message})`); process.exit(1); }

  const url = feed.url + (o.design ? o.design + '.html' : '');
  console.log(`claudess-web ${pkg.version}`);
  console.log(`  showing   ${o.sample ? 'a made-up sample session' : o.here ? 'sessions of this folder' : 'the newest Claude Code session'}`);
  console.log(`  open      ${url}`);
  console.log('  stop      Ctrl+C');
  if (o.open) openBrowser(url);

  const quit = () => {
    if (stopSample) stopSample();
    feed.close().finally(() => { if (tmp) fs.rmSync(tmp, { recursive: true, force: true }); process.exit(0); });
    setTimeout(() => process.exit(0), 500).unref();
  };
  process.on('SIGINT', quit); process.on('SIGTERM', quit);
}
main();
