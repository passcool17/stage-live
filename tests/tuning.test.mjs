import test from "node:test";
import assert from "node:assert/strict";
import {
  Tuner,
  advice,
  changes,
  changeWords,
  spell,
  tuningName,
  tunings,
  usual,
  whichString,
} from "../src/tuning.mjs";
import { exact, pluck } from "../src/pitch.mjs";

const E = usual(6),
  DROP = [38, 45, 50, 55, 59, 64],
  by = (n) => E.map((m) => m + n);

test("tunings have the names guitarists use", () => {
  assert.equal(tuningName(E), "");
  assert.equal(tuningName(DROP), "Drop D");
  assert.equal(tuningName(by(-1)), "1 demi-ton plus bas");
  assert.equal(tuningName(DROP.map((m) => m - 2)), "Drop C");
  assert.equal(tuningName([38, 43, 50, 55, 59, 62]), "Open G");
  assert.equal(tuningName([26, 33, 38, 43]), "Drop D");
  // A slide part with two G strings: no name, so it is spelled out
  assert.equal(tuningName([40, 45, 50, 55, 55, 64]), "E A D G G E");
  for (const n of [4, 5, 6, 7]) {
    const all = tunings(n).flatMap(([, list]) => list);
    assert(all.every((t) => t.length === n));
    assert.equal(new Set(all.map(String)).size, all.length, "none twice");
    assert.equal(
      all[0],
      all.find((t) => !tuningName(t)),
      "the usual first",
    );
  }
});

test("says in words which strings to change", () => {
  assert.equal(changeWords(E, DROP), "Corde 6 plus bas d’un ton, E à D");
  assert.equal(changeWords(DROP, E), "Corde 6 plus haut d’un ton, D à E");
  assert.equal(changeWords(E, by(-1)), "Toutes les cordes plus bas d’un demi-ton");
  assert.equal(changeWords(by(-1), E), "Toutes les cordes plus haut d’un demi-ton");
  assert.equal(
    changeWords(E, [38, 45, 50, 55, 59, 62]),
    "Corde 6 plus bas d’un ton, E à D; corde 1 plus bas d’un ton, E à D",
  );
  assert.equal(
    changeWords(E, [38, 43, 50, 55, 59, 62]),
    "Les cordes 6, 5 et 1 changent : accorde-toi en D G D G B D",
  );
  assert.equal(changeWords(E, E), "");
  assert.equal(changes(E, DROP).length, 1);
  assert.equal(spell(DROP), "D A D G B E");
});

test("every string keeps its letter on a guitar tuned down a half step", () => {
  assert.equal(spell(by(-1)), "E♭ A♭ D♭ G♭ B♭ E♭");
  assert.equal(spell(usual(4).map((m) => m - 1)), "E♭ A♭ D♭ G♭");
  assert.equal(spell(by(-3)), "C♯ F♯ B E G♯ C♯");
  assert.equal(spell(DROP.map((m) => m - 1)), "C♯ G♯ C♯ F♯ A♯ D♯");
  assert.equal(
    changeWords([39, ...by(-1).slice(1)], [...by(-1).slice(0, 5), 64]),
    "Corde 1 plus haut d’un demi-ton, E♭ à E",
  );
});

test("knows which string it hears, also halfway to another tuning", () => {
  // Low E on its way down to D, never taken for the A string
  for (const m of [40, 39.4, 39, 38.5, 38, 37.5])
    assert.equal(whichString(m, DROP, E), 0, "at " + m);
  assert.equal(whichString(45, DROP, E), 1);
  E.forEach((m, i) => {
    for (const off of [-0.8, 0, 0.8])
      assert.equal(whichString(m + off, E, E), i);
  });
  // A whole guitar going down a step: each string stays itself.
  by(-2).forEach((m, i) =>
    [0, 0.5, 1, 1.5, 2].forEach((left) =>
      assert.equal(whichString(m + left, by(-2), E), i, i + " " + left),
    ),
  );
  assert.equal(whichString(90, E, E), -1, "a whistle is no string");
});

test("a string turned up to pitch is followed, then ticked off once", () => {
  const t = new Tuner(DROP, E),
    ticks = [];
  let last;
  // From E down to D in three seconds, then it stays
  for (let at = 0; at < 5; at += 1 / 60) {
    last = t.hear(at < 3 ? 40 - (2 * at) / 3 : 38.01, at);
    if (last?.tuned) ticks.push(at);
    if (at > 1 && at < 2.8) {
      assert.equal(last.i, 0);
      assert.equal(last.turning, -1, "it is being loosened");
    }
  }
  assert.equal(ticks.length, 1);
  assert(ticks[0] > 3 && ticks[0] < 4.2, "ticked at " + ticks[0]);
  assert(Math.abs(last.cents - 1) < 0.5 && t.done[0] && !t.ready);
  // One stray reading is no reason to look at another string.
  assert.equal(t.hear(59, 5.02).i, 0);
  assert.equal(t.hear(38.01, 5.04).i, 0);
  // Silence keeps the picture but not as something heard now.
  for (let at = 5.1; at < 6; at += 1 / 60) last = t.hear(NaN, at);
  assert.equal(last.live, false);
  // The other five
  for (let i = 1; i < 6; i++)
    for (let at = 10 * i; at < 10 * i + 1.5; at += 1 / 60) t.hear(DROP[i], at);
  assert(t.ready);
  // Turned away again
  for (let at = 100; at < 101; at += 1 / 60) t.hear(DROP[2] - 0.3, at);
  assert(!t.ready && !t.done[2]);
});

test("a string chosen by hand stays chosen", () => {
  const t = new Tuner(E, E);
  t.hold(0);
  let r;
  // Small speakers and microphones lose the lowest partial.
  for (let at = 0; at < 1; at += 1 / 60) r = t.hear(52.1, at);
  assert.equal(r.i, 0);
  assert(Math.abs(r.cents - 10) < 1e-6);
});

test("the advice always leads towards the note", () => {
  for (const c of [-240, -100, -60, -20, -9, -5]) {
    const [words, way] = advice(c);
    assert.equal(way, 1, c + ": " + words);
  }
  for (const c of [240, 100, 60, 20, 9, 5]) assert.equal(advice(c)[1], -1);
  assert.deepEqual(advice(-200)[0], "Tends d’un ton");
  assert.deepEqual(advice(2), ["Accordée", 0]);
  // Turned the wrong way it says so; turned the right way it does not nag.
  assert.deepEqual(advice(-40, -1), ["Dans l’autre sens", 1]);
  assert.notEqual(advice(-40, 1)[0], "Dans l’autre sens");
});

test("a steady string is measured to a cent", () => {
  for (const midi of [28, 33.07, 38, 40.21, 45, 50, 55, 59.4, 64]) {
    const hz = (m) => 440 * 2 ** ((m - 69) / 12),
      pcm = pluck([{ at: 0, long: 2, midi: () => midi }], 1.2, 48000),
      got = exact(pcm.subarray(-32768), 48000, hz(midi + 0.12)),
      off = 1200 * Math.log2(got / hz(midi));
    assert(Math.abs(off) < 1, midi + " is off by " + off.toFixed(2));
  }
});
