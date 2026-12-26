// The tuner. It knows which tuning a song needs, remembers how each of your
// guitars is tuned, finds the string you pluck and says which way to turn.
let tuneKind = "electric",
  tuneTo = usual(6), // the tuning you are after, thickest string first
  tuneFrom = usual(6), // how the guitar was tuned when you started
  tuneBack = "", // the view you came from
  tuneA = clamp(+keep("tuneA") || 432, 430, 450),
  tuner = new Tuner(tuneTo),
  tuneHeard = null, // the last reading that went in
  tuneShown = null, // what the dial shows: { i, cents, turning, live }
  tuneNeedle = 0,
  tuneStrobe = 0,
  tuneClock = 0,
  tuneAttack = -9, // when a string was last plucked
  tuneLevel = [], // recent loudness: [seconds, dB]
  tuneDeaf = 0, // ignore the sounds the page makes itself until then
  tuneNote = null, // the string being played to you
  tuneLit = -1,
  tuneKey = "";
const KINDS = { electric: "Électrique", acoustic: "Acoustique", bass: "Basse" };
const tuning = () => deck === "training" && drillMode === "tune";
const guitarOf = (p) =>
  p[1] === 1 ? "bass" : /acoustic/i.test(p[0]) ? "acoustic" : "electric";
// The open strings of a part before any capo goes on
const wants = (p) => p[2].map((m) => m - (p[4] || 0));
const tuneTitle = (tune, capo = 0) =>
  (tuningName(tune) || "Standard") + (capo ? ", capo " + capo : "");

/* Your guitars, as they were last tuned */
let mine = {};
try {
  mine = JSON.parse(keep("guitars")) || {};
} catch {}
const tunedNow = (kind, n) =>
  mine[kind + n]?.length === n ? mine[kind + n] : usual(n);
function remember(kind, i, m) {
  const list = [...tunedNow(kind, tuneTo.length)];
  list[i] = m;
  mine[kind + list.length] = list;
  keep("guitars", JSON.stringify(mine));
}

/* What the tuner is after */
function aimTuner(kind, tune) {
  const fresh = kind !== tuneKind || tune.length !== tuneTo.length;
  tuneKind = kind;
  tuneTo = [...tune];
  tuneFrom = [...tunedNow(kind, tune.length)];
  tuner = new Tuner(tuneTo, tuneFrom);
  tuneShown = tuneNote = null;
  tuneNeedle = 0;
  if (fresh && human) human.cutNow = true;
  tuneKey = "";
  listStrings();
  dirty = true;
}
// Open it for the part on show. `back` is where "Back to the song" leads.
function openTuner() {
  const back = tuning() ? tuneBack : deck;
  $("notice").hidden = true;
  drillMode = "tune";
  setDeck("training");
  tuneBack = back === "training" ? "practice" : back;
  openMic();
}
$("tuneChip").onclick = openTuner;
$("tuneBack").onclick = () => setDeck(tuneBack || "practice");
$("tuneAuto").onclick = () => {
  if (!ears.on) return void openMic();
  tuner.hold(tuner.only < 0 ? Math.max(0, tuner.i) : -1);
  tuneKey = "";
};
const tuneFloor = () => Math.min(...tuneTo, ...tuneFrom) - 4;
// The next string that is not right yet
const nextString = () => tuner.done.findIndex((d) => !d);
function holdString(i) {
  tuner.hold(clamp(i, 0, tuneTo.length - 1));
  tuneShown = null;
  tuneKey = "";
}
const stepString = (way) =>
  holdString((tuner.i < 0 ? (way > 0 ? -1 : 1) : tuner.i) + way);

/* Hear how a string should sound */
const stringToHear = () =>
  tuneNote?.i ?? (tuner.i < 0 ? Math.max(0, nextString()) : tuner.i);
function hearString(i = stringToHear()) {
  audio();
  if (tuneNote) {
    stopTake();
    const same = tuneNote.i === i;
    tuneNote = null;
    if (same) return;
  }
  const midi = tuneTo[i],
    long = 3.2,
    s = ac.createBufferSource(),
    b = ac.createBuffer(1, Math.ceil(long * 44100), 44100),
    loud = gain(i < 2 && tuneTo.length > 4 ? 2.4 : 1.8);
  b.copyToChannel(pluck([{ at: 0, long, midi: () => midi }], long, 44100), 0);
  s.buffer = b;
  s.connect(loud).connect(master);
  s.start();
  takeNode = s;
  tuneNote = { i, until: ac.currentTime + long };
  s.onended = () => loud.disconnect();
  // A microphone would tune the loudspeaker.
  if (!direct()) tuneDeaf = ac.currentTime + long;
}
// Two short notes that say "that's it" while you look at the pegs
function chime() {
  [0, 0.075].forEach((d, i) => {
    const o = ac.createOscillator(),
      a = gain(0),
      t = ac.currentTime + 0.01 + d;
    o.frequency.value = [1318.5, 1975.5][i];
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(0.13, t + 0.004);
    a.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o.connect(a).connect(clicks());
    o.start(t);
    o.stop(t + 0.26);
    o.onended = () => a.disconnect();
  });
  if (!direct()) tuneDeaf = ac.currentTime + 0.42;
}

/* Listening */
function tuneListen() {
  const heard = listen();
  if (!heard || heard === tuneHeard) return;
  tuneHeard = heard;
  const { time, level } = heard;
  let { midi } = heard;
  while (tuneLevel.length && time - tuneLevel[0][0] > 4) tuneLevel.shift();
  // A string starts with a jump in loudness and stands well above the hum.
  const before = tuneLevel.filter(([t]) => time - t > 0.03 && time - t < 0.2),
    quiet = Math.min(level, ...tuneLevel.map(([, l]) => l));
  if (before.length && level > Math.min(...before.map(([, l]) => l)) + 7)
    tuneAttack = time;
  tuneLevel.push([time, level]);
  if (level < -72 || (level < -46 && level < quiet + 7)) midi = NaN;
  if (ac.currentTime < tuneDeaf) midi = NaN;
  if (midi === midi) {
    // Once the string has settled, a longer look gives the last cent.
    if (time - tuneAttack > 0.34) {
      const hz = exact(ears.ring, ac.sampleRate, freq(midi) * concertRatio()),
        fine = 69 + 12 * Math.log2(hz / concertPitch());
      if (Math.abs(fine - midi) < 0.2) midi = fine;
    }
  }
  const was = tuner.i;
  tuneShown = tuner.hear(midi, time, tuneKind === "bass" ? 4 : 3);
  if (tuner.i !== was) tuneKey = "";
  if (tuneShown?.tuned) {
    remember(tuneKind, tuneShown.i, tuneTo[tuneShown.i]);
    chime();
    tuneKey = "";
  }
}

/* The strings as keys, thickest first */
const pegLetter = (i, tune = tuneTo) => letter(tune[i], inFlats(tune));
const SOLFEGE = {
  C: "Do",
  D: "Ré",
  E: "Mi",
  F: "Fa",
  G: "Sol",
  A: "La",
  B: "Si",
};
const solfege = (name) =>
  name
    .replace(/[A-G]/, (n) => SOLFEGE[n])
    .replace("♯", " dièse")
    .replace("♭", " bémol");
function listStrings() {
  const n = tuneTo.length;
  $("pegs").replaceChildren(
    ...tuneTo.map((m, i) => {
      const b = document.createElement("button");
      b.innerHTML =
        "<small></small><b><em></em></b><i><u></u></i><span></span>";
      b.children[0].textContent = n - i;
      b.children[1].prepend(pegLetter(i));
      b.children[1].lastChild.textContent = Math.floor(m / 12) - 1;
      b.title =
        "Corde " +
        (n - i) +
        ", " +
        noteName(m, inFlats(tuneTo)) +
        ". Touche pour l’entendre";
      b.setAttribute("aria-label", b.title);
      b.onclick = () => {
        holdString(i);
        hearString(i);
      };
      return b;
    }),
  );
  $("pegs").style.setProperty("--n", n);
}
const PEG_WAY = (side, tighter) =>
  tighter === side > 0 ? "dans le sens antihoraire" : "dans le sens horaire";
// The line under the strings: [words, colour of its lamp]
function tuneWords() {
  const n = tuneTo.length,
    name = (i) => "corde " + (n - i) + ", " + pegLetter(i),
    ends = (i) =>
      i === 0 ? ", la plus grave" : i === n - 1 ? ", la plus aiguë" : "";
  if (tuneNote)
    return ["Voici la " + name(tuneNote.i) + ". Accorde-la pareil.", "wait"];
  if (!ears.on)
    return [
      "Active ton entrée, ou touche une corde pour entendre sa note.",
      "wait",
    ];
  const s = tuneShown,
    live = s && tuneHeard && tuneHeard.time - (s.at ?? 0) < 2.5;
  if (s?.live) s.at = tuneHeard.time;
  if (s && live && !tuner.done[s.i]) {
    const [words, way] = advice(s.cents, s.turning),
      peg = human?.guitar?.pegs?.[s.i];
    if (!way) return ["Tiens-la…", "good"];
    return [
      words +
        (peg && Math.abs(s.cents) > 9
          ? " : tourne la mécanique " + PEG_WAY(peg.side, way > 0)
          : ""),
      way > 0 ? "low" : "high",
    ];
  }
  if (tuner.ready)
    return [
      "Les " +
        (["", "", "", "", "quatre", "cinq", "six", "sept"][n] || n) +
        " cordes sont accordées. C’est parti !",
      "good",
    ];
  const next = tuner.only >= 0 ? tuner.only : nextString(),
    todo = changes(tuneFrom, tuneTo),
    done = tuner.done.filter(Boolean).length;
  if (s && live && tuner.done[s.i])
    return [
      name(s.i)[0].toUpperCase() +
        name(s.i).slice(1) +
        " est accordée." +
        (tuner.only < 0 && !tuner.done[next]
          ? " Maintenant la " + name(next) + "."
          : ""),
      "good",
    ];
  if (done && todo.length && todo.every((c) => tuner.done[c.i]))
    return [
      "Tu es en " +
        tuneTitle(tuneTo) +
        ". Vérifie aussi les autres cordes : elles bougent un peu.",
      "good",
    ];
  return ["Pince la " + name(next) + ends(next) + ".", "wait"];
}
// Everything written in words, only when something changed
function showTuner() {
  const s = tuneShown,
    fresh = s?.live ? Math.round(s.cents) : "",
    [words, lamp] = tuneWords(),
    key = [
      ...[words, fresh, tuner.i, tuner.only, tuner.done.join(), ears.on],
      ...[tuneKind, tuneTo.join(), tuneNote?.i, song.name, k > 1],
    ].join();
  if (key === tuneKey) return;
  tuneKey = key;
  const why = changeWords(tuneFrom, tuneTo),
    capo = k < 2 && guitarOf(part) === tuneKind && part[4],
    same = k < 2 && wants(part).join() === tuneTo.join();
  $("tuneName").textContent = tuneTitle(tuneTo);
  $("tuneWhy").textContent =
    (tuneFrom.join() === tuneTo.join() || tuner.ready ? "" : why) +
    (capo && same ? (why ? ". " : "") + "Puis capo à la frette " + capo : "");
  $("tuneSays").textContent = words;
  $("tuneSays").dataset.lamp = lamp;
  $("tuneKind").value = tuneKind;
  applyConcert(tuneA);
  const auto = $("tuneAuto"),
    big = $("play"),
    hear = pegLetter(stringToHear());
  press(auto, ears.on && tuner.only < 0);
  auto.classList.toggle("hot", !ears.on);
  auto.textContent = ears.on ? "Corde auto" : "Activer l’entrée";
  auto.title = ears.on
    ? "Trouver toute seule la corde que tu pinces"
    : "Écouter ta guitare : interface audio ou micro";
  big.dataset.say = tuneNote ? "Arrêter" : "Écouter " + hear;
  big.setAttribute(
    "aria-label",
    tuneNote ? "Arrêter la note" : "Écouter la corde de " + hear,
  );
  const todo = changes(tuneFrom, tuneTo);
  $("tuneBack").classList.toggle(
    "hot",
    tuner.ready || (!!todo.length && todo.every((c) => tuner.done[c.i])),
  );
  [...$("pegs").children].forEach((b, i) => {
    const on = i === tuner.i,
      cents = tuner.seen[i];
    b.classList.toggle("on", on);
    b.classList.toggle("ok", tuner.done[i]);
    b.classList.toggle("todo", tuneFrom[i] !== tuneTo[i] && !tuner.done[i]);
    b.setAttribute("aria-pressed", String(on));
    b.children[2].style.setProperty(
      "--x",
      clamp(50 + (cents ?? 0), 2, 98) + "%",
    );
    b.children[2].classList.toggle("seen", cents != null);
    b.children[3].textContent = tuner.done[i]
      ? "✓"
      : cents != null
        ? Math.abs(cents) > 99
          ? stepsAway(cents)
          : (cents > 0 ? "+" : cents < 0 ? "−" : "") +
            Math.abs(Math.round(cents))
        : tuneFrom[i] !== tuneTo[i]
          ? "depuis " + solfege(pegLetter(i, tuneFrom))
          : "";
  });
}
const stepsAway = (cents) =>
  (cents > 0 ? "+" : "−") +
  ({ 1: "½", 2: "1", 3: "1½", 4: "2", 5: "2½" }[
    Math.round(Math.abs(cents) / 100)
  ] || Math.round(Math.abs(cents) / 200)) +
  " ton";

/* On the headstock: the note at every peg, and which way to turn */
function drawPegs(g, w, h) {
  const { pegs, neck, posts } = human.guitar;
  if (!pegs || neck.n !== tuneTo.length) return;
  // No letter covers the one beside it.
  const spots = pegs.map(({ mesh: { position: p }, side }) => [
      ...human.spot(p.x, p.y, p.z),
      side,
    ]),
    closest = Math.min(
      ...spots.flatMap(([x, y, a], i) =>
        spots
          .slice(i + 1)
          .filter((o) => o[2] === a)
          .map(([u, v]) => Math.hypot(u - x, v - y)),
      ),
    ),
    size = Math.min(pegSize(w, h), closest * 0.47);
  const s = tuneShown,
    due = tuner.only >= 0 ? tuner.only : nextString();
  pegs.forEach((peg, i) => {
    if (i >= neck.n) return;
    const p = peg.mesh.position,
      [x, y] = human.spot(p.x, p.y, p.z),
      [a, b] = human.spot(posts[i].x, posts[i].y, posts[i].z),
      l = Math.hypot(x - a, y - b) || 1,
      out = [(x - a) / l, (y - b) / l],
      // the direction of the headstock's tip in the picture
      [tx, ty] = human.spot(p.x + 0.01, p.y, p.z),
      long = Math.hypot(tx - x, ty - y),
      tip = [(tx - x) / long, (ty - y) / long],
      mm = long / 10,
      on = i === tuner.i && (s?.live || tuner.only === i),
      ok = tuner.done[i],
      far = 11 * mm + size + 6,
      [u, v] = [x + out[0] * far, y + out[1] * far];
    if (on || (i === due && !tuner.ready))
      shine(g, ok ? "#2fd3a6" : "#ff7a1a", u, v, size * (on ? 2.6 : 1.9));
    g.beginPath();
    g.arc(u, v, size, 0, 7);
    g.fillStyle = ok ? "#1c8f72" : on ? "#ff8a2a" : "#1d1712";
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = ok ? "#9df5dc" : on || i === due ? "#ffd9a6" : "#8d7a66";
    g.stroke();
    say(
      ...[g, pegLetter(i), u, v + 1],
      ok ? "#eafff8" : on ? "#231207" : "#fff3df",
      face(size * 1.25, 800),
    );
    if (ok) {
      const [q, r] = [u + size * 0.78, v - size * 0.78];
      g.beginPath();
      g.arc(q, r, size * 0.42, 0, 7);
      g.fillStyle = "#eafff8";
      g.fill();
      g.strokeStyle = "#0f6f57";
      g.lineWidth = size * 0.13;
      g.beginPath();
      g.moveTo(q - size * 0.19, r);
      g.lineTo(q - size * 0.04, r + size * 0.15);
      g.lineTo(q + size * 0.21, r - size * 0.15);
      g.stroke();
    }
    // A ring round the shaft. The near half shows which way the front moves.
    const way = on && s && !ok ? advice(s.cents, s.turning)[1] : 0;
    if (way) turnMark(g, x, y, out, tip, mm, way);
  });
}
function turnMark(g, x, y, out, tip, mm, way) {
  const wide = 15 * mm,
    tall = 5.2 * mm,
    beat = still.matches ? 0 : (performance.now() / 1100) % 1,
    at = (t) => {
      const [a, b] = [Math.sin(t) * wide * way, Math.cos(t) * tall];
      return [
        x + tip[0] * a + out[0] * (2 * mm + b),
        y + tip[1] * a + out[1] * (2 * mm + b),
      ];
    };
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const [color, line] of [
    ["#1a0d04", 9],
    ["#ffb03c", 5],
  ]) {
    g.strokeStyle = g.fillStyle = color;
    g.lineWidth = line;
    g.beginPath();
    for (let i = 0; i <= 30; i++) g.lineTo(...at(mix(-1.25, 1.1, i / 30)));
    g.stroke();
    const [ax, ay] = at(1.42),
      [bx, by] = at(0.86),
      l = Math.hypot(ax - bx, ay - by) || 1,
      [dx, dy] = [(ax - bx) / l, (ay - by) / l],
      size = 11 + (line - 5) / 2;
    g.beginPath();
    g.moveTo(ax + dx * size * 0.7, ay + dy * size * 0.7);
    g.lineTo(
      ax - dx * size * 0.6 - dy * size,
      ay - dy * size * 0.6 + dx * size,
    );
    g.lineTo(
      ax - dx * size * 0.6 + dy * size,
      ay - dy * size * 0.6 - dx * size,
    );
    g.fill();
  }
  // A light that runs along it
  const [u, v] = at(mix(-1.25, 1.1, beat));
  shine(g, "#fff0c8", u, v, 10);
  g.restore();
}
// How far a button turns for a half step: from the pull of the string, how
// much it stretches, the post it winds on and a 15 to 1 gear.
function pegTurn(neck, i) {
  const stretch =
    (0.1225 * neck.T0[i] * (neck.scale + 0.15)) / (200e9 * neck.core[i]);
  return (stretch / (0.0028 + neck.gauge[i][1] / 2000)) * 15;
}
function turnPegs() {
  const g = human?.guitar;
  if (!g?.pegs || g.neck.n !== tuneTo.length) return;
  g.pegs.forEach((peg, i) => {
    if (i >= g.neck.n) return;
    const cents = tuner.seen[i] ?? (tuneFrom[i] - tuneTo[i]) * 100,
      goal = (clamp(cents, -700, 700) / 100) * pegTurn(g.neck, i),
      now = still.matches ? goal : mix(peg.angle, goal, 0.18);
    if (Math.abs(now - peg.angle) < 0.002) return;
    peg.turn(now);
    dirty = true;
  });
}

/* The dial: a pointer on the rim, a ring that stands still when you are there */
function paintTuner(size, px) {
  const c = document.createElement("canvas"),
    g = c.getContext("2d"),
    R = size / 2;
  c.width = c.height = Math.round(size * px);
  g.scale(px, px);
  g.translate(R, R);
  const ring = (r, fill) => {
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.fillStyle = fill;
    g.fill();
  };
  const metal = g.createConicGradient(0.6, 0, 0);
  "fbf8f3,8f877d,ded7cd,9a9288,fffdf9,857d73,d5cdc2,a29a8f,f6f2ec,8f877d,e6dfd6,fbf8f3"
    .split(",")
    .forEach((v, i, a) => metal.addColorStop(i / (a.length - 1), "#" + v));
  const cast = g.createRadialGradient(0, R * 0.05, R * 0.8, 0, R * 0.05, R);
  cast.addColorStop(0, "#5b442c");
  cast.addColorStop(1, "#5b442c00");
  if (!skinned) {
    ring(R, cast);
    ring(R * 0.945, "#d9c9b3");
    ring(R * 0.93, "#efe5d6");
    ring(R * 0.9, "#5d554c");
    ring(R * 0.893, metal);
    ring(R * 0.845, "#2a231d");
  }
  const glass = g.createRadialGradient(0, -R * 0.4, 0, 0, 0, R * 0.83);
  glass.addColorStop(0, "#2a231d");
  glass.addColorStop(0.7, "#171310");
  glass.addColorStop(1, "#0c0a08");
  ring(R * (skinned ? 0.92 : 0.832), skinned ? "#100f0e" : glass);
  for (let v = -50; v <= 50; v += 2) {
    const big = v % 25 === 0,
      mid = v % 10 === 0;
    g.save();
    g.rotate(tuneAngle(v));
    g.fillStyle = Math.abs(v) < 4 ? "#5fe3c4" : big ? "#f1e8db" : "#8f8373";
    g.fillRect(
      R * (big ? 0.7 : mid ? 0.73 : 0.75),
      -(big ? 1.6 : 0.8),
      R * (big ? 0.105 : mid ? 0.075 : 0.055),
      big ? 3.2 : 1.6,
    );
    g.restore();
  }
  for (const v of [-50, -25, 25, 50]) {
    const a = tuneAngle(v);
    say(
      ...[g, (v < 0 ? "−" : "+") + Math.abs(v)],
      ...[Math.cos(a) * R * 0.625, Math.sin(a) * R * 0.625],
      ...["#a4978a", face(R * 0.075, 700)],
    );
  }
  say(g, "♭", -R * 0.27, -R * 0.62, "#a4978a", face(R * 0.13, 700));
  say(g, "♯", R * 0.27, -R * 0.62, "#a4978a", face(R * 0.12, 700));
  return { c, R };
}
// −50 cents on the left, 0 at the top, +50 on the right
const tuneAngle = (cents) =>
  -Math.PI / 2 + (clamp(cents, -56, 56) / 50) * Math.PI * 0.62;
function drawTuner(size, px) {
  const { R } = dialFace,
    g = dg,
    s = tuneShown,
    now = performance.now(),
    dt = Math.min(0.05, (now - tuneClock) / 1000),
    live = !!s?.live,
    i = tuneNote?.i ?? (live || tuner.only >= 0 ? tuner.i : -1),
    cents = live ? s.cents : 0,
    good = live && Math.abs(cents) <= 3.5,
    near = live && Math.abs(cents) <= 12,
    tone = good ? "#5fe3c4" : near ? "#ffc46a" : "#ff8a2a";
  tuneClock = now;
  tuneNeedle = still.matches ? cents : mix(tuneNeedle, cents, 0.26);
  tuneStrobe += live ? clamp(tuneNeedle, -60, 60) * dt * 0.03 : 0;
  dial.dataset.reading = live
    ? pitch(tuneTo[s.i]) +
      (good ? "" : cents < 0 ? " Lo" : " Hi") +
      " " +
      Math.round(cents)
    : "";
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, dial.width, dial.height);
  g.drawImage(dialFace.c, 0, 0);
  g.setTransform(px, 0, 0, px, R * px, R * px);
  // The strobe
  const marks = 28;
  g.lineWidth = R * 0.062;
  for (let n = 0; n < marks; n++) {
    const a = tuneStrobe + (n / marks) * 2 * Math.PI;
    g.beginPath();
    g.arc(0, 0, R * 0.5, a, a + Math.PI / marks);
    g.strokeStyle = live ? tone : "#3b3128";
    g.globalAlpha = live ? (good ? 1 : 0.8) : 1;
    g.stroke();
  }
  g.globalAlpha = 1;
  if (live) {
    // From the middle to where you are
    const [a, b] = [tuneAngle(0), tuneAngle(tuneNeedle)];
    g.beginPath();
    g.arc(0, 0, R * 0.8, Math.min(a, b), Math.max(a, b));
    g.lineWidth = R * 0.035;
    g.strokeStyle = tone;
    g.stroke();
    const [x, y] = [Math.cos(b), Math.sin(b)];
    shine(
      g,
      good ? "#5fe3c4" : "#ff8a2a",
      x * R * 0.78,
      y * R * 0.78,
      R * 0.16,
    );
    g.save();
    g.rotate(b);
    g.beginPath();
    g.moveTo(R * 0.655, 0);
    g.lineTo(R * 0.835, -R * 0.052);
    g.lineTo(R * 0.835, R * 0.052);
    g.fillStyle = good ? "#d9fff4" : "#fff0dc";
    g.fill();
    g.restore();
  }
  // The note, and how far off
  if (good) shine(g, "#2fd3a6", 0, 0, R * 0.62);
  const m = i < 0 ? null : tuneTo[i],
    ink = m == null ? "#5b5046" : good ? "#d9fff4" : "#fff3df";
  if (m == null) {
    say(
      g,
      ears.on ? "Pince une corde" : "Entrée coupée",
      0,
      0,
      "#8f8373",
      face(R * 0.115, 700),
    );
    return;
  }
  const name = letter(m, inFlats(tuneTo));
  say(g, name[0], 0, -R * 0.06, ink, face(R * 0.5, 800));
  const half = g.measureText(name[0]).width / 2;
  if (name[1])
    say(g, name[1], half + R * 0.07, -R * 0.17, ink, face(R * 0.22, 800));
  say(
    ...[g, Math.floor(m / 12) - 1, half + R * 0.06, R * 0.09],
    ...["#a4978a", face(R * 0.13, 700)],
  );
  say(
    ...[g, "Corde " + (tuneTo.length - i), 0, -R * 0.35],
    ...["#a4978a", face(R * 0.09, 700)],
  );
  const off = Math.round(cents);
  say(
    g,
    !live
      ? tuneNote
        ? "Écoute"
        : "Pince-la"
      : good
        ? "Accordée"
        : Math.abs(off) > 99
          ? stepsAway(cents)
          : (off > 0 ? "+" : "−") + Math.abs(off) + " cents",
    ...[0, R * 0.29],
    ...[live ? tone : "#8f8373", face(R * 0.125, 800)],
  );
}

/* Once per picture */
function tuneFrame() {
  if (tuneNote && ac.currentTime > tuneNote.until) {
    tuneNote = null;
    tuneKey = "";
  }
  tuneListen();
  const s = tuneShown,
    on = tuneNote ? tuneNote.i : s?.live ? s.i : -1;
  // The string you hear shivers and lights up, green once it is right.
  if (human)
    human.glow = { i: on, good: !tuneNote && s?.live && Math.abs(s.cents) < 4 };
  turnPegs();
  // It moves all the time, and so does the mark beside the peg.
  if (on >= 0 || on !== tuneLit) dirty = true;
  tuneLit = on;
  showTuner();
}
function leaveTuner() {
  stopTake();
  tuneNote = null;
  if (human) human.glow = null;
  const big = $("play");
  if (!big.dataset.say) return;
  delete big.dataset.say;
  big.dataset.state = "";
  showPlay("play");
}

/* The list of tunings */
$("phrases").addEventListener("close", () => {
  if (!layout && $("pitchToggle").parentElement !== $("tuneHead"))
    $("tuneHead").append($("pitchToggle"));
});
function openTunings() {
  $("phrasesTitle").textContent = "Choisir un accordage";
  listTunings();
  $("phrases").showModal();
}
function listTunings() {
  const list = $("phraseList"),
    have = tunedNow(tuneKind, tuneTo.length),
    row = (tune, name, note = spell(tune), kind = tuneKind) =>
      phraseRow(
        tune.length === have.length ? changes(have, tune).length || "✓" : "",
        name,
        note,
        kind === tuneKind && tune.join() === tuneTo.join(),
        () => aimTuner(kind, tune),
      ),
    title = (text) => {
      const h = document.createElement("h3");
      h.textContent = text;
      list.append(h);
    };
  list.replaceChildren();
  if (layout) {
    // Small screens leave no room for these two on the page.
    const kinds = document.createElement("div");
    kinds.className = "field";
    kinds.append($("tuneKind"), $("pitchToggle"));
    list.append(kinds);
  } else {
    // On a desk the pitch sits in the tuner head; lend it to the list.
    list.append($("pitchToggle"));
  }
  // What this song asks for, part by part
  const asked = new Map();
  for (const p of channels) {
    if (p[1] > 1) continue;
    const key = guitarOf(p) + wants(p).join() + "/" + (p[4] || 0);
    if (asked.has(key)) asked.get(key).parts.push(p[0]);
    else asked.set(key, { p, parts: [p[0]] });
  }
  if (asked.size) {
    title("Ce morceau");
    for (const { p, parts } of asked.values())
      list.append(
        row(
          wants(p),
          tuneTitle(wants(p), p[4]) +
            " · " +
            parts.slice(0, 3).map(partLabel).join(", "),
          spell(wants(p)),
          guitarOf(p),
        ),
      );
  }
  for (const [group, tunes] of tunings(tuneTo.length)) {
    title(group);
    for (const t of tunes) list.append(row(t, tuneTitle(t)));
  }
  const note = document.createElement("p");
  note.textContent =
    "Le chiffre dit combien de cordes changer par rapport à l’accordage actuel de ta guitare.";
  list.append(note);
}
$("tuneKind").onchange = (e) => {
  const kind = e.target.value,
    fits = k < 2 && guitarOf(part) === kind,
    any = fits ? part : channels.find((p) => p[1] < 2 && guitarOf(p) === kind);
  aimTuner(kind, any ? wants(any) : usual(kind === "bass" ? 4 : 6));
  if ($("phrases").open) listTunings();
  e.target.blur();
};
function applyConcert(hz) {
  tuneA = clamp(+hz || 432, 430, 450);
  setConcertA(tuneA);
  keep("tuneA", tuneA);
  $("pitchNow").textContent = tuneA + " Hz";
  $("tuneChip").setAttribute(
    "aria-label",
    "Accordage, diapason " + tuneA + " Hz",
  );
  $("pitch432").setAttribute("aria-pressed", tuneA === 432 ? "true" : "false");
  $("pitch440").setAttribute("aria-pressed", tuneA === 440 ? "true" : "false");
  tuneKey = "";
}
$("pitch432").onclick = () => applyConcert(432);
$("pitch440").onclick = () => applyConcert(440);
applyConcert(tuneA);

/* The fork beside the part: which tuning it needs, and whether you have it */
function tuneChip() {
  const chip = $("tuneChip"),
    on = k < 2;
  chip.hidden = !on;
  if (!on) return;
  const need = wants(part),
    have = tunedNow(guitarOf(part), need.length),
    off = need.join() !== have.join();
  chip.querySelector("span").textContent = tuneTitle(need, part[4]);
  chip.classList.toggle("off", off);
  chip.title = off
    ? changeWords(have, need) + ". Clique pour accorder ( T )"
    : "Ta guitare est dans cet accordage. Clique pour le vérifier ( T )";
}
// What to say when a song needs another tuning than your guitar has now
function tuneNews() {
  if (k > 1) return "";
  const need = wants(part),
    have = tunedNow(guitarOf(part), need.length);
  return need.join() === have.join()
    ? ""
    : song.name +
        " est en " +
        tuneTitle(need, part[4]) +
        ". " +
        changeWords(have, need) +
        ".";
}
function tuneNotice() {
  const news = !tuning() && tuneNews();
  if (news) notifyImport(news, false, ["Accorder", openTuner]);
}
// The tuning a song is known for, for the list: that of its busiest guitar.
function songTuning({ tuned, tracks }) {
  if (tuned != null) return tuned;
  const guitars = tracks.filter((t) => t[1] === 0 && t[3]?.length);
  if (!guitars.length) return "";
  const p = guitars.reduce((a, b) => (b[3].length > a[3].length ? b : a)),
    name = tuneTitle(wants(p), p[4]);
  return name === "Standard" ? "" : name;
}
// The guitar on the stage while tuning, which need not be the one in the song
const standIns = {};
function guitarOnStage() {
  if (!tuning()) return jam ? jam.part : part;
  if (k < 2 && guitarOf(part) === tuneKind && part[2].length === tuneTo.length)
    return part;
  return (standIns[tuneKind + tuneTo.length] ??= Object.assign(
    [KINDS[tuneKind], tuneKind === "bass" ? 1 : 0, usual(tuneTo.length), []],
    { frames: [] },
  ));
}
// The letters beside the pegs, and the room they need in the picture
const pegSize = (w, h) => clamp(Math.min(w, h) * 0.085, 13, 26);
const pegRoom = () => {
  const need = 2 * pegSize(stage.clientWidth, stage.clientHeight) + 12,
    both = human.guitar.pegs.some((p) => p.side < 0);
  return { head: need, foot: both ? need : 8, side: need / 2 };
};
