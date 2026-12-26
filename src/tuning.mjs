// Tunings and how to get from one to another. Pitches are MIDI notes, the
// thickest string first. No browser code, so tests/tuning.test.mjs runs it.

const SHARPS = "C C♯ D D♯ E F F♯ G G♯ A A♯ B".split(" "),
  FLATS = "C D♭ D E♭ E F G♭ G A♭ A B♭ B".split(" ");
export const letter = (m, flat = false) =>
  (flat ? FLATS : SHARPS)[((Math.round(m) % 12) + 12) % 12];
export const noteName = (m, flat = false) =>
  letter(m, flat) + (Math.floor(Math.round(m) / 12) - 1);

const USUAL = {
  4: [28, 33, 38, 43],
  5: [23, 28, 33, 38, 43],
  6: [40, 45, 50, 55, 59, 64],
  7: [35, 40, 45, 50, 55, 59, 64],
};
export const usual = (strings) => USUAL[strings] || USUAL[6];
// Down a half step the strings are E♭ A♭ D♭ G♭ B♭ E♭, not D♯ G♯ and so on: that
// way each keeps its letter.
export const inFlats = (tune) =>
  [-4, -1, 1].some((by) =>
    tune.every((m, i) => m - by === usual(tune.length)[i]),
  );

// Named tunings of a six-string that are not the usual one moved up or down
const OPEN = [
  ["Double drop D", [38, 45, 50, 55, 59, 62]],
  ["DADGAD", [38, 45, 50, 55, 57, 62]],
  ["Open G", [38, 43, 50, 55, 59, 62]],
  ["Open D", [38, 45, 50, 54, 57, 62]],
  ["Open E", [40, 47, 52, 56, 59, 64]],
  ["Open A", [40, 45, 52, 57, 61, 64]],
  ["Open C", [36, 43, 48, 55, 60, 64]],
  ["Open D mineur", [38, 45, 50, 53, 57, 62]],
  ["Open E mineur", [40, 47, 52, 55, 59, 64]],
];
const SHIFTS = {
  "-5": "2 tons et demi plus bas",
  "-4": "2 tons plus bas",
  "-3": "1 ton et demi plus bas",
  "-2": "1 ton plus bas",
  "-1": "1 demi-ton plus bas",
  0: "",
  1: "1 demi-ton plus haut",
  2: "1 ton plus haut",
};
// What a tuning is called. Empty for the usual one.
export function tuningName(tune) {
  const off = tune.map((m, i) => m - USUAL[tune.length]?.[i]),
    all = off.at(-1),
    same = off.slice(1).every((d) => d === all);
  if (!Number.isFinite(all)) return "";
  if (same && off[0] === all - 2) return "Drop " + letter(tune[0]);
  const open = OPEN.find(([, t]) => t.join() === tune.join());
  return (
    (same && off[0] === all ? SHIFTS[all] : null) ?? open?.[0] ?? spell(tune)
  );
}

const moved = (tune, by, first = 0) =>
  tune.map((m, i) => m + by + (i ? 0 : first));
// What the tuner offers for a guitar or bass with so many strings: [group, tunes]
export function tunings(strings) {
  const base = usual(strings),
    six = strings === 6,
    drop = (by) => moved(base, by, -2);
  return [
    [
      "Courants",
      [0, -1, -2, ...(six ? [-3, -4] : [])].map((by) => moved(base, by)),
    ],
    ["Drop", (six ? [0, -1, -2, -3] : [0]).map(drop)],
    ["Ouverts et autres", six ? OPEN.map(([, t]) => t) : []],
  ].filter(([, list]) => list.length);
}

// A string that was tuned to `last` a moment ago is easy to recognise, also
// when its new note is far away. Otherwise the nearest target decides.
export function whichString(midi, target, last = []) {
  let best = 0,
    least = Infinity;
  target.forEach((m, i) => {
    const far = Math.abs(midi - m),
      from = last[i] == null ? Infinity : Math.abs(midi - last[i]) + 0.35,
      // while it is turned from one to the other it lies in between
      between =
        last[i] != null && (midi - m) * (midi - last[i]) < 0 ? 0.3 : Infinity,
      cost = Math.min(far, from, between);
    if (cost < least - 1e-9) [best, least] = [i, cost];
  });
  return least < 7 ? best : -1;
}

const STEPS = {
  1: "d’un demi-ton",
  2: "d’un ton",
  3: "d’un ton et demi",
  4: "de deux tons",
  5: "de deux tons et demi",
};
export const stepWords = (semis) =>
  STEPS[Math.abs(Math.round(semis))] ||
  Math.abs(Math.round(semis)) + " demi-tons";

// The strings to turn, and which way: [{ i, from, to, by }]
export const changes = (from, to) =>
  to.flatMap((m, i) =>
    from[i] != null && from[i] !== m
      ? [{ i, from: from[i], to: m, by: m - from[i] }]
      : [],
  );
// "Turn string 6 down a whole step, E to D" or "All six down a half step"
export function changeWords(from, to) {
  if (from.length !== to.length) return "Accorde-toi en " + spell(to);
  const list = changes(from, to),
    n = to.length;
  if (!list.length) return "";
  const { by } = list[0],
    way = by < 0 ? "plus bas " : "plus haut ";
  if (list.length === n && list.every((c) => c.by === by))
    return "Toutes les cordes " + way + stepWords(by);
  if (list.length > 2)
    return (
      "Les cordes " +
      list
        .map((c) => n - c.i)
        .join(", ")
        .replace(/, (\d+)$/, " et $1") +
      " changent : accorde-toi en " +
      spell(to)
    );
  return list
    .map(
      (c, k) =>
        (k ? "corde " : "Corde ") +
        (n - c.i) +
        (c.by < 0 ? " plus bas " : " plus haut ") +
        stepWords(c.by) +
        ", " +
        letter(c.from, inFlats(from)) +
        " à " +
        letter(c.to, inFlats(to)),
    )
    .join("; ");
}
export const spell = (tune) =>
  tune.map((m) => letter(m, inFlats(tune))).join(" ");

// Turns raw readings of one string after another into something calm to look at.
// Feed it [midi or NaN, seconds]; it answers
// { i, cents, live, turning, tuned, at } or null before anything was heard.
export class Tuner {
  constructor(target, last = []) {
    this.aim(target, last);
  }
  aim(target, last = []) {
    this.target = target;
    this.last = target.map((m, i) => last[i] ?? null);
    this.done = target.map(() => false);
    this.seen = target.map(() => null); // the last reading of each, in cents
    this.shown = null;
    this.only = -1; // a string chosen by hand
    this.i = -1;
    this.recent = []; // [seconds, cents] of the string on show
    this.others = 0; // readings in a row that belong to another string
    this.good = null; // since when it is in tune
  }
  hold(i) {
    this.only = i;
    if (i >= 0 && i !== this.i) {
      this.i = i;
      this.recent = [];
      this.good = this.shown = null;
    }
  }
  hear(midi, t, near = 3) {
    const { recent } = this;
    while (recent.length && t - recent[0][0] > 1.2) recent.shift();
    if (midi === midi) {
      let i = this.only;
      if (i < 0) i = whichString(midi, this.target, this.last);
      else {
        // Heard an octave off, it is still the string you asked for.
        const off = midi - this.target[i];
        if (Math.abs(Math.abs(off) - 12) < 1.5) midi -= Math.sign(off) * 12;
      }
      if (i >= 0 && i !== this.i) {
        // One odd reading does not mean another string.
        if (++this.others > (this.i < 0 ? 1 : 3)) {
          this.i = i;
          this.recent = [];
          this.good = null;
          this.others = 0;
        } else i = -1;
      } else this.others = 0;
      if (i >= 0) {
        const cents = (midi - this.target[i]) * 100,
          now = this.recent;
        // A jump is a slip of the ear or a new pluck, not a turning peg.
        if (now.length && Math.abs(cents - now.at(-1)[1]) > 80) now.length = 0;
        now.push([t, cents]);
        this.last[i] = midi;
      }
    }
    if (this.i < 0 || !this.recent.length)
      return this.shown ? { ...this.shown, live: false } : null;
    const list = this.recent.filter((r) => t - r[0] < 0.28 || midi !== midi),
      calm = middle(list.slice(-14).map((r) => r[1])),
      live = t - this.recent.at(-1)[0] < 0.25,
      // cents per second, over the last half second
      [a, b] = [this.recent.find((r) => t - r[0] < 0.55), this.recent.at(-1)],
      speed = a && b[0] - a[0] > 0.2 ? (b[1] - a[1]) / (b[0] - a[0]) : 0,
      turning = live && Math.abs(speed) > 14 ? Math.sign(speed) : 0;
    let tuned = false;
    if (live && Math.abs(calm) <= near && !turning) {
      this.good ??= t;
      if (t - this.good > 0.45 && this.recent.length > 7) {
        tuned = !this.done[this.i];
        this.done[this.i] = true;
      }
    } else if (live) {
      this.good = null;
      // Turned away again after it was right
      if (Math.abs(calm) > 9) this.done[this.i] = false;
    }
    this.seen[this.i] = calm;
    this.shown = {
      ...{ i: this.i, cents: calm, turning, tuned, live },
      at: this.recent.at(-1)[0],
    };
    return this.shown;
  }
  get ready() {
    return this.done.every(Boolean);
  }
}
const middle = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];

// What to do about it, for a string `cents` away from its note
export function advice(cents, turning = 0) {
  const far = Math.abs(cents),
    way = cents < 0 ? "Tends" : "Détends";
  if (far <= 3) return ["Accordée", 0];
  // Turning is only wrong when it takes the note further away.
  if (turning && far > 12 && Math.sign(cents) === turning)
    return ["Dans l’autre sens", cents < 0 ? 1 : -1];
  if (far >= 70) {
    const semis = Math.round(far / 100);
    return [
      way + " " + (semis > 0 ? stepWords(semis) : "un peu"),
      cents < 0 ? 1 : -1,
    ];
  }
  if (far > 14) return [way + " un peu", cents < 0 ? 1 : -1];
  return [
    cents < 0 ? "Un poil plus tendu" : "Un poil plus lâche",
    ...[cents < 0 ? 1 : -1],
  ];
}
