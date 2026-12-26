import test from "node:test";
import assert from "node:assert/strict";
import { readTab } from "../src/texttab.mjs";

const lick = `Title: Test lick
Tempo: 120

e|-----------------|-5--------------7-|
B|-5h8p5-----------|-5--------------8-|
G|-------7b9r7-5~--|-5--------------0-|
D|-----------------|------------------|
A|-----------------|------------------|
E|-----------------|------------------|`;
const notes = (s) => s.tracks[0][3];

test("reads strings low to high with legato, bends and vibrato", () => {
  const s = readTab(lick, "x.txt");
  assert.equal(s.name, "Test lick");
  assert.deepEqual(s.tracks[0][2], [40, 45, 50, 55, 59, 64]);
  assert.equal(s.bars.length, 2);
  assert.equal(s.dur, 4000);
  const n = notes(s).filter((e) => e[0] < 2000);
  assert.deepEqual(
    n.map((e) => [e[2], e[3]]),
    [
      [4, 5],
      [4, 8],
      [4, 5],
      [3, 7],
      [3, 5],
    ],
  );
  assert.equal(n[1][5].j, "H");
  assert.equal(n[2][5].j, "P");
  assert.equal(Math.max(...n[3][5].b.filter((_, i) => i % 2)), 4);
  assert.equal(n[3][5].b.at(-1), 0);
  assert.equal(n[4][5].v, 1);
});
test("chords share an onset and every note fits before the next on its string", () => {
  const all = notes(readTab(lick));
  assert.equal(all.filter((e) => e[0] === 2000).length, 3);
  for (const e of all)
    for (const o of all)
      if (o !== e && o[2] === e[2] && o[0] > e[0]) assert(e[0] + e[1] <= o[0]);
});
test("slides, taps, harmonics, mutes and bend spellings", () => {
  const s = readTab(`
         PM------
e|--5/7------------|--<12>---t12p5-----|
B|-----------------|-------------------|
G|-----------------|--7b---7bf---7b1/2-|
D|-----------------|-------------------|
A|---------x-x-----|-------------------|
E|---------0-0-----|-------------------|`);
  const n = notes(s);
  assert.equal(n[0][5].d, 2);
  assert.equal(n[1][5].j, "L");
  assert(n.some((e) => e[3] === -1));
  assert(n.some((e) => e[3] === 0 && e[4] < 0));
  assert(n.some((e) => e[3] === 12 && e[5]?.h === "NH"));
  assert(n.some((e) => e[3] === 12 && e[5]?.a === "tapping"));
  assert.deepEqual(
    n
      .filter((e) => e[5]?.b)
      .map((e) => Math.max(...e[5].b.filter((_, i) => i % 2))),
    [4, 4, 2],
  );
});
test("duration letters override spacing", () => {
  const s = readTab(`tempo: 60
   q   e e h
e|-5---7-8-5----|
B|--------------|
G|--------------|
D|--------------|
A|--------------|
E|--------------|`);
  assert.deepEqual(
    notes(s).map((e) => e[0]),
    [0, 1000, 1500, 2000],
  );
  assert.deepEqual(s.warnings, []);
});
test("tunings, capo, bass and bad input", () => {
  const tab = (l) => l.map((x) => x + "|--0--2--3--|").join("\n");
  assert.deepEqual(
    readTab(tab(["e", "B", "G", "D", "A", "D"])).tracks[0][2][0],
    38,
  );
  assert.deepEqual(
    readTab("Capo 2\n" + tab(["e", "B", "G", "D", "A", "E"])).tracks[0][2][0],
    42,
  );
  const bass = readTab(tab(["G", "D", "A", "E"])).tracks[0];
  assert.deepEqual([bass[1], bass[2]], [1, [28, 33, 38, 43]]);
  assert.throws(() => readTab("just some words"), /Aucune tablature trouvée/);
  assert.throws(() => readTab(" "), /non vide/);
});
