// Studio: the amp's knobs and switches, its valves and the level meters.
const RIG = {
    gain: ["Gain", 0, 100, 35],
    bass: ["Graves", -12, 12, 0],
    mid: ["Médiums", -12, 12, 0],
    treble: ["Aigus", -12, 12, 0],
    room: ["Pièce", 0, 200, 100],
    master: ["Master", 0, 140, 100],
  },
  rig = Object.fromEntries(Object.entries(RIG).map(([n, r]) => [n, r[3]])),
  links = { drive: true, amp: true, cab: true, delay: true, room: true };
let standby = true, // the amps are on
  takeThroughAmp = false,
  clickBus,
  probes = null;
try {
  const saved = JSON.parse(keep("rig") || "{}");
  for (const n in RIG)
    if (n !== "gain" && saved[n] >= RIG[n][1] && saved[n] <= RIG[n][2])
      rig[n] = saved[n];
  for (const n in links) if (saved.links?.[n] === false) links[n] = false;
} catch {}
const saveRig = () => keep("rig", JSON.stringify({ ...rig, links }));

/* Called by the player when the sound starts, and whenever a knob turns */
function studio() {
  if (!ac) return;
  if (!probes) {
    const split = ac.createChannelSplitter(2);
    probes = [0, 1].map((i) => {
      const a = ac.createAnalyser();
      a.fftSize = 1024;
      split.connect(a, i);
      return a;
    });
    speakers.connect(split);
  }
  loudness();
  tone();
}
function loudness() {
  if (!ac) return;
  const off = $("mute").getAttribute("aria-pressed") === "true";
  master.gain.setTargetAtTime(1.04 * (rig.master / 100), ac.currentTime, 0.012);
  speakers.gain.setTargetAtTime(
    off ? 0 : speakers.level,
    ac.currentTime,
    0.012,
  );
  clicks().gain.setTargetAtTime(off ? 0 : 1, ac.currentTime, 0.012);
}
function clicks() {
  if (!clickBus) {
    clickBus = gain(1);
    clickBus.connect(ac.destination);
  }
  return clickBus;
}
// Bass, mid and treble sit after the cabinet. At zero they change nothing.
function toneStack(line) {
  const eq = [
    filter("lowshelf", 170),
    filter("peaking", 760),
    filter("highshelf", 2600),
  ];
  eq[1].Q.value = 0.7;
  ["bass", "mid", "treble"].forEach((n, i) => (eq[i].gain.value = rig[n]));
  for (const f of eq) line = line.connect(f);
  return [line, eq];
}
function tone() {
  for (const { eq } of allAmps())
    ["bass", "mid", "treble"].forEach((n, i) =>
      eq[i].gain.setTargetAtTime(rig[n], ac.currentTime, 0.015),
    );
  const wet = roomLevel();
  for (const { room, wetness } of allAmps())
    room?.gain.setTargetAtTime(wetness * wet, ac.currentTime, 0.02);
  for (const { tail, base } of ambience.values())
    tail.gain.setTargetAtTime(base * wet, ac.currentTime, 0.02);
}
const roomLevel = () => (links.room ? rig.room / 100 : 0);

for (const [name, [label, low, high, usual]] of Object.entries(RIG)) {
  const cell = document.createElement("div"),
    title = document.createElement("span"),
    dialKnob = document.createElement("label"),
    input = document.createElement("input");
  title.textContent = label;
  dialKnob.className = "knob";
  dialKnob.title = label + ". Glisse vers le haut ou le bas, double-clic pour remettre.";
  input.type = "range";
  input.min = low;
  input.max = high;
  input.step = 1;
  input.value = rig[name];
  input.defaultValue = usual;
  input.value = rig[name];
  input.setAttribute("aria-label", label);
  dialKnob.append(document.createElement("i"), input);
  cell.append(title, dialKnob);
  $("knobs").append(cell);
  const show = knob(dialKnob);
  let calm;
  input.oninput = () => {
    rig[name] = +input.value;
    if (name === "gain") {
      $("drive").value = rig.gain;
      drive();
    }
    studio();
    saveRig();
    title.textContent =
      label +
      " " +
      (low < 0
        ? (rig[name] > 0 ? "+" : "") + rig[name] + " dB"
        : rig[name] + "%");
    clearTimeout(calm);
    calm = setTimeout(() => (title.textContent = label), 1100);
  };
  if (name === "gain")
    $("drive").addEventListener("input", () => {
      input.value = rig.gain = +$("drive").value;
      show();
    });
  input.dataset.knob = name;
}
// Each song starts with its own usual gain.
function resetGain() {
  rig.gain = 35;
  $("drive").value = 35;
  const input = $("knobs").querySelector("[data-knob=gain]");
  input.value = 35;
  input.dispatchEvent(new Event("input"));
  $("knobs").querySelector("span").textContent = "Gain";
}
for (const b of $("links").children) {
  press(b, links[b.dataset.link]);
  b.onclick = () => {
    const n = b.dataset.link;
    links[n] = !links[n];
    press(b, links[n]);
    saveRig();
    if (playing) seek(pos);
    else studio();
  };
}
$("standby").onclick = () => {
  standby = !standby;
  $("standby").setAttribute("aria-checked", String(standby));
  if (playing) seek(pos);
};

/* Levels, eased the way a needle moves */
const wave = new Float32Array(1024),
  loud = [0, 0];
function measure() {
  for (const i of [0, 1]) {
    let power = 0;
    if (probes) {
      probes[i].getFloatTimeDomainData(wave);
      for (const v of wave) power += v * v;
    }
    const rms = Math.sqrt(power / wave.length);
    loud[i] = mix(loud[i], rms, rms > loud[i] ? 0.42 : 0.1);
  }
}
const decibels = (v) => 20 * Math.log10(v + 1e-6);
const meters = $("levels"),
  mg = meters.getContext("2d");
let metersKey = "";
function drawLevels() {
  const now = loud.map((v) =>
      Math.round(clamp((decibels(v) + 42) / 38, 0, 1) * 40),
    ),
    key = [now, meters.clientWidth].join();
  if (key === metersKey) return;
  metersKey = key;
  const [w, h] = fresh(meters, mg),
    n = 40,
    cell = (w - 26) / n;
  now.forEach((lit, row) => {
    const y = row ? h / 2 + 2 : 3,
      tall = h / 2 - 5;
    say(mg, row ? "R" : "L", 7, y + tall / 2 + 1, "#e9ddcb", face(14, 800));
    for (let i = 0; i < n; i++) {
      const hot = i > 34;
      mg.fillStyle =
        i < lit
          ? hot
            ? "#ff4a26"
            : i > 27
              ? "#ff8a1f"
              : "#ffb63f"
          : hot
            ? "#331510"
            : "#33261a";
      mg.fillRect(22 + i * cell, y, cell - 2, tall);
    }
  });
}

/* Valves: painted once, then their glow follows the sound */
const tubes = $("glow"),
  tg = tubes.getContext("2d");
let tubeArt = null,
  tubeKey = "",
  heat = 0;
function paintTube(w, h, px) {
  const c = document.createElement("canvas"),
    g = c.getContext("2d"),
    m = w / 2;
  c.width = Math.round(w * px);
  c.height = Math.round(h * px);
  g.scale(px, px);
  const flat = (x0, x1, ...stops) => {
    const s = g.createLinearGradient(x0, 0, x1, 0);
    stops.forEach((v, i) => s.addColorStop(i / (stops.length - 1), v));
    return s;
  };
  const body = new Path2D(),
    r = w * 0.4,
    top = h * 0.08,
    foot = h * 0.82;
  body.moveTo(m - r * 0.86, foot);
  body.lineTo(m - r * 0.86, foot - h * 0.06);
  body.quadraticCurveTo(m - r, foot - h * 0.1, m - r, foot - h * 0.2);
  body.lineTo(m - r, top + r * 0.95);
  body.bezierCurveTo(
    m - r,
    top + r * 0.2,
    m - r * 0.3,
    top + r * 0.16,
    m - r * 0.16,
    top,
  );
  body.quadraticCurveTo(m, top - h * 0.035, m + r * 0.16, top);
  body.bezierCurveTo(
    m + r * 0.3,
    top + r * 0.16,
    m + r,
    top + r * 0.2,
    m + r,
    top + r * 0.95,
  );
  body.lineTo(m + r, foot - h * 0.2);
  body.quadraticCurveTo(m + r, foot - h * 0.1, m + r * 0.86, foot - h * 0.06);
  body.lineTo(m + r * 0.86, foot);
  // Socket and base
  g.fillStyle = flat(
    m - r,
    m + r,
    "#6e665e",
    "#f3efe9",
    "#8d857b",
    "#4a433c",
    "#b1a89d",
  );
  g.fillRect(m - r * 1.04, h * 0.885, r * 2.08, h * 0.075);
  g.fillStyle = flat(m - r, m + r, "#1a1614", "#4b423b", "#1f1a17", "#0b0908");
  g.fillRect(m - r * 0.9, foot - h * 0.01, r * 1.8, h * 0.085);
  g.save();
  g.clip(body);
  g.fillStyle = "#1d130b";
  g.fillRect(0, 0, w, h);
  // The plates inside
  const plate = r * 0.62,
    a = h * 0.3,
    b = h * 0.7;
  g.fillStyle = flat(
    m - plate,
    m + plate,
    "#0f0c0a",
    "#4d4540",
    "#2a2420",
    "#575049",
    "#14100d",
  );
  g.fillRect(m - plate, a, plate * 2, b - a);
  g.fillStyle = "#0b0807";
  for (let i = 0; i < 5; i++)
    g.fillRect(
      m - plate * 0.72,
      a + (b - a) * (0.13 + i * 0.17),
      plate * 1.44,
      h * 0.022,
    );
  g.fillStyle = flat(m - r, m + r, "#6b625a", "#d8d0c5", "#5d554d");
  g.fillRect(m - plate * 1.16, a - h * 0.022, plate * 2.32, h * 0.022);
  g.fillRect(m - plate * 1.16, b, plate * 2.32, h * 0.022);
  // Silvered dome
  const dome = g.createRadialGradient(
    m - r * 0.3,
    top + r * 0.35,
    0,
    m,
    top + r * 0.4,
    r * 1.15,
  );
  dome.addColorStop(0, "#fffaf2");
  dome.addColorStop(0.4, "#a79d92");
  dome.addColorStop(0.75, "#554c44c0");
  dome.addColorStop(1, "#554c4400");
  g.fillStyle = dome;
  g.fillRect(0, 0, w, top + r * 1.25);
  g.restore();
  // Glass edges and reflections
  g.save();
  g.clip(body);
  g.fillStyle = flat(
    m - r,
    m + r,
    "#ffffff59",
    "#ffffff05",
    "#ffffff00",
    "#ffffff08",
    "#ffffff40",
  );
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#ffffff4d";
  g.beginPath();
  g.roundRect(m - r * 0.76, h * 0.24, r * 0.15, h * 0.42, r * 0.07);
  g.fill();
  g.restore();
  g.lineWidth = 1.2;
  g.strokeStyle = "#ffe3bd66";
  g.stroke(body);
  return c;
}
function drawTubes() {
  if (skinned) return;
  const goal = standby
    ? 0.5 + clamp((decibels(Math.max(...loud)) + 40) / 34, 0, 1) * 0.5
    : 0;
  heat = mix(heat, goal, 0.07);
  const w = tubes.clientWidth,
    h = tubes.clientHeight,
    px = sharp(w, h),
    key = [w, h, px].join(),
    shown = key + heat.toFixed(2);
  if (!w || !h) return; // Small screens do without them.
  if (shown === tubeKey) return;
  tubeKey = shown;
  const n = w > 330 ? 4 : 3,
    tall = h * 0.92,
    wide = Math.min(w / (n + 0.35), tall * 0.5);
  if (tubeArt?.key !== key) tubeArt = { key, c: paintTube(wide, tall, px) };
  fresh(tubes, tg);
  const g = tg;
  for (let i = 0; i < n; i++) {
    const x = w / 2 + (i - (n - 1) / 2) * wide * 1.05,
      y = h - tall;
    g.globalAlpha = heat * 0.85;
    g.drawImage(
      glow("#ff6a10"),
      x - wide * 1.1,
      y + tall * 0.02,
      wide * 2.2,
      tall * 0.98,
    );
    g.globalAlpha = 1;
    g.drawImage(tubeArt.c, x - wide / 2, y, wide, tall);
    // Heater wires, with a softer light around them
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = heat;
    g.drawImage(
      glow("#ff7a18"),
      x - wide * 0.42,
      y + tall * 0.22,
      wide * 0.84,
      tall * 0.56,
    );
    g.drawImage(
      glow("#ffc25a"),
      x - wide * 0.17,
      y + tall * 0.3,
      wide * 0.34,
      tall * 0.42,
    );
    g.fillStyle = "#ffb04a";
    for (const d of [-0.055, 0.055])
      g.fillRect(x + wide * d - 1, y + tall * 0.33, 2, tall * 0.35);
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
  }
  // The guard rail in front
  const rail = g.createLinearGradient(0, h * 0.68, 0, h * 0.68 + 9);
  ["#fffdf9", "#8e867b", "#e9e3da", "#5d554c"].forEach((v, i) =>
    rail.addColorStop(i / 3, v),
  );
  g.fillStyle = rail;
  g.beginPath();
  g.roundRect(14, h * 0.68, w - 28, 8, 4);
  g.fill();
  for (const x of [18, w - 25]) {
    g.fillStyle = "#a79e92";
    g.fillRect(x, h * 0.68 + 7, 7, h);
  }
}

/* Everything that moves by itself in the view on show */
function deckAnimation() {
  inputFrame();
  tapingFrame();
  drillFrame();
  if (deck !== "studio" && deck !== "takes") return;
  measure();
  if (deck === "studio") {
    drawLevels();
    drawTubes();
  } else {
    drawReels();
    drawMeters();
    drawGraph();
  }
}
