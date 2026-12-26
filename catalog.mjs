import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, basename } from "node:path";
import { readScore } from "./src/score.mjs";
import { readTab } from "./src/texttab.mjs";

const readable = /\.(gp[345x]?|tab|txt)$/i;

export const examples = [
  "Glass Circuit",
  "Low Orbit",
  "Copper Rain",
  "Fault Lines",
].map((title) => "examples/" + title + ".gp5").concat([
  "examples/Jeux interdits.txt",
  "examples/Bourree en mi mineur.txt",
  "examples/Greensleeves.txt",
  "examples/Blues 12 mesures en Mi.txt",
  "examples/House of the Rising Sun.txt",
  "examples/Etude rock en power chords.txt",
  "examples/Lagrima.txt",
  "examples/Malaguena.txt",
  "examples/Canon en re.txt",
  "examples/Prelude en do.txt",
  "examples/Scarborough Fair.txt",
  "examples/Amazing Grace.txt",
  "examples/Ode a la joie.txt",
  "examples/Riffs Drop D.txt",
  "examples/Palm-mute gallop.txt",
  "examples/Gamme pentatonique rock.txt",
  "examples/Étude shred alterné.txt",
  "examples/Asturias (Albéniz).txt",
  "examples/Capricho Árabe (Tárrega).txt",
  "examples/Étude en si mineur (Fernando Sor).txt",
  "examples/Sonate au clair de lune (Beethoven).txt",
  "examples/Travis picking.txt",
  "examples/Arpèges mineurs.txt",
  "examples/Blues acoustique.txt",
  "examples/Valse acoustique.txt",
  "examples/Whiskey in the Jar.txt",
  "examples/Danny Boy.txt",
  "examples/Drunken Sailor.txt",
  "examples/Foggy Dew.txt",
]);

export function collect(inputs) {
  const paths = [];
  for (const input of inputs) {
    if (statSync(input).isDirectory()) {
      for (const item of readdirSync(input, { withFileTypes: true }).sort(
        (a, b) => a.name.localeCompare(b.name),
      )) {
        if (item.isFile() && readable.test(item.name))
          paths.push(join(input, item.name));
      }
    } else if (readable.test(input)) paths.push(input);
    else throw Error("Expected a Guitar Pro file, text tab or folder.");
  }
  if (!paths.length)
    throw Error("No Guitar Pro files found. Subfolders are not scanned.");
  return paths;
}

export function catalog(paths) {
  const songs = new Map();
  for (const path of paths) {
    if (statSync(path).size > 8388608)
      throw Error("File over 8 MiB: " + basename(path));
    const data = readFileSync(path);
    const id = createHash("sha256").update(data).digest("hex");
    if (songs.has(id)) continue;
    try {
      const score = /\.(tab|txt)$/i.test(path)
        ? readTab(data.toString("utf8"), basename(path))
        : readScore(data, basename(path));
      score.id = id;
      score.format = examples.includes(path) ? "Démo originale" : score.format;
      songs.set(id, score);
    } catch (e) {
      throw Error("Cannot read " + basename(path) + ": " + e.message);
    }
  }
  return Array.from(songs.values());
}
export function summary(s) {
  return {
    name: s.name,
    artist: s.artist,
    durationMs: s.dur,
    bars: s.bars.length,
    sections: s.bars
      .filter((b) => b[4])
      .map((b) => ({ startMs: b[0], name: b[4] })),
    parts: s.tracks.map(([name, kind, tune, events]) => ({
      name,
      type: ["guitar", "bass", "drums", "keys"][kind],
      tuning: tune,
      notes: events.length,
    })),
    warnings: s.warnings,
  };
}
