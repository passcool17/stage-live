// Cuts a part into short phrases and says what each one is, so a learner can
// pick "Opening bend & descent" instead of "bars 101 to 102".
// Works on score events: [startMs, durMs, string, fret, velocity, effects].

import { letter, noteName, tuningName } from "./tuning.mjs";
export { noteName, tuningName };
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];

// Events that start together, with what a listener would call the main note.
export function attacks(events, tune, from = -Infinity, to = Infinity) {
  const list = [];
  for (const e of events) {
    if (e[0] < from) continue;
    if (e[0] >= to) break;
    const fx = e[5] || {},
      last = list.at(-1),
      note = {
        e,
        midi: tune.length ? tune[e[2]] + Math.max(0, e[3]) : e[2],
        dead: e[3] < 0,
      };
    if (last && last.t === e[0]) last.notes.push(note);
    else list.push({ t: e[0], d: 0, notes: [note] });
    const a = list.at(-1);
    a.d = Math.max(a.d, e[1]);
    a.top = a.notes.reduce((x, y) => (y.midi >= x.midi ? y : x));
    a.fx = a.notes.find((n) => n.e[5]?.b || n.e[5]?.v)?.e[5] || fx;
  }
  return list;
}

// How far a bend goes, in semitones. Curves hold quarter tones over 0..1000.
export const bendTop = (fx) =>
  fx?.b ? Math.max(...fx.b.filter((_, i) => i % 2)) / 2 : 0;
export const bendWord = (semis) =>
  ({
    0.5: "Bend d’un quart de ton",
    1: "Bend d’un demi-ton",
    1.5: "Bend de trois quarts de ton",
    2: "Bend d’un ton",
    3: "Bend d’un ton et demi",
    4: "Bend de deux tons",
  })[Math.round(semis * 2) / 2] || "Bend";

function facts(list) {
  const real = list.filter((a) => !a.notes.every((n) => n.dead)),
    single = real.filter((a) => a.notes.length === 1),
    count = (f) => real.filter(f).length,
    tops = real.map((a) => a.top.midi),
    frets = real.flatMap((a) =>
      a.notes.filter((n) => n.e[3] > 0).map((n) => n.e[3]),
    ),
    has = (k, v) => (a) =>
      a.notes.some((n) => (v ? n.e[5]?.[k] === v : n.e[5]?.[k]));
  let trend = 0;
  if (tops.length > 2) {
    const mid = (tops.length - 1) / 2,
      mean = tops.reduce((a, b) => a + b) / tops.length;
    let up = 0,
      down = 0;
    tops.forEach((m, i) => {
      up += (i - mid) * (m - mean);
      down += (i - mid) ** 2;
    });
    trend = (up / down) * (tops.length - 1);
  } else if (tops.length === 2) trend = tops[1] - tops[0];
  const gaps = real.slice(1).map((a, i) => a.t - real[i].t);
  return {
    real,
    n: real.length,
    dead: list.length - real.length,
    single: single.length,
    chords: count((a) => a.notes.filter((n) => !n.dead).length > 1),
    fifths: count((a) => {
      const m = a.notes.filter((n) => !n.dead).map((n) => n.midi % 12);
      return m.length > 1 && new Set(m).size === 2 && m.length < 4;
    }),
    bends: count(has("b")),
    vibs: count(has("v")),
    pulls: count(has("j", "P")),
    hams: count(has("j", "H")),
    slides: count((a) => a.notes.some((n) => n.e[5]?.s > 0)),
    taps: count(has("a", "tapping")),
    slaps: count((a) =>
      a.notes.some((n) => /slapping|popping/.test(n.e[5]?.a || "")),
    ),
    harms: count(has("h")),
    trems: count(has("r")),
    mutes: count((a) => a.notes.some((n) => n.e[4] < 0)),
    trend,
    span: tops.length ? Math.max(...tops) - Math.min(...tops) : 0,
    low: frets.length ? Math.min(...frets) : 0,
    high: frets.length ? Math.max(...frets) : 0,
    gap: gaps.length ? median(gaps) : 1e9,
    strings: new Set(real.map((a) => a.top.e[2])).size,
  };
}
const th = (n) => n + (n === 1 ? "re" : "e");
const place = (f) =>
  f.high === 0
    ? "cordes à vide"
    : f.low <= 2 && f.high <= 5
      ? "position ouverte"
      : f.high - f.low > 6
        ? "frettes " + f.low + " à " + f.high
        : th(f.low) + " position";
const way = (f) => (f.trend > 4 ? "montée" : f.trend < -4 ? "descente" : "");

export function namePhrase(list) {
  const f = facts(list);
  if (!f.n) return f.dead ? "Grattés étouffés" : "Silence";
  const most = (n) => n >= f.n * 0.5 && n > 1,
    some = (n) => n >= Math.max(2, f.n * 0.22),
    dir = way(f),
    at = place(f),
    first = f.real[0].notes.some((n) => n.e[5]?.b);
  if (f.n === 1) {
    const a = f.real[0],
      top = bendTop(a.fx);
    if (a.notes.length > 1) return "Accord tenu, " + at;
    if (top)
      return (
        bendWord(top) +
        (a.fx.v ? " avec vibrato" : "") +
        " sur " +
        letter(a.top.midi)
      );
    return (a.fx.v ? "Vibrato sur " : "Tenu ") + noteName(a.top.midi);
  }
  if (some(f.taps)) return "Tapping, frettes " + f.low + " à " + f.high;
  if (some(f.slaps)) return "Slap et pop, " + at;
  if (most(f.trems)) return "Trémolo au médiator, " + at;
  if (most(f.harms)) return "Harmoniques";
  if (most(f.chords)) {
    const kind = f.fifths > f.chords * 0.6 ? "Accords de puissance" : "Accords";
    if (some(f.mutes)) return kind + " avec palm mute";
    if (some(f.dead)) return kind + " avec grattés étouffés";
    return kind + ", " + at;
  }
  if (some(f.chords) && f.chords + f.mutes > f.n * 0.6)
    return "Riff d’accords et de palm mute";
  if (most(f.mutes)) return "Riff en palm mute, " + at;
  if (some(f.chords)) return "Accords et passages, " + at;
  const fast = f.gap < 135,
    bits = [];
  if (f.bends >= 4 || (f.bends > 1 && most(f.bends)))
    bits.push(f.bends + " bends");
  else if (f.bends && first) bits.push("Bend d’ouverture");
  else if (f.bends) bits.push(f.bends > 1 ? "Deux bends" : "Trait vers un bend");
  if (some(f.pulls) && some(f.hams)) bits.push("legato");
  else if (some(f.pulls)) bits.push("pull-offs");
  else if (some(f.hams)) bits.push("hammer-ons");
  else if (some(f.slides)) bits.push("slides");
  if (bits.length < 2 && dir) bits.push(fast ? dir + " rapide" : dir);
  if (bits.length < 2 && f.vibs && !fast) bits.push("vibrato");
  if (!bits.length) {
    bits.push(
      fast ? "Trait rapide" : f.strings > 2 ? "Changements de corde" : "Mélodie",
    );
    return bits[0] + ", " + at;
  }
  const text = bits.slice(0, 2).join(" et ");
  return (
    text[0].toUpperCase() + text.slice(1) + (bits.length < 2 ? ", " + at : "")
  );
}

const barEnd = (bars, dur, i) => bars[i + 1]?.[0] ?? dur;
// What a bar sounds like, for spotting repeats
function prints(bars, dur, events) {
  let j = 0;
  return bars.map(([start], i) => {
    const end = barEnd(bars, dur, i),
      unit = (end - start) / 48;
    let print = "";
    while (j < events.length && events[j][0] < end - 1) {
      const e = events[j++];
      if (e[0] >= start - 1)
        print +=
          Math.round((e[0] - start) / unit) + ":" + e[2] + "/" + e[3] + " ";
    }
    return print;
  });
}

function byBar(bars, list) {
  const inBar = bars.map(() => []);
  let b = 0;
  for (const a of list) {
    while (b + 1 < bars.length && a.t >= bars[b + 1][0] - 1) b++;
    inBar[b].push(a);
  }
  return inBar;
}

// How much there is to learn in a guitar or bass part. Every different bar
// counts once, so five minutes of the same strumming is little, and a bend,
// slide or slur counts for more than a plain note.
export function worth({ bars, dur }, [, kind, tune, events]) {
  if (kind > 1) return 0;
  const inBar = byBar(bars, attacks(events, tune)),
    seen = new Set();
  let sum = 0;
  prints(bars, dur, events).forEach((print, i) => {
    if (seen.has(print)) return;
    seen.add(print);
    for (const { notes, fx } of inBar[i])
      sum += notes.every((n) => n.dead)
        ? 0.2
        : fx.b || fx.v || fx.s || fx.j
          ? 3
          : 1;
  });
  return sum;
}

// Phrases in playing order: { from, to } in bars, [start, end) in ms, `id`
// shared by every repeat of the same music, `times` and a name.
export function findPhrases({ bars, dur }, [, kind, tune, events]) {
  const n = bars.length,
    print = prints(bars, dur, events),
    inBar = byBar(bars, attacks(events, tune));
  // A bar with nothing new can still hold the last note of a phrase.
  let ring = 0;
  const sounding = bars.map(([start], i) => {
    const held = ring > start + 60;
    for (const a of inBar[i]) ring = Math.max(ring, a.t + a.d);
    return inBar[i].length > 0 || held;
  });
  const cutAt = (i) => {
    // Cost of starting a new phrase at bar i: low after a rest, high mid-note.
    const start = bars[i][0],
      beat = (barEnd(bars, dur, i) - start) / bars[i][1],
      last = inBar[i - 1]?.at(-1) || inBar[i - 2]?.at(-1);
    if (!last) return -0.8;
    const quiet = start - Math.min(start, last.t + last.d),
      tied = last.t + last.d > start + 40;
    return (
      (tied ? 1.3 : 0) -
      Math.min(0.9, (quiet / beat) * 0.7) -
      Math.min(0.5, ((start - last.t) / beat) * 0.16) -
      (print[i] && print.indexOf(print[i]) < i ? 0.35 : 0)
    );
  };
  const size = (from, to) => {
    let count = 0;
    for (let i = from; i <= to; i++) count += inBar[i].length;
    const bars_ = to - from + 1,
      over = Math.max(0, count - 12) / 9;
    return (
      [0, 0.5, 0, 0.45, 0.2][bars_] + over * over * 0.9 + (count < 3 ? 1.1 : 0)
    );
  };
  const out = [];
  const flush = (a, z) => {
    // Best way to cut bars a..z into pieces of one to four bars
    const best = [0],
      back = [];
    for (let e = 1; e <= z - a + 1; e++) {
      best[e] = Infinity;
      for (let l = 1; l <= Math.min(4, e); l++) {
        const from = a + e - l,
          c = best[e - l] + size(from, a + e - 1) + (e > l ? cutAt(from) : 0);
        if (c < best[e]) [best[e], back[e]] = [c, l];
      }
    }
    const cuts = [];
    for (let e = z - a + 1; e > 0; e -= back[e])
      cuts.push([a + e - back[e], a + e - 1]);
    out.push(...cuts.reverse());
  };
  let open = -1;
  for (let i = 0; i <= n; i++) {
    const on = i < n && sounding[i];
    if (open >= 0 && (!on || bars[i][4])) {
      flush(open, i - 1);
      open = -1;
    }
    if (on && open < 0) open = i;
  }
  const seen = new Map(),
    names = new Map();
  let section = "",
    next = 0;
  const list = out.map(([from, to]) => {
    for (; next <= from; next++) if (bars[next][4]) section = bars[next][4];
    const key = print.slice(from, to + 1).join("|"),
      start = bars[from][0],
      end = barEnd(bars, dur, to);
    let first = seen.get(key);
    if (!first) {
      const mine = inBar.slice(from, to + 1).flat();
      let name =
        kind < 2
          ? namePhrase(mine)
          : to > from
            ? "Mesures " + (from + 1) + " à " + (to + 1)
            : "Mesure " + (from + 1);
      const used = names.get(section + name) || 0;
      names.set(section + name, used + 1);
      if (used && kind < 2) name += " (" + (used + 1) + ")";
      first = { id: seen.size + 1, name, times: 0 };
      seen.set(key, first);
    }
    first.times++;
    return { from, to, start, end, section, first };
  });
  return list.map(({ first, ...p }) => ({ ...p, ...first }));
}

// The parts of one phrase that are worth a score of their own: a long or bent
// note stands alone, quick notes go together in threes to fives.
export function splitGroups(list, most = 6) {
  const real = list.filter((a) => !a.notes.every((n) => n.dead));
  if (!real.length) return [];
  const gaps = real.slice(1).map((a, i) => a.t - real[i].t),
    usual = gaps.length ? median(gaps) : 0,
    alone = (a) =>
      (bendTop(a.fx) && a.d > 260) || a.d > Math.max(420, usual * 2.2),
    groups = [];
  let run = [];
  const close = () => {
    // Break a long run where the player has the most time.
    while (run.length > 5) {
      let cut = 3,
        best = -1;
      for (let i = 3; i <= Math.min(5, run.length - 2); i++) {
        const gap = run[i].t - run[i - 1].t + (i === 4 ? 12 : 0);
        if (gap > best) [best, cut] = [gap, i];
      }
      groups.push(run.splice(0, cut));
    }
    if (run.length === 1 && groups.length && !alone(groups.at(-1).at(-1)))
      groups.at(-1).push(...run);
    else if (run.length) groups.push(run);
    run = [];
  };
  for (const a of real) {
    if (alone(a)) {
      close();
      groups.push([a]);
    } else run.push(a);
  }
  close();
  // Few enough to take in at a glance: join the shortest neighbours.
  const long = (g) => g.at(-1).t + g.at(-1).d - g[0].t;
  while (groups.length > most) {
    let at = 0,
      best = Infinity;
    for (let i = 0; i + 1 < groups.length; i++) {
      const l = long(groups[i]) + long(groups[i + 1]);
      if (l < best) [best, at] = [l, i];
    }
    groups.splice(at, 2, [...groups[at], ...groups[at + 1]]);
  }
  return groups;
}
export function nameGroup(list) {
  const f = facts(list),
    a = f.real[0],
    z = f.real.at(-1);
  if (f.n === 1) {
    const top = bendTop(a.fx);
    if (a.notes.length > 1)
      return "Accord sur " + letter(Math.min(...a.notes.map((n) => n.midi)));
    if (top) return bendWord(top);
    if (a.notes[0].e[5]?.s > 0) return "Slide depuis " + letter(a.top.midi);
    return (a.fx.v ? "Vibrato " : "Tenu ") + noteName(a.top.midi);
  }
  const twin = f.n === 2 ? "Double " : "";
  if (f.chords > f.n / 2) return f.n + " accords";
  if (f.bends > 1) return f.bends + " bends";
  if (f.pulls > 1) return twin ? "Doubles pull-offs" : "Pull-offs";
  if (f.hams > 1) return twin ? "Doubles hammer-ons" : "Hammer-ons";
  if (f.slides) return "Slide vers " + letter(z.top.midi);
  if (f.trend > 4) return "Montée vers " + letter(z.top.midi);
  if (f.trend < -4) return "Descente vers " + letter(z.top.midi);
  if (!f.span) return "Répété " + letter(a.top.midi);
  return letter(a.top.midi) === letter(z.top.midi)
    ? letter(a.top.midi) + " et retour"
    : letter(a.top.midi) + " à " + letter(z.top.midi);
}
