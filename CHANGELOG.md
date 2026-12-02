# Changelog

Notable changes to claudess. The format follows [Keep a Changelog](https://keepachangelog.com),
and versions follow [Semantic Versioning](https://semver.org).

## [Unreleased]

### Changed

- claudess now draws only in your terminal's own colours. The window reads the default GNOME
  Terminal profile (background, text, 16-colour palette, bold colour) or, when the profile follows
  the system, the light or dark theme's colours. Before, it forced Ubuntu's old purple palette. The
  window follows the profile and the theme when they change. The visual, the top bar, the Settings
  panel and the gallery use the same colours: every colour the 13 designs draw is translated onto
  the terminal's palette, and glows darken instead of brighten on a light background.
  `claudess-web` reads the same profile, or uses GNOME's defaults where there is none.

### Removed

- The Background setting (navy, terminal, black). The background is always the terminal's.

## [0.1.2] - 2026-12-02

### Added

- Per-design settings, under "This design" in the panel: **Span** (auto, 1 min, 5 min) in Nebula,
  Radar, Orchestra and Waterfall, where a fixed span stops rescaling but still glides to its value;
  **Board** (on, compact, off) in Metro Map; **Scope** (session, this turn) and **Sections** (all,
  essentials) in Mission Control; **Width** (time spent, actions) in Flow River; **Text** (vertical,
  horizontal) in Code Rain; **Withered leaves** (fall, stay) in Growing Tree. Defaults look as before.
- The caption now tells the truth in every design. After a failure, a small red line ("✕ npm test
  failed · 0:42 ago") stays by the caption until the same work succeeds or a new turn begins. When
  more than two actions are queued, a "+N waiting" badge shows that the picture is running behind.
  A page opened mid-session now replays the last few actions from the past 20 s, so it moves at
  once instead of showing still history (nothing is counted twice, and the replayed actions do not
  count as waiting).
- New settings for every design: **Legend** shows a small key of the kind colours in a free corner
  (never over the top bar or the caption); **Text size** large draws every label about 1.25 times
  bigger; **Failures** chooses how long a failure stays red (fade as before, until that very work
  succeeds, or for the whole turn); **Pace** gains **live**, which shows each action for about
  250 ms and never falls behind; **Motion** reduced asks the designs to move less.
- Two more settings for every design. **History** (session, last 3 turns, this turn) limits how many
  past turns are drawn: Constellation's older charts, Nebula's seals, Radar's afterglow, Orchestra's
  history rows, Waterfall's earlier strips, Growing Tree's branches, Aquarium's pearls and Neural
  Web's neurons and fibres; counts, numbers lines and the caption still cover the whole session.
  **Sub-agents** (full, list, hidden): list replaces each design's own helper drawing with one
  compact roster in a free spot (name, steps, failures and current step, never over the top bar,
  the caption or the legend); hidden draws no helpers.
- **Motion** reduced now works in every design: fewer particles and sparks, softer shimmer and
  pulses, slower flow and rain, and gentler wind, rays and string swing. Everything that carries
  information (colours, counts, sizes, failures) is unchanged.
- The Settings panel can hold rows for one design, under "This design", and scrolls inside small
  windows. A design's own choices are saved as `<design>.<key>` beside the others, and changing one
  row no longer overwrites rows saved from other designs.

### Changed

- Per-design polish. Constellation: a larger live chart with larger stars, the newest three stars
  and every failed star named, and a stronger dashed thread to each helper's side chart. Metro Map:
  stations spread to fill the map's width (with the board on, compact or off), larger trains with
  a short glow trail, and the turn's failed action keeps a red row on the departures board.
  Aquarium: each school named by its folder, fish grow when there are few, a failed fish carries a
  red "failed" tag, and a turn with a failure leaves a red pearl. Growing Tree: more room for the
  roots, their names staggered and kept clear of the caption's failure line, larger and clearer
  failed leaves, and saplings nearer the trunk. Code City: a small city gets tighter districts
  and a smaller building scale. Flow River: the source is a tapered, rounded spring instead of a
  hard slab.
- Every design's helper labels now sit on a small dark rounded plate, so they stay readable over
  glows, lines and particles on all three backgrounds.
- Nebula's ring, Radar's revolution, Orchestra's score and Timeline's axis now glide to a new time
  scale over about 0.6 s instead of jumping, so every mark moves smoothly when a turn outgrows its
  span. Timeline also gains finer 15 s and 30 s axes, so short turns fill the width.

### Fixed

- Labels no longer collide: Nebula keeps a helper's label off the cloud, Flow River shows the whole
  turn tag, Radar keeps names off arcs and the arm, Neural Web keeps helper labels off fibres,
  Waterfall's "now" tag keeps clear of the header and axis, Growing Tree spaces root names away
  from the caption, Code City keeps file names off folder names, Orchestra's helper label sits
  between the strings. Flow River's helper springs no longer clip at the left edge, and Code City's
  car light trail stops at the panel edge.

- Constellation: older turns' charts now appear at wide and small panel sizes. The live chart
  gives up a little sky when there is history, and a chart that finds no spot is placed by a scan.
- Flow River: the surge mark at the source no longer reaches past the panel edge at a live
  1200x700 window.
- Waterfall: a helper's leading edge flares on each new step again.
- Mission Control: SLOWEST tells repeated runs of the same action apart by turn;
  the FAILURES heading reads "none this turn" instead of "0 this turn".
- Code City: a failed action with no file (such as a failed `npm test`) leaves a red scorch on
  the avenue until the same kind of work succeeds, and counts in the "N failing" stat.

## [0.1.1] - 2026-12-01

### Security

- The feed answers only requests addressed to `127.0.0.1` or `localhost`, and refuses a POST
  sent from another site. Before, a web page open in the browser could post events or change
  the settings, and a DNS-rebinding page could read the feed.

### Fixed

- A session log cut short or removed while being read no longer leaks a file handle or stops
  the feed.
- `claudess-web --sample` removes its temporary folder when it cannot start.
- `claudess-web --here` no longer creates a folder in Claude Code's data.
- `install.sh` stops instead of replacing a `claudess` or `claudess-web` command that is not
  its own, and the menu launcher works when the home folder's path has a space.

## [0.1.0] - 2026-12-01

First packaged version.

### Added

- Thirteen live designs on one shared engine (`web/stage.js`): Nebula, Constellation, Flow
  River, Metro Map, Code City, Neural Web, Waterfall, Code Rain, Growing Tree, Radar,
  Aquarium, Orchestra and Mission Control.
- `claudess-web`: the visuals in a browser, on Linux, macOS and Windows, with `--here`,
  `--design`, `--port`, `--no-open` and `--sample`.
- `claudess`: Claude Code and the visual in one window on Linux desktops, with three layouts.
- Sub-agents show their own progress in every design: size by steps taken, colour by current
  step, a pulse per step, failures in red, and a label with name, step count and current step.
- The engine keeps each sub-agent's latest 400 steps, so steps taken before a page was opened
  appear with their real kind, time and outcome.
- A made-up sample session that plays through the real feed, for trying claudess without
  Claude Code and for the tests.
- Settings panel shared by all designs: layout, pace, labels, numbers line, sound, background.
- `install.sh` and `uninstall.sh`: per-user install with no sudo and no downloads.
- Tests for the feed and the pages (`node --test`), run on Linux, macOS and Windows.
- An icon: used in the applications menu on Linux, as the browser tab's icon, and in the README.

### Fixed

- A sub-agent sent to the background no longer disappears the moment it is launched; it stays
  until it really finishes.
- Sub-agent labels keep their step count when the name is shortened, and never drop out
  entirely in small panels.
- Neural Web recounts when the session changes instead of on a timer.
- Code City's drones keep their size when the city has only a few buildings.

[0.1.2]: https://github.com/malsadi/claudess/releases/tag/v0.1.2
[0.1.1]: https://github.com/malsadi/claudess/releases/tag/v0.1.1
[0.1.0]: https://github.com/malsadi/claudess/releases/tag/v0.1.0
