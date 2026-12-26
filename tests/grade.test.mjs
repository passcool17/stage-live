import test from "node:test";
import assert from "node:assert/strict";
import { trackPitch, vibrato, pluck } from "../src/pitch.mjs";
import { grade, demoVoices } from "../src/grade.mjs";

const RATE = 44100;
const plain = (at, long, midi, more = {}) => ({
  ...{ at, long, midi, pull: () => 0, line: () => 0 },
  ...more,
});
const ramp = (top) => (u) => Math.min(top, (u / 0.25) * top);
const phrase = () => [
  plain(0.3, 0.9, 62, { top: 2, pull: ramp(2), line: ramp(2) }),
  plain(1.2, 0.2, 69),
  plain(1.4, 0.2, 67),
  plain(1.6, 0.2, 64, { leg: "P" }),
  plain(1.8, 0.8, 60, {
    vib: true,
    pull: (u) => 0.25 * Math.sin(2 * Math.PI * 5.6 * u * 0.8),
  }),
];
const group = (notes) => [
  { name: "Bend", notes: notes.slice(0, 1) },
  { name: "Run", notes: notes.slice(1, 4) },
  { name: "Vibrato", notes: notes.slice(4) },
];
const play = (notes, { late = 0, sharp = 0, bend = 1, wob = null } = {}) =>
  pluck(
    notes.map((n) => ({
      ...{ at: n.at + late, long: n.long, soft: !!n.leg },
      midi: (t) =>
        n.midi +
        sharp +
        (n.vib && wob
          ? wob[1] * Math.sin(2 * Math.PI * wob[0] * t)
          : n.pull(Math.min(1, t / n.long)) * (n.top ? bend : 1)),
    })),
    3.2,
    RATE,
  );

test("pitch is found to within a few cents over the guitar's range", () => {
  for (const midi of [40, 45, 52.31, 59, 64.5, 71, 76.2, 81, 88]) {
    const { midi: heard, hop } = trackPitch(
      pluck([{ at: 0.1, long: 0.7, midi: () => midi }], 1, RATE),
      RATE,
    );
    const mid = [...heard.slice(0.25 / hop, 0.7 / hop)];
    const err = Math.max(...mid.map((m) => Math.abs(m - midi) * 100));
    assert(err < 5, "MIDI " + midi + " is off by " + err.toFixed(1) + " cents");
  }
});

test("silence and noise have no pitch", () => {
  const { midi, starts } = trackPitch(new Float32Array(RATE), RATE);
  assert(midi.every(Number.isNaN) && !starts.length);
  let s = 5;
  const hiss = Float32Array.from(
    { length: RATE },
    () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 0.4,
  );
  const found = [...trackPitch(hiss, RATE).midi].filter((m) => m === m);
  assert(
    found.length < 8,
    found.length + " frames of noise were given a pitch",
  );
});

test("vibrato speed and width are measured", () => {
  const hop = 0.006,
    wave = Float32Array.from(
      { length: 160 },
      (_, i) => 64 + 0.4 * Math.sin(2 * Math.PI * 5 * i * hop),
    ),
    { rate, depth } = vibrato(wave, hop);
  assert(
    Math.abs(rate - 5) < 0.3 && Math.abs(depth - 40) < 6,
    rate + " " + depth,
  );
});

test("a faithful take scores high, whatever the delay of the microphone", () => {
  const notes = phrase();
  for (const late of [0, 0.09, 0.21]) {
    const r = grade({
      ...{ pcm: play(notes, { late }), rate: RATE },
      groups: group(notes),
    });
    assert(r.score > 0.9, "scored " + r.score + " with a delay of " + late);
    assert(Math.abs(r.lag - late) < 0.02, "delay read as " + r.lag);
  }
});

test("a flat bend and a wide, slow vibrato are named with their amounts", () => {
  const notes = phrase(),
    pcm = play(notes, { late: 0.05, bend: 0.7, wob: [3.4, 0.8] }),
    r = grade({ pcm, rate: RATE, groups: group(notes) });
  const [bend, run, vib] = r.parts;
  assert.equal(r.parts.toSorted((a, b) => a.score - b.score)[0], bend);
  const short = +/Monte le bend de (\d+) cents/.exec(bend.tips[0])[1];
  assert(Math.abs(short - 60) < 9, bend.tips[0]);
  assert(run.score > 0.88, "the run was fine: " + run.score);
  assert(vib.tips.some((t) => /Accélère ton vibrato de 3\.[2-6]/.test(t)));
  assert(vib.tips.some((t) => /Réduis ton vibrato de ±(7|8)\d/.test(t)));
});

test("missed and wrong notes cost marks", () => {
  const notes = phrase(),
    silent = grade({
      ...{ pcm: new Float32Array(RATE * 3), rate: RATE },
      groups: group(notes),
    });
  assert.equal(silent.score, 0);
  assert.equal(silent.heard, false);
  const others = notes.map((n, i) => ({
      ...n,
      midi: n.midi + [3, 1, -2, 4, 2][i],
    })),
    wrong = grade({ pcm: play(others), rate: RATE, groups: group(notes) });
  assert(wrong.score < 0.3, "wrong notes scored " + wrong.score);
  assert.equal(wrong.move, 0);
  const gap = play(notes.filter((_, i) => i !== 2)),
    r = grade({ pcm: gap, rate: RATE, groups: group(notes) });
  assert(r.parts[1].tips.some((t) => /1 note n’est pas passée/.test(t)));
});

test("a wrong note is named, also when it is bent", () => {
  const notes = phrase(),
    tips = (i, by) => {
      const played = notes.map((n, j) =>
          i === j ? { ...n, midi: n.midi + by } : n,
        ),
        r = grade({ pcm: play(played), rate: RATE, groups: group(notes) });
      return r.parts.flatMap((p) => p.tips);
    };
  assert(tips(1, 2).includes("Tu as joué B4 au lieu de A4"));
  assert(tips(0, -3).includes("Tu as joué B3 au lieu de D4"));
  // The bend is short here, not the note wrong.
  const short = grade({
    ...{ pcm: play(notes, { bend: 0.5 }), rate: RATE },
    groups: group(notes),
  });
  assert.match(short.parts[0].tips[0], /^Monte le bend de (9|10)\d cents/);
});

test("a guitar in another tuning is told so and still scored", () => {
  const notes = phrase();
  for (const by of [-2, -1, 1]) {
    const r = grade({
      ...{ pcm: play(notes, { sharp: by, late: 0.08 }), rate: RATE },
      groups: group(notes),
    });
    assert.equal(r.move, by);
    assert(r.score > 0.9, by + " semitones off scored " + r.score);
  }
  // One note alone cannot tell a tuning from a wrong fret.
  const pull = (u) => Math.min(2, Math.max(0, u - 0.25) * 8),
    one = [plain(0.3, 0.9, 62, { top: 2, pull, line: pull })],
    r = grade({
      ...{ pcm: play(one, { sharp: 1 }), rate: RATE },
      groups: [{ name: "Bend", notes: one }],
    });
  assert.equal(r.move, 0);
  assert.deepEqual(r.parts[0].tips, ["Tu as joué D♯4 au lieu de D4"]);
});

test("power chords are recognised", () => {
  const notes = [0, 1, 2, 3].map((i) =>
      plain(0.3 + i * 0.5, 0.45, 40 + i * 2, {
        chord: [40 + i * 2, 47 + i * 2, 52 + i * 2],
      }),
    ),
    say = (up) =>
      pluck(
        notes.flatMap((n, i) =>
          n.chord.map((m) => ({
            at: n.at,
            long: n.long,
            midi: () => m + up[i],
          })),
        ),
        2.6,
        RATE,
      ),
    run = (...up) =>
      grade({ pcm: say(up), rate: RATE, groups: [{ name: "x", notes }] });
  const right = run(0, 0, 0, 0),
    wrong = run(1, -2, 3, -1),
    low = run(-1, -1, -1, -1);
  assert(right.score > 0.85 && !right.move, "right chords: " + right.score);
  assert(wrong.score < 0.55 && !wrong.move, "wrong chords: " + wrong.score);
  assert(low.score > 0.85 && low.move === -1, "tuned down: " + low.score);
});

test("the demo take is repeatable and leaves something to work on", () => {
  const notes = phrase(),
    take = () => pluck(demoVoices(notes), 3.2, RATE),
    r = grade({ pcm: take(), rate: RATE, groups: group(notes) });
  assert.deepEqual(take(), take());
  assert(r.score > 0.35 && r.score < 0.92, "demo scored " + r.score);
  assert(r.parts[0].tips.length);
});
