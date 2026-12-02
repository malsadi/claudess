# How claudess works

Three parts, each one file or one folder, with one job each.

| Part | File | Job |
|---|---|---|
| Feed | `feed/server.js` | Reads the session logs and sends events |
| Engine | `web/stage.js` | Keeps the facts of the session; gives a design its drawing area |
| Designs | `web/<name>.html` | Draw those facts |

There is no build step and no dependency. The feed is one Node script; the pages are plain
HTML with a canvas.

## 1. The feed

Claude Code writes every session to a log, one JSON object per line:

```
~/.claude/projects/<working folder, with every non-alphanumeric character turned into "-">/
    <session id>.jsonl                      the main session
    <session id>/subagents/
        agent-<id>.jsonl                    one log per sub-agent
        agent-<id>.meta.json                its note: description, toolUseId, finished
```

The feed picks the newest `.jsonl` under its root folder, replays it, then reads new lines
every 250 ms. Every 2 seconds it looks for a newer session and for new sub-agent logs. When
the session changes it sends `_reset` and starts over.

It serves four things, on `127.0.0.1` only:

| Request | Answer |
|---|---|
| `GET /events` | A server-sent event stream: the history so far, then `_live`, then new events |
| `GET /<page>` | A file from `web/` (by base name only, so no path can leave that folder) |
| `GET` / `POST /settings` | The settings file; only known names and values are kept |
| `POST /hook` | An event from outside: a Claude Code hook payload or `{kind, name, detail}` |

### Events

Every event has `kind` and `t` (real time in milliseconds). Events from a sub-agent also carry
`agent`, its id.

| `kind` | Meaning | Other fields |
|---|---|---|
| `prompt` | A request from the person; opens a turn | `detail` |
| `tool` | An action starts | `id`, `name`, `detail`, `file` |
| `tool_done` | That action ends | `id`, `error` |
| `text` | Claude says something mid-turn | `detail` |
| `done` | Claude's closing message; ends the turn | `detail` |
| `thinking` | A thinking block | |
| `usage` | Tokens for one reply | `ctx`, `out`, `model` |
| `turn` | Claude Code's own turn timing | `ms` |
| `hook` | A hook ran | `name` |
| `agent_start` | A sub-agent's log appeared | `agent`, `parent` (the id of the `tool` that launched it), `label`, `type` |
| `agent_done` | The sub-agent finished | `agent` |
| `source` | Which log is being followed | `detail` |
| `_reset`, `_live` | Start over; end of the replayed history | |

Two details about sub-agents are worth knowing, because both were bugs once:

- A sub-agent sent to the background answers its launching `tool` at once ("launched") and
  then works on. Its real end is the `finished` flag in its note, not that `tool_done`.
- The link between a sub-agent and its launch step is the `toolUseId` in its note. That is
  what `parent` carries.

## 2. The engine

`web/stage.js` defines one global, `Stage`. It does three jobs.

**Session.** It listens to `/events` and keeps the record in `Stage.S`:

| Field | What it holds |
|---|---|
| `turns`, `turn` | Every turn `{ n, start, end, actions }` and the open one |
| `files` | Each file touched: `{ path, name, reads, edits, last }` |
| `agents` | Each sub-agent at work (see below) |
| `cracks` | Failures not yet followed by a success of the same work |
| `active`, `queue` | The action on screen now and those waiting, paced by the Pace setting |
| `ctx`, `out`, `model` | Context in use, tokens written, model name |

An action is `{ id, kind, label, file, start, end, error }`. `kind` is one of `read`, `edit`,
`run`, `find`, `web`, `agent`, `other`; `Stage.KINDS[kind]` gives its colour and verb.

**Colours.** The pages draw only in the terminal's colours. The feed serves them as `terminal.js`
(`window.CLAUDESS_TERMINAL = { bg, fg, palette }`), which every page loads before `stage.js`. The
claudess window sends the exact colours of its terminal to `POST /terminal` at start and whenever
the profile or the desktop theme changes, then reloads the page. Run alone, the feed reads the
default GNOME Terminal profile with `gsettings`. `stage.js` wraps the canvas's `fillStyle`,
`strokeStyle`, `shadowColor` and gradient stops, so a design keeps its dark-sky drawing colours and
every one is translated on the way in. The `KINDS` colours and failure red map to the palette's
blue, yellow, green, cyan, magenta and red. Greys map to shades between the background and the text
colour, and any other colour maps to the nearest of the six, faded as dark as it was. On a light
background, `'lighter'` and `'screen'` become `'multiply'`, so glows darken instead of vanishing.
`Stage.term` holds the colours (`bg`, `fg`, `palette`, `dark`, and `red` … `cyan`).

A sub-agent record carries its own progress:

| Field | What it holds |
|---|---|
| `id`, `label`, `type` | The launch step's id, its name, its agent type |
| `start`, `end` | Wall-clock times; `end` is set when it finishes and it is removed 0.9 s later |
| `steps`, `fails`, `by` | How many steps, how many failed, and the count per kind |
| `cur` | The step it is on now, or `null` between steps |
| `trail` | Its latest 400 steps in order: `{ id, kind, label, t, end, error }` |
| `pulse`, `failPulse` | When its latest step, and its latest failed step, began |

`Stage.agentLine(g)`, `Stage.agentNow(g)` and `Stage.agentTag(g, options)` give the words for
a label; `Stage.agentPlate(g, x, y, r, taken)` draws the bare step count when no label fits.

**Stage.** `Stage.mount(canvas)` returns the drawing context and keeps `Stage.G` up to date:
`W`, `H`, the margin `m`, the device pixel ratio and `mode`: `tiny` below 300 by 330 px, `compact` below 440 by 520 px, otherwise `full`.
`Stage.px(n)` turns a design size into device pixels. A design never uses fixed positions.

**Containment.** `Stage.box(text, x, y, options)` says where a label would go, shortened and
moved to stay inside the panel; `Stage.draw(box, colour)` draws it; `Stage.overlaps(a, b)`
tells whether two boxes collide. Shapes are reported with `Stage.mark(name, x0, y0, x1, y1)`.
Opened with `?check`, a page records anything that still lands outside the panel, as
`data-overflow` (a count) and `data-overflow-list` on the `<html>` element.

## 3. A design

A design is one HTML file. The smallest one:

```html
<canvas id="view"></canvas>
<script src="stage.js"></script>
<script>
const { S, G, KINDS, px, box, draw } = Stage
Stage.chrome('mydesign')                    // the shared top bar and Settings panel
const ctx = Stage.mount(document.getElementById('view'))
Stage.connect()                             // follow the feed (or the built-in demo with ?demo)

Stage.run(({ now, t, dt }) => {             // once per frame, on a cleared canvas
  const item = S.active && S.active.item
  const text = item ? `${KINDS[item.kind].verb} ${item.label}` : 'Idle'
  draw(box(text, G.W / 2, G.H / 2, { size: 17 }), '#e8ecf5')
})
</script>
```

To add it: save it in `web/`, add one line to `DESIGNS` at the top of `stage.js` and to
`DESIGNS` in `bin/claudess-web.js`. The tests check that the two lists and the files agree.

Rules every design follows:

1. Draw only facts of the session. If something moves, it stands for something real.
2. Lay everything out as a share of the panel, and respect `G.mode`.
3. Put every label through `box` and `draw`, and never let two overlap.
4. Respect the settings: `Stage.settings.labels`, `.numbers`, `.pace`, `.sound`, and
   `Stage.calm` (true when Motion is reduced). Offset a label from a shape or another line with
   `Stage.tx(n)`, which grows with the Text size setting, rather than `px(n)`.

A design can add its own settings, shown under "This design" in the panel. Call this once, before
`Stage.run`; keys are saved as `<design>.<key>`, and the feed keeps only names and values listed in
`ALLOWED` in `feed/server.js`:

```js
const opt = Stage.designSettings('timeline', { span: ['Span', { auto: 'Auto', '1m': '1 min', '5m': '5 min' }] })
// later, each frame: opt.span is 'auto', '1m' or '5m' (the first is the default)
```

A setting for every design is one `option(...)` line in `stage.js` plus the same values in `ALLOWED`.
5. Show sub-agents with their own progress, from `S.agents`.

## Checking a design

| Address | What you get |
|---|---|
| `<page>?demo` | The built-in demo session, no feed needed |
| `<page>?check` | Containment is recorded on the `<html>` element: `data-overflow` should read `0` |
| `<page>?mini` | No top bar and no sound: used for the gallery's miniatures |
| `node bin/claudess-web.js --sample` | The made-up session played live through the real feed |

Check each design at three sizes at least: a wide window, a side panel about 520 px wide, and
a small panel about 340 by 420 px.
