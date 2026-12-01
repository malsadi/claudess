# Contributing

Thanks for wanting to help. claudess is small on purpose; these few rules keep it that way.

## Ground rules

- **No dependencies and no build step.** The feed is plain Node; the pages are plain HTML and
  JavaScript. A change that needs `npm install`, a bundler or a download will not be merged.
- **Local only.** The feed listens on `127.0.0.1`, and the pages load nothing from the
  internet. A test checks this.
- **Read only.** claudess never writes to Claude Code's files or changes its settings.
- **Only real facts.** If something moves on screen, it stands for something in the session.

## Getting started

```sh
node --test                              # run the tests (no network needed)
node bin/claudess-web.js --sample        # play the made-up session through the real feed
```

Open any page with `?demo` to use the built-in demo session without a feed, for example
`web/nebula.html?demo` straight from the file system.

## Changing a design, or adding one

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first: it lists the session record, the
drawing helpers and the five rules every design follows.

Before you send a change, check the design:

1. At three sizes: a wide window, a side panel about 520 px wide, and a small panel about
   340 by 420 px.
2. With `?check`: `data-overflow` on the `<html>` element should read `0`.
3. With `--sample`, to see two sub-agents working at once.
4. With each Labels setting: All, Few, None.

## Changing the feed

The feed depends on the format of Claude Code's session logs. If you adapt it to a format
change, add the new shape to `samples/sample.js` and a test in `test/feed.test.js`, and never
commit a real session log: they contain file names, commands and message text.

## Style

- Match the code around you: compact, with comments in plain English that say what a visual
  element means, not how the line works.
- Words on screen are short and plain. Sub-agents are called "helpers" on screen.

## Reporting a problem

Say which system and Node version, which design, the panel size, and what you expected to
see. A screenshot helps. Please check it for private file names before posting it.
