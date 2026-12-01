// A made-up Claude Code session, written in the same format as the real session logs.
// It lets anyone see claudess work without running Claude Code, and it is what the tests read.
//
//   node samples/sample.js <folder>            write the whole session at once
//   node samples/sample.js <folder> --play     write it step by step in real time (about 70 s)
//
// Nothing here comes from a real session: the request, files and commands are invented.
'use strict';
const fs = require('fs'), path = require('path');

const SESSION = 'sample-session';
const MODEL = 'claude-sample';

/** The script of the session: [seconds from the start, which log, what is written]. */
function script() {
  const out = [];
  let mid = 0;
  const say = (at, log, type, content, extra = {}) => out.push({ at, log, line: { type, ...extra, message: type === 'assistant'
    ? { id: 'msg' + ++mid, model: MODEL, stop_reason: extra.stop || null, usage: { input_tokens: 38000 + mid * 900, output_tokens: 180 }, content }
    : { content } } });
  // one step: the tool is called at `at` and answers `dur` seconds later
  const step = (log, at, id, name, input, dur, error) => {
    say(at, log, 'assistant', [{ type: 'tool_use', id, name, input }]);
    if (dur != null) say(at + dur, log, 'user', [{ type: 'tool_result', tool_use_id: id, content: error ? 'error' : 'ok', is_error: !!error }]);
  };

  // ---- turn 1: the main session looks around, then sends out two helpers --------------------
  say(0, 'main', 'user', 'Find out why the importer is slow and make it faster');
  step('main', 2, 't1', 'Read', { file_path: 'app/importer/reader.ts' }, 2);
  step('main', 5, 't2', 'Grep', { pattern: 'readFileSync' }, 1);
  step('main', 8, 't3', 'Bash', { command: 'npm run bench' }, 4);
  say(13, 'main', 'assistant', [
    { type: 'tool_use', id: 'tA', name: 'Agent', input: { description: 'Survey the importer', prompt: 'Map every file the importer reads.' } },
    { type: 'tool_use', id: 'tB', name: 'Agent', input: { description: 'Profile the slow path', prompt: 'Measure where the time goes.' } },
  ]);
  say(13.6, 'main', 'user', [
    { type: 'tool_result', tool_use_id: 'tA', content: 'launched' },
    { type: 'tool_result', tool_use_id: 'tB', content: 'launched' },
  ]);

  // helper A: a survey, many quick steps, one of which fails
  out.push({ at: 13.8, log: 'A', note: { agentType: 'Explore', description: 'Survey the importer', toolUseId: 'tA' } });
  say(14, 'A', 'user', 'Map every file the importer reads.', { isSidechain: true, agentId: 'helperA' });
  const survey = [
    ['Glob', { pattern: 'app/importer/**/*.ts' }], ['Read', { file_path: 'app/importer/index.ts' }],
    ['Read', { file_path: 'app/importer/reader.ts' }], ['Grep', { pattern: 'parseRow' }],
    ['Read', { file_path: 'app/importer/rows.ts' }], ['Read', { file_path: 'app/importer/missing.ts' }, true],
    ['Grep', { pattern: 'cache' }], ['Read', { file_path: 'app/importer/cache.ts' }],
    ['Bash', { command: 'wc -l app/importer/*.ts' }], ['Read', { file_path: 'app/importer/types.ts' }],
    ['WebFetch', { url: 'https://docs.example.org/streams' }], ['Read', { file_path: 'test/importer.test.ts' }],
    ['Grep', { pattern: 'TODO' }], ['Read', { file_path: 'README.md' }],
  ];
  survey.forEach(([name, input, error], i) => step('A', 15 + i * 2, 'a' + i, name, input, 1.4, error));

  // helper B: a profile, fewer and longer steps
  out.push({ at: 14, log: 'B', note: { agentType: 'general-purpose', description: 'Profile the slow path', toolUseId: 'tB' } });
  say(14.2, 'B', 'user', 'Measure where the time goes.', { isSidechain: true, agentId: 'helperB' });
  const profile = [
    ['Read', { file_path: 'bench/import.bench.ts' }, 1.5], ['Bash', { command: 'npm run bench -- --profile' }, 9],
    ['Read', { file_path: 'bench/profile.txt' }, 2], ['Grep', { pattern: 'JSON.parse' }, 1.5],
    ['Bash', { command: 'node --cpu-prof bench/run.js' }, 8], ['Read', { file_path: 'bench/cpu.txt' }, 2],
  ];
  let at = 15;
  profile.forEach(([name, input, dur], i) => { step('B', at, 'b' + i, name, input, dur); at += dur + 1.2; });

  // the main session carries on while the helpers work
  step('main', 17, 't4', 'Read', { file_path: 'app/importer/rows.ts' }, 2);
  step('main', 22, 't5', 'Edit', { file_path: 'app/importer/reader.ts' }, 2);
  step('main', 27, 't6', 'Bash', { command: 'npm test' }, 5, true);
  step('main', 34, 't7', 'Edit', { file_path: 'app/importer/reader.ts' }, 2);
  step('main', 38, 't8', 'Bash', { command: 'npm test' }, 5);
  out.push({ at: 44, log: 'A', finished: true });
  out.push({ at: 46, log: 'B', finished: true });
  step('main', 47, 't9', 'Edit', { file_path: 'app/importer/cache.ts' }, 2);
  say(51, 'main', 'assistant', [{ type: 'text', text: 'The importer read each file twice. It now streams rows once and caches the parse.' }], { stop: 'end_turn' });

  // ---- turn 2: a short follow-up ------------------------------------------------------------
  say(55, 'main', 'user', 'Add a test for the cache');
  step('main', 57, 't10', 'Read', { file_path: 'test/importer.test.ts' }, 1.5);
  step('main', 60, 't11', 'Write', { file_path: 'test/cache.test.ts' }, 2);
  step('main', 63, 't12', 'Bash', { command: 'npm test' }, 4);
  say(68, 'main', 'assistant', [{ type: 'text', text: 'Added three tests for the cache; all pass.' }], { stop: 'end_turn' });
  return out.sort((a, b) => a.at - b.at);
}

const LENGTH = 70;   // seconds

function paths(dir) {
  const project = path.join(dir, 'sample-project');
  const sub = path.join(project, SESSION, 'subagents');
  return {
    project, sub,
    main: path.join(project, SESSION + '.jsonl'),
    A: path.join(sub, 'agent-helperA.jsonl'), B: path.join(sub, 'agent-helperB.jsonl'),
  };
}
function reset(dir) {
  const p = paths(dir);
  fs.rmSync(p.project, { recursive: true, force: true });
  fs.mkdirSync(p.sub, { recursive: true });
  fs.writeFileSync(p.main, '');
  return p;
}
function write(p, e, time) {
  if (e.note) return fs.writeFileSync(p[e.log].replace(/\.jsonl$/, '.meta.json'), JSON.stringify(e.note));
  if (e.finished) {
    const f = p[e.log].replace(/\.jsonl$/, '.meta.json');
    return fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), finished: true }));
  }
  fs.appendFileSync(p[e.log], JSON.stringify({ ...e.line, timestamp: new Date(time).toISOString() }) + '\n');
}

/** Writes the whole session at once, as if it had just ended (or ended at `end`). */
function build(dir, end = Date.now()) {
  const p = reset(dir);
  for (const e of script()) write(p, e, end - (LENGTH - e.at) * 1000);
  return p;
}

/** Writes the session step by step in real time. Returns a function that stops it. */
function play(dir, { loop = false, onEnd } = {}) {
  let timers = [];
  const run = () => {
    const p = reset(dir), t0 = Date.now();
    timers = script().map((e) => setTimeout(() => write(p, e, Date.now()), e.at * 1000));
    timers.push(setTimeout(() => (loop ? run() : onEnd && onEnd()), (LENGTH + 6) * 1000));
    return t0;
  };
  run();
  return () => timers.forEach(clearTimeout);
}

module.exports = { build, play, script, paths, LENGTH };

if (require.main === module) {
  const dir = process.argv[2];
  if (!dir || dir.startsWith('-')) { console.error('usage: node samples/sample.js <folder> [--play]'); process.exit(2); }
  if (process.argv.includes('--play')) { play(dir); console.log(`Playing the sample session into ${dir} (about ${LENGTH} s)`); }
  else { build(dir); console.log(`Wrote the sample session to ${dir}`); }
}
