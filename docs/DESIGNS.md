# The thirteen designs

Every design follows the same real session, shares the Settings panel, and keeps everything
inside its panel at any size. Switch between them with the ‹ › buttons at the top of any
design, from the gallery, or with `Ctrl+Shift+D` in the one-window version.

All pictures below show the built-in demo session.

## 1. Nebula (`nebula.html`)

An instrument. The outer ring is a clock of the turn with an arc per action; the cloud's size
is the context in use; files are bodies that grow rings with edits; failures are red cracks;
each finished turn becomes a seal.
**Sub-agents:** small clouds that bud off, grow with each step, and return when done.

**This design:** Span (auto, 1 min, 5 min) sets what one turn of the ring is. A fixed span stops rescaling; a longer turn stays at the ring's end.

![Nebula](screenshots/nebula.png)

## 2. Constellation (`galaxy.html`)

Each turn draws its own star chart, star by star; older turns sit around it as smaller charts.
**Sub-agents:** a side chart each, one star per step, joined to the live chart by a dashed thread.
The live chart is the largest, the newest three stars and any failed star carry their names.

![Constellation](screenshots/galaxy.png)

## 3. Flow River (`river.html`)

Work as water. One stream per kind of work, its width the real time spent on it, ending in
the files and commands it reached; failures are white water. The source is a tapered, rounded
spring.
**Sub-agents:** tributaries whose width is their step count.

**This design:** Width (time spent, actions) sets what a stream's width counts.

![Flow River](screenshots/river.png)

## 4. Metro Map (`metro.html`)

A line per kind of work, a station per action, a train that takes the action's real duration,
and a departures board of real names and times. Stations spread to fill the map's width; a
failed action keeps a red row on the board for the turn.
**Sub-agents:** a branch line each, one station per step.

**This design:** Board (on, compact, off). Compact shrinks the departures board to its used rows; off gives the map the full width.

![Metro Map](screenshots/metro.png)

## 5. Code City (`city.html`)

Real folders as districts, files as buildings with a window per touch (blue read, orange
edit); a beam on the file being worked on; a red beacon on a failure.
**Sub-agents:** drones over the city, each with a light beam and a bar showing its mix of work.
A city of a few files gets tight districts and moderate buildings.

![Code City](screenshots/city.png)

## 6. Neural Web (`brain.html`)

Which kind of work follows which. Fibres thicken with real repeats and a pulse travels the
real path of each new action.
**Sub-agents:** small cells budding off the Agent neuron.

![Neural Web](screenshots/brain.png)

## 7. Waterfall (`timeline.html`)

The exact start and length of every action in the turn, earlier turns as strips, and a
context track.
**Sub-agents:** a bar over their real time span, with a tick per step.

**This design:** Span (auto, 1 min, 5 min) sets the axis length. A fixed span stops rescaling; bars past it are held at the right edge.

![Waterfall](screenshots/timeline.png)

## 8. Code Rain (`matrix.html`)

Rain made of the real file names, commands and words; the active action is the brightest column.
**Sub-agents:** a tinted lane each, raining their own step names.

**This design:** Text (vertical, horizontal). Horizontal adds readable captions for the active and a few recent strings, on plates beside their columns.

![Code Rain](screenshots/matrix.png)

## 9. Growing Tree (`tree.html`)

One tree per session, a branch per turn, a leaf per action sized by duration; failed actions
wither (larger, with a red glow); roots are the most used files and are named at their tips.
**Sub-agents:** saplings beside the tree, one twig per step.

**This design:** Withered leaves (fall, stay). Stay keeps failed leaves hanging instead of dropping them after four turns.

![Growing Tree](screenshots/tree.png)

## 10. Radar (`radar.html`)

The arm is the clock of the turn; each action is a contact with a tail as long as it took;
failures are locked targets.
**Sub-agents:** diamond contacts that move and grow, with a trail of recent steps.

**This design:** Span (auto, 1 min, 5 min) sets what one revolution is. A fixed span stops rescaling; arcs past it stop at the end of the dial.

![Radar](screenshots/radar.png)

## 11. Aquarium (`aquarium.html`)

Files as fish that grow with use and school by folder; the active file swims to the centre;
commands are shafts of light. Each school is named by its folder; a failed fish carries a red
"failed" tag, and a turn with a failure leaves a red pearl on the sand.
**Sub-agents:** jellyfish whose bell and tentacles grow with steps.

![Aquarium](screenshots/aquarium.png)

## 12. Orchestra (`orchestra.html`)

A string per kind of work, plucked by each action and ringing for its real duration; with
sound on, a turn becomes a tune.
**Sub-agents:** an extra string each, one note per step.

**This design:** Span (auto, 1 min, 5 min) sets the score's length. A fixed span stops rescaling; strums past it are held at the right edge.

![Orchestra](screenshots/orchestra.png)

## 13. Mission Control (`control.html`)

Every number, plainly, as a printed log.
**Sub-agents:** a row each: name, step ticks, failures, running time, current step.

**This design:** Scope (session, this turn) for SLOWEST and FAILURES; Sections (all, essentials) keeps only NOW, TURN, CONTEXT, ACTIONS, SUB-AGENTS and FAILURES.

![Mission Control](screenshots/control.png)

## Shared by all

- **Colours:** only the terminal's own (see the README). The terminal palette's blue is reading,
  yellow editing, green running, cyan searching and fetching, magenta sub-agents and other tools,
  red failures; everything else is a shade between its background and its text colour. Designs
  are written in dark-sky drawing colours, and `stage.js` translates each one on its way to the
  canvas.
- **Caption:** what is happening now. When only sub-agents are still working it reads
  "Waiting on N helpers".
- **Labels in tight spaces:** a name is shortened before its step count is; when no label
  fits at all, the bare count is shown on a small plate beside the shape. Helper labels sit on a
  dark rounded plate (`Stage.draw(..., { plate: true })`) so they read on any background.
- **History** (setting): session, last 3 turns or this turn limits the past turns a design draws
  (Constellation's older charts, Nebula's seals, Radar's afterglow, Orchestra's history rows,
  Waterfall's earlier strips, Growing Tree's branches, Aquarium's pearls, Neural Web's neurons and
  fibres). Metro Map, Flow River, Code City, Code Rain and Mission Control show one turn or the
  whole session by nature and ignore it. Counts, numbers lines and the caption are never limited.
- **Sub-agents** (setting): `list` hides each design's own helper drawing and shows one compact
  roster from `stage.js` instead (name, steps, failures, current step) in the corner with the least
  in the way, clear of the top bar, the caption and the legend; `hidden` draws no helpers.
- **Motion** (setting): reduced lowers particle counts and slows flow, rain, wind and string swing,
  and softens shimmer and pulses, in every design; no colour, size, count or failure mark changes.

To write a design of your own, see [ARCHITECTURE.md](ARCHITECTURE.md).
