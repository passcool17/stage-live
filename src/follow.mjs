// Follows somebody who plays along: which of the written notes were played, how
// early or late, and what sounded instead. Knowing what should come makes this
// far easier than writing down unknown music: every note only has to be told
// from its neighbours. Sound goes in block by block, verdicts come out within
// about a tenth of a second. No browser code, so tests/follow.test.mjs runs it.
import { Listener } from "./pitch.mjs";
import { concertPitch } from "./concert.mjs";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const middle = (a) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? NaN;
const freq = (m) => concertPitch() * 2 ** ((m - 69) / 12);
const real = (v) => v === v; // not NaN

/* Half the sample rate, block after block without a seam */
const TAPS = 15,
  half = Float32Array.from({ length: TAPS }, (_, i) => {
    const k = i - (TAPS - 1) / 2,
      s = k ? Math.sin((Math.PI * k) / 2) / (Math.PI * k) : 0.5;
    return s * (0.54 + 0.46 * Math.cos((2 * Math.PI * k) / (TAPS - 1)));
  });
class Halver {
  constructor() {
    this.rest = new Float32Array(TAPS - 1);
  }
  push(block) {
    const all = new Float32Array(this.rest.length + block.length);
    all.set(this.rest);
    all.set(block, this.rest.length);
    const n = Math.max(0, Math.floor((all.length - TAPS) / 2) + 1),
      out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let k = 0; k < TAPS; k++) sum += half[k] * all[2 * i + k];
      out[i] = sum;
    }
    this.rest = all.slice(2 * n);
    return out;
  }
}

/* How strong every frequency is */
const tables = {};
const tableFor = (N) =>
  (tables[N] ??= {
    c: Float64Array.from({ length: N / 2 }, (_, i) =>
      Math.cos((2 * Math.PI * i) / N),
    ),
    s: Float64Array.from(
      { length: N / 2 },
      (_, i) => -Math.sin((2 * Math.PI * i) / N),
    ),
    order: Uint16Array.from({ length: N }, (_, i) => {
      let r = 0;
      for (let b = 1, k = N >> 1; b < N; b <<= 1, k >>= 1) if (i & b) r |= k;
      return r;
    }),
    re: new Float64Array(N),
    im: new Float64Array(N),
  });
// `n` samples of `y` from `from` on, in N / 2 steps up to half the rate
function strengths(y, from, n, N) {
  const { c, s, order, re, im } = tableFor(N);
  re.fill(0);
  im.fill(0);
  for (let i = 0; i < n; i++)
    re[order[i]] =
      (y[from + i] || 0) *
      (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / n));
  for (let size = 2; size <= N; size *= 2) {
    const h = size / 2,
      step = N / size;
    for (let a = 0; a < N; a += size)
      for (let j = 0; j < h; j++) {
        const p = a + j,
          q = p + h,
          u = re[q] * c[j * step] - im[q] * s[j * step],
          v = re[q] * s[j * step] + im[q] * c[j * step];
        re[q] = re[p] - u;
        im[q] = im[p] - v;
        re[p] += u;
        im[p] += v;
      }
  }
  return Float64Array.from(
    { length: N / 2 },
    (_, i) => (Math.hypot(re[i], im[i]) * 4) / n,
  );
}

/* What sounds after a stroke, and what of it is new */
const N = 2048;
// Tones as { hz, loud 0..1, fresh 0..1 }. `fresh`: how much it has grown.
function tonesOf(after, before, rate, n) {
  let top = 1e-9;
  for (const v of after) top = Math.max(top, v);
  const list = [],
    blur = (0.3 * rate) / n;
  // In noise there are tones everywhere, and none stands out.
  const usual = middle(
    after.slice(Math.ceil((90 * N) / rate), Math.floor((2600 * N) / rate)),
  );
  if (top < usual * 9) return { list, blur };
  for (let i = 3; i < N / 2 - 1; i++) {
    const v = after[i];
    if (v < top * 0.006 || v <= after[i - 1] || v < after[i + 1]) continue;
    const [a, b, c] = [after[i - 1], v, after[i + 1]].map((o) =>
      Math.log(o + 1e-12),
    );
    let was = 1e-12;
    for (let k = i - 2; k <= i + 2; k++) was = Math.max(was, before[k] || 0);
    list.push({
      hz: ((i + (a - c) / (2 * (a - 2 * b + c) || 1)) * rate) / N,
      loud: Math.max(0, 1 + (20 * Math.log10(v / top)) / 38),
      fresh: clamp((20 * Math.log10(v / was) - 1) / 6, 0, 1),
    });
  }
  return { list, blur };
}
// Only tones that can be told from the neighbouring fret say anything.
const width = (f, blur) => Math.max(f * 0.02, blur),
  tells = (f, blur) => clamp((f * 0.0595) / width(f, blur) - 1, 0, 1);
// What the sound has around a frequency. Where it has no high tones itself, none
// are asked for.
function reach(list, f) {
  let v = 0;
  for (const t of list)
    if (t.hz > f * 0.75 && t.hz < f * 1.34) v = Math.max(v, t.loud);
  return Math.min(1, 0.12 + v * 1.5);
}
// The overtones of a string are a little higher than whole multiples.
const overtone = (m, k) => freq(m) * k * Math.sqrt(1 + 0.00012 * k * k);
// How well do these notes explain what sounds? `each` says for every note how
// much of it is there, `mean` for all of them, `fresh` how much of them is new.
// `score` also counts what else is new: the right notes leave little over.
function explain({ list, blur }, midis, bent = 0) {
  const lines = [],
    each = [];
  let fresh = 0;
  const near = (t, [from, to]) =>
    t.hz > from - width(from, blur) && t.hz < to + width(to, blur);
  midis.forEach((m, i) => {
    let got = 0,
      grown = 0,
      all = 0;
    for (let k = 1; k <= 12; k++) {
      const f = overtone(m, k);
      if (f > 4500) break;
      // A string that is being bent may be anywhere on its way.
      const line = [f, f * 2 ** (((bent && bent[i]) || 0) / 12)];
      lines.push(line);
      if (k > 8) continue;
      const w = (tells(f, blur) * reach(list, f)) / Math.sqrt(k);
      if (w < 0.03) continue;
      let v = 0,
        u = 0;
      for (const t of list)
        if (near(t, line)) {
          v = Math.max(v, t.loud);
          u = Math.max(u, t.loud * t.fresh);
        }
      all += w;
      got += w * Math.min(1, v * 2.5);
      grown += w * Math.min(1, u * 2.5);
    }
    each.push(all ? got / all : 0);
    fresh += all ? grown / all / midis.length : 0;
  });
  let ok = 0,
    sum = 0;
  for (const t of list) {
    const v = t.loud * t.fresh * tells(t.hz, blur);
    if (!v) continue;
    sum += v;
    if (lines.some((l) => near(t, l))) ok += v;
  }
  return {
    ...{ each, fresh, score: sum ? (fresh * ok) / sum : 0 },
    mean: each.reduce((a, b) => a + b, 0) / (each.length || 1),
  };
}

// How much of one string of a chord is there, or would be `by` frets away? Only
// the overtones tell that no other string has. NaN when there are hardly any.
function alone({ list, blur }, midis, i, by = 0) {
  const mine = midis[i] + by,
    others = midis.flatMap((m, j) =>
      j === i || m === mine
        ? []
        : Array.from({ length: 16 }, (_, k) => overtone(m, k + 1)),
    );
  let got = 0,
    all = 0;
  for (let k = 1; k <= 8; k++) {
    const f = overtone(mine, k),
      wide = width(f, blur);
    if (f > 3500) break;
    if (others.some((o) => Math.abs(o - f) < wide * 1.7)) continue;
    const w = (tells(f, blur) * reach(list, f)) / Math.sqrt(k);
    if (w < 0.03) continue;
    let v = 0;
    for (const t of list)
      if (Math.abs(t.hz - f) < wide) v = Math.max(v, t.loud);
    all += w;
    got += w * Math.min(1, v * 2.5);
  }
  return all > 0.6 ? got / all : NaN;
}

/* Listening: pitch, loudness and the moment of every stroke */
const FRAME = 0.008, // seconds between two readings of the pitch
  STEP = 0.004, // and between two looks for a stroke
  LOOK = 512, // samples at half the rate in one look
  BANDS = Array.from({ length: 17 }, (_, i) => 100 * 68 ** (i / 16)),
  WEAK = 0.45, // a stroke somebody may have made
  FIRM = 1.1; // and one that nobody can miss
export class Ear {
  constructor(rate, { low = 75, high = 1450 } = {}) {
    // Half of 96 kHz holds all that a guitar has to say.
    this.given = rate;
    this.first = [];
    for (; rate > 50000; rate /= 2) this.first.push(new Halver());
    this.rate = rate;
    this.fine = rate / 2;
    this.slow = rate / 4;
    this.span = clamp(2.7 / low, 0.034, 0.085);
    this.listener = new Listener(rate, { low, high, span: this.span });
    this.halvers = [new Halver(), new Halver()];
    this.x = new Float32Array(1 << 15); // at half the rate, newest last
    this.y = new Float32Array(1 << 14); // at a quarter
    this.count = 0; // samples of x so far
    this.end = null; // when the newest was heard
    this.framed = this.stepped = 0;
    this.frames = []; // { t, midi, clear, level }
    this.strokes = []; // { t, up }
    this.rows = []; // loudness in every band, look by look
    this.rises = Array(15).fill(0);
    this.quiet = null; // and what is always there
    this.still = null; // the same for all bands together
    this.sums = [];
    this.peak = -60;
    this.floor = -90;
    this.loud = -60;
  }
  // The moment of sample `i` of everything heard so far
  #time(i) {
    return this.end - (this.count - i) / this.fine;
  }
  get gate() {
    return Math.max(-70, Math.min(this.floor + 10, this.loud - 26));
  }
  feed(time, block) {
    const long = block.length / this.given;
    // A gap, when the page was too busy: go on as if it had been silent.
    if (this.end != null && time - this.end > 0.02) {
      const gap = Math.min(time - this.end, 1);
      this.#take(new Float32Array(Math.round((gap * this.rate) / 4) * 4));
    }
    for (const halver of this.first) block = halver.push(block);
    this.#take(block);
    this.end = time + long;
    this.#look();
    this.#read();
  }
  #take(block) {
    const x = this.halvers[0].push(block),
      y = this.halvers[1].push(x);
    for (const [ring, more] of [
      [this.x, x],
      [this.y, y],
    ]) {
      ring.copyWithin(0, more.length);
      ring.set(more, ring.length - more.length);
    }
    this.count += x.length;
  }
  // A stroke is a rise in many bands at once. That shows even while the other
  // strings ring on.
  #look() {
    const { x, rows, rises, strokes } = this,
      step = Math.round(this.fine * STEP),
      bin = this.fine / LOOK;
    for (; this.stepped + LOOK <= this.count; this.stepped += step) {
      const from = x.length - (this.count - this.stepped);
      if (from < 0) continue;
      const size = strengths(x, from, LOOK, LOOK),
        row = BANDS.slice(1).map((to, b) => {
          const a = Math.round(BANDS[b] / bin),
            z = Math.max(a + 1, Math.round(to / bin));
          let sum = 1e-14;
          for (let i = a; i < z && i < size.length; i++) sum += size[i] ** 2;
          return 10 * Math.log10(sum);
        });
      this.quiet ??= [...row];
      let all = 0;
      for (const v of row) all += 10 ** (v / 10);
      all = 10 * Math.log10(all);
      this.still ??= all;
      this.still += (all - this.still) * (all < this.still ? 0.2 : 0.0001);
      this.sums.push(all);
      if (this.sums.length > 4) this.sums.shift();
      const top = Math.max(...row);
      this.peak += (top - this.peak) * (top > this.peak ? 0.3 : 0.001);
      row.forEach((v, b) => {
        const q = this.quiet[b];
        this.quiet[b] += (v - q) * (v < q ? 0.2 : 0.0001);
        row[b] = Math.max(v, q + 8, this.peak - 62);
      });
      let up = 0;
      row.forEach((v, b) => {
        let was = -200;
        for (const old of rows.slice(0, -1)) was = Math.max(was, old[b]);
        if (rows.length > 3) up += clamp(v - was, 0, 14) / row.length;
      });
      rows.push(row);
      if (rows.length > 12) rows.shift();
      rises.push(up);
      if (rises.length > 16) rises.shift();
      // Two looks later it is clear which one was the top.
      const v = rises[13],
        near = rises.slice(-5);
      if (v < WEAK || near.some((o, i) => (i < 2 ? o >= v : o > v))) continue;
      // The room rustles, too, and a noise gate lets it in all at once.
      const least = Math.max(-66, Math.min(this.still + 9, this.peak - 25));
      if (Math.max(...this.sums) < least) continue;
      // The first string of a strum comes before the loudest.
      let first = 13;
      while (
        first > 1 &&
        Math.max(rises[first - 1], rises[first - 2]) > v * 0.12
      )
        first--;
      const t = this.#time(this.stepped - 2 * step + LOOK / 2) - 0.0055,
        began = t - (13 - first) * STEP,
        last = strokes.at(-1);
      if (!last || t - last.t > 0.03) strokes.push({ t, up: v, began });
      else if (v > last.up * 1.3 && !last.used)
        Object.assign(last, { t, up: v });
    }
    while (strokes.length > 60) strokes.shift();
  }
  #read() {
    const hop = Math.round(this.fine * FRAME),
      wide = Math.ceil((this.span * this.fine) / 2) + 8,
      { x, y } = this;
    // A reading needs sound on both sides of its middle.
    while (this.framed + hop + wide <= this.count) {
      this.framed += hop;
      const from = x.length - (this.count - this.framed);
      if (from < wide) continue;
      let sum = 1e-12;
      for (let i = from - hop; i < from + hop; i++) sum += x[i] ** 2;
      const level = 10 * Math.log10(sum / (2 * hop)),
        t = this.#time(this.framed);
      this.floor += (level - this.floor) * (level < this.floor ? 0.3 : 0.0009);
      this.loud += (level - this.loud) * (level > this.loud ? 0.3 : 0.002);
      let midi = NaN,
        clear = 0;
      if (level > this.gate) {
        // Whole quarter-rate samples keep the two rings in step.
        const at = from & ~1;
        [midi, clear] = this.listener.hear(x, y, at * 2);
        if (clear < 0.74) midi = NaN;
      }
      this.frames.push({ t, midi, clear, level });
    }
    if (this.frames.length > 700) this.frames.splice(0, 200);
  }
  // Does anything sound after a stroke? The end of a note looks like one, too,
  // and in the hiss that it leaves behind there is every pitch.
  sounds(t, long) {
    const { gate, frames } = this;
    return frames.some(
      (f) => f.t > t + 0.035 && f.t < t + long && f.level > gate,
    );
  }
  // What sounds for `long` seconds after a stroke at `t`, against just before
  // it, but not further back than `since`, when the last stroke was
  after(t, long, since) {
    const { y, slow } = this,
      part = (from, to) => {
        const n = clamp(Math.round((to - from) * slow), 1, N),
          a = Math.round(y.length - (this.end - from) * slow);
        return [strengths(y, clamp(a, 0, y.length - n), n, N), n];
      },
      [now, n] = part(t + 0.012, t + 0.012 + long),
      from = Math.max(since + 0.012, t - 0.004 - long);
    // Too little in between: nothing can be told about what is new.
    const before = t - 0.004 - from > 0.03 ? part(from, t - 0.004)[0] : now;
    return tonesOf(now, before, slow, n);
  }
}

/* What is written */

// The notes of a part between two moments, in milliseconds, as groups for the
// follower. `ratio` says how far above its fret a harmonic sounds.
export function written(events, tune, [from, to], ratio = () => 1) {
  const groups = [];
  for (const e of events) {
    if (e[0] < from) continue;
    if (e[0] >= to) break;
    const f = e[5] || {},
      curve = f.b || f.w,
      steps = curve?.filter((_, i) => i % 2).map((v) => v / 2),
      note = {
        ...{ e, string: e[2], midi: tune[e[2]] + Math.max(0, e[3]) },
        dead: e[3] < 0,
        ...{ leg: !!f.j, vib: !!f.v, any: /[PAS]H/.test(f.h || "") },
        into: f.s < 0,
      };
    if (f.h === "NH") note.midi += 12 * Math.log2(ratio(e));
    if (steps?.some((v) => Math.abs(v) > 0.2))
      note.bend = [
        steps[0],
        steps.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a)),
      ];
    const last = groups.at(-1);
    if (last?.t === e[0]) {
      last.notes.push(note);
      last.d = Math.max(last.d, e[1]);
    } else groups.push({ t: e[0], d: e[1], notes: [note] });
  }
  return groups;
}

/* What was played, matched with what is written */

// A group is everything that starts together: { at, long, notes }, in seconds
// of the input. A note is { midi, leg, dead, any, vib, into, bend: [start,
// top] }. `leg`: comes without a stroke. `any`: a squeal, whose pitch nobody
// can plan. `into`: slides up or down to its fret.
const LOOKS = [0.085, 0.125, 0.17], // seconds of sound to tell chords by
  OVERTONES = [2, 3, 4, 5, 6, 8].map((k) => 12 * Math.log2(k)),
  WAIT = { wait: true };
export class Follower {
  constructor(rate, { low = 75 } = {}) {
    this.ear = new Ear(rate, { low });
    this.plan([]);
  }
  // Start over with other notes. `free` waits for each as long as it takes.
  plan(groups, { free = false } = {}) {
    this.free = free;
    this.groups = [];
    this.given = 0; // how many groups have come in
    this.first = 0; // the first group that is still open
    this.marks = []; // every moment at which something may have begun
    this.since = this.ear.end ?? -1; // nothing older counts
    this.read = this.since; // readings looked at so far
    this.tone = NaN; // the pitch that sounds
    this.shift = 0; // how late this player tends to be
    this.bends = []; // still on their way up
    this.last = null; // the last that was right: { m, g }
    this.settled = null; // the last stroke that something came of
    this.pace = null; // how much slower than written, while waiting
    this.trail = null; // right notes after one that was not heard
    this.add(groups);
  }
  // More to come after that, such as the next round of a loop
  add(groups) {
    // A rake or a grace note is over too soon to be heard alone: such notes are
    // told together, with what is left of them once they have all been played.
    const sets = [],
      old = this.groups;
    groups.forEach((g, i) => {
      const set = sets.at(-1);
      if (set && g.at - groups[i - 1].at < 0.05) {
        const again = new Set(g.notes.map((n) => n.string));
        set.notes = [
          ...set.notes.filter((n) => !again.has(n.string)),
          ...g.notes,
        ];
        set.wide = g.at - set.at;
        set.long = set.wide + g.long;
        set.all.push(this.given + i);
      } else sets.push({ ...g, all: [this.given + i], wide: 0 });
    });
    this.given += groups.length;
    for (const g of sets) {
      const live = g.notes.filter((n) => !n.dead),
        was = old.at(-1),
        before = was ? g.at - was.at : 9;
      if (was)
        Object.assign(was, {
          after: before,
          late: Math.min(0.24, before * 0.62),
        });
      old.push({
        ...{ ...g, i: old.length, live, chord: live.length > 1 },
        ...{ early: Math.min(0.16, before * 0.62), late: 0.24, after: 9 },
        ...{ leg: g.notes.every((n) => n.leg), done: false, maybe: null },
        ...{ waits: null, tries: 0 },
      });
    }
  }
  // Takes the next block and gives back what it settles, as
  // { i, hit: true, late, at, off, strings } for a note that was played,
  // { i, hit: false, heard, by } for one that was not, with what came instead,
  // { i, wrong: true, at, heard, by, bend, strings } while waiting, and
  // { i, bend } once a bend is over: how far from its goal it ended, in
  // semitones. `heard` is a pitch, `by` says how many frets a chord is off.
  // `strings` are those of a chord that sound something else, as { string,
  // heard }, or nothing at all, when `heard` is null.
  feed(time, block) {
    const { ear, marks } = this;
    ear.feed(time, block);
    this.out = [];
    // While waiting, a slow bend may be on its way for a while.
    const since = Math.max(this.since, ear.end - (this.free ? 4 : 1.5));
    for (const s of ear.strokes)
      if (s.t > since && !marks.includes(s)) marks.push(s);
    this.#glides();
    marks.sort((a, b) => a.t - b.t);
    for (const m of marks)
      if (!m.used && !this.#moving(m))
        this.free ? this.#await(m) : this.#judge(m);
    this.#bent();
    if (!this.free) this.#expire();
    // Nobody went on from there, so it was a mistake after all.
    else if (this.trail && ear.end > this.trail.until) {
      const [{ m }] = this.trail.hits;
      this.trail = null;
      this.#tell(m);
    }
    while (marks.length && marks[0].t <= since) marks.shift();
    return this.out;
  }
  // Wait for group `i` next. What has sounded so far no longer counts.
  go(i, { keep = false } = {}) {
    const at = this.groups.findIndex((g) => g.all.includes(i));
    this.first = at < 0 ? this.groups.length : at;
    this.groups.forEach((g, k) => {
      g.done = k < this.first;
      g.maybe = g.other = g.waits = null;
      g.tries = 0;
    });
    this.last = this.trail = this.settled = null;
    if (!keep) for (const m of this.marks) m.used = true;
  }
  // The group that is due, or null at the end
  get due() {
    return this.groups[this.first]?.all[0] ?? null;
  }
  // A new pitch without a stroke: hammer-ons, pull-offs and slides. Or one that
  // stands out again once the strings around it have been stopped.
  #glides() {
    const { frames } = this.ear;
    for (let i = 3; i < frames.length; i++) {
      const f = frames[i];
      if (f.t <= this.read) continue;
      this.read = f.t;
      if (
        !real(f.midi) &&
        !real(frames[i - 1].midi) &&
        !real(frames[i - 2].midi)
      )
        this.tone = NaN;
      const now = frames.slice(i - 3, i + 1),
        heights = now.map((o) => o.midi);
      // On its way it is no note yet.
      if (!(Math.max(...heights) - Math.min(...heights) < 0.25)) continue;
      const t = now[0].t;
      if (
        !(Math.abs(f.midi - this.tone) < 0.62) &&
        t > this.since &&
        !this.marks.some((m) => Math.abs(m.t - t) < 0.045)
      )
        this.marks.push({ t, began: t, up: 0, glide: true });
      this.tone = f.midi;
    }
  }
  // A fast bend looks like a faint stroke, because its overtones come up in other
  // bands. But the pitch goes right through it.
  #moving(m) {
    if (m.glide || m.up > 3) return false;
    // While waiting there is time to look at what follows.
    if (this.free && this.ear.end - m.t < 0.08) return true;
    const near = this.ear.frames.filter((f) => Math.abs(f.t - m.t) < 0.045);
    return (
      near.length > 8 &&
      Math.abs(near.at(-1).midi - near[0].midi) > 0.25 &&
      near.every((f, i) => !i || Math.abs(f.midi - near[i - 1].midi) < 0.45)
    );
  }
  // Until when it can be heard on its own
  #until(m) {
    for (const o of this.marks)
      if (
        o.t > m.t + 0.02 &&
        (o.glide ? m.glide : o.up > Math.min(FIRM, m.up * 0.7)) &&
        !this.#moving(o)
      )
        return o.t;
    return Infinity;
  }
  // When the last thing began that surely sounded before it
  #before(m) {
    let t = -1;
    for (const o of this.marks)
      if (o.t < m.t - 0.001 && (o.hit || o.up > FIRM)) t = Math.max(t, o.t);
    return t;
  }
  // Readings that hold nothing of the notes before and after
  #readings(m, until = this.#until(m)) {
    const side = m.glide ? 0 : this.ear.span / 2 - 0.005;
    return this.ear.frames.filter(
      (f) => real(f.midi) && f.t >= m.t + side && f.t < until - side + 0.003,
    );
  }
  // Which written note is it? The nearest in time that it fits.
  #judge(m) {
    const { groups } = this,
      open = [],
      off = (g) => Math.abs(m.t - g.at - this.shift);
    for (let i = this.first; i < groups.length; i++) {
      const g = groups[i],
        late = m.t - g.at - this.shift;
      if (late < -g.early) break;
      if (!g.done && late < g.late) open.push(g);
    }
    for (const g of open.sort((a, b) => off(a) - off(b))) {
      // What a clear stroke has settled no later wobble can change.
      if (g.other && m.up < FIRM && m.t > g.other.t && !g.leg) continue;
      const got = this.#fits(m, g);
      if (got === false && m.up > FIRM) g.other = m;
      if (!got) continue;
      if (got.wait) {
        g.waits = m;
        return;
      }
      if (got.sure) return this.#hit(m, g, got);
      // A stroke that can hardly be heard counts if nothing better comes.
      if (off(g) < 0.06 && !(g.maybe?.m.up > m.up)) g.maybe = { m, got };
    }
  }
  // Waiting: only the group that is due counts, whenever it comes.
  #await(m) {
    const { groups, ear, last, settled } = this,
      g = groups[this.first],
      next = groups[this.first + 1];
    // The last strings of a strum are not the next strum.
    if (
      !g ||
      (settled && !g.leg && m.t < settled.t + 0.12 && m.up < settled.up * 0.4)
    )
      return;
    const got = this.#fits(m, g);
    if (got?.wait) return;
    if (got?.sure) {
      // The right chord but for a finger. The third time it may pass: ears are
      // wrong sometimes, too.
      if (got.strings?.some((s) => s.heard != null) && g.tries < 2) {
        g.tries++;
        this.#settle(m, g);
        return this.#say(g, { wrong: true, at: m.t, strings: got.strings });
      }
      // The same again? If a soft stroke came in time before it, this is the
      // next one already.
      if (g.maybe && next && last && g.at - last.g.at < 0.6) {
        const off = (o) =>
          Math.abs(m.t - last.m.t - (o.at - last.g.at) * (this.pace ?? 1));
        if (off(next) < off(g) && this.#fits(m, next)?.sure) {
          this.#hit(g.maybe.m, g, g.maybe.got);
          return this.#hit(m, next, got);
        }
      }
      return this.#hit(m, g, got);
    }
    if (got && !(g.maybe?.m.up > m.up)) g.maybe = { m, got };
    // At first it could have been the right one.
    if (!got && g.maybe?.m === m) g.maybe = null;
    if (m.told || m.up < FIRM) return;
    if (this.#ahead(m)) return;
    if (ear.end - m.t < 0.15 && this.#until(m) > ear.end) return;
    this.#tell(m);
  }
  // Not what is due
  #tell(m) {
    const g = this.groups[this.first],
      heard = this.#instead(m, g);
    m.told = true;
    // Nothing came of it: a knock, or the end of a note.
    if (!Object.keys(heard).length) return;
    this.trail = null;
    this.#say(g, { wrong: true, at: m.t, ...heard });
  }
  // Whoever plays on in rhythm is not held up by one note that was too soft to
  // hear: two different right notes in a row after it, and it goes on from there.
  #ahead(m) {
    const { groups, first, trail } = this,
      { maybe: soft } = groups[first],
      sounds = (g) => g.live.map((n) => n.midi).join();
    for (const k of trail ? [trail.k + 1] : [first + 1, first + 2]) {
      const g = groups[k],
        got = g && this.#fits(m, g);
      if (got?.wait) return true;
      if (!got?.sure) continue;
      const hits = [...(trail?.hits || []), { m, got, g }],
        [from, to] = hits.slice(-2).map((h) => [h.m.t, h.g.at]);
      if (trail) {
        const pace = (to[0] - from[0]) / (to[1] - from[1]) / (this.pace ?? 1);
        if (pace < 0.6 || pace > 1.7) break;
      }
      // Trying the same note again and again is no playing on.
      if (
        hits.length < 4 &&
        !(soft && k === first + 1) &&
        hits.every((h) => sounds(h.g) === sounds(hits[0].g))
      ) {
        const gap = (groups[k + 1]?.at ?? g.at + 0.5) - g.at;
        this.trail = {
          ...{ k, hits },
          until: m.t + clamp(gap * (this.pace ?? 1) * 1.7, 0.25, 1.2) + 0.1,
        };
        return (m.told = true);
      }
      for (let i = first; i < hits[0].g.i; i++) {
        const { maybe } = groups[i];
        if (maybe && !maybe.m.used) this.#hit(maybe.m, groups[i], maybe.got);
        else {
          groups[i].done = true;
          this.#say(groups[i], { hit: false });
        }
      }
      for (const h of hits) this.#hit(h.m, h.g, h.got);
      return true;
    }
    return false;
  }
  #say(g, verdict) {
    for (const i of g.all) this.out.push({ i, ...verdict });
  }
  // Something came of this stroke, and nothing else will.
  #settle(m, g) {
    m.used = true;
    this.settled = m;
    // The strings of a strum come one after the other.
    if (g.chord)
      for (const o of this.marks)
        if (o.t > m.t && o.t < m.t + (this.free ? 0.09 : 0.05) + g.wide)
          o.used = true;
  }
  #hit(m, g, { sure, ...got }) {
    const { last } = this;
    this.#settle(m, g);
    m.hit = g.done = true;
    // How fast somebody plays who sets the pace
    if (last && g.at > last.g.at && g.at - last.g.at < 1.5) {
      const pace = (m.t - last.m.t) / (g.at - last.g.at);
      if (pace > 0.3 && pace < 3)
        this.pace = this.pace ? mix(this.pace, pace, 0.3) : pace;
    }
    this.last = { m, g };
    this.trail = null;
    // A strum begins with its first string, long before it is at its loudest.
    // A slide or a hammer-on says little about somebody's timing.
    const n = g.live.length,
      at = n > 2 ? m.began : n > 1 ? (m.began + m.t) / 2 : m.t,
      late = m.glide || g.leg ? null : at - g.at;
    if (!this.free && late != null && sure)
      this.shift = clamp(this.shift + (late - this.shift) * 0.12, -0.05, 0.05);
    this.#say(g, { hit: true, late, at, ...got });
    if (g.live.length === 1 && g.live[0].bend?.[1] > 0.3)
      this.bends.push({ g, m });
    while (this.groups[this.first]?.done) this.first++;
    if (this.free) for (const o of this.marks) o.used ||= o.t < m.t;
  }
  #fits(m, g) {
    if (!g.live.length || g.live.every((n) => n.any))
      return (
        !m.glide &&
        this.ear.end - m.t > 0.03 && { sure: m.up > (this.free ? 4 : FIRM) }
      );
    if (!g.chord) {
      const read = this.#pitch(m, g.live[0], g);
      if (read != null) return read;
    }
    return !m.glide && this.#tones(m, g);
  }
  // One note, by its pitch: false if it is another one, null if it is not clear,
  // WAIT while a bend is on its way
  #pitch(m, n, g) {
    const { ear, free } = this,
      list = this.#readings(m),
      over = this.#until(m) < ear.end,
      quick = Math.min(g.after, g.long) < 0.1 || over;
    if (list.length < (quick ? 2 : 3)) return null;
    const by = list.map((f) => f.midi - n.midi),
      room = n.vib ? 0.7 : 0.45,
      [from, top] = n.bend || [0, 0],
      // It has to begin right. Later a slide or a bend may lead elsewhere.
      right = by
        .slice(0, n.into ? undefined : 6)
        .filter((v) => v > from - room && v < from + room),
      // Did the pitch change with this stroke? Then it is surely a new note.
      since = Math.max(m.t - 0.1, this.#before(m) + ear.span / 2),
      was = middle(
        ear.frames
          .filter((f) => f.t > since && f.t < m.t - ear.span / 2 + 0.005)
          .map((f) => f.midi)
          .filter(real),
      ),
      same = Math.abs(was - n.midi - middle(by)) < 0.6,
      sure =
        m.up > FIRM ||
        (m.glide ? n.leg : real(was) && !same && !(free && !n.leg));
    // The same pitch as before, and not alone: it may just ring on.
    if (same && middle(list.map((f) => f.clear)) < 0.93) return null;
    if (n.bend && Math.abs(top - from) > 0.3) {
      // Other strings may hide the first readings.
      const way = by.filter((v) => Math.abs(v - (from + top) / 2) < 4);
      if (way.length < 4) return by.length > 7 || over ? false : WAIT;
      // Where it began, going back from the first readings to the stroke
      const pace = (way[3] - way[0]) / 3,
        late = clamp((list[0].t - m.t) / FRAME, 0, 6),
        start = middle(way.slice(0, 3)) - clamp(pace * (late + 1), -0.5, 0.5),
        far = top > from ? highest(way) : -highest(way.map((v) => -v)),
        // Has it come to a rest, or turned back?
        done =
          over ||
          way
            .slice(-5)
            .every((v) => Math.abs(v - from) < Math.abs(far - from) + 0.02);
      if (!n.into && (start - from) * Math.sign(top - from) < -0.5)
        return false;
      if (!n.into && Math.abs(start - from) < 0.5) {
        // The right fret. While waiting the bend has to get there, too.
        if (!free || Math.abs(far - top) < 0.4) return { sure, off: 0 };
        const rests =
          ear.end - list.at(-1).t > 0.15 ||
          way.length * FRAME > g.long * 1.5 + 0.6;
        return over || rests ? false : WAIT;
      }
      // Fretted where the bend should end, and not bent at all
      if (way.length > 5 && way.every((v) => Math.abs(v - top) < 0.35))
        return false;
      // Already on its way at the first reading: only its goal can tell.
      if (Math.abs(far - from) > Math.abs(top - from) + 0.6) return false;
      if (!done || way.length < 8) return over ? false : WAIT;
      return Math.abs(far - top) < 0.5 && { sure, off: 0 };
    }
    const enough = quick ? 2 : n.leg ? 4 : 3;
    if (right.length >= enough) {
      // Only passing on a slide to somewhere else?
      const now = right.slice(-enough),
        spread = Math.max(...now) - Math.min(...now);
      if (spread < (n.vib ? 0.6 : 0.3)) return { sure, off: middle(right) };
      if (!over && by.length < 12) return WAIT;
    }
    // Over another string the two together can read as a far lower note, and
    // any reading can slip by an octave. The tones will tell.
    const mid = middle(by);
    if (
      Math.abs(mid - 12) < 0.6 ||
      OVERTONES.some((v) => Math.abs(mid + v) < 0.5)
    )
      return null;
    return by.length > 4 && by.every((v) => Math.abs(v - mid) < 0.4)
      ? false
      : null;
  }
  // By its tones: they have to be there, some of them new, and they have to fit
  // better than the same thing a fret or two away.
  #tones(m, g) {
    const { ear, free } = this,
      until = this.#until(m),
      // After a faint stroke a clear one may just be on its way.
      wary = m.up < 3 ? 0.022 : 0,
      room = Math.min(until, ear.end - wary) - m.t - 0.012,
      looks = LOOKS.filter((l) => l <= room);
    // The next stroke came sooner than that.
    if (!looks.length && until < ear.end && room > 0.045) looks.push(room);
    const seen = (m.seen ??= new Map()),
      old = seen.get(g.i) ?? { n: 0, got: false };
    if (old.n >= looks.length && !(old.got === WAIT && until < ear.end))
      return old.got;
    // The ear does not remember the sound for longer than this.
    if (m.t < ear.end - 1.1) return false;
    if (!ear.sounds(m.t, looks.at(-1))) return false;
    const long = looks.at(-1),
      sound = ((m.sound ??= {})[long] ??= ear.after(
        ...[m.t, long, this.#before(m)],
      )),
      midis = g.live.map((n) => n.midi + (n.bend?.[0] || 0)),
      bent = g.live.map((n) => (n.bend ? n.bend[1] - n.bend[0] : 0)),
      at = (by) =>
        explain(
          sound,
          midis.map((v) => v + by),
          bent,
        ),
      fit = at(0),
      good =
        fit.mean > 0.62 &&
        [-1, 1, -2, 2].every((by) => at(by).score < fit.score + 0.03),
      // While waiting there is time for a wrong note to ring into the right one.
      stale =
        free &&
        m.up < 2 &&
        fit.fresh < 0.3 &&
        !this.last?.g.live.some((n) => midis.includes(n.midi)),
      strings = good && !stale && g.chord ? this.#strings(sound, g) : [];
    let got = good &&
      !stale && { sure: m.up > FIRM || fit.fresh > (free ? 0.5 : 0.35) };
    // The longer it sounds, the surer it is that a string is wrong.
    if (strings.length && looks.length < LOOKS.length && until > ear.end)
      got = WAIT;
    else if (strings.length) got.strings = strings;
    seen.set(g.i, { n: looks.length, got });
    return got;
  }
  // The strings of a chord that sound another fret, or nothing
  #strings(sound, g) {
    const midis = g.live.map((n) => n.midi),
      low = Math.min(...midis),
      list = [];
    g.live.forEach(({ e, string, midi, bend, into, any }, i) => {
      if (bend || into || any) return;
      const there = alone(sound, midis, i);
      if (!(there < 0.5)) return;
      let best = 0,
        heard = null;
      for (const by of [1, -1, 2, -2, 3, -3]) {
        const v = e && e[3] + by < 0 ? 0 : alone(sound, midis, i, by);
        if (v > best + 0.01) [best, heard] = [v, midi + by];
      }
      if (best > 0.7 && best > there + 0.35) list.push({ string, heard });
      // The lowest string can be there without being heard on its own.
      else if (there < 0.25 && midi > low) list.push({ string, heard: null });
    });
    return list;
  }
  // How far a bend got, told when it is over
  #bent() {
    this.bends = this.bends.filter(({ g, m }) => {
      const until = Math.min(this.#until(m), m.t + g.long);
      if (this.ear.end < until + 0.03) return true;
      const by = this.#readings(m, until).map((f) => f.midi - g.live[0].midi);
      if (by.length > 3)
        this.#say(g, { bend: highest(by) - g.live[0].bend[1] });
      return false;
    });
  }
  #expire() {
    const { groups, ear, marks } = this;
    for (let i = this.first; i < groups.length; i++) {
      const g = groups[i],
        until = g.at + this.shift + g.late + 0.11;
      if (g.done) continue;
      if (ear.end < until) break;
      // Still listening to it
      if (g.waits && !g.waits.used && ear.end < g.waits.t + 0.25) break;
      let m = null;
      const off = (o) => Math.abs(o.t - g.at - this.shift);
      for (const o of marks)
        if (
          !o.used &&
          o.up > FIRM &&
          off(o) < g.late &&
          !(m && off(m) < off(o))
        )
          m = o;
      // Nothing clear, but something that may have been it
      const { maybe } = g;
      if (maybe && !maybe.m.used && !(m && maybe.m.glide)) {
        this.#hit(maybe.m, g, maybe.got);
        continue;
      }
      g.done = true;
      if (m) m.used = true;
      this.#say(g, { hit: false, ...(m && this.#instead(m, g)) });
    }
    while (groups[this.first]?.done) this.first++;
  }
  // What sounded in its place: a note, the same thing `by` frets off, or a bend
  // that did not get there
  #instead(m, g) {
    if (!g.live.length) return {};
    const { ear } = this,
      { midi, bend } = g.live[0],
      [from, top] = bend || [0, 0],
      list = this.#readings(m).map((f) => f.midi - midi),
      // A bend is named after the fret it starts from.
      off =
        list.length > 3 ? middle(bend ? list.slice(0, 3) : list) - from : NaN;
    if (!g.chord && bend && Math.abs(off) < 0.6)
      return {
        bend:
          (top > from ? highest(list) : -highest(list.map((v) => -v))) - top,
      };
    // One clear pitch, not far away
    if (!g.chord && Math.abs(off) < 7.5) return { heard: off + midi };
    const long = Math.min(
      0.125,
      Math.min(this.#until(m), ear.end) - m.t - 0.012,
    );
    if (long < 0.045) return {};
    const sound = ear.after(m.t, long, this.#before(m));
    let best = null;
    for (let by = -7; by < 8; by++) {
      const fit = explain(
          sound,
          g.live.map((n) => n.midi + by),
        ),
        score = by && fit.mean > 0.62 ? fit.score * (1 - Math.abs(by) / 60) : 0;
      if (score > Math.max(0.2, best?.score ?? 0)) best = { by, score };
    }
    if (best) return g.chord ? { by: best.by } : { heard: midi + best.by };
    return !g.chord &&
      Math.abs(off) < 25 &&
      !OVERTONES.some((v) => Math.abs(off + v) < 0.5)
      ? { heard: off + midi }
      : {};
  }
}
// The highest pitch that lasts for three readings
function highest(list) {
  let best = -99;
  for (let i = 2; i < list.length; i++)
    best = Math.max(best, Math.min(list[i], list[i - 1], list[i - 2]));
  return best;
}
