import { Settings, importer, midi } from "@coderline/alphatab";
const limit = (n, a, b) => Math.max(a, Math.min(n, b));
const cleanText = (text) =>
  String(text || "")
    .replace(/[\x00-\x1f]/g, " ")
    .trim()
    .slice(0, 80);
// "Player | Gear | Role" hides the role in a menu. Put it first.
const partName = (text) => {
  const bits = String(text || "")
    .split(" | ")
    .map((s) => s.trim())
    .filter(Boolean);
  if (bits.length < 2) return cleanText(text);
  const role = bits.at(-1);
  return cleanText(role.length > 20 ? role : role + " · " + bits[0]);
};
// Some charts put one chord note far out of reach although a free string has the
// same pitch under the hand. Move it there, as a player would.
function withinReach(events, tune) {
  let moved = 0;
  for (let i = 0, j; i < events.length; i = j) {
    for (j = i + 1; j < events.length && events[j][0] === events[i][0];) j++;
    const chord = events.slice(i, j),
      held = chord.filter((e) => e[3] > 0).sort((a, b) => a[3] - b[3]);
    if (held.length < 2 || held.at(-1)[3] - held[0][3] <= 6) continue;
    const mid = held[held.length >> 1][3],
      far = held.reduce((a, b) =>
        Math.abs(b[3] - mid) > Math.abs(a[3] - mid) ? b : a,
      ),
      rest = held.filter((e) => e !== far).map((e) => e[3]);
    const low = Math.min(...rest),
      high = Math.max(...rest);
    if (high - low > 6 || far[5]?.b) continue;
    const pitch = tune[far[2]] + far[3];
    const spot = tune
      .map((open, s) => [s, pitch - open])
      .filter(
        ([s, f]) =>
          f > 0 &&
          Math.max(high, f) - Math.min(low, f) <= 4 &&
          !chord.some((e) => e[2] === s),
      )[0];
    if (!spot) continue;
    [far[2], far[3]] = spot;
    moved++;
  }
  return moved;
}
const curve = (points) =>
  points.map((p) => [Math.round((p.offset * 1000) / 60), p.value]).flat();

// alphaTab expands repeats and alternate endings. Convert the played timeline
// to milliseconds, integrating tempo changes before computing note lengths.
function timeline(score, settings) {
  const handler = new midi.AlphaSynthMidiFileHandler(new midi.MidiFile());
  const generator = new midi.MidiFileGenerator(score, settings, handler);
  generator.generate();
  const played = generator.tickLookup.masterBars;
  if (!played.length || played.length > 4000)
    throw Error("Durée de partition non prise en charge.");
  const changes = [{ tick: 0, ms: 0, bpm: score.tempo || 120 }];
  for (const bar of played)
    for (const item of bar.tempoChanges) {
      const prev = changes.at(-1);
      if (
        item.tick < prev.tick ||
        item.tempo < 1 ||
        !Number.isFinite(item.tempo)
      )
        continue;
      changes.push({
        tick: item.tick,
        ms: prev.ms + ((item.tick - prev.tick) * 60000) / 960 / prev.bpm,
        bpm: item.tempo,
      });
    }
  function at(t) {
    let i = 0,
      j = changes.length;
    while (i + 1 < j) {
      const m = (i + j) >> 1;
      if (changes[m].tick <= t) i = m;
      else j = m;
    }
    return changes[i];
  }
  const ms = (t) => {
    const p = at(t);
    return Math.max(0, Math.round(p.ms + ((t - p.tick) * 60000) / 960 / p.bpm));
  };
  const bars = played.map(({ start, masterBar: m }) => [
    ms(start),
    m.timeSignatureNumerator,
    m.timeSignatureDenominator,
    Math.round(at(start).bpm),
    cleanText(m.section?.text),
  ]);
  const dur = ms(played.at(-1).end);
  if (!Number.isFinite(dur) || dur < 100 || dur > 7200000)
    throw Error("Durée non prise en charge.");
  return { played, bars, dur, ms };
}

function voice(track, staff) {
  const gm = track.playbackInfo.program;
  const name = partName(track.name);
  if (staff.isPercussion) return [name || "Drums", 2, []];
  const capo = staff.capo || 0,
    tuning = Array.from(staff.tuning || [])
      .reverse()
      .map((m) => m + capo);
  const hint = (s) =>
    !name
      ? s
      : name.toLowerCase().includes(s.toLowerCase())
        ? name
        : s + " · " + name;
  if (
    ((gm >= 32 && gm <= 39) || tuning.length === 4 || tuning.length === 5) &&
    [4, 5].includes(tuning.length)
  )
    return [gm === 33 ? hint("Finger bass") : name || "Bass", 1, tuning];
  if (
    [6, 7].includes(tuning.length) &&
    ((gm >= 24 && gm <= 31) || /guitar/i.test(name))
  ) {
    return [
      gm === 24 || gm === 25
        ? hint("Acoustic")
        : gm === 26 || gm === 27
          ? hint("Clean")
          : name || "Guitar",
      0,
      tuning,
    ];
  }
  if (gm >= 24 && gm <= 39 && ![6, 7].includes(tuning.length)) return null;
  return [
    gm === 42
      ? "Cello"
      : gm === 10
        ? "Glockenspiel"
        : gm >= 40 && gm <= 51
          ? "Strings"
          : gm <= 7
            ? hint("Piano")
            : name || "Keys",
    3,
    [],
  ];
}

function effects(n, b) {
  const f = {};
  if (n.bendPoints?.length > 1) f.b = curve(n.bendPoints);
  if (b.whammyBarPoints?.length > 1) f.w = curve(b.whammyBarPoints);
  if (n.isGhost) f.q = 1;
  if (n.isLetRing) f.o = 1;
  if (b.vibrato || n.vibrato) f.v = 1;
  if (n.harmonicType)
    f.h = ["", "NH", "AH", "PH", "AH", "SH", "AH"][n.harmonicType] || "AH";
  if (n.slideOutType) f.s = [0, 1, 2, 4, 3, 3, 4][n.slideOutType] || 0;
  if (n.slideTarget) f.d = n.slideTarget.fret - n.fret;
  if (n.slideInType && !f.s) f.s = n.slideInType === 1 ? -1 : -2;
  if (n.hammerPullOrigin) f.j = n.hammerPullOrigin.fret < n.fret ? "H" : "P";
  if (n.slideOrigin?.slideOutType === 2) f.j = "L";
  if (b.tap || b.slap || b.pop || n.isLeftHandTapped)
    f.a = b.slap ? "slapping" : b.pop ? "popping" : "tapping";
  if (b.brushType || b.pickStroke)
    f.u = b.brushType ? 2 - (b.brushType % 2) : b.pickStroke === 1 ? 2 : 1;
  if (b.fade === 1) f.i = 1;
  if (b.tremoloPicking?.marks?.length)
    f.r = 100 / b.tremoloPicking.marks.length;
  return f;
}

export function readScore(bytes, filename = "Sans titre") {
  if (!bytes.length) throw Error("Choisis un fichier non vide.");
  if (bytes.length > 8388608) throw Error("Choisis une partition de moins de 8 Mio.");
  const settings = new Settings();
  const score = importer.ScoreLoader.loadScoreFromBytes(bytes, settings);
  if (score.masterBars.length > 4000 || score.tracks.length > 64)
    throw Error("La partition dépasse les limites d’import.");
  const { played, bars, dur, ms } = timeline(score, settings);
  const tracks = [],
    warnings = [];
  let total = 0;
  for (const tr of score.tracks)
    for (const staff of tr.staves) {
      const instrument = voice(tr, staff);
      if (!instrument) {
        warnings.push("Nombre de cordes non pris en charge sur " + cleanText(tr.name));
        continue;
      }
      const [name, kind, tune] = instrument,
        events = [],
        last = new Map();
      for (const { start, masterBar } of played) {
        const bar = staff.bars[masterBar.index];
        if (!bar) continue;
        for (const v of bar.voices)
          for (const beat of v.beats) {
            const tick = start + beat.playbackStart;
            const t = ms(tick),
              end = ms(tick + beat.playbackDuration);
            for (const note of beat.notes) {
              if (++total > 150000) throw Error("La partition dépasse 150 000 notes.");
              const string = kind < 2 ? note.string - 1 : note.realValue;
              if (
                !Number.isInteger(string) ||
                string < 0 ||
                string >= (kind < 2 ? tune.length : 128) ||
                t >= dur
              )
                continue;
              const key = v.index + "/" + string;
              const prev = last.get(key);
              if (note.isTieDestination && prev) {
                prev[1] = Math.max(prev[1], end - prev[0]);
                if (note.vibrato && kind < 2) (prev[5] ??= {}).v = 1;
                continue;
              }
              const fret =
                kind >= 2 ? 0 : note.isDead ? -1 : limit(note.fret, 0, 36);
              const level = limit(
                5 + (note.dynamics ?? 5) * 1.3 + (note.accentuated ? 2 : 0),
                2,
                16,
              );
              const vel =
                Math.round(level) * (kind < 2 && note.isPalmMute ? -1 : 1);
              let length = Math.max(
                15,
                Math.round((end - t) * (note.isStaccato ? 0.48 : 1)),
              );
              const e = [t, length, string, fret, vel];
              if (kind < 2) {
                const fx = effects(note, beat);
                if (Object.keys(fx).length) e.push(fx);
              }
              events.push(e);
              last.set(key, e);
            }
          }
      }
      if (!events.length) continue;
      const order = (a, b) => a[0] - b[0] || a[2] - b[2];
      events.sort(order);
      if (kind < 2) {
        if (withinReach(events, tune)) events.sort(order);
        const next = new Map();
        for (let j = events.length - 1; j >= 0; j--) {
          const e = events[j],
            until = (next.get(e[2]) ?? dur) - e[0];
          if (e[5]?.o) e[5].o = Math.min(until, 1350);
          if (until > 0) e[1] = Math.min(until, e[1]);
          next.set(e[2], e[0]);
        }
      }
      const capo = kind < 2 && staff.capo;
      tracks.push([name, kind, tune, events, ...(capo ? [capo] : [])]);
    }
  if (!tracks.length) throw Error("Aucune note prise en charge dans cette partition.");
  if (tracks.length > 32) throw Error("Choisis une partition de 32 parties au plus.");
  return {
    artist: cleanText(score.artist) || "Mes tablatures",
    name:
      cleanText(score.title) ||
      cleanText(filename.replace(/\.gp[x345]?$/i, "")) ||
      "Sans titre",
    album: cleanText(score.album),
    offset: 0,
    dur,
    bars,
    tracks,
    format: "Guitar Pro",
    warnings,
  };
}
