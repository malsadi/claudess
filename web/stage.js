// stage.js: the shared engine of the claudess visuals.
//
// It does three jobs for a design:
//   1. Session: follows the local event feed (/events) and keeps the facts of the
//      session: turns, actions with real start and end times, files, context, failures.
//   2. Stage: measures the panel and gives the design one scaled drawing area, with
//      size modes, so a design never uses fixed positions.
//   3. Containment: every label and shape drawn through the stage is clamped inside
//      the panel, and with ?check anything that still lands outside is recorded.
//
// Nothing is loaded from the internet. Times are real clock times in milliseconds.

const Stage = (() => {
  // the tab's icon: the claudess mark, from this folder
  { const ic = document.createElement('link'); ic.rel = 'icon'; ic.type = 'image/svg+xml'; ic.href = 'icon.svg'; document.head.append(ic) }

  // ---- 0. Colours: the terminal's own, and no others ----------------------------------------
  // terminal.js (written by the feed, loaded before this file) holds the colours of the terminal claudess runs in:
  // { bg, fg, palette: 16 × #rrggbb }. Without it (a file opened directly, another system) the GNOME defaults stand in,
  // light or dark as the system is set.
  const TERM = (() => {
    const t = window.CLAUDESS_TERMINAL
    const ok = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)
    if (t && ok(t.bg) && ok(t.fg) && Array.isArray(t.palette) && t.palette.length === 16 && t.palette.every(ok)) return t
    const darkSystem = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches
    return { bg: darkSystem ? '#272727' : '#ffffff', fg: darkSystem ? '#ffffff' : '#000000',
      palette: ['#171421', '#c01c28', '#26a269', '#a2734c', '#12488b', '#a347ba', '#2aa1b3', '#d0cfcc',
        '#5e5c64', '#f66151', '#33da7a', '#e9ad0c', '#2a7bde', '#c061cb', '#33c7de', '#ffffff'] }
  })()
  const rgbOf = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
  const hexOf = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
  const lum = h => { const [r, g, b] = rgbOf(h).map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
  const hueOf = ([r, g, b]) => { const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m; if (!d) return 0
    const h = M === r ? (g - b) / d % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360 }
  TERM.dark = lum(TERM.bg) < lum(TERM.fg)
  // the six colours: of each pair (normal, bright) the one that stands out more on this background
  const TONE = {}
  ;['red', 'green', 'yellow', 'blue', 'magenta', 'cyan'].forEach((name, i) => {
    const a = TERM.palette[i + 1], b = TERM.palette[i + 9]
    TONE[name] = contrast(a, TERM.bg) >= contrast(b, TERM.bg) ? a : b
  })
  const HUES = Object.values(TONE).map(c => ({ c, rgb: rgbOf(c), h: hueOf(rgbOf(c)) }))
  const mix = (a, b, t) => { const x = rgbOf(a), y = rgbOf(b); return hexOf(x.map((v, i) => v + (y[i] - v) * t)) }
  document.documentElement.style.setProperty('--term-bg', TERM.bg)
  document.documentElement.style.setProperty('--term-fg', TERM.fg)
  document.documentElement.style.background = TERM.bg

  // The designs were drawn as light on a dark sky. Every colour they set on a canvas is translated here, on its
  // way in: a grey becomes a shade between the terminal's background (dark end) and its text colour (light end);
  // a colour becomes the nearest of the terminal's six, faded toward the background as dark as it was. Glows that
  // add light ('lighter', 'screen') darken instead ('multiply') when the background is light, so they still show.
  const native = { fill: Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'fillStyle'),
    stroke: Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'strokeStyle'),
    shadow: Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'shadowColor'),
    blend: Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'globalCompositeOperation'),
    stop: CanvasGradient.prototype.addColorStop }
  // the colours of the kinds of work (Stage.KINDS) and of failure always become these exact terminal colours
  const ROLE = { '#5aa2ff': TONE.blue, '#ffa64d': TONE.yellow, '#6fe08a': TONE.green, '#4fd8d2': TONE.cyan, '#b98cff': TONE.magenta, '#ff7a7a': TONE.red }
  const reader = document.createElement('canvas').getContext('2d')     // reads any CSS colour into numbers
  const seen = new Map()
  function termColor(css) {
    if (typeof css !== 'string') return css                            // a gradient or a pattern: its stops are translated
    let out = seen.get(css)
    if (out !== undefined) return out
    native.fill.set.call(reader, '#010203'); native.fill.set.call(reader, css)
    const read = native.fill.get.call(reader)
    if (read === '#010203' && css.replace(/\s/g, '').toLowerCase() !== '#010203') out = css   // not a colour: left to the canvas to refuse
    else {
      const m = read[0] === '#' ? [...rgbOf(read), 1] : read.match(/[\d.]+/g).map(Number)
      const [r, g, b, a = 1] = m, hi = Math.max(r, g, b), lo = Math.min(r, g, b), light = (hi + lo) / 510
      let hex = ROLE[hexOf([r, g, b])]
      if (hex) { /* a kind of work, or failure */ }
      else if (hi - lo < 40) hex = mix(TERM.bg, TERM.fg, Math.max(0, Math.min(1, (light - 0.05) / 0.85)))
      else {
        const h = hueOf([r, g, b])
        const near = HUES.reduce((best, k) => { const d = Math.min(Math.abs(k.h - h), 360 - Math.abs(k.h - h)); return d < best.d ? { c: k.c, d } : best }, { c: HUES[0].c, d: 1e9 })
        hex = mix(TERM.bg, near.c, Math.max(0, Math.min(1, hi / 255 / 0.75)))
      }
      out = a >= 1 ? hex : `rgba(${rgbOf(hex).join(',')},${a})`
    }
    if (seen.size > 20000) seen.clear()
    seen.set(css, out)
    return out
  }
  const swap = (key, fn) => Object.defineProperty(CanvasRenderingContext2D.prototype, key === 'fill' ? 'fillStyle' : key === 'stroke' ? 'strokeStyle' : key === 'shadow' ? 'shadowColor' : 'globalCompositeOperation',
    { configurable: true, enumerable: native[key].enumerable, get: native[key].get, set(v) { native[key].set.call(this, fn(v)) } })
  swap('fill', termColor); swap('stroke', termColor); swap('shadow', termColor)
  swap('blend', v => !TERM.dark && (v === 'lighter' || v === 'screen') ? 'multiply' : v)
  CanvasGradient.prototype.addColorStop = function (at, css) { return native.stop.call(this, at, termColor(css)) }
  /** The terminal's colours: bg, fg, palette (16), dark, and its six tones by name (red, green, ...). */
  const term = { ...TERM, ...TONE }
  // every design: file name, title, one line for the gallery
  const DESIGNS = [
    ['nebula', 'Nebula', 'An instrument: the turn as a clock, context as the cloud, files as bodies'],
    ['galaxy', 'Constellation', 'Each turn draws its own constellation of real actions'],
    ['river', 'Flow River', 'Work as water: the width of each stream is its real volume'],
    ['metro', 'Metro Map', 'A live timetable: a train runs for as long as each action takes'],
    ['city', 'Code City', 'Your real folders as districts; edits light the windows'],
    ['brain', 'Neural Web', 'Which tool follows which: the habits of this session'],
    ['timeline', 'Waterfall', 'The exact start and length of every action'],
    ['matrix', 'Code Rain', 'Rain made of the real commands, files and words'],
    ['tree', 'Growing Tree', 'One tree per session; failed branches wither'],
    ['radar', 'Radar', 'A sweep tied to the turn; failures are locked targets'],
    ['aquarium', 'Aquarium', 'Files as fish that grow with use and school by folder'],
    ['orchestra', 'Orchestra', 'Each kind of work is an instrument; a turn becomes a tune'],
    ['control', 'Mission Control', 'Every number, plainly'],
  ]
  const KINDS = {
    read: { color: '#5aa2ff', verb: 'Reading' },        // these are drawing colours: the terminal's blue,
    edit: { color: '#ffa64d', verb: 'Editing' },        // yellow, green, cyan, magenta and text colour
    run: { color: '#6fe08a', verb: 'Running' },         // are what reaches the screen (see ROLE above)
    find: { color: '#4fd8d2', verb: 'Searching' },
    web: { color: '#4fd8d2', verb: 'Fetching' },
    agent: { color: '#b98cff', verb: 'Agent' },
    other: { color: '#b98cff', verb: 'Using' },
    you: { color: '#dfe6ff', verb: '' },
  }
  const params = new URLSearchParams(location.search)
  const isDemo = params.has('demo')
  const isCheck = params.has('check')
  const isMini = params.has('mini')

  const base = p => String(p).split(/[\\/]/).pop()
  const clip = (s, n = 40) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s }
  const hash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296 }

  function classify(ev) {
    const t = ev.name, d = ev.detail || ''
    if (t === 'Read') return { kind: 'read', label: base(ev.file || d), file: ev.file || d }
    if (t === 'Edit' || t === 'Write' || t === 'NotebookEdit') return { kind: 'edit', label: base(ev.file || d), file: ev.file || d }
    if (t === 'Bash') return { kind: 'run', label: clip(d) }
    if (t === 'Grep' || t === 'Glob') return { kind: 'find', label: clip(d) }
    if (t === 'WebSearch') return { kind: 'find', label: clip('web: ' + d) }
    if (t === 'WebFetch') return { kind: 'web', label: clip(d.replace(/^https?:\/\//, '')) }
    if (t === 'Agent' || t === 'Task') return { kind: 'agent', label: clip(d) }
    return { kind: 'other', label: clip(String(t).replace(/^mcp__/, '').replace(/__/g, ' ')) }
  }

  // ---- 1. Session ------------------------------------------------------------------
  const S = {
    turns: [],            // { n, start, end, actions: [] }
    turn: null,           // the open turn, if any
    files: new Map(),     // file path -> { name, reads, edits, last, angle }
    byId: new Map(),      // tool id -> action
    agents: new Map(),    // launch step id -> a helper (sub-agent) and its own record: see newAgent
    agentIds: new Map(),  // the helper's own id -> the same record
    agentNotes: new Map(),// the helper's own id -> { parent, label, type }, as its log names them
    fail: null,           // the last failure still unanswered: { key, label, t }
    cracks: [],           // failures: { key, same, id, start, healed }: see the Failures setting
    queue: [],            // actions waiting to be shown
    active: null,         // the action on screen: { action | pseudo, since }
    ripples: [],
    texts: [],            // the last things said or asked, shortened by the feed: { kind, text, t }
    ctx: 0, out: 0, model: '', lastT: 0, lastSeen: 0,
  }
  const listeners = []
  // an event is live when it happened just now; older ones only build the record
  const isLive = ev => Math.abs(Date.now() - (ev.t || 0)) < 8000

  function reset() {
    S.turns.length = 0; S.turn = null; S.files.clear(); S.byId.clear(); S.agents.clear(); S.agentIds.clear(); S.agentNotes.clear()
    S.cracks.length = 0; S.fail = null; S.queue.length = 0; S.texts.length = 0; S.active = null; S.ctx = 0; S.out = 0; S.model = ''
  }
  function openTurn(t, live) {
    S.fail = null                                // a new turn wipes the last-failure line
    if (settings.failures === 'turn') for (const c of S.cracks) if (!c.healed) c.healed = live ? Date.now() : 1
    if (S.turn && !S.turn.end) S.turn.end = Math.max(S.turn.start, S.lastT || t)
    S.turn = { n: S.turns.length + 1, start: t, end: null, actions: [] }
    S.turns.push(S.turn)
    if (S.turns.length > 400) S.turns.shift()
  }
  /** Once per page load, right after the history: put the last few actions of the last ~20 s back on the
   *  display queue, so a page opened mid-session moves at once. Only the queue is touched, nothing is counted again. */
  let replayed = false
  function replay() {
    if (replayed || S.queue.length || S.active) return
    replayed = true
    const from = Date.now() - 20000, recent = []
    for (const tn of S.turns) for (const a of tn.actions) if (a.start >= from && a.start <= Date.now() + 2000) recent.push(a)
    for (const a of recent.slice(-5)) { enqueue(a); replaying.add(a) }
  }
  const replaying = new Set()          // replayed on open: shown again, but not counted as "waiting"
  function enqueue(item) { S.queue.push(item); while (S.queue.length > 8) S.queue.shift() }

  // ---- helpers (sub-agents): each keeps the record of its own work ---------------------------
  const newAgent = (id, label, t) => ({
    id, label, type: '', aid: null, start: t, end: null,
    steps: 0, fails: 0, by: {},        // how much it has done, and of what kind
    cur: null,                         // the step it is on: { id, kind, label, since }
    open: new Map(),                   // its steps still running
    trail: [],                         // its latest steps in order, at most 400: { id, kind, label, t, end, error }
    files: new Set(), ctx: 0, out: 0,
    began: t, last: t,                 // real times of its first and latest step
    seen: Date.now(), pulse: 0, failPulse: 0, waiting: 0,
  })
  function dropAgent(g) { S.agents.delete(g.id); if (g.aid) S.agentIds.delete(g.aid) }
  function agentFor(ev, t) {
    let g = S.agentIds.get(ev.agent)
    if (g) return g
    const note = S.agentNotes.get(ev.agent) || {}
    g = note.parent && S.agents.get(note.parent)
    if (!g || (g.aid && g.aid !== ev.agent)) { g = newAgent(note.parent || ev.agent, note.label || 'Helper', t); S.agents.set(g.id, g) }
    g.aid = ev.agent; g.type = note.type || ''; g.waiting = 0; g.began = t
    if (!g.label) g.label = note.label || 'Helper'
    S.agentIds.set(ev.agent, g)
    return g
  }
  function agentEvent(ev, live, t) {
    if (ev.kind === 'agent_start') S.agentNotes.set(ev.agent, { parent: ev.parent, label: ev.label, type: ev.type })
    const wall = live ? Date.now() : t
    if (ev.kind === 'agent_done') {
      const g = S.agentIds.get(ev.agent)
      if (!g) return
      g.cur = null; g.open.clear(); g.last = t
      if (live) g.end = Date.now(); else dropAgent(g)
      return
    }
    const g = agentFor(ev, t)
    g.last = Math.max(g.last, t); g.seen = wall; g.waiting = 0
    if (g.end) { g.end = null; g.start = wall }          // it was sent more work
    if (ev.kind === 'tool') {
      const c = classify(ev)
      g.steps++; g.by[c.kind] = (g.by[c.kind] || 0) + 1
      if (c.file) g.files.add(c.file)
      g.cur = { id: ev.id, kind: c.kind, label: c.label, since: wall, t, end: 0, error: false }
      g.open.set(ev.id, g.cur); g.pulse = wall
      g.trail.push(g.cur); if (g.trail.length > 400) g.trail.shift()
      if (live) sound('tick', c.kind)
    } else if (ev.kind === 'tool_done') {
      const st = g.open.get(ev.id)
      if (!g.open.delete(ev.id)) return
      st.end = t
      if (ev.error) { g.fails++; g.failPulse = wall; st.error = true }
      if (g.cur && g.cur.id === ev.id) g.cur = [...g.open.values()].pop() || null
    } else if (ev.kind === 'usage') {
      g.ctx = ev.ctx || g.ctx; g.out += ev.out || 0
    }
  }
  /** One short line about a helper: what it is, how much it has done, what it is on now. */
  function agentLine(g, detail = true) {
    const parts = [g.label || 'Helper']
    if (g.steps) parts.push(`${g.steps} step${g.steps === 1 ? '' : 's'}`)
    if (g.fails) parts.push(`${g.fails} failed`)
    if (detail) parts.push(agentNow(g).toLowerCase())
    return parts.join(' · ')
  }
  /** A helper's name and count cut to a width: the name gives way first, the count always stays. */
  function agentTag(g, o = {}) {
    ctx.font = font(o.size || 12.5, o.weight || 400)
    const max = Math.min(o.maxWidth || G.W, G.W - 2 * G.m), full = agentLine(g, false)
    if (!g.steps || ctx.measureText(full).width <= max) return full
    // drop the failures, then the word "steps", before cutting the name down to a stub
    for (const least of [12, 5]) for (const tail of [` · ${g.steps} steps${g.fails ? ` · ${g.fails} failed` : ''}`, ` · ${g.steps} steps`, ` · ${g.steps}`]) {
      const name = fit(g.label || 'Helper', max - ctx.measureText(tail).width)
      if (name.length >= least) return name + tail
    }
    return `${g.steps} steps`
  }
  /** The last resort, when a helper's label finds no clear spot: its step count on a small dark
   *  plate right by its shape (centre x, y, radius r), so no helper is ever left unnumbered. `avoid(box)` may rule spots out (for example lines to keep clear of). */
  function agentPlate(g, x, y, r, taken = [], avoid = null) {
    const o = { size: 10.5, weight: 700 }, text = String(g.steps), w = box(text, 0, 0, o).w
    let best = null
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0], [0.75, 0.75], [-0.75, 0.75], [0.75, -0.75], [-0.75, -0.75]]) {
      const b = box(text, x + dx * (r + w / 2 + px(7)), y + dy * (r + px(11)), o)
      best = best || b
      if (!taken.some(k => overlaps(k, b, px(4))) && !(avoid && avoid(b))) { best = b; break }
    }
    ctx.save()
    ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0
    draw(best, g.cur ? KINDS[g.cur.kind].color : KINDS.agent.color, 1, { ...o, plate: true })
    ctx.restore()
    taken.push({ ...best, x0: best.x0 - px(4), x1: best.x1 + px(4) })
  }
  /** What a helper is doing at this moment, in a few words. */
  const agentNow = g => g.end ? 'Finished' : g.cur ? `${KINDS[g.cur.kind].verb} ${g.cur.label}`.trim() : g.steps ? 'Thinking' : 'Starting'

  function handle(ev) {
    if (ev.kind === '_reset') return reset()
    if (ev.kind === '_live') return replay()
    if (ev.kind === 'source') return
    const live = isLive(ev)
    const t = ev.t || Date.now()
    if (ev.agent) {                            // a helper's own steps go to its own record, not the main one
      if (live) S.lastSeen = Date.now()
      return agentEvent(ev, live, t)
    }
    S.lastT = Math.max(S.lastT, t)
    if (live) S.lastSeen = Date.now()
    if ((ev.kind === 'prompt' || ev.kind === 'text' || ev.kind === 'done') && ev.detail) { S.texts.push({ kind: ev.kind, text: ev.detail, t }); if (S.texts.length > 60) S.texts.shift() }
    if (ev.kind === 'prompt') {
      openTurn(t, live)
      if (live) enqueue({ pseudo: 'request', kind: 'you', label: 'Your request', start: t, end: t })
    } else if (ev.kind === 'tool') {
      if (!S.turn || S.turn.end) openTurn(t, live)
      const c = classify(ev)
      const a = { id: ev.id, kind: c.kind, label: c.label, file: c.file, start: t, end: null, error: false }
      S.turn.actions.push(a); S.byId.set(ev.id, a)
      if (S.byId.size > 6000) S.byId.delete(S.byId.keys().next().value)
      if (c.file) {
        let f = S.files.get(c.file)
        if (!f) { f = { path: c.file, name: c.label, reads: 0, edits: 0, last: 0, angle: hash(c.file) * 6.2832 }; S.files.set(c.file, f) }
        if (c.kind === 'edit') f.edits++; else f.reads++
        f.last = t
      }
      if (c.kind === 'agent' && !S.agents.has(ev.id)) S.agents.set(ev.id, newAgent(ev.id, c.label, t))
      if (live) enqueue(a)
    } else if (ev.kind === 'tool_done') {
      const a = S.byId.get(ev.id)
      if (!a) return
      a.end = Math.max(a.start, t); a.error = !!ev.error
      const key = a.file || a.kind
      const same = a.kind + ' ' + (a.file || a.label)     // that very work: the same kind on the same file, command or search
      if (a.error) S.fail = { key: same, label: a.label, t }
      else if (S.fail && S.fail.key === same) S.fail = null          // the same work went through
      if (a.error) { S.cracks.push({ key, same, id: a.id, start: t, healed: 0 }); while (S.cracks.length > crackCap()) S.cracks.shift() }
      else if (settings.failures !== 'turn') for (const c of S.cracks) if (!c.healed && (settings.failures === 'fixed' ? c.same === same : c.key === key)) c.healed = live ? Date.now() : 1
      const g = S.agents.get(ev.id)
      // a helper sent to the background reports back at once and works on: its own log says when it ends
      if (g && !g.end) { if (!live) { if (!g.aid) dropAgent(g) } else if (!g.aid) g.waiting = Date.now() }
    } else if (ev.kind === 'usage') {
      S.ctx = ev.ctx || S.ctx; S.out += ev.out || 0; S.model = ev.model || S.model
    } else if (ev.kind === 'done') {
      if (S.turn && !S.turn.end) {
        S.turn.end = t
        for (const a of S.turn.actions) if (!a.end) a.end = t
        for (const g of [...S.agents.values()]) if (!g.aid && !(live && g.waiting)) dropAgent(g)
        if (live) enqueue({ pseudo: 'answer', kind: 'you', label: 'Answer', start: t, end: t })
      }
    }
    if (live && ev.kind === 'tool') sound('tick', classify(ev).kind)
    if (live && ev.kind === 'done') sound('chime')
    for (const fn of listeners) fn(ev, live)
  }

  // Failures setting: how long a failure stays in S.cracks (red), so every design that reads it follows.
  //   fade  (default, as before): until the same work succeeds, and at most the last 4
  //   fixed: until that very work succeeds (the same kind of work on the same file, command or search), however many
  //          others fail meanwhile (up to 12); fade lets any success of the same kind or file clear it
  //   turn : for the whole turn, success or not (up to 12); a new turn clears them
  // A cleared crack gets c.healed (its clock time) and fades out over 1.4 s, as before.
  const crackCap = () => settings.failures === 'fade' ? 4 : 12

  /** Call once per frame: moves the display queue along and closes a turn that went quiet. */
  function tick() {
    const now = Date.now()
    const live = settings.pace === 'live'          // live: ~250 ms each, and only the newest wait, so it never lags
    const pace = { fast: 800, normal: 1500, slow: 2600, live: 250 }[settings.pace] || 1500
    const least = S.queue.length > 2 ? Math.min(700, pace) : pace
    if (live) while (S.queue.length > 1) S.queue.shift()
    const a = S.active
    if (a && (a.item.end || (live && S.queue.length)) && now - a.since >= least) { S.ripples.push({ item: a.item, start: now }); S.active = null }
    if (a && !a.item.end && now - a.since > 600000) S.active = null
    if (!S.active && S.queue.length) S.active = { item: S.queue.shift(), since: now }
    if (S.turn && !S.turn.end && !isDemo && now - Math.max(S.lastT, S.lastSeen) > 600000) S.turn.end = S.lastT
    for (let i = S.ripples.length - 1; i >= 0; i--) if (now - S.ripples[i].start > 1100) S.ripples.splice(i, 1)
    for (let i = S.cracks.length - 1; i >= 0; i--) { const c = S.cracks[i]; if (c.healed && now - c.healed > 1400) S.cracks.splice(i, 1) }
    while (S.cracks.length > crackCap()) S.cracks.shift()          // the setting went back to fade
    for (const g of [...S.agents.values()]) {
      if (g.end) { if (now - g.end > 900) dropAgent(g); continue }
      if (g.waiting && now - g.waiting > 6000 && now - g.seen > 6000) g.end = now      // returned, and nothing more came
      else if (!isDemo && now - g.seen > 600000) dropAgent(g)                           // went silent long ago
    }
  }

  /** The failure line and the waiting badge by the caption. cap is the caption's measured box; both are drawn
   *  just above it (the badge beside it when there is room), on the shared plate. */
  const RED = '#ff7a7a'          // the terminal's red on screen
  // a failure older than 10 minutes is no longer news: the line is hidden (an open turn inside that window still shows it)
  const failText = () => S.fail && Date.now() - S.fail.t < 600000 ? `✕ ${S.fail.label} failed · ${clock(Date.now() - S.fail.t)} ago` : ''
  function waitingCount() {
    for (const a of replaying) if (!S.queue.includes(a)) replaying.delete(a)
    return S.queue.length - replaying.size
  }
  const noteH = () => px((G.mode === 'tiny' ? 10.5 : 11.5) * 1.25 * textScale()) + px(8)
  /** The height the note lines will take above the caption this frame, so a design can keep its own text clear of them. */
  const notesRoom = () => noteH() * ((waitingCount() > 2 ? 1 : 0) + (failText() ? 1 : 0))
  function notes(cap) {
    const o = { size: G.mode === 'tiny' ? 10.5 : 11.5, weight: 500, maxWidth: G.W - 2 * G.m }
    const n = waitingCount(), h = noteH()
    G.caption = { x0: cap.x0, x1: cap.x1, y0: cap.y0 - px(5) - h * ((n > 2 ? 1 : 0) + (failText() ? 1 : 0)), y1: cap.y1 }
    let y = cap.y0 - px(5) - h / 2
    ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0
    if (n > 2) {
      const text = `+${n} waiting`, w = (ctx.font = font(o.size, o.weight), ctx.measureText(text).width)
      const beside = cap.x1 + px(14) + w + px(5) <= G.W - G.m
      const b = beside ? box(text, cap.x1 + px(14) + w / 2, cap.y, o) : box(text, cap.x, y, o)
      draw(b, '#ffd27a', 0.95, { ...o, plate: true })
      if (!beside) y -= h
    }
    if (failText()) draw(box(failText(), cap.x, y, o), RED, 0.95, { ...o, plate: true })
    ctx.restore()
  }

  const working = () => !!(S.turn && !S.turn.end)
  /** Context used as a share of the model's window. The window size is not in the log:
   *  200k is assumed, or 1M once more than 200k is in use. */
  function contextShare() {
    const limit = S.ctx > 200000 || /1m/i.test(S.model) ? 1000000 : 200000
    return { used: S.ctx, limit, share: Math.min(1, S.ctx / limit) }
  }
  function summary(turn) {
    const by = {}
    let failed = 0
    for (const a of turn.actions) { by[a.kind] = (by[a.kind] || 0) + 1; if (a.error) failed++ }
    return { by, failed, count: turn.actions.length, ms: (turn.end || Date.now()) - turn.start }
  }
  const clock = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

  function demo() {
    const now = Date.now()
    let id = 0
    const ev = (t, kind, extra = {}) => handle({ kind, t: now + t * 1000, ...extra })
    const tool = (t, name, detail, file, dur, error) => { const i = 'd' + ++id; ev(t, 'tool', { id: i, name, detail, file }); if (dur != null) ev(t + dur, 'tool_done', { id: i, error }) }
    for (let k = 0; k < 9; k++) {                       // earlier turns, so the history strip has seals
      const t0 = -2600 + k * 240, len = 30 + ((k * 37) % 150)
      ev(t0, 'prompt')
      const n = 3 + ((k * 5) % 9)
      for (let j = 0; j < n; j++) {
        const names = ['Read', 'Edit', 'Bash', 'Grep', 'Read', 'WebFetch', 'Edit']
        const name = names[(j * 3 + k) % names.length], file = ['src/app.ts', 'src/feed.ts', 'README.md', 'package.json'][(j + k) % 4]
        tool(t0 + 2 + (j * len) / n, name, name === 'Bash' ? 'npm test' : name === 'Grep' ? 'TODO' : 'docs.example.org', name === 'Read' || name === 'Edit' ? file : undefined, 1 + ((j * 7 + k) % 9), k === 4 && j === 2)
      }
      ev(t0 + len, 'done')
    }
    ev(-41, 'prompt')
    tool(-38, 'Read', '', 'my-project/PLAN.md', 2)
    tool(-34, 'Grep', 'EventSource', undefined, 1.5)
    tool(-30, 'Edit', '', 'my-project/register.tsx', 3)
    tool(-25, 'Edit', '', 'my-project/register.tsx', 2)
    tool(-21, 'Read', '', 'my-project/server.js', 1)
    tool(-17, 'Bash', 'npm run build && npm test')
    tool(-12, 'Agent', 'explore the repository')
    ev(-11.5, 'agent_start', { agent: 'h1', parent: 'd' + id, label: 'Explore the repository', type: 'Explore' })
    const helper = (t, name, detail, file, dur, error) => { const i = 'h' + ++id; ev(t, 'tool', { agent: 'h1', id: i, name, detail, file }); if (dur != null) ev(t + dur, 'tool_done', { agent: 'h1', id: i, error }) }
    helper(-11, 'Glob', '**/*.ts', undefined, 0.5)
    helper(-10, 'Read', '', 'src/app.ts', 1)
    helper(-8.6, 'Grep', 'EventSource', undefined, 0.8)
    helper(-7.4, 'Read', '', 'src/feed.ts', 1.2)
    helper(-5.8, 'Bash', 'npm ls --depth 0', undefined, 1, true)
    helper(-4.2, 'Read', '', 'package.json', 0.9)
    const steps = [['Read', '', 'src/scene.ts'], ['Grep', 'requestAnimationFrame'], ['Read', '', 'src/dots.ts'], ['Bash', 'git log --oneline'], ['Read', '', 'README.md'], ['Glob', 'tests/**']]
    steps.forEach((s, k) => setTimeout(() => { const i = 'h' + ++id; handle({ kind: 'tool', agent: 'h1', id: i, name: s[0], detail: s[1], file: s[2], t: Date.now() }); setTimeout(() => handle({ kind: 'tool_done', agent: 'h1', id: i, t: Date.now() }), 1800) }, 1500 + k * 2600))
    tool(-8, 'Read', '', 'my-project/scene.ts', 1.5, true)
    ev(-5, 'usage', { ctx: 96000, out: 4200, model: 'claude-fable-5-2' })
    tool(-0.8, 'Read', '', 'my-project/nebula.html')
  }

  function connect() {
    // the history is read only once the settings are in, so it follows the saved rules (Failures, for one)
    loadSettings().then(() => {
      if (isDemo) return demo()
      const es = new EventSource('/events')
      es.onmessage = e => { try { handle(JSON.parse(e.data)) } catch (err) { console.error(err) } }
    })
  }

  // ---- Settings: kept by the local feed in ~/.config/claudess/settings.json ----------------
  // Every row of the panel: key, name, and its values with their names. The first value is the default (pace:
  // normal) and is today's look. To add a global row, add one line here and the same values to ALLOWED in feed/server.js.
  // A design adds its own rows with Stage.designSettings (below); they show under "This design".
  const CHOICES = {}, NAMES = {}, DESIGN_KEYS = []
  const settings = {}
  function option(key, name, values, first = Object.keys(values)[0]) {
    CHOICES[key] = Object.keys(values); NAMES[key] = [name, values]
    if (!(key in settings)) settings[key] = first
  }
  option('layout', 'Layout', { side: 'Side by side', top: 'Visual on top', full: 'Visual only' })    // applied by the claudess window itself
  option('pace', 'Pace', { fast: 'Fast', normal: 'Normal', slow: 'Slow', live: 'Live' }, 'normal')  // how long each action stays on screen
  option('labels', 'Labels', { full: 'All', short: 'Few', off: 'None' })
  option('numbers', 'Numbers line', { on: 'On', off: 'Off' })
  option('legend', 'Legend', { off: 'Off', on: 'On' })                  // a key of the kind colours, in a free corner
  option('text', 'Text size', { normal: 'Normal', large: 'Large' })     // large: labels about 1.25 times bigger
  option('failures', 'Failures', { fade: 'Fade', fixed: 'Until fixed', turn: 'Whole turn' })  // how long a failure stays red
  option('history', 'History', { session: 'Session', last3: 'Last 3 turns', turn: 'This turn' })   // how many past turns are drawn (Stage.turns)
  option('agents', 'Sub-agents', { full: 'Full', list: 'List', hidden: 'Hidden' })   // list: a compact roster instead of each design's own drawing
  option('motion', 'Motion', { full: 'Full', reduced: 'Reduced' })      // reduced: designs move less (Stage.calm)
  option('sound', 'Sound', { off: 'Off', on: 'On' })
  const background = () => '#070912'       // the drawing colour of the sky: on screen, the terminal's own background
  let saved = {}                         // the settings file as last read or written: keeps rows this page does not know
  function applySettings(o) {
    if (o && o !== settings) saved = { ...o }
    for (const k in CHOICES) if (o && CHOICES[k].includes(o[k])) settings[k] = o[k]
    document.documentElement.style.background = document.body.style.background = background()
    renderPanel()
  }
  function loadSettings() {
    if (location.protocol === 'file:') return Promise.resolve(applySettings({}))
    return fetch('/settings', { signal: AbortSignal.timeout(1500) }).then(r => r.json())  // a stalled feed must not hold the events back.then(applySettings).catch(() => applySettings({}))
  }
  function set(key, value) {
    if (!CHOICES[key] || !CHOICES[key].includes(value)) return
    settings[key] = value
    applySettings(settings)
    if (key === 'sound' && value === 'on') sound('chime')
    if (location.protocol === 'file:') return
    // only the changed row is written over the file as it is now, so other designs' rows (and other windows) are
    // kept; one write at a time, so quick clicks cannot undo each other
    writing = writing.then(() => fetch('/settings')).then(r => r.json()).catch(() => saved).then(cur => {
      saved = { ...cur, [key]: value }
      return fetch('/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(saved) })
    }).catch(() => {})
  }
  let writing = Promise.resolve()
  /** A design's own rows, shown under "This design" in the Settings panel. Call once, before Stage.run:
   *    const opt = Stage.designSettings('timeline', { span: ['Span', { auto: 'Auto', '1m': '1 min', '5m': '5 min' }] })
   *    if (opt.span === '1m') ...
   *  Keys are saved as "<design>.<key>" (here "timeline.span"); the feed must list them in ALLOWED.
   *  The first value is the default. Returns an object whose fields always read the current values. */
  function designSettings(design, rows) {
    const view = {}
    for (const k in rows) {
      const key = design + '.' + k
      option(key, rows[k][0], rows[k][1])
      if (!DESIGN_KEYS.includes(key)) DESIGN_KEYS.push(key)
      if (CHOICES[key].includes(saved[key])) settings[key] = saved[key]
      Object.defineProperty(view, k, { get: () => settings[key], enumerable: true })
    }
    renderPanel()
    return view
  }

  // ---- Sound: a soft tick per action and a chime when the turn ends; off unless turned on ----
  let audio = null
  function sound(what, kind) {
    if (settings.sound !== 'on' || isMini) return
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)()
      const note = (freq, at, len, vol) => {
        const o = audio.createOscillator(), g = audio.createGain()
        o.type = 'sine'; o.frequency.value = freq
        g.gain.setValueAtTime(0, audio.currentTime + at)
        g.gain.linearRampToValueAtTime(vol, audio.currentTime + at + 0.01)
        g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + at + len)
        o.connect(g); g.connect(audio.destination); o.start(audio.currentTime + at); o.stop(audio.currentTime + at + len + 0.02)
      }
      if (what === 'chime') { note(660, 0, 0.5, 0.05); note(990, 0.12, 0.7, 0.04) }
      else note({ read: 520, edit: 660, run: 392, find: 587, web: 587, agent: 440, other: 440 }[kind] || 520, 0, 0.12, 0.03)
    } catch (err) { /* no sound on this system: carry on silently */ }
  }

  // ---- The top bar every design shares: previous, gallery, next, settings --------------------
  let panel = null, bar = null
  function chrome(name) {
    if (isMini) return
    const at = Math.max(0, DESIGNS.findIndex(d => d[0] === name)), n = DESIGNS.length
    const o = { index: at + 1, total: n, title: DESIGNS[at][1], prev: DESIGNS[(at + n - 1) % n][0] + '.html' + location.search, next: DESIGNS[(at + 1) % n][0] + '.html' + location.search }
    document.title = o.title
    const css = document.createElement('style')
    css.textContent = `
      .st-bar{position:fixed;top:8px;left:10px;display:flex;gap:6px;z-index:5;font:12.5px ui-sans-serif,system-ui,"Ubuntu",sans-serif}
      .st-bar a,.st-bar button{padding:4px 11px;border-radius:999px;border:1px solid color-mix(in srgb,var(--term-fg) 16%,transparent);background:color-mix(in srgb,var(--term-bg) 85%,transparent);color:color-mix(in srgb,var(--term-fg) 80%,var(--term-bg));text-decoration:none;white-space:nowrap;font:inherit;cursor:pointer}
      .st-bar a:hover,.st-bar button:hover{border-color:color-mix(in srgb,var(--term-fg) 50%,transparent);color:var(--term-fg)}
      .st-panel{position:fixed;top:42px;left:10px;z-index:6;box-sizing:border-box;width:min(330px,calc(100vw - 20px));max-height:calc(100vh - 52px);overflow:auto;overscroll-behavior:contain;
        padding:12px 14px;border-radius:12px;border:1px solid color-mix(in srgb,var(--term-fg) 18%,transparent);background:color-mix(in srgb,var(--term-bg) 97%,transparent);color:var(--term-fg);font:12.5px ui-sans-serif,system-ui,"Ubuntu",sans-serif;display:none}
      .st-panel.open{display:block}
      .st-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:5px 0}
      .st-row>span{color:color-mix(in srgb,var(--term-fg) 65%,var(--term-bg))}
      .st-seg{display:flex;border:1px solid color-mix(in srgb,var(--term-fg) 18%,transparent);border-radius:8px;overflow:hidden}
      .st-seg button{padding:4px 9px;border:0;background:transparent;color:color-mix(in srgb,var(--term-fg) 80%,var(--term-bg));font:inherit;cursor:pointer}
      .st-seg button.on{background:var(--term-fg);color:var(--term-bg)}
      .st-head{margin-top:8px;padding-top:9px;border-top:1px solid color-mix(in srgb,var(--term-fg) 16%,transparent);color:var(--term-fg);font-weight:600}
      .st-note{color:color-mix(in srgb,var(--term-fg) 55%,var(--term-bg));font-size:11.5px;margin-top:6px}
      @media (max-width:299px),(max-height:329px){.st-bar,.st-panel{display:none!important}}`
    document.head.append(css)
    bar = document.createElement('div'); bar.className = 'st-bar'
    const link = (text, href, title) => { const a = document.createElement('a'); a.textContent = text; a.href = href; a.title = title; return a }
    const gear = document.createElement('button'); gear.textContent = 'Settings'; gear.title = 'Settings for every design, and for this one'
    bar.append(link('‹', o.prev, 'Previous design'), link(`${o.index}/${o.total}  ${o.title}`, 'index.html', 'All designs'), link('›', o.next, 'Next design'), gear)
    panel = document.createElement('div'); panel.className = 'st-panel'
    document.body.append(bar, panel)
    gear.onclick = e => { e.stopPropagation(); panel.classList.toggle('open') }
    panel.onclick = e => e.stopPropagation()
    addEventListener('click', () => panel.classList.remove('open'))
    addEventListener('keydown', e => { if (e.key === 'Escape') panel.classList.remove('open') })
    renderPanel()
  }
  function renderPanel() {
    if (!panel) return
    const top = panel.scrollTop
    panel.textContent = ''
    const row = key => {
      const r = document.createElement('div'); r.className = 'st-row'
      const name = document.createElement('span'); name.textContent = NAMES[key][0]
      const seg = document.createElement('div'); seg.className = 'st-seg'
      for (const v of CHOICES[key]) {
        const b = document.createElement('button'); b.textContent = NAMES[key][1][v]
        if (settings[key] === v) b.className = 'on'
        b.onclick = () => set(key, v)
        seg.append(b)
      }
      r.append(name, seg); panel.append(r)
    }
    for (const key in CHOICES) if (!DESIGN_KEYS.includes(key)) row(key)
    if (DESIGN_KEYS.length) {
      const head = document.createElement('div'); head.className = 'st-head'; head.textContent = 'This design'
      panel.append(head)
      for (const key of DESIGN_KEYS) row(key)
    }
    const note = document.createElement('div'); note.className = 'st-note'
    note.textContent = 'Ctrl+Shift+L also changes the layout, from anywhere in the window.'
    panel.append(note)
    panel.scrollTop = top
  }

  // ---- 2. Stage ----------------------------------------------------------------------
  const G = { W: 0, H: 0, DPR: 1, m: 0, mode: 'full', overflow: new Set(), caption: null }   // caption: this frame's caption and notes, from Stage.notes
  let canvas, ctx
  function mount(el) {
    canvas = el; ctx = el.getContext('2d')
    const fit = () => {
      G.DPR = Math.min(2, window.devicePixelRatio || 1)
      G.W = canvas.width = Math.max(1, Math.round(innerWidth * G.DPR))
      G.H = canvas.height = Math.max(1, Math.round(innerHeight * G.DPR))
      const w = innerWidth, h = innerHeight
      // what fits decides what is shown: nothing is ever pushed off the edge
      G.mode = w < 300 || h < 330 ? 'tiny' : w < 440 || h < 520 ? 'compact' : 'full'
      G.m = Math.round((G.mode === 'tiny' ? 6 : 12) * G.DPR)
      G.overflow.clear()
    }
    addEventListener('resize', fit); fit()
    return ctx
  }
  const px = n => n * G.DPR
  // Text size setting: large draws every label through font/box about 1.25 times bigger
  const textScale = () => settings.text === 'large' ? 1.25 : 1
  /** A gap that sits next to text, in panel pixels: grows with the Text size setting, so a label offset
   *  from a shape or from the line above it keeps its room. Equal to px(n) at normal size. */
  const tx = n => px(n * textScale())
  const font = (size, weight = 400) => `${weight} ${Math.round(size * textScale() * G.DPR)}px ui-sans-serif, system-ui, "Ubuntu", sans-serif`

  // soft lights, shared by the designs (drawn additively: set globalCompositeOperation = 'lighter')
  const sprites = new Map()
  function sprite(color) {          // a soft round light in one colour, drawn once and reused
    let sp = sprites.get(color)
    if (sp) return sp
    sp = document.createElement('canvas'); sp.width = sp.height = 64
    const g = sp.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    grad.addColorStop(0, color); grad.addColorStop(0.25, color + 'aa'); grad.addColorStop(0.6, color + '22'); grad.addColorStop(1, color + '00')
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64)
    sprites.set(color, sp)
    return sp
  }
  /** A small soft light. `color` is #rrggbb. */
  function light(x, y, radius, color, alpha) {
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha))
    ctx.drawImage(sprite(color), x - radius, y - radius, radius * 2, radius * 2)
  }
  /** A wide glow fading to nothing. `color` is #rrggbb. */
  function halo(x, y, radius, color, alpha) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(0.1, radius))
    g.addColorStop(0, color); g.addColorStop(1, color + '00')
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha)); ctx.fillStyle = g
    ctx.beginPath(); ctx.arc(x, y, Math.max(0.1, radius), 0, Math.PI * 2); ctx.fill()
  }
  function ring(x, y, r, color, alpha, width, dash) {
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha)); ctx.strokeStyle = color; ctx.lineWidth = width
    ctx.setLineDash(dash || []); ctx.beginPath(); ctx.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([])
  }

  /** Runs a design: each frame it moves the session along, clears the panel to the chosen
   *  background (the terminal's), calls draw({ now, t, dt }) and records the containment result.
   *  now: clock time in ms; t: seconds since start, for motion; dt: seconds since last frame. */
  function run(drawFrame) {
    let last = performance.now() / 1000
    const step = () => {
      tick()
      const t = performance.now() / 1000, dt = Math.min(0.1, t - last); last = t
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1
      ctx.fillStyle = background(); ctx.fillRect(0, 0, G.W, G.H)
      try { drawFrame({ now: Date.now(), t, dt }) } catch (err) { console.error(err) }
      endFrame()
      requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }

  // ---- 3. Containment ------------------------------------------------------------------
  /** Records a drawn box. With ?check, one that leaves the panel is reported. */
  function mark(what, x0, y0, x1, y1) {
    if ((settings.legend === 'on' || settings.agents === 'list') && drawn.length < 600) drawn.push({ x0, y0, x1, y1 })
    if (!isCheck) return
    if (x0 < -0.5 || y0 < -0.5 || x1 > G.W + 0.5 || y1 > G.H + 0.5) G.overflow.add(what)
  }
  /** Shortens text with … until it fits maxWidth (the font must already be set). */
  function fit(text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text
    let lo = 0, hi = text.length
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (ctx.measureText(text.slice(0, mid) + '…').width <= maxWidth) lo = mid; else hi = mid - 1 }
    return lo > 0 ? text.slice(0, lo) + '…' : ''
  }
  /** Where a label would go: centred on x, shortened and moved so it stays inside the panel. */
  function box(text, x, y, o = {}) {
    ctx.font = font(o.size || 12.5, o.weight || 400)
    const max = Math.min(o.maxWidth || G.W, G.W - 2 * G.m)
    const shown = fit(text, max)
    const w = ctx.measureText(shown).width, h = px((o.size || 12.5) * 1.25 * textScale())
    const cx = Math.max(G.m + w / 2, Math.min(G.W - G.m - w / 2, x))
    const cy = Math.max(G.m + h / 2, Math.min(G.H - G.m - h / 2, y))
    return { text: shown, x: cx, y: cy, w, h, x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 }
  }
  /** Eased values: a span (or any scale) that glides to its target over about `secs` instead of jumping.
   *  Keyed per design, eased in log space so 1 min to 5 min feels even. Call once a frame with the target. */
  const eased = {}
  const ease = (key, target, dt, secs = 0.6) => {
    const cur = eased[key]
    if (!cur || !(target > 0)) return (eased[key] = target)
    const next = Math.exp(Math.log(cur) + (Math.log(target) - Math.log(cur)) * (1 - Math.exp(-dt / (secs / 3))))
    return (eased[key] = Math.abs(Math.log(next / target)) < 0.001 ? target : next)
  }
  /** A span in seconds as text: 30 s, 5 min, 4 h */
  const spanText = s => s >= 3600 ? s / 3600 + ' h' : s >= 60 ? s / 60 + ' min' : s + ' s'

  /** A dark, rounded, half-see-through plate behind a measured label (b from box), so text stays
   *  readable over glows, lines and particles on any background. Pass { plate: true } to draw() for it. */
  function plate(b, alpha = 1) {
    if (!b.text) return
    const x = b.x0 - px(5), y = b.y0 - px(2), w = b.w + px(10), h = b.h + px(4), r = Math.min(px(7), h / 2)
    ctx.save()
    ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0; ctx.globalAlpha = alpha
    ctx.beginPath()
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r)
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath()
    ctx.fillStyle = 'rgba(6,8,16,0.74)'; ctx.fill()
    ctx.lineWidth = px(1); ctx.strokeStyle = 'rgba(255,255,255,0.09)'; ctx.stroke()
    ctx.restore()
  }
  function draw(b, color, alpha = 1, o = {}) {
    if (!b.text) return
    if (o.plate) plate(b, Math.min(1, alpha + 0.1))
    ctx.font = font(o.size || 12.5, o.weight || 400)
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.globalAlpha = alpha; ctx.fillStyle = color
    ctx.fillText(b.text, b.x, b.y)
    mark('text: ' + b.text, b.x0, b.y0, b.x1, b.y1)
  }
  const overlaps = (a, b, pad = 2) => a.x0 - pad < b.x1 && a.x1 + pad > b.x0 && a.y0 - pad < b.y1 && a.y1 + pad > b.y0

  /** The turns a design may draw, by the History setting: the whole session, the last 3 turns, or the latest only.
   *  It only limits what is drawn: counts, stats and the caption still use S.turns. */
  const turns = () => settings.history === 'turn' ? S.turns.slice(-1) : settings.history === 'last3' ? S.turns.slice(-3) : S.turns
  const keep = list => { const w = turns(); return list.filter(t => w.includes(t)) }     // a list of turns, cut to the History range
  /** The helpers a design draws itself: all of them, or none when Sub-agents is List (the roster shows them) or Hidden. */
  const helpers = () => settings.agents === 'full' ? [...S.agents.values()] : []
  /** Motion setting: a count, strength or speed made smaller when the viewer asked for less movement (k is the share kept). */
  const calmer = (n, k = 0.4) => settings.motion === 'reduced' ? n * k : n

  /** The Sub-agents = List setting: one compact strip of the helpers working now (name, steps, failures, current step),
   *  on plates, in the corner or edge with the least in the way: never over the top bar, the caption with its notes or
   *  (when drawn) the legend. Drawn by endFrame, so every design shows the same strip. */
  let rosterBox = null
  function roster() {
    rosterBox = null
    if (isMini) return                      // not in the gallery thumbnails
    const gs = [...S.agents.values()].filter(g => !g.end)
    if (!gs.length) return
    const o = { size: G.mode === 'full' ? 11.5 : 10.5, weight: 600 }
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0
    const hard = []
    const r = bar && bar.getBoundingClientRect()
    if (r && r.width) hard.push({ x0: r.left * G.DPR, y0: r.top * G.DPR, x1: r.right * G.DPR, y1: r.bottom * G.DPR })
    if (G.caption) hard.push({ ...G.caption, y1: G.H })
    const under = r && r.width ? r.bottom * G.DPR + px(6) : G.m
    const rowH = px(o.size * 1.25 * textScale() + 6)
    const most = G.mode === 'tiny' ? 1 : G.mode === 'compact' ? 2 : 4
    const width = t => (ctx.font = font(o.size, o.weight), ctx.measureText(t).width)
    let best = null
    for (const nrows of [...new Set([Math.min(most, gs.length), Math.min(2, most, gs.length), 1])]) for (const wide of [0.62, 0.9]) {
      const maxW = Math.min(G.W - 2 * G.m, Math.max(px(150), G.W * wide)) - px(10)
      const shown = gs.slice(0, nrows), more = gs.length - shown.length
      const rows = shown.map((g, i) => {
        const tail = i === nrows - 1 && more > 0 ? ` · +${more} more` : ''
        let text = agentTag(g, { ...o, maxWidth: maxW * 0.7 })
        const room = maxW - width(text) - width(tail) - width(' · ')
        const now = room > px(60) ? fit(agentNow(g).toLowerCase(), room) : ''
        return { g, text: text + (now ? ' · ' + now : '') + tail }
      })
      const w = Math.max(...rows.map(k => width(k.text))) + px(10), h = rows.length * rowH
      for (const [fx, fy] of [[1, 0], [0, under], [1, 1], [0, 1], [0.5, 0]]) {
        const x0 = fx === 0.5 ? (G.W - w) / 2 : fx ? G.W - G.m - w : G.m, y0 = fy === 1 ? G.H - G.m - h : fy || G.m
        const b = { x0, y0, x1: x0 + w, y1: y0 + h, rows, align: fx === 1 ? 'r' : fx === 0.5 ? 'c' : 'l' }
        const score = hard.reduce((n, k) => n + (overlaps(k, b, px(6)) ? 1e12 : 0), 0) + drawn.reduce((n, k) => n + area(k, b), 0) + (nrows < Math.min(most, gs.length) ? 1e6 : 0)
        if (!best || score < best.score) best = { ...b, score }
      }
    }
    const b = best
    rosterBox = { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }
    b.rows.forEach((k, i) => {
      const y = b.y0 + rowH * (i + 0.5), w = width(k.text)
      const cx = b.align === 'r' ? b.x1 - w / 2 - px(5) : b.align === 'c' ? (b.x0 + b.x1) / 2 : b.x0 + w / 2 + px(5)
      draw(box(k.text, cx, y, { ...o, maxWidth: b.x1 - b.x0 }), k.g.cur ? KINDS[k.g.cur.kind].color : KINDS.agent.color, 0.95, { ...o, plate: true })
    })
    ctx.restore()
  }

  /** The Legend setting: a small key of the kind colours on a plate, drawn over the design by endFrame.
   *  It tries each corner (and just under the top bar) as a column, a block of two rows or one row, never over the top bar or the
   *  caption with its notes, and takes the spot that covers the least of the labels drawn this frame. */
  const LEGEND = [['read', 'read'], ['edit', 'edit'], ['run', 'run'], ['find', 'find · web'], ['agent', 'agent'], [null, 'failed']]
  const drawn = []                       // this frame's marked boxes, for the legend to keep clear of
  const area = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0))
  function legend() {
    if (isMini) return                      // not in the gallery thumbnails
    const o = { size: G.mode === 'full' ? 11 : 10, weight: 500 }
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0
    ctx.font = font(o.size, o.weight)
    const dot = px(3.5), gap = px(6), pad = px(7), colGap = px(12), lh = px(o.size * 1.25 * textScale() + 2)
    const cell = Math.max(...LEGEND.map(r => ctx.measureText(r[1]).width)) + dot * 2 + gap
    const hard = []
    const r = bar && bar.getBoundingClientRect()
    if (r && r.width) hard.push({ x0: r.left * G.DPR, y0: r.top * G.DPR, x1: r.right * G.DPR, y1: r.bottom * G.DPR })
    if (G.caption) hard.push({ ...G.caption, y1: G.H })
    if (rosterBox) hard.push(rosterBox)
    let best = null
    for (const cols of [1, 3, 6]) {
      const rows = LEGEND.length / cols, w = cols * cell + (cols - 1) * colGap + pad * 2, h = rows * lh + pad * 2 - px(2)
      if (w > G.W - 2 * G.m || h > G.H - 2 * G.m) continue
      const under = r && r.width ? r.bottom * G.DPR + px(6) : G.m          // just under the top bar
      for (const [fx, fy] of [[1, 1], [1, 0], [0, 1], [0, 0], [0, under]]) {
        const x0 = fx ? G.W - G.m - w : G.m, y0 = fy === 1 ? G.H - G.m - h : fy || G.m, b = { x0, y0, x1: x0 + w, y1: y0 + h, cols }
        const score = hard.reduce((n, k) => n + (overlaps(k, b, px(6)) ? 1e12 : 0), 0) + drawn.reduce((n, k) => n + area(k, b), 0)
        if (!best || score < best.score) best = { ...b, score }
      }
    }
    if (!best || best.score >= 1e12) return ctx.restore()      // no spot clear of the top bar and the caption: no legend
    const b = best, rr = px(7)
    ctx.globalAlpha = 1; ctx.beginPath()
    ctx.moveTo(b.x0 + rr, b.y0); ctx.arcTo(b.x1, b.y0, b.x1, b.y1, rr); ctx.arcTo(b.x1, b.y1, b.x0, b.y1, rr)
    ctx.arcTo(b.x0, b.y1, b.x0, b.y0, rr); ctx.arcTo(b.x0, b.y0, b.x1, b.y0, rr); ctx.closePath()
    ctx.fillStyle = 'rgba(6,8,16,0.82)'; ctx.fill()
    ctx.lineWidth = px(1); ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.stroke()
    mark('legend', b.x0, b.y0, b.x1, b.y1)
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'
    LEGEND.forEach(([k, text], i) => {
      const x = b.x0 + pad + (i % b.cols) * (cell + colGap), y = b.y0 + pad + lh * (Math.floor(i / b.cols) + 0.5) - px(1)
      ctx.fillStyle = k ? KINDS[k].color : RED; ctx.beginPath(); ctx.arc(x + dot, y, dot, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#c9d2ee'; ctx.fillText(text, x + dot * 2 + gap, y)
    })
    ctx.restore()
  }

  /** Call at the end of every frame (Stage.run does): draws the shared overlays, then records the check. */
  function endFrame() {
    if (ctx && settings.agents === 'list') roster(); else rosterBox = null
    if (settings.legend === 'on' && ctx) legend()
    G.caption = null; drawn.length = 0
    if (!isCheck) return
    document.documentElement.dataset.overflow = String(G.overflow.size)
    document.documentElement.dataset.overflowList = [...G.overflow].slice(0, 8).join(' | ')
    document.documentElement.dataset.mode = G.mode
  }

  return { DESIGNS, term, run, turns, keep, helpers, calmer, sprite, light, halo, ring, settings, set, designSettings, background,
    /** Motion setting: true when the viewer asked for less movement. Read it each frame. */
    get calm() { return settings.motion === 'reduced' }, chrome, sound, KINDS, S, G, isDemo, isCheck, isMini, hash, clip, connect, tick, working, notes, notesRoom, failText, agentLine, agentNow, agentTag, agentPlate, contextShare, summary, clock, ease, spanText, mount, px, tx, font, mark, fit, box, draw, plate, overlaps, endFrame, on: fn => listeners.push(fn) }
})()
