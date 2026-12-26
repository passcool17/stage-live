import { test } from "node:test";
import assert from "node:assert/strict";
import { catalog, collect, examples, summary } from "../catalog.mjs";
test("a personal build adds selected tabs without duplicates", () => {
  const songs = catalog([...examples, ...collect(["tests", "examples"])]);
  assert.deepEqual(
    songs.map((s) => s.name),
    ["Glass Circuit", "Low Orbit", "Copper Rain", "Fault Lines", "Jeux interdits", "Bourrée en mi mineur", "Greensleeves", "Blues 12 mesures en Mi", "House of the Rising Sun", "Étude rock en power chords", "Lágrima", "Malagueña", "Canon en ré", "Prélude en do", "Scarborough Fair", "Amazing Grace", "Ode à la joie", "Riffs Drop D", "Palm-mute gallop", "Gamme pentatonique rock", "Étude shred alterné", "Asturias (Albéniz)", "Capricho Árabe (Tárrega)", "Étude en si mineur (Fernando Sor)", "Sonate au clair de lune (Beethoven)", "Travis picking", "Arpèges mineurs", "Blues acoustique", "Valse acoustique", "Whiskey in the Jar", "Danny Boy", "Drunken Sailor", "Foggy Dew", "Relay"],
  );
  assert.equal(songs[1].tracks[0][2].length, 7);
  assert.equal(songs[1].tracks[1][2].length, 5);
  assert.deepEqual(songs[2].bars[0].slice(1, 3), [6, 8]);
  assert.deepEqual(songs[3].bars[0].slice(1, 3), [7, 8]);
  assert.equal(summary(songs[3]).parts[0].type, "drums");
  assert.equal(summary(songs[2]).parts[3].type, "keys");
  assert.throws(() => collect(["src"]), /No Guitar Pro/);
  assert.throws(() => collect(["LICENSE"]), /Guitar Pro/);
});
