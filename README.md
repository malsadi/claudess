# <img src="web/icon.svg" width="40" align="top" alt=""> claudess

Watch a Claude Code session as it happens. claudess reads the session log that Claude Code
already writes on your computer and draws it live: every tool call, file, failure, turn and
sub-agent, in thirteen different designs.

![The thirteen designs](docs/screenshots/gallery.png)

- **Live.** Each action appears when it starts and stays for as long as it really takes.
- **Sub-agents show their own progress.** Each one grows with every step, takes the colour
  of the step it is on, and is labelled with its name, step count and current step.
- **Local.** The feed listens on `127.0.0.1` only. Nothing is uploaded, nothing is downloaded,
  and the pages load nothing from the internet.
- **No dependencies.** One Node script and plain HTML pages. No `npm install`, no build step.

claudess is an independent project. It is not made by, or affiliated with, Anthropic.

## Try it in one minute

You need [Node](https://nodejs.org) 18 or newer. You do not need Claude Code for this step.

```sh
git clone https://github.com/malsadi/claudess.git
cd claudess
node bin/claudess-web.js --sample
```

Your browser opens the gallery and a made-up session plays for about 70 seconds: a request,
some reading and editing, two sub-agents working at once, a failed test, a fix. Pick any design.

## Use it with Claude Code

There are two ways to run it. Both show the same thirteen designs.

### In your browser (Linux, macOS, Windows)

```sh
node bin/claudess-web.js
```

Then use Claude Code in any terminal, as usual. claudess follows the newest session on the
computer and switches by itself when you start another one.

| Option | What it does |
|---|---|
| `--here` | Follow only the sessions of the current folder |
| `--design <name>` | Open one design directly, for example `--design nebula` |
| `--port <n>` | Listen on a fixed port (default: any free port) |
| `--no-open` | Do not open the browser; print the address only |
| `--sample` | Play the made-up session (`--loop` to repeat it) |

### In one window (Linux desktop)

```sh
bin/claudess
```

This opens Claude Code in a real terminal on the left and the visual on the right, in a single
window. Any arguments are passed on to `claude`.

| Key | What it does |
|---|---|
| `F11` | Full screen on and off |
| `Ctrl+Shift+D` | Choose another design |
| `Ctrl+Shift+L` | Change the layout: side by side, visual on top, visual only |
| `Ctrl+Shift+N` | Show or hide the visual |
| `Ctrl+Shift+C` / `V` | Copy and paste in the terminal |

It uses parts that ship with Ubuntu Desktop: Python 3, GTK 3, VTE and WebKitGTK. On other
distributions, run `bin/claudess` once; if something is missing it names the packages to install.

## Install

Installing is optional: everything runs straight from this folder. To have the commands on
your `PATH`:

```sh
./install.sh        # links claudess and claudess-web into ~/.local/bin; no sudo, no downloads
./uninstall.sh      # removes them again (add --purge to also remove your settings)
```

On Windows, run `node bin\claudess-web.js` from this folder, or `npm install -g .` to get the
`claudess-web` command.

## The designs

| | Design | What it shows |
|---|---|---|
| 1 | **Nebula** | An instrument: the turn as a clock, context as the cloud, files as bodies |
| 2 | **Constellation** | Each turn draws its own star chart, star by star |
| 3 | **Flow River** | Work as water: the width of each stream is its real volume |
| 4 | **Metro Map** | A live timetable: a train runs for as long as each action takes |
| 5 | **Code City** | Your real folders as districts; edits light the windows |
| 6 | **Neural Web** | Which kind of work follows which: the habits of the session |
| 7 | **Waterfall** | The exact start and length of every action |
| 8 | **Code Rain** | Rain made of the real commands, files and words |
| 9 | **Growing Tree** | One tree per session; failed branches wither |
| 10 | **Radar** | A sweep tied to the turn; failures are locked targets |
| 11 | **Aquarium** | Files as fish that grow with use and school by folder |
| 12 | **Orchestra** | Each kind of work is a string; a turn becomes a tune |
| 13 | **Mission Control** | Every number, plainly |

More about each one, with a picture: [docs/DESIGNS.md](docs/DESIGNS.md).

Every design has a **Settings** button. Your choices are kept in `~/.config/claudess/settings.json`
and apply to every design. The first choice of each row is the default.

| Setting | Choices | What it does |
|---|---|---|
| Layout | side by side · visual on top · visual only | Where the visual sits in the claudess window |
| Pace | normal · fast · slow · live | How long each action stays on screen; live shows each for about 250 ms and never falls behind |
| Labels | all · few · none | How many names are written on the picture |
| Numbers line | on · off | The line of counts under the caption |
| Legend | off · on | A small key of the colours (read, edit, run, find, agent, failed) in a free corner |
| Text size | normal · large | Large draws every label about 1.25 times bigger |
| Failures | fade · until fixed · whole turn | How long a failure stays red: until related work succeeds, until that very work succeeds, or for the whole turn |
| History | session · last 3 turns · this turn | How many past turns are drawn (older charts, seals, afterglow, history rows, branches, pearls); counts and the caption always cover the whole session |
| Sub-agents | full · list · hidden | Full is each design's own drawing of helpers; list swaps it for one compact roster (name, steps, failures, current step) in a free spot; hidden draws no helpers |
| Motion | full · reduced | Reduced makes the designs move less: fewer particles, softer shimmer and pulses, slower flow, nothing that carries information is removed |
| Sound | off · on | A soft tick per action and a chime when a turn ends |

**Colours** are not a setting: claudess always draws in your terminal's own colours. The window
reads your default GNOME Terminal profile, its background, text colour and 16-colour palette, or,
when the profile follows the system style, the light or dark theme's colours. It uses them for the
terminal and the visual, and follows them when you change either. Every colour a design draws is
translated onto that palette: reading is the palette's blue, editing yellow, running green,
searching and fetching cyan, sub-agents magenta, failures red, and the rest shades between the
background and the text colour. `claudess-web` reads the same profile; where there is none (macOS,
Windows) it uses GNOME's default colours, light or dark as the system is set.

Some designs add their own rows under **This design** in the same panel.

| This design | Choices | What it does |
|---|---|---|
| Nebula, Radar, Orchestra, Waterfall: Span | auto · 1 min · 5 min | Auto grows the clock as the turn does; a fixed span glides to 1 or 5 minutes and stays there (marks that run past it are held at the edge) |
| Metro Map: Board | on · compact · off | Compact shrinks the departures board to the rows in use; off gives the map the full width |
| Mission Control: Scope | session · this turn | Whether SLOWEST and FAILURES read the whole session or only this turn |
| Mission Control: Sections | all · essentials | Essentials keeps NOW, TURN, CONTEXT, ACTIONS, SUB-AGENTS and FAILURES, and gives them the space |
| Flow River: Width | time spent · actions | Whether a stream is as wide as the time spent on it or the number of actions |
| Code Rain: Text | vertical · horizontal | Horizontal also shows the active and a few recent strings across, on plates beside their columns |
| Growing Tree: Withered leaves | fall after 4 turns · stay | Whether a failed leaf drops to the ground after four more turns or stays on its branch |

## How it works

```
Claude Code ──writes──▶ ~/.claude/projects/<folder>/<session>.jsonl
                                   │  (and one log per sub-agent beside it)
                                   ▼
                    feed/server.js   reads new lines as they are written
                                   │  and sends them as events to 127.0.0.1
                                   ▼
                    web/stage.js     keeps the facts of the session
                                   │
                                   ▼
                    web/<design>.html draws them
```

claudess only reads. It never writes to Claude Code's files, never changes its settings, and
needs no hooks or plugins. Details, and how to write a design of your own:
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

### Privacy

- The feed binds to `127.0.0.1`, so it cannot be reached from another computer.
- Web pages open in your browser cannot use it either: the feed answers only requests addressed
  to `127.0.0.1` or `localhost`, and refuses writes sent from any other site.
- It serves only the pages in `web/`, and accepts settings only from a fixed list of values.
- It makes no outgoing connections. The pages reference no outside address; a test checks this.
- What is shown comes from your session log: file names, commands and the first words of
  messages. Keep that in mind before sharing your screen.

### Sending events from another tool

Anything can post an event to a running feed, which is how another command-line tool can
appear in the same picture:

```sh
curl -X POST http://127.0.0.1:<port>/hook \
  -H 'Content-Type: application/json' \
  -d '{"kind":"tool","id":"1","name":"Bash","detail":"make build"}'
```

## Tests

```sh
node --test
```

The tests start a feed on the made-up sample session and check what it reports, that
sub-agents are linked to the step that launched them, that nothing outside `web/` is served,
and that every page parses and loads nothing from the internet. They need no network.

## What is in this folder

| Path | What it is |
|---|---|
| `bin/claudess-web.js` | The browser version (any system) |
| `bin/claudess` | The one-window version (Linux desktop) |
| `feed/server.js` | The local event feed |
| `web/` | The shared engine `stage.js`, the gallery, the thirteen designs and the icon |
| `samples/sample.js` | The made-up session, used by `--sample` and by the tests |
| `test/` | The tests |
| `docs/` | Design notes, architecture, screenshots |
| `install.sh`, `uninstall.sh` | Put the commands on your `PATH`, and remove them again |

## Known limits

- It depends on the format of Claude Code's session logs, which is not a published interface
  and can change between versions. If a new version changes it, the feed is the one file to adapt.
- The size of the model's context window is not in the log: 200k is assumed, or 1M once more
  than 200k is in use.
- In the smallest panels, labels are shortened or replaced by a step count.
- The one-window version runs on Linux desktops only.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## Licence

[MIT](LICENSE).
