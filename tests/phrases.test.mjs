import test from "node:test";
import assert from "node:assert/strict";
import { catalog, examples } from "../catalog.mjs";
import { readTab } from "../src/texttab.mjs";
import {
  attacks,
  bendTop,
  findPhrases,
  splitGroups,
  tuningName,
  worth,
} from "../src/phrases.mjs";

const tab = (g, b = "") => {
  const line = (s, x) => s + "|" + (x || g.replace(/[^|]/g, "-")) + "|";
  return readTab(
    ["Tempo: 100", ""]
      .concat(line("e"), line("B", b), line("G", g))
      .concat(line("D"), line("A"), line("E"))
      .join("\n"),
  );
};
const names = (score) => findPhrases(score, score.tracks[0]).map((p) => p.name);

test("phrases cover every note once, in order, a few bars at a time", () => {
  for (const song of catalog(examples))
    for (const track of song.tracks) {
      const list = findPhrases(song, track);
      let last = -1;
      for (const p of list) {
        assert(p.from > last && p.to >= p.from && p.to - p.from < 4);
        assert.equal(p.start, song.bars[p.from][0]);
        assert.equal(p.end, song.bars[p.to + 1]?.[0] ?? song.dur);
        assert(p.name && !/undefined|NaN/.test(p.name), p.name);
        // A named section starts a new phrase.
        for (let i = p.from + 1; i <= p.to; i++) assert(!song.bars[i][4]);
        last = p.to;
      }
      for (const [t] of track[3])
        assert.equal(
          list.filter((p) => t >= p.start - 1 && t < p.end - 1).length,
          1,
          song.name + ", " + track[0] + " at " + t,
        );
      // Repeats share a name and are counted.
      for (const p of list)
        assert.equal(p.times, list.filter((q) => q.id === p.id).length);
    }
});

test("a phrase is named after what is played", () => {
  assert.match(names(tab("-7b9---7---5---7-"))[0], /^Bend d’ouverture/);
  assert.match(names(tab("-5h7-5h7-5h7-5h7-"))[0], /^Hammer-ons/);
  assert.match(names(tab("-9---7---5---2---"))[0], /descent/i);
  assert.match(names(tab("-5---5---5---5---", "-5---5---5---5---"))[0], /Accords de puissance/);
});

test("a take is scored in groups that keep every note once", () => {
  for (const song of catalog(examples))
    for (const [, kind, tune, events] of song.tracks) {
      if (kind > 1) continue;
      for (const p of findPhrases(song, ["", kind, tune, events])) {
        const all = attacks(events, tune, p.start - 1, p.end - 1),
          groups = splitGroups(all),
          real = all.filter((a) => !a.notes.every((n) => n.dead));
        assert.deepEqual(groups.flat(), real);
        assert(groups.length <= 6);
      }
    }
});

test("a varied line holds more to learn than a long strum", () => {
  const bars = Array(6).fill("-5---5---5---5---").join("|"),
    strum = tab(bars, bars),
    lead = tab("-5h7-7b9-7p5-3---|-2---5~--7---9---");
  assert(worth(lead, lead.tracks[0]) > 3 * worth(strum, strum.tracks[0]));
  for (const song of catalog(examples))
    for (const track of song.tracks)
      assert.equal(worth(song, track) > 0, track[1] < 2, track[0]);
});

test("tunings have names", () => {
  const usual = [40, 45, 50, 55, 59, 64],
    down = (n) => usual.map((m) => m - n);
  assert.equal(tuningName(usual), "");
  assert.equal(tuningName([28, 33, 38, 43]), "");
  assert.equal(tuningName(down(1)), "1 demi-ton plus bas");
  assert.equal(tuningName([38, ...usual.slice(1)]), "Drop D");
  assert.equal(tuningName([37, ...down(1).slice(1)]), "Drop C♯");
  assert.equal(tuningName([38, 45, 50, 55, 57, 62]), "DADGAD");
  assert.equal(tuningName([]), "");
});

test("bends are read in semitones", () => {
  assert.equal(bendTop({ b: [0, 0, 500, 4, 1000, 0] }), 2);
  assert.equal(bendTop({ v: 1 }), 0);
  assert.equal(bendTop(), 0);
});
