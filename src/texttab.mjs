// Reads plain text tablature into the same score object as score.mjs.
// Text tabs carry no reliable rhythm: spacing sets the timing unless a row of
// duration letters (w h q e s t) sits above the strings.
const STANDARD = {
  4: [28, 33, 38, 43],
  5: [23, 28, 33, 38, 43],
  6: [40, 45, 50, 55, 59, 64],
  7: [35, 40, 45, 50, 55, 59, 64],
};
const NOTE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const ROW = /^\s*([A-Ga-g][#b♯♭]?)?\s*\d?\s*([|:\]\[‖-].*)$/;
const LENGTHS = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25, t: 0.125 };

function tabRow(line) {
  const m = ROW.exec(line);
  if (!m) return null;
  const body = m[2];
  if ((body.match(/-/g) || []).length < 3) return null;
  // Words such as "Verse" or "let ring---" are annotations, not strings.
  if (/[^-\d\s|:hpbrtsvxXoO/\\~^=<>()[\]{}*.+½¼gfulPM‖]/.test(body))
    return null;
  return { label: m[1] || "", at: line.length - body.length, body };
}
const pitchClass = (s) =>
  (NOTE[s[0].toLowerCase()] +
    (/[#♯]/.test(s) ? 1 : /.[b♭]/.test(s) ? -1 : 0) +
    12) %
  12;
function nearest(pc, target) {
  const up = (((pc - target) % 12) + 12) % 12;
  return target + (up > 6 ? up - 12 : up);
}
function tuning(names, count) {
  const base = STANDARD[count];
  return names.length === count && names.every(Boolean)
    ? base.map((m, i) => nearest(pitchClass(names[i]), m))
    : base;
}

// Tokenise one string of one system. Columns are absolute within the line.
function readString(body, shift) {
  const notes = [];
  let last = null,
    link = "",
    m;
  const scan =
    /(\d{1,2})|([xX])|(b)|(r)|([hp^])|([/\\s])|([~v]+)|(t)|([<([{])|([>)\]}*])|(\|)|(-+|=+)/g;
  let tap = false,
    open = "",
    bend = "";
  while ((m = scan.exec(body))) {
    const col = m.index + shift;
    if (m[1]) {
      const n = +m[1];
      if (bend && last) {
        // 7b9 names the target fret, 7b9r7 the fret it returns to.
        if (bend === "b") {
          last.bend = n > last.fret ? n - last.fret : n <= 3 ? n * 2 : 2;
          last.peak = col;
        } else last.release = col;
        bend = "";
        last.end = col + m[1].length;
        continue;
      }
      if (n > 36) continue;
      const note = { col, fret: n, fx: {}, end: col + m[1].length };
      if (open === "<") note.fx.h = "NH";
      if (open === "(") note.fx.q = 1;
      if (tap) note.fx.a = "tapping";
      if (link && last) {
        const d = n - last.fret;
        if (link === "/" || link === "\\") {
          last.fx.s = 2;
          last.fx.d = d;
          note.fx.j = "L";
        } else if (d) note.fx.j = d > 0 ? "H" : "P";
      } else if (link === "/" || link === "\\")
        note.fx.s = link === "/" ? -1 : -2;
      notes.push((last = note));
      link = "";
      tap = false;
    } else if (m[2]) {
      notes.push((last = { col, fret: -1, fx: {}, end: col + 1 }));
      link = "";
    } else if (m[3] && last && last.fret >= 0) {
      last.bend = 2;
      bend = "b";
      // "bf", "b½" and "b1/2" spell the amount instead of a target fret.
      const word = /^\s*\(?(full|f|1\/2|½|1\/4|¼|1½)\)?/.exec(
        body.slice(m.index + 1),
      );
      if (word) {
        last.bend = {
          full: 2,
          f: 2,
          "1/2": 1,
          "½": 1,
          "1/4": 0.5,
          "¼": 0.5,
          "1½": 3,
        }[word[1]];
        scan.lastIndex = m.index + 1 + word[0].length;
        bend = "";
      }
    } else if (m[4] && last?.bend) {
      last.release = col;
      bend = "r";
    } else if (m[5]) link = m[5];
    else if (m[6]) {
      link = m[6] === "s" ? "/" : m[6];
    } else if (m[7] && last) last.fx.v = 1;
    else if (m[8]) tap = true;
    else if (m[9]) open = m[9];
    else if (m[10]) open = "";
    else if (m[11]) {
      // A legato mark may cross a bar line, a dangling bend target may not.
      bend = "";
    } else if (m[12]) {
      bend = "";
      if ((link === "/" || link === "\\") && last && m[12].length > 1) {
        last.fx.s = link === "/" ? 4 : 3;
        link = "";
      }
    }
  }
  return notes;
}

const header = (text, key) =>
  new RegExp("^\\s*" + key + "\\s*[:=]\\s*(.+)$", "im")
    .exec(text)?.[1]
    .trim()
    .slice(0, 80);

export function readTab(text, filename = "Tablature texte") {
  if (!text.trim()) throw Error("Choisis une tablature non vide.");
  if (text.length > 1048576)
    throw Error("Choisis une tablature texte de moins de 1 Mio.");
  const lines = text
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, "    ")
    .replace(/[–—−]/g, "-")
    .split("\n");
  const systems = [];
  for (let i = 0; i < lines.length;) {
    const rows = [];
    while (i + rows.length < lines.length) {
      const r = tabRow(lines[i + rows.length]);
      if (!r) break;
      rows.push(r);
    }
    if (rows.length >= 4 && rows.length <= 7) systems.push({ rows, first: i });
    i += Math.max(1, rows.length);
  }
  if (!systems.length)
    throw Error("Aucune tablature trouvée. Il faut 4 à 7 lignes comme e|--5--7b9--|.");
  const count = systems[0].rows.length;
  const tuned = /tuning\s*[:=]\s*(.+)$/im
    .exec(text)?.[1]
    .match(/[A-Ga-g][#b♯♭]?(?![a-z])/g);
  const labels = systems[0].rows.map((r) => r.label).reverse();
  const capo = Math.min(12, +(/capo\D{0,12}(\d{1,2})/i.exec(text)?.[1] || 0));
  const tune = tuning(tuned?.length === count ? tuned : labels, count).map(
    (m) => m + capo,
  );
  const bpm = Math.min(
    300,
    Math.max(
      30,
      +(
        /(?:tempo|bpm)\s*[:=]?\s*(\d{2,3})/i.exec(text)?.[1] ||
        /(\d{2,3})\s*bpm/i.exec(text)?.[1] ||
        100
      ),
    ),
  );
  const sign =
    /(?:time(?: signature)?)\s*[:=]\s*(\d{1,2})\s*\/\s*(2|4|8|16)/i.exec(text);
  const beats = sign ? (+sign[1] * 4) / +sign[2] : 4;
  const ms = (q) => Math.round((q * 60000) / bpm);
  const events = [],
    bars = [],
    warnings = [];
  let clock = 0,
    guessed = false;

  for (const { rows, first } of systems) {
    if (rows.length !== count) {
      warnings.push("Système ignoré avec " + rows.length + " cordes");
      continue;
    }
    const strings = rows.map((r) => readString(r.body, r.at));
    const width = Math.max(...rows.map((r) => r.at + r.body.length));
    // Bar lines are columns where most strings show one.
    const edges = [];
    for (let c = 0; c < width; c++) {
      const n = rows.filter((r) =>
        /[|‖\]]/.test(r.body[c - r.at] || ""),
      ).length;
      if (n > count / 2 && c - (edges.at(-1) ?? -9) > 1) edges.push(c);
    }
    if (!edges.length || strings.some((s) => s.some((n) => n.col < edges[0])))
      edges.unshift(Math.min(...rows.map((r) => r.at)) - 1);
    if (width - edges.at(-1) > 3) edges.push(width);
    const above = lines
      .slice(Math.max(0, first - 3), first)
      .filter((l) => !tabRow(l));
    const mutes = above.flatMap((l) =>
      [...l.matchAll(/P\.?M\.?[\s.|-]*/g)].map((m) => [
        m.index,
        m.index + Math.max(3, m[0].trimEnd().length),
      ]),
    );
    const rhythm = above.findLast(
      (l) => /^[\s\dwhqest.|()-]+$/i.test(l) && /[whqest]/i.test(l),
    );

    for (let b = 0; b + 1 < edges.length; b++) {
      const from = edges[b],
        to = edges[b + 1];
      const hits = strings.flatMap((s, i) =>
        s
          .filter((n) => n.col > from && n.col < to)
          .map((n) => ({ ...n, src: n, string: count - 1 - i })),
      );
      const cols = [...new Set(hits.map((n) => n.col))].sort((x, y) => x - y);
      if (!cols.length && to - from < 4) continue;
      // Two-digit frets can put a chord's notes one column apart.
      const slots = [];
      for (const c of cols) {
        const near = slots.at(-1);
        const same =
          near &&
          c - near.at(-1) === 1 &&
          !hits.some(
            (n) =>
              near.includes(n.col) &&
              hits.some((o) => o.col === c && o.string === n.string),
          );
        if (same) near.push(c);
        else slots.push([c]);
      }
      let at,
        barBeats = beats;
      const letters =
        rhythm &&
        slots.map((s) => {
          for (const d of [0, 1, -1]) {
            const ch = rhythm[s[0] + d]?.toLowerCase();
            if (LENGTHS[ch])
              return LENGTHS[ch] * (rhythm[s[0] + d + 1] === "." ? 1.5 : 1);
          }
          return 0;
        });
      if (letters?.length && letters.every(Boolean)) {
        let q = 0;
        at = letters.map((l) => ((q += l), q - l));
        barBeats = Math.max(q, 0.25);
        if (Math.abs(barBeats - beats) < 0.26) barBeats = beats;
      } else if (slots.length) {
        guessed = true;
        const lead = slots[0][0] - from - 1,
          start = from + 1 + Math.min(lead, 1),
          size = Math.max(1, to - start);
        const raw = slots.map((s) => ((s[0] - start) / size) * beats);
        // Snap to the simplest grid that keeps every note apart.
        const fit = [1, 2, 4, 3, 6, 8, 12].map((div) => {
          const snap = raw.map((q) => Math.round(q * div) / div);
          const clash =
            snap.some((q, i) => i && q <= snap[i - 1]) || snap.at(-1) >= beats;
          const err =
            raw.reduce((a, q, i) => a + Math.abs(q - snap[i]), 0) / raw.length;
          return {
            snap,
            cost: clash ? 1e3 : err + div * 0.012 + (div % 3 ? 0 : 0.03),
          };
        });
        const best = fit.reduce((x, y) => (y.cost < x.cost ? y : x));
        at = best.cost < 1e3 ? best.snap : raw;
      }
      bars.push([ms(clock), sign ? +sign[1] : 4, sign ? +sign[2] : 4, bpm, ""]);
      const label =
        b === 0 &&
        above.map((l) => /\[([^\]]{2,40})\]/.exec(l)?.[1]).find(Boolean);
      if (label) bars.at(-1)[4] = label;
      for (const n of hits) {
        const i = slots.findIndex((s) => s.includes(n.col));
        const muted = mutes.some(([a, z]) => n.col >= a && n.col < z);
        const e = [ms(clock + at[i]), 0, n.string, n.fret, muted ? -11 : 11];
        const next = slots[i + 1]?.[0] ?? to;
        if (n.bend) {
          const quarter = Math.min(12, n.bend * 2);
          n.src.fx.b = n.release
            ? [
                0,
                0,
                260,
                quarter,
                Math.max(
                  420,
                  Math.min(
                    720,
                    Math.round(
                      ((n.release - n.col) / Math.max(1, next - n.col)) * 1000,
                    ),
                  ),
                ),
                quarter,
                900,
                0,
                1000,
                0,
              ]
            : [0, 0, 380, quarter, 1000, quarter];
        }
        e.fx = n.src.fx;
        e.bar = clock + barBeats;
        events.push(e);
      }
      clock += barBeats;
      if (bars.length > 4000 || events.length > 150000)
        throw Error("La partition dépasse les limites d’import.");
    }
  }
  if (!events.length) throw Error("Aucune note trouvée dans cette tablature.");
  events.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
  // Text gives no durations: a string rings to its next note, up to the bar's end.
  const next = new Map(),
    dur = ms(clock);
  let onset = dur,
    later = dur;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (events[i + 1] && events[i + 1][0] > e[0]) onset = later;
    later = e[0];
    const own = next.get(e[2]) ?? dur;
    const legato = e.fx.s === 2 || e.fx.b || e.fx.v;
    e[1] = Math.max(
      60,
      Math.min(
        own - e[0],
        legato
          ? own - e[0]
          : Math.max(onset - e[0], Math.min(ms(e.bar) - e[0], 900)),
      ),
    );
    next.set(e[2], e[0]);
    if (Object.keys(e.fx).length) e.push(e.fx);
    delete e.fx;
    delete e.bar;
  }
  if (guessed) warnings.push("Rythme estimé d’après l’espacement");
  const name =
    header(text, "title") ||
    header(text, "song") ||
    filename.replace(/\.(txt|tab)$/i, "");
  return {
    artist: header(text, "artist") || "Mes tablatures",
    name: name || "Tablature texte",
    album: "",
    offset: 0,
    dur: Math.max(100, dur),
    bars,
    tracks: [
      [
        count < 6
          ? "Bass"
          : /acoustic/i.test(text)
            ? "Acoustic"
            : "Lead guitar",
        count < 6 ? 1 : 0,
        tune,
        events,
        ...(capo ? [capo] : []),
      ],
    ],
    format: "Tablature texte",
    warnings,
  };
}
