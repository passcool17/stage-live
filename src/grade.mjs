import { concertPitch } from "./concert.mjs";
// Compares a recorded take with the chart and says what to work on.
import { trackPitch, vibrato } from "./pitch.mjs";
import { noteName } from "./phrases.mjs";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const middle = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];

// A guide note: { at, long } in seconds of the take, `midi`, `pull(u)` for its
// bend, slide and vibrato in semitones, `top` for a bend, `vib`, `leg` when it
// is not picked, `chord` with every pitch when several strings ring.

const errorAt = (heard, want) => {
  let c = (heard - want) * 100;
  // Harmonics fool a tuner by whole octaves far more often than a player does.
  for (const o of [-1200, 1200]) if (Math.abs(c + o) < 70) c += o;
  return c;
};

// Sound reaches the page late by an unknown, constant amount. Find the shift
// that fits best, so only the player's own timing is judged.
export function align(track, notes, from = -0.06, to = 0.34) {
  const { hop, midi, starts } = track,
    lines = notes.filter((n) => !n.chord),
    picked = notes.filter((n) => !n.leg);
  let best = -1,
    lag = 0;
  const near = (t) => {
    let l = 0,
      h = starts.length;
    while (l < h) {
      const m = (l + h) >> 1;
      starts[m] < t ? (l = m + 1) : (h = m);
    }
    return Math.min(
      Math.abs((starts[l] ?? 1e9) - t),
      Math.abs((starts[l - 1] ?? 1e9) - t),
    );
  };
  for (let d = from; d <= to; d += 0.005) {
    let fit = 0,
      all = 0;
    for (const n of lines) {
      const len = Math.min(n.long, 0.5);
      for (let u = 0.03; u < len; u += 0.024) {
        const m = midi[Math.round((n.at + u + d) / hop)];
        all++;
        if (m === m && Math.abs(errorAt(m, n.midi + n.pull(u / n.long))) < 60)
          fit++;
      }
    }
    let on = 0;
    for (const n of picked) on += Math.exp(-((near(n.at + d) / 0.018) ** 2));
    const score =
      (all ? fit / all : 0) + (picked.length ? (0.8 * on) / picked.length : 0);
    if (score > best + 1e-6) [best, lag] = [score, d];
  }
  return best > 0.25 ? lag : 0;
}

// How strongly each of the twelve notes sounds
function chordPower(pcm, rate, at, long) {
  const size = 8192,
    from = Math.round((at + 0.02) * rate),
    n = Math.min(size, Math.round(Math.min(long, 0.4) * rate));
  if (from < 0 || from + 256 > pcm.length || n < 1024) return null;
  const power = new Float32Array(12);
  // A few exact frequencies are cheaper than a transform of everything.
  for (let m = 38; m < 86; m++) {
    const w = (2 * Math.PI * concertPitch() * 2 ** ((m - 69) / 12)) / rate,
      k = 2 * Math.cos(w);
    let a = 0,
      b = 0;
    for (let i = 0; i < n; i++) {
      const hann = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n),
        v = (pcm[from + i] || 0) * hann + k * a - b;
      b = a;
      a = v;
    }
    power[m % 12] += Math.sqrt(Math.max(0, a * a + b * b - k * a * b)) / n;
  }
  return power;
}
// Which notes of a chord ring? Compare the strongest pitch classes.
function chordMatch(power, chord) {
  if (!power) return 0;
  const want = [...new Set(chord.map((m) => ((m % 12) + 12) % 12))],
    order = [...power.keys()].sort((a, b) => power[b] - power[a]),
    strong = power[order[0]];
  if (strong < 2e-4) return 0;
  const heard = order
    .slice(0, want.length + 1)
    .filter((p) => power[p] > strong * 0.16);
  return want.filter((p) => heard.includes(p)).length / want.length;
}

// `own(s)` says whether an attack belongs to this note or to a neighbour.
function judge(n, track, lag, pcm, rate, own) {
  const { hop, midi, starts } = track,
    t = n.at + lag,
    out = { note: n, pitch: 0, time: 0, late: null };
  // Timing: the nearest pick attack, or the change of pitch for a slur
  let start = null;
  if (!n.leg)
    for (const s of starts)
      if (
        Math.abs(s - t) < 0.17 &&
        own(s) &&
        (start == null || Math.abs(s - t) < Math.abs(start - t))
      )
        start = s;
  if (start == null && !n.chord)
    for (let d = -0.12; d < 0.16; d += hop) {
      const i = Math.round((t + d) / hop),
        m = midi[i];
      if (m === m && Math.abs(errorAt(m, n.midi + n.pull(0))) < 55) {
        start = t + d;
        break;
      }
    }
  if (start != null) out.late = start - t;
  const shift = clamp(out.late ?? 0, -0.12, 0.16);
  if (n.chord) {
    out.pitch = chordMatch(chordPower(pcm, rate, t + shift, n.long), n.chord);
  } else {
    // Skip the pick noise, and do not ask for more ring than a real string has.
    const a = Math.min(0.035, n.long * 0.3),
      z = Math.min(n.long - 0.01, Math.max(0.07, n.long * 0.82), 2.2),
      errs = [],
      rest = []; // before a bend sets off
    let all = 0,
      sum = 0;
    // Nobody's vibrato swings in step with the guide's, so a wavering note is
    // held against its middle, with room for the wave.
    const want = n.vib && n.line ? n.line : n.pull,
      room = n.vib ? 58 : 18;
    for (let u = a; u <= z; u += hop) {
      const m = midi[Math.round((t + shift * (1 - u / n.long) + u) / hop)],
        late = u > n.long * 0.6;
      if (m !== m) {
        if (!late) all++;
        continue;
      }
      const c = errorAt(m, n.midi + want(u / n.long));
      errs.push(c);
      if (n.top && want(u / n.long) < 0.3) rest.push(c);
      all++;
      sum += clamp(1 - (Math.abs(c) - room) / 72, 0, 1);
    }
    out.pitch = all ? sum / all : 0;
    if (errs.length > 2) out.off = middle(errs);
    // The bend: where it settles against where it should
    if (n.top) {
      const got = [],
        rises = [];
      for (let u = a; u <= z; u += hop) {
        const want = n.pull(u / n.long),
          m = midi[Math.round((t + shift + u) / hop)];
        if (m !== m) continue;
        rises.push([u, m - n.midi]);
        if (want > n.top * 0.86) got.push(errorAt(m, n.midi) / 100);
      }
      if (got.length * hop > 0.03) {
        const steady = got.slice(Math.floor(got.length * 0.25));
        out.bend = { goal: n.top, got: middle(steady) };
        const reach = (list, top) => list.find(([, v]) => v > top * 0.8)?.[0],
          mine = reach(rises, out.bend.got),
          theirs = reach(
            rises.map(([u]) => [u, n.pull(u / n.long)]),
            n.top,
          );
        if (mine != null && theirs != null) out.bend.slow = mine - theirs;
      }
    }
    out.wrong = strayed(n.top ? rest : errs, out.bend);
    if (n.vib && n.long > 0.32) {
      const from = Math.min(n.long * 0.4, n.top ? 0.28 : 0.12),
        cut = midi.subarray(
          Math.max(0, Math.round((t + shift + from) / hop)),
          Math.round((t + shift + z) / hop),
        );
      out.vib = vibrato(cut, hop);
    }
  }
  if (out.late != null)
    out.time = clamp(1 - (Math.abs(out.late) - 0.03) / 0.1, 0, 1);
  else out.time = out.pitch > 0.4 ? 0.55 : 0;
  let score = 0.76 * out.pitch + 0.24 * out.time * (out.pitch > 0.1 ? 1 : 0);
  if (out.bend) {
    const miss = Math.abs(out.bend.got - out.bend.goal) * 100;
    out.skill = clamp(1 - (miss - 12) / 90, 0, 1);
  } else if (n.top) out.skill = out.pitch * 0.5;
  if (out.vib) {
    const { rate: r, depth } = out.vib,
      v =
        clamp(1 - Math.max(0, 4 - r, r - 8) / 2.5, 0, 1) *
        clamp(1 - Math.max(0, (12 - depth) / 12, (depth - 62) / 50), 0, 1);
    out.skill = out.skill == null ? v : (out.skill * 2 + v) / 3;
  }
  if (out.skill != null) score = score * 0.62 + out.skill * 0.38;
  out.score = clamp(score, 0, 1);
  return out;
}

// How many semitones off a note is when it is another note altogether, not just
// badly in tune: steady, and most of a semitone away.
function strayed(errs, bend) {
  if (bend && Math.abs(bend.got - bend.goal) < 0.7) return 0;
  if (errs.length > 2) {
    const off = middle(errs),
      steady = errs.filter((c) => Math.abs(c - off) < 45).length;
    return Math.abs(off) > 70 && steady > errs.length * 0.7
      ? Math.round(off / 100)
      : 0;
  }
  // Bent before it is picked: only sure when it lands outside the bend.
  return bend && (bend.got < -0.5 || bend.got > bend.goal + 1.2)
    ? Math.round(bend.got - bend.goal)
    : 0;
}

const cents = (v) => Math.round(Math.abs(v)) + " cents";
// What to change, worst first. `push` turns semitones into millimetres.
export function tips(notes, push) {
  const list = [];
  for (const r of notes) {
    const n = r.note,
      add = (weight, text) => list.push([weight, text]);
    if (r.wrong) continue;
    if (r.bend) {
      const off = (r.bend.got - r.bend.goal) * 100;
      if (Math.abs(off) > 14) {
        const mm = push
          ? (push(n, n.top) - push(n, Math.max(0.05, r.bend.got))) * 1000
          : 0;
        add(
          Math.abs(off) * 1.5,
          (off < 0 ? "Monte le bend de " : "Relâche le bend de ") +
            cents(off) +
            (Math.abs(mm) >= 0.8
              ? ", environ " +
                Math.abs(mm).toFixed(Math.abs(mm) < 2 ? 1 : 0) +
                " mm " +
                (off < 0 ? "de plus" : "de moins")
              : ""),
        );
      } else if (r.bend.slow > 0.09)
        add(
          35,
          "Atteins le haut du bend " +
            Math.round(r.bend.slow * 1000) +
            " ms plus tôt",
        );
    }
    if (r.vib) {
      const { rate, depth } = r.vib;
      if (depth < 12) add(42, "Ajoute du vibrato : la note bouge à peine");
      else {
        if (rate < 4)
          add(
            40,
            "Accélère ton vibrato de " +
              rate.toFixed(1) +
              " à environ 5,5 Hz",
          );
        if (rate > 8)
          add(
            30,
            "Ralentis ton vibrato de " + rate.toFixed(1) + " à environ 5,5 Hz",
          );
        if (depth > 62)
          add(
            depth * 0.7,
            "Réduis ton vibrato de ±" +
              Math.round(depth) +
              " à environ ±40 cents",
          );
      }
    }
    if (r.pitch < 0.15) {
      if (!r.bend) add(70, "miss");
      continue;
    }
    if (n.chord) {
      if (r.pitch < 0.75) add(45, "Laisse sonner chaque corde de l’accord");
    } else if (!n.top && Math.abs(r.off ?? 0) > 22 && Math.abs(r.off) < 90)
      add(
        Math.abs(r.off),
        r.off > 0
          ? "Appuie moins fort : ça sonne " + cents(r.off) + " trop haut"
          : "Vérifie l’accordage : ça sonne " + cents(r.off) + " trop bas",
      );
    if (Math.abs(r.late ?? 0) > 0.05)
      add(
        Math.abs(r.late) * 500,
        (r.late > 0 ? "Entre " : "Attends ") +
          Math.round(Math.abs(r.late) * 1000) +
          " ms " +
          (r.late > 0 ? "plus tôt" : "plus longtemps"),
      );
  }
  const missed = list.filter(([, t]) => t === "miss").length,
    out = list.filter(([, t]) => t !== "miss"),
    wrong = notes.filter((r) => r.wrong);
  if (wrong.length) {
    const [{ note, wrong: off }] = wrong;
    out.push([
      70 + wrong.length * 12,
      (wrong.length > 1 ? wrong.length + " fausses notes : " : "Tu as joué ") +
        noteName(note.midi + off) +
        " au lieu de " +
        noteName(note.midi),
    ]);
  }
  if (missed)
    out.push([
      60 + missed * 12,
      missed === notes.length
        ? notes.length > 1
          ? "Aucune de ces notes n’est passée"
          : "Cette note n’est pas passée"
        : missed + (missed > 1 ? " notes ne sont pas passées" : " note n’est pas passée"),
    ]);
  out.sort((a, b) => b[0] - a[0]);
  return [...new Set(out.map(([, t]) => t))];
}

const moved = (n, by) => ({
  ...{ ...n, midi: n.midi + by },
  chord: n.chord?.map((m) => m + by),
});
// A guitar in another tuning, or a hand that starts on the wrong fret, moves
// every note alike. By how many semitones, or 0.
function shiftOf(track, notes, lag, pcm, rate) {
  const { hop, midi } = track,
    tones = notes.map((n) => (n.chord ? Math.min(...n.chord) : n.midi));
  if (notes.length < 3 || new Set(tones).size < 2) return 0;
  const powers = notes.map(
      (n) => n.chord && chordPower(pcm, rate, n.at + lag, n.long),
    ),
    fit = (by) => {
      const list = notes.map((n) => moved(n, by)),
        late = list.some((n) => !n.chord) ? align(track, list) : lag;
      return mean(
        list.map((n, i) => {
          if (n.chord) return chordMatch(powers[i], n.chord);
          let hit = 0,
            all = 0;
          for (let u = 0.04; u < Math.min(n.long, 0.5); u += 0.024, all++) {
            const m = midi[Math.round((n.at + late + u) / hop)];
            if (Math.abs(errorAt(m, n.midi + n.pull(u / n.long))) < 45) hit++;
          }
          return all ? hit / all : 0;
        }),
      );
    };
  let best = 0,
    most = Math.max(0.55, fit(0) + 0.3);
  for (const by of [-1, 1, -2, 2, -3, 3, -4, 4, -5, 5]) {
    const share = fit(by);
    if (share > most) [best, most] = [by, share];
  }
  return best;
}

function compare(track, groups, { pcm, rate, push }) {
  const notes = groups.flatMap((g) => g.notes),
    lag = align(track, notes),
    // Whether no other note is due closer to this moment
    own = (n) => (s) =>
      notes.every(
        (o) => Math.abs(o.at + lag - s) >= Math.abs(n.at + lag - s) - 1e-6,
      ),
    parts = groups.map((g) => {
      const marks = g.notes.map((n) => judge(n, track, lag, pcm, rate, own(n))),
        weight = marks.map((r) => Math.sqrt(clamp(r.note.long, 0.08, 1.5)));
      return {
        ...{ name: g.name, first: g.first, notes: marks },
        score:
          marks.reduce((a, r, i) => a + r.score * weight[i], 0) /
          weight.reduce((a, b) => a + b, 0),
        tips: tips(marks, push),
      };
    }),
    size = parts.map((p) => p.notes.length + 1);
  return {
    ...{ lag, parts },
    score: parts.length
      ? parts.reduce((a, p, i) => a + p.score * size[i], 0) /
        size.reduce((a, b) => a + b, 0)
      : 0,
  };
}

// groups: [{ name, notes }]. `move` is how far off the whole take is, in
// semitones. The rest is judged as if it were not.
export function grade({ pcm, rate, groups, push, range }) {
  const track = trackPitch(pcm, rate, range),
    all = groups.flatMap((g) => g.notes);
  let r = compare(track, groups, { pcm, rate, push });
  const move = r.score < 0.5 ? shiftOf(track, all, r.lag, pcm, rate) : 0;
  if (move)
    r = compare(
      track,
      groups.map((g) => ({ ...g, notes: g.notes.map((n) => moved(n, move)) })),
      { pcm, rate, push },
    );
  const late = r.parts
    .flatMap((p) => p.notes)
    .filter((m) => m.late != null && m.pitch > 0.3)
    .map((m) => m.late);
  return {
    ...{ track, ...r, move },
    spread: late.length ? mean(late.map(Math.abs)) : null,
    heard: track.midi.some((m) => m === m),
  };
}

// A believable learner, for showing what a scored take looks like: bends that
// stop short, a wide slow vibrato, loose timing and a fluffed note now and then.
// Always the same for the same notes.
export function demoVoices(notes, { flaws = 1, seed = 11 } = {}) {
  let s = seed;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647 - 0.5;
  r();
  return notes.flatMap((n) => {
    const late = flaws * (r() * 0.15 + 0.012),
      short = n.top ? 1 - (flaws * (0.42 + r() * 0.3)) / Math.max(1, n.top) : 1,
      off = flaws * r() * 0.3,
      fluff = !n.top && !n.vib && r() > 0.5 - flaws * 0.13,
      long = n.long * (fluff ? 0.3 : 1 - flaws * 0.04),
      voice = (midi) => ({
        ...{ at: Math.max(0, n.at + late), long, soft: !!n.leg },
        midi: (t) => {
          const u = clamp(t / n.long, 0, 1),
            wob =
              n.vib && flaws
                ? 0.84 *
                  flaws *
                  Math.sin(2 * Math.PI * 4.1 * t) *
                  clamp((t - 0.16) * 5, 0, 1)
                : 0,
            pull = n.vib && flaws ? n.line(u) : n.pull(u);
          return midi + off + pull * (pull > 0 ? short : 1) + wob;
        },
      });
    return n.chord ? n.chord.map(voice) : [voice(n.midi + (fluff ? -1 : 0))];
  });
}
