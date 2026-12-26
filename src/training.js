// Training: one bend or vibrato from the song at a time, against a pitch dial.
// A drill has its own short clock; the song waits meanwhile. The tuner shares
// the view, see tuner.js.
let drillMode = "bend",
  drillAt = { bend: 0, vibrato: 0 },
  drillList = [],
  drill = null, // { e, midi, top, name, bars… } plus its made-up event
  drillRun = null, // while it plays: { start, long, rec, … }
  drillMine = null; // the last attempt: { midi, step, from }
const DRILL = 3; // seconds at full speed
const bests = JSON.parse(keep("best") || "{}");

// The target line in semitones, t in seconds
function drillLine(d, t) {
  const swing = (from, wide, rate) =>
    t < from
      ? 0
      : wide *
        clamp((t - from) * 3, 0, 1) *
        Math.sin(2 * Math.PI * rate * (t - from));
  if (d.mode === "vibrato") return swing(0.45, 0.32, 5.5);
  const f = d.e[5],
    up = f.b[1] ? 1 : smooth((t - 0.18) / 0.42),
    back = f.b.at(-1) < Math.max(...f.b.filter((_, i) => i % 2)) * 0.5;
  return (
    d.top * up * (back ? 1 - smooth((t - 1.75) / 0.4) : 1) +
    (f.v && !back ? swing(1.25, 0.2, 5.5) : 0)
  );
}
function listDrills() {
  const found = new Map();
  if (k < 2 && drillMode !== "tune")
    for (const e of part[3]) {
      const top = bendTop(e[5]);
      if (e[3] < 1 || (drillMode === "bend" ? top < 0.4 : !e[5]?.v || top))
        continue;
      const key = [e[2], e[3], top].join(),
        old = found.get(key);
      if (old) {
        old.times++;
        if (e[1] > old.e[1]) old.e = e;
      } else
        found.set(key, {
          ...{ e, top, times: 1, mode: drillMode, key: drillMode + key },
          midi: midiOf(e),
        });
    }
  drillList = [...found.values()].sort((a, b) => b.times - a.times);
  for (const d of drillList) {
    d.name = d.top ? bendWord(d.top) : "Vibrato";
    d.where = "corde de " + openLetter(d.e[2]) + ", frette " + fret(d.e[3]);
  }
}
function pickDrill(i) {
  if (!drillList.length) drill = null;
  else {
    drillAt[drillMode] = clamp(i, 0, drillList.length - 1);
    drill = drillList[drillAt[drillMode]];
    if (!drill.event) {
      const curve = Array.from({ length: 251 }, (_, n) => [
        n * 4,
        2 * drillLine(drill, (n / 250) * DRILL),
      ]).flat();
      drill.event = [
        0,
        DRILL * 1000,
        drill.e[2],
        drill.e[3],
        12,
        { b: curve },
        fi,
      ];
    }
    pos = drill.e[0] + 1;
  }
  stopDrill();
  drillMine = null;
  dirty = true;
}
function enterTraining() {
  if (playing) pause();
  if (taping) dropTake();
  for (const b of $("drillBar").querySelectorAll("button"))
    press(b, b.dataset.drill === drillMode);
  document.body.toggleAttribute("data-tune", drillMode === "tune");
  leaveTuner();
  // The tuner follows the part on show.
  if (drillMode === "tune" && k < 2) aimTuner(guitarOf(part), wants(part));
  listDrills();
  pickDrill(drillAt[drillMode] ?? 0);
}
function leaveTraining() {
  stopDrill();
  leaveTuner();
  document.body.removeAttribute("data-tune");
}
for (const b of $("drillBar").querySelectorAll("button"))
  b.onclick = () => {
    if (b.dataset.drill === "tune" && k < 2) return openTuner();
    drillMode = b.dataset.drill;
    enterTraining();
    if (drillMode === "tune") openMic();
  };
const drillTitle = () =>
  tuning()
    ? ["ACCORD", tuneTitle(tuneTo)]
    : drill
      ? [twoDigits(drillAt[drillMode] + 1), drill.name + " · " + drill.where]
      : [
          "––",
          drillMode === "bend"
            ? "Pas de bends dans cette partie"
            : "Pas de vibrato dans cette partie",
        ];
function stepDrill(way) {
  if (tuning()) return stepString(way);
  pickDrill(drillAt[drillMode] + way);
}
function openDrills() {
  if (tuning()) return openTunings();
  $("phrasesTitle").textContent = "Choisir un exercice";
  $("phraseList").replaceChildren(
    ...drillList.map((d, i) =>
      phraseRow(
        twoDigits(i + 1),
        d.name + " · " + d.where + (d.times > 1 ? " ×" + d.times : ""),
        bests[d.key] ? percent(bests[d.key]) : "",
        d === drill,
        () => pickDrill(i),
      ),
    ),
  );
  if (drillList.length) $("phrases").showModal();
}

/* Its own transport */
function playDrill(rec = false) {
  if (tuning()) return hearString();
  if (drillRun) return stopDrill();
  if (!drill)
    return notifyImport(
      "Cette partie n’a rien à travailler ici. Choisis une autre partie, ou ouvre l’exercice de bends intégré.",
      false,
      ["Exercice de bends", bendWorkout],
    );
  audio();
  silence();
  const beat = 0.5,
    wait = rec || isOn("countIn") ? 4 * beat : 0,
    start = ac.currentTime + 0.06 + wait;
  if (wait) for (let i = 0; i < 4; i++) tock(start - (4 - i) * beat, i === 0);
  drillRun = { start, long: DRILL / speed, rec, midi: [], wait };
  if (rec) {
    taping = { blocks: [], drill: true };
    document.body.dataset.rec = "";
    $("record").lastElementChild.textContent = "Arrêter";
    drillMine = null;
  }
  if (!rec || bandMayPlay()) soundDrill(start);
}
function soundDrill(when) {
  const was = mode;
  mode = 0;
  sound([...drill.event], when);
  mode = was;
}
function stopDrill() {
  if (!drillRun) return;
  if (drillRun.rec) tapingOff();
  drillRun = null;
  silence();
  showPlay("play");
  dirty = true;
}
async function recordDrill() {
  if (tuning()) return void openMic();
  if (drillRun?.rec) return stopDrill();
  stopDrill();
  if (!drill) return playDrill();
  if (await openMic()) playDrill(true);
}
const bendWorkout = () => $("pasteGo").click();
function gradeDrill(blocks) {
  const pcm = collectTake({
      ...{ blocks, start: drillRun.start, speed },
      range: [0, DRILL * 1000],
    }),
    note = {
      ...{ e: drill.e, midi: drill.midi, at: LEAD, long: DRILL / speed },
      pull: (u) => drillLine(drill, u * DRILL),
      line: (u) =>
        drill.mode === "bend"
          ? drill.top * smooth((u * DRILL - 0.18) / 0.42)
          : 0,
      ...{ top: drill.top, vib: drill.mode === "vibrato", leg: 0 },
    },
    r = grade({
      ...{ pcm, rate: ac.sampleRate, push: pushFor, range: hearingRange() },
      groups: [{ name: drill.name, notes: [note] }],
    }),
    { hop, midi } = r.track,
    mark = r.parts[0].notes[0];
  drillMine = {
    ...{ from: -(LEAD + r.lag) * speed, step: hop * speed },
    midi: tidy(midi),
    ...{ score: r.score, heard: r.heard },
    tips:
      mark.wrong &&
      tuningName(part[2]) &&
      !tuningName(part[2].map((m) => m + mark.wrong))
        ? ["Ta guitare est en accordage standard. " + retune()]
        : r.parts[0].tips,
    // Where it settled, in cents above the fretted note
    settled: mark.bend ? mark.bend.got * 100 : (mark.off ?? 0),
  };
  if (!r.heard)
    return notifyImport("Rien n’a été entendu. Vérifie ton micro ou ton entrée.");
  drillMine.best = r.score > (bests[drill.key] || 0);
  if (drillMine.best) {
    bests[drill.key] = +r.score.toFixed(3);
    keep("best", JSON.stringify(bests));
  }
}
// Moves the drill on. Returns where it is, in seconds at full speed.
function drillFrame() {
  if (deck !== "training") return;
  if (tuning()) {
    tuneFrame();
    drawDial();
    return;
  }
  if (drillRun) {
    const { start, long, rec, wait } = drillRun,
      now = ac.currentTime - start;
    if (now < 0 && wait)
      showPlay("count", clamp(5 + Math.floor(now / 0.5), 1, 4));
    else showPlay("pause");
    if (rec) {
      const heard = listen();
      if (heard) {
        const at = heard.time - start - lateness();
        if (at > 0)
          join(
            drillRun.midi,
            drillRun,
            Math.round((at * speed) / 0.01),
            heard.midi,
          );
      }
      if (now > long + 0.42) {
        const { blocks } = taping;
        gradeDrill(blocks);
        stopDrill();
      }
    } else if (now >= long) {
      if (repeat) {
        drillRun.start += long + 0.25;
        soundDrill(drillRun.start);
      } else {
        drillRun = null;
        showPlay("again");
      }
    }
    if (drill) pos = drill.e[0] + clamp(now / long, 0.01, 0.98) * drill.e[1];
    dirty = true;
  }
  drawDial();
  drawGraph();
  const lit = Math.round(
    8 *
      (drillRun
        ? clamp((ac.currentTime - drillRun.start) / drillRun.long, 0, 1)
        : drillMine?.score || 0),
  );
  while ($("leds").children.length < 8)
    $("leds").append(document.createElement("i"));
  [...$("leds").children].forEach((el, i) =>
    el.classList.toggle("lit", i < lit),
  );
  const best = drill && bests[drill.key];
  $("hint").textContent = !drill
    ? "Choisis une autre partie, ou appuie sur Lecture pour un exercice"
    : drillRun?.rec
      ? "Enregistrement…"
      : drillMine?.heard
        ? "Prise " +
          percent(drillMine.score) +
          (drillMine.best ? " · nouveau record" : "") +
          " · " +
          (drillMine.tips.slice(0, 2).join(". ") || "Pile poil")
        : best
          ? "Record " + percent(best)
          : "Appuie sur Lecture pour l’entendre, puis sur Enregistrer pour l’essayer";
}

/* The dial */
const dial = $("dial"),
  dg = dial.getContext("2d");
let dialFace = null,
  needle = 0,
  dialKey = "";
// Cents at the left, the top and the right of the dial
const dialScale = () =>
  drillMode === "bend" && drill
    ? [0, Math.max(2, Math.ceil(drill.top)) * 100]
    : [-100, 100];
// The clean look: an arc, and the reading in plain figures
function paintFlatDial(size, px) {
  const c = document.createElement("canvas"),
    g = c.getContext("2d"),
    R = size / 2,
    [low, high] = dialScale(),
    turn = (v) => Math.PI * (1 + (v - low) / (high - low)),
    arc = (a, b, color) => {
      g.beginPath();
      g.arc(0, 0, R * 0.84, a, b);
      g.lineWidth = R * 0.085;
      g.strokeStyle = color;
      g.stroke();
    };
  c.width = c.height = Math.round(size * px);
  g.scale(px, px);
  g.translate(R, R);
  arc(Math.PI * 0.96, Math.PI * 2.04, "#2f2b28");
  if (drillMode === "vibrato") {
    arc(turn(-45), turn(-18), "#ff7a1a");
    arc(turn(18), turn(45), "#ff7a1a");
  } else if (drill)
    arc(turn(drill.top * 100 - 12), turn(drill.top * 100 + 12), "#ff7a1a");
  for (let i = 0; i <= 50; i++) {
    const big = i % 25 === 0,
      mid = i % 5 === 0;
    g.save();
    g.rotate(turn(low + ((high - low) * i) / 50));
    g.fillStyle = big ? "#f3eee6" : mid ? "#a89f94" : "#5b544c";
    g.fillRect(R * (mid ? 0.705 : 0.73), -1, R * (mid ? 0.06 : 0.035), 2);
    g.restore();
  }
  [low, (low + high) / 2, high].forEach((v, i) =>
    say(
      ...[g, (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v)],
      ...[[-R * 0.58, 0, R * 0.57][i], [0, -R * 0.6, 0][i]],
      ...["#a89f94", face(R * 0.1, 700)],
    ),
  );
  say(g, "cents", 0, R * 0.62, "#a89f94", face(R * 0.085, 600));
  return { c, R, turn, low, high };
}
function paintDial(size, px) {
  if (skinned) return paintFlatDial(size, px);
  const c = document.createElement("canvas"),
    g = c.getContext("2d"),
    R = size / 2,
    [low, high] = dialScale(),
    turn = (v) => Math.PI * (1 + (v - low) / (high - low));
  c.width = c.height = Math.round(size * px);
  g.scale(px, px);
  g.translate(R, R);
  const ring = (r, fill) => {
      g.beginPath();
      g.arc(0, 0, r, 0, 7);
      g.fillStyle = fill;
      g.fill();
    },
    metal = g.createConicGradient(0.6, 0, 0);
  "fbf8f3,8f877d,ded7cd,9a9288,fffdf9,857d73,d5cdc2,a29a8f,f6f2ec,8f877d,e6dfd6,fbf8f3"
    .split(",")
    .forEach((v, i, a) => metal.addColorStop(i / (a.length - 1), "#" + v));
  const cast = g.createRadialGradient(0, R * 0.05, R * 0.8, 0, R * 0.05, R);
  cast.addColorStop(0, "#5b442c");
  cast.addColorStop(1, "#5b442c00");
  ring(R, cast);
  ring(R * 0.945, "#d9c9b3");
  ring(R * 0.93, "#efe5d6");
  ring(R * 0.885, "#5d554c");
  ring(R * 0.878, metal);
  ring(R * 0.795, "#48413a");
  const paper = g.createRadialGradient(-R * 0.2, -R * 0.35, 0, 0, 0, R * 0.79);
  paper.addColorStop(0, "#fffaf0");
  paper.addColorStop(0.75, "#f1e6d2");
  paper.addColorStop(1, "#cdbb9f");
  ring(R * 0.78, paper);
  // Where the needle should end up
  const zone = (a, b, color) => {
    g.beginPath();
    g.arc(0, 0, R * 0.69, turn(a), turn(b));
    g.lineWidth = R * 0.05;
    g.strokeStyle = color;
    g.stroke();
  };
  if (drillMode === "vibrato") {
    zone(-45, -18, "#f2660a");
    zone(18, 45, "#f2660a");
  } else if (drill) zone(drill.top * 100 - 12, drill.top * 100 + 12, "#ea4a10");
  const n = 50;
  for (let i = -9; i <= n + 9; i++) {
    const a = turn(low + ((high - low) * i) / n),
      big = i % 25 === 0,
      mid = i % 5 === 0;
    g.save();
    g.rotate(a);
    g.fillStyle = "#2b231c";
    g.fillRect(
      R * (big ? 0.6 : mid ? 0.645 : 0.66),
      -(big ? 1.4 : 0.7),
      R * (big ? 0.12 : mid ? 0.075 : 0.05),
      big ? 2.8 : 1.4,
    );
    g.restore();
  }
  const type = (s) => face(R * s, 800, "italic ");
  [low, (low + high) / 2, high].forEach((v, i) =>
    say(
      ...[g, (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v)],
      ...[[-R * 0.5, 0, R * 0.47][i], [0, -R * 0.52, 0][i]],
      ...["#1f1a16", type(0.125)],
    ),
  );
  say(g, "CENTS", 0, R * 0.355, "#2b231c", face(R * 0.078));
  g.fillStyle = "#2b231c";
  for (const s of [-1, 1])
    g.fillRect(s < 0 ? -R * 0.38 : R * 0.17, R * 0.353, R * 0.21, 1);
  // The window for the reading
  const well = [-R * 0.36, R * 0.42, R * 0.72, R * 0.225];
  g.fillStyle = "#c5b498";
  g.beginPath();
  g.roundRect(well[0] - 4, well[1] - 4, well[2] + 8, well[3] + 8, 9);
  g.fill();
  g.fillStyle = "#1a0f07";
  g.beginPath();
  g.roundRect(...well, 6);
  g.fill();
  return { c, R, turn, well, hub: metal, low, high };
}
function drawDial() {
  const size = Math.min(
      dial.parentElement.clientWidth,
      dial.parentElement.clientHeight,
    ),
    px = sharp(size, size);
  if (size < 40) return;
  const key = [size, px, drillMode, drill?.top, document.fonts?.status].join();
  if (key !== dialKey) {
    dialKey = key;
    dial.style.width = dial.style.height = size + "px";
    dial.width = dial.height = Math.round(size * px);
    dialFace = (tuning() ? paintTuner : paintDial)(size, px);
  }
  if (tuning()) return drawTuner(size, px);
  const { c, R, turn, well, low, high } = dialFace,
    g = dg,
    [value, text, right] = reading();
  needle = still.matches ? value : mix(needle, value, 0.32);
  // Read by tests/takes.mjs
  dial.dataset.reading = text && text + " " + Math.round(value);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, dial.width, dial.height);
  g.drawImage(c, 0, 0);
  g.setTransform(px, 0, 0, px, R * px, R * px);
  const over = (high - low) * (skinned ? 0.03 : 0.16),
    a = turn(clamp(needle, low - over, high + over));
  if (skinned) {
    const tone = right ? "#5fe3c4" : "#f3eee6";
    g.lineCap = "round";
    g.lineWidth = R * 0.022;
    g.strokeStyle = tone;
    g.beginPath();
    g.moveTo(Math.cos(a) * R * 0.1, Math.sin(a) * R * 0.1);
    g.lineTo(Math.cos(a) * R * 0.78, Math.sin(a) * R * 0.78);
    g.stroke();
    g.beginPath();
    g.arc(0, 0, R * 0.04, 0, 7);
    g.fillStyle = tone;
    g.fill();
    say(
      ...[g, text.replace("ct", "").replace("-", "−") || "–", 0, R * 0.4],
      ...[
        text ? (right ? "#5fe3c4" : "#ff9a52") : "#5b544c",
        face(R * 0.3, 800),
      ],
    );
    return;
  }
  g.save();
  g.translate(2, 5);
  g.rotate(a);
  g.fillStyle = "#3b24122e";
  g.fillRect(-R * 0.1, -2, R * 0.78, 4);
  g.restore();
  g.save();
  g.rotate(a);
  g.beginPath();
  g.moveTo(-R * 0.16, -3.4);
  g.lineTo(R * 0.7, -0.9);
  g.lineTo(R * 0.7, 0.9);
  g.lineTo(-R * 0.16, 3.4);
  g.fillStyle = "#f2660a";
  g.fill();
  g.restore();
  const hub = (r, fill) => {
      g.beginPath();
      g.arc(0, 0, r, 0, 7);
      g.fillStyle = fill;
      g.fill();
    },
    shade = g.createConicGradient(0.4, 0, 0);
  [
    "#fdfbf8",
    "#978f85",
    "#e7e0d7",
    "#9d958b",
    "#fdfbf8",
    "#8f877d",
    "#e2dbd2",
    "#fdfbf8",
  ].forEach((v, i, all) => shade.addColorStop(i / (all.length - 1), v));
  hub(R * 0.185, "#0000002e");
  hub(R * 0.175, "#6d655b");
  hub(R * 0.168, shade);
  hub(R * 0.055, "#7a7268");
  hub(R * 0.048, shade);
  readout(g, text, well, right ? "#5fe3c4" : "#ff9a1f");
}
const signed = (cents) => {
  const v = Math.round(cents);
  return (v > 0 ? "+" : v < 0 ? "-" : "") + Math.abs(v) + "ct";
};
// What the dial shows: [cents, words, good]
function reading() {
  if (!drill) return [0, "", false];
  const t = drillRun ? (ac.currentTime - drillRun.start) * speed : 0,
    want = drillRun && t > 0 ? drillLine(drill, clamp(t, 0, DRILL)) * 100 : 0,
    heard = ears.on && (!drillRun || drillRun.rec) ? listen() : null;
  if (
    heard &&
    heard.midi === heard.midi &&
    Math.abs(heard.midi - drill.midi) < 5
  ) {
    const mine = (heard.midi - drill.midi) * 100,
      // Between attempts, compare with where the bend should end.
      off = mine - (drillRun ? want : drill.top * 100);
    return [mine, signed(off), Math.abs(off) < 15];
  }
  if (!drillRun && drillMine?.heard) {
    const off = drillMine.settled - drill.top * 100;
    return [drillMine.settled, signed(off), Math.abs(off) < 15];
  }
  return [want, drillRun && t > 0 ? Math.round(want) + "ct" : "", false];
}
// Seven glowing bars per digit
const SEGMENTS = {
  0: "abcdef",
  1: "bc",
  2: "abged",
  3: "abgcd",
  4: "fgbc",
  5: "afgcd",
  6: "afgedc",
  7: "abc",
  8: "abcdefg",
  9: "abfgcd",
  "-": "g",
  c: "ged",
  t: "fged",
  A: "abcefg",
  B: "cdefg",
  C: "adef",
  D: "bcdeg",
  E: "adefg",
  F: "aefg",
  G: "acdef",
  L: "def",
  H: "bcefg",
  o: "cdeg",
  i: "c",
  " ": "",
  "+": "g",
};
function readout(g, text, [x, y, w, h], color) {
  const tall = h * 0.62,
    wide = tall * 0.5,
    gap = tall * 0.26,
    t = tall * 0.115,
    sharp = text.indexOf("♯") - 1, // seven bars cannot draw one
    chars = [...text.replace("♯", "")],
    left = x + (w - chars.length * (wide + gap) + gap) / 2 + tall * 0.06;
  const bar = (px, py, long, flat) => {
    g.beginPath();
    if (flat) {
      g.moveTo(px + t * 0.6, py);
      g.lineTo(px + t * 1.2, py - t / 2);
      g.lineTo(px + long - t * 1.2, py - t / 2);
      g.lineTo(px + long - t * 0.6, py);
      g.lineTo(px + long - t * 1.2, py + t / 2);
      g.lineTo(px + t * 1.2, py + t / 2);
    } else {
      g.moveTo(px, py + t * 0.6);
      g.lineTo(px + t / 2, py + t * 1.2);
      g.lineTo(px + t / 2, py + long - t * 1.2);
      g.lineTo(px, py + long - t * 0.6);
      g.lineTo(px - t / 2, py + long - t * 1.2);
      g.lineTo(px - t / 2, py + t * 1.2);
    }
    g.fill();
  };
  g.save();
  g.beginPath();
  g.roundRect(x, y, w, h, 6);
  g.clip();
  g.transform(1, 0, -0.13, 1, (y + h / 2) * 0.13, 0);
  if (chars.length) {
    g.globalAlpha = 0.55;
    g.drawImage(glow(color), x - w * 0.1, y - h * 0.5, w * 1.2, h * 2);
    g.globalAlpha = 1;
  }
  chars.forEach((ch, i) => {
    const px = left + i * (wide + gap),
      py = y + (h - tall) / 2,
      half = tall / 2,
      parts = {
        a: [px, py, wide, true],
        b: [px + wide, py, half, false],
        c: [px + wide, py + half, half, false],
        d: [px, py + tall, wide, true],
        e: [px, py + half, half, false],
        f: [px, py, half, false],
        g: [px, py + half, wide, true],
      },
      lit = SEGMENTS[ch] ?? "";
    g.fillStyle = "#ff9a1f14";
    for (const s of "abcdefg") bar(...parts[s]);
    g.fillStyle = color;
    for (const s of lit) bar(...parts[s]);
    if (i === sharp)
      say(
        g,
        "♯",
        px + wide + gap * 0.62,
        py + tall * 0.1,
        color,
        face(tall * 0.5),
      );
  });
  g.restore();
}

/* Target and you, for a drill or for the take on show */
const graph = $("graph"),
  gg = graph.getContext("2d");
function drawGraph() {
  const g = gg,
    [w, h] = fresh(graph, g),
    top = 46,
    low = h - 16,
    left = 18,
    right = w - 18;
  g.strokeStyle = "#ffffff14";
  g.lineWidth = 1;
  g.beginPath();
  for (let i = 0; i <= 10; i++) {
    const x = Math.round(mix(left, right, i / 10)) + 0.5;
    g.moveTo(x, top);
    g.lineTo(x, low);
  }
  for (let i = 0; i <= 4; i++) {
    const y = Math.round(mix(top, low, i / 4)) + 0.5;
    g.moveTo(left, y);
    g.lineTo(right, y);
  }
  g.stroke();
  const key = (x, color, text) => {
    g.fillStyle = color;
    g.fillRect(x, 23, 18, 2.5);
    say(g, text, x + 26, 25, "#f1e8db", face(16), "left");
  };
  // The line breaks where it would jump `leap` pixels or more.
  const curve = (points, color, leap = Infinity) => {
    g.strokeStyle = color;
    g.lineWidth = 2.4;
    g.lineJoin = g.lineCap = "round";
    g.beginPath();
    let last = NaN;
    for (const [x, y] of points) {
      if (x < left - 2 || x > right + 2) continue;
      const v = clamp(y, top - 6, low + 6);
      if (Math.abs(y - last) < leap) g.lineTo(x, v);
      else if (y === y) g.moveTo(x, v);
      last = y;
    }
    g.stroke();
  };
  if (deck === "takes")
    return takeGraph(g, { w, h, top, low, left, right, key, curve });
  if (!drill)
    return say(g, "Rien à montrer pour l’instant", w / 2, h / 2, "#8f8373", face(18));
  const up = Math.max(1, drill.top),
    range = drill.mode === "vibrato" ? [-1, 1] : [-0.35, up + 0.45],
    x = (t) => mix(left, right, t / DRILL),
    y = (v) => mix(low, top, (v - range[0]) / (range[1] - range[0]));
  say(
    ...[
      g,
      drill.top
        ? pitch(drill.midi) + "  →  " + pitch(drill.midi + drill.top)
        : pitch(drill.midi),
    ],
    ...[left + 4, 25, "#f1e8db", face(23), "left"],
  );
  if (w > 330) {
    key(w - 190, "#ff8426", "Cible");
    key(w - 86, "#f4eadc", "Toi");
  }
  curve(
    Array.from({ length: 241 }, (_, i) => [
      x((i / 240) * DRILL),
      y(drillLine(drill, (i / 240) * DRILL)),
    ]),
    "#ff8426",
  );
  const mine = drillRun?.rec
    ? { midi: drillRun.midi, from: 0, step: 0.01 }
    : drillMine;
  if (mine)
    curve(
      Array.from(mine.midi, (m, i) => [
        x(mine.from + i * mine.step),
        y((m ?? NaN) - drill.midi),
      ]),
      "#f4eadc",
      y(0) - y(LEAP),
    );
  if (drillRun) {
    const t = (ac.currentTime - drillRun.start) * speed;
    if (t >= 0 && t <= DRILL) {
      const at = x(t),
        v = y(drillLine(drill, t));
      g.fillStyle = "#ffffff66";
      g.fillRect(at, top, 1, low - top);
      shine(g, "#ff8a2a", at, v, 15);
      g.fillStyle = "#fff3dc";
      g.beginPath();
      g.arc(at, v, 3.4, 0, 7);
      g.fill();
    }
  }
}
