// Takes: the tape machine. Its reels turn while the music plays and the two
// needles follow the sound.
const tape = $("tape"),
  rg = tape.getContext("2d"),
  vu = $("vu"),
  vg = vu.getContext("2d");
let reelArt = null,
  reelTurn = 0,
  reelClock = 0,
  reelKey = "",
  vuArt = null,
  vuKey = "",
  needles = [0, 0];
const brushed = (g, x, y, turn = 0) => {
  const s = g.createConicGradient(turn, x, y);
  "fbf8f4,a79f94,ece6de,b1a99e,fdfbf8,9b9388,e5dfd6,ada599,fbf8f4,a39b90,ebe5dd,fbf8f4"
    .split(",")
    .forEach((v, i, a) => s.addColorStop(i / (a.length - 1), "#" + v));
  return s;
};
function paintReel(R, px) {
  const c = document.createElement("canvas"),
    g = c.getContext("2d");
  c.width = c.height = Math.round(2 * R * px);
  g.scale(px, px);
  g.translate(R, R);
  const disc = (r, fill) => {
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.fillStyle = fill;
    g.fill();
  };
  disc(R, "#5b3a12");
  const rim = g.createConicGradient(0.5, 0, 0);
  "ffd88a,b9731f,f5b95a,a8631a,ffe2a4,b06a1e,eeb052,c27c26,ffd88a"
    .split(",")
    .forEach((v, i, a) => rim.addColorStop(i / (a.length - 1), "#" + v));
  disc(R * 0.985, rim);
  disc(R * 0.87, "#6f4312");
  // The wound tape
  disc(R * 0.85, "#2c1c13");
  for (let r = R * 0.33; r < R * 0.84; r += 1.7) {
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.lineWidth = 0.7;
    g.strokeStyle = (r / 1.7) % 3 < 1 ? "#5a3b2866" : "#120a0666";
    g.stroke();
  }
  const sheen = g.createConicGradient(0, 0, 0);
  [0, 0.1, 0.2, 0.5, 0.6, 0.7, 1].forEach((t, i) =>
    sheen.addColorStop(t, i % 3 === 1 ? "#ffdcae33" : "#ffdcae00"),
  );
  disc(R * 0.85, sheen);
  // Three aluminium arms
  const arm = new Path2D();
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * Math.PI) / 3 - Math.PI / 2,
      p = (r, d) => [r * Math.cos(a + d), r * Math.sin(a + d)];
    arm.moveTo(...p(R * 0.26, -1.02));
    arm.quadraticCurveTo(...p(R * 0.36, -0.42), ...p(R * 0.9, -0.27));
    arm.arc(0, 0, R * 0.9, a - 0.27, a + 0.27);
    arm.quadraticCurveTo(...p(R * 0.36, 0.42), ...p(R * 0.26, 1.02));
    arm.closePath();
  }
  g.save();
  g.translate(1.5, 3);
  g.fillStyle = "#0000006b";
  g.fill(arm);
  g.restore();
  g.fillStyle = brushed(g, 0, 0, 0.4);
  g.fill(arm);
  g.lineWidth = 1;
  g.strokeStyle = "#fffaf0a6";
  g.stroke(arm);
  disc(R * 0.3, brushed(g, 0, 0, 0.4));
  disc(R * 0.225, "#7f776c");
  disc(R * 0.215, brushed(g, 0, 0, 1.4));
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * Math.PI) / 3 + 0.5;
    g.beginPath();
    g.arc(R * 0.145 * Math.cos(a), R * 0.145 * Math.sin(a), R * 0.026, 0, 7);
    g.fillStyle = "#3a332c";
    g.fill();
  }
  disc(R * 0.07, "#4c443b");
  disc(R * 0.052, brushed(g, 0, 0, 2.2));
  return c;
}
// The clean look shows the take itself: how loud you were along the passage
function drawWave() {
  const [start, end] = (taping || current)?.range || shownPassage(),
    n = Math.max(10, Math.floor((tape.clientWidth - 36) / 5)),
    key = [tape.clientWidth, tape.clientHeight, Math.round(pos), start, end]
      .concat(current?.id, taping?.blocks.length)
      .join();
  if (key === reelKey) return;
  reelKey = key;
  const peaks = takePeaks(n),
    g = rg,
    [w, h] = fresh(tape, g),
    top = Math.max(...peaks, 0.04),
    here = ((pos - start) / (end - start)) * n,
    mid = h * 0.6,
    tall = h * 0.31;
  say(
    ...[g, taping ? "Enregistrement" : current ? current.name : "Pas encore de prise"],
    ...[18, 22, "#f3eee6", face(18), "left"],
  );
  say(
    ...[g, fmt(clamp(pos, start, end) - start) + " / " + fmt(end - start)],
    ...[w - 18, 22, "#a89f94", face(17, 600), "right"],
  );
  for (let i = 0; i < n; i++) {
    const v = Math.max(1.5, (peaks[i] / top) * tall);
    g.fillStyle =
      i > here
        ? "#4b4641"
        : taping
          ? "#ff5b3d"
          : current
            ? "#5fe3c4"
            : "#a89f94";
    g.beginPath();
    g.roundRect(18 + i * 5, mid - v, 3, 2 * v, 1.5);
    g.fill();
  }
}
// The loudest moment in each of `n` stretches of the take
function takePeaks(n) {
  const list = new Float32Array(n),
    from = taping || current;
  if (!from) return list;
  const { range, speed } = from,
    long = (range[1] - range[0]) / 1000 / speed,
    put = (pcm, rate, at) => {
      for (let i = 0; i < pcm.length; i += 4) {
        const b = Math.floor(((at + i / rate) / long) * n);
        if (b >= 0 && b < n) list[b] = Math.max(list[b], Math.abs(pcm[i]));
      }
    };
  if (taping) {
    if (taping.pcm) put(taping.pcm, 44100, -LEAD);
    for (const [time, data] of taping.blocks)
      put(data, ac.sampleRate, time - taping.start - taping.late);
    return list;
  }
  if (from.peaks?.length !== n) {
    put(from.pcm, from.rate, -LEAD - (from.lag || 0));
    from.peaks = list;
  }
  return from.peaks;
}
function drawReels() {
  if (skinned) return drawWave();
  const now = performance.now(),
    dt = Math.min(60, now - reelClock),
    w = tape.clientWidth,
    h = tape.clientHeight,
    px = sharp(w, h);
  reelClock = now;
  if (playing && !still.matches && ac.currentTime >= started)
    reelTurn += (dt / 1000) * 2.6 * speed;
  const key = [w, h, px, reelTurn.toFixed(3)].join();
  if (key === reelKey || w < 40) return;
  reelKey = key;
  const [W, H] = fresh(tape, rg),
    g = rg,
    R = Math.min(W * 0.236, H * 0.345),
    left = [W / 2 - R * 1.055, R + H * 0.035],
    right = [W / 2 + R * 1.055, R + H * 0.035],
    y = H * 0.845,
    r = Math.min(R * 0.16, 15);
  if (reelArt?.key !== R + "/" + px)
    reelArt = { key: R + "/" + px, c: paintReel(R, px) };
  const disc = (x, y, r, fill) => {
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fillStyle = fill;
    g.fill();
  };
  const posts = [
    [left[0] - R * 0.72, H * 0.76],
    [left[0] - R * 0.3, y + H * 0.055],
    [right[0] + R * 0.3, y + H * 0.055],
    [right[0] + R * 0.72, H * 0.76],
  ];
  // The tape's way from reel to reel
  g.lineWidth = 3;
  g.lineJoin = "round";
  g.strokeStyle = "#46291a";
  g.beginPath();
  g.moveTo(left[0] - R * 0.9, left[1] + R * 0.1);
  g.lineTo(posts[0][0] - r, posts[0][1]);
  g.lineTo(posts[1][0] - r * 0.6, posts[1][1] + r * 0.8);
  g.lineTo(posts[2][0] + r * 0.6, posts[2][1] + r * 0.8);
  g.lineTo(posts[3][0] + r, posts[3][1]);
  g.lineTo(right[0] + R * 0.9, right[1] + R * 0.1);
  g.stroke();
  for (const [i, [x, cy]] of [left, right].entries()) {
    g.drawImage(
      glow("#4a2f16"),
      x - R * 1.16 + 4,
      cy - R * 1.12 + 10,
      R * 2.32,
      R * 2.32,
    );
    g.save();
    g.translate(x, cy);
    g.rotate(reelTurn * (i ? 1.04 : 1) + i * 0.7);
    g.drawImage(reelArt.c, -R, -R, 2 * R, 2 * R);
    g.restore();
  }
  // Head block between two rubber wheels
  const bw = R * 1.12,
    bh = H * 0.15,
    bx = W / 2 - bw / 2,
    by = y - bh * 0.62;
  for (const s of [-1, 1]) {
    disc(W / 2 + s * (bw / 2 + r * 1.35), y, r * 1.55, "#1b1714");
    disc(
      W / 2 + s * (bw / 2 + r * 1.35),
      y,
      r * 0.8,
      brushed(g, W / 2 + s * (bw / 2 + r * 1.35), y, reelTurn * 3),
    );
  }
  const steel = g.createLinearGradient(0, by, 0, by + bh);
  ["#fffdf9", "#c6bdb1", "#efe9e0", "#8f867a"].forEach((v, i) =>
    steel.addColorStop(i / 3, v),
  );
  g.fillStyle = "#4a3a2a55";
  g.beginPath();
  g.roundRect(bx + 1, by + 5, bw, bh, [bh * 0.42, bh * 0.42, 6, 6]);
  g.fill();
  g.fillStyle = steel;
  g.beginPath();
  g.roundRect(bx, by, bw, bh, [bh * 0.42, bh * 0.42, 6, 6]);
  g.fill();
  g.strokeStyle = "#7d7468";
  g.lineWidth = 1;
  g.stroke();
  for (const d of [-0.33, 0, 0.33])
    disc(W / 2 + bw * d, by + bh * 0.55, 3.2, "#6e655a");
  for (const [x, cy] of posts) {
    disc(x + 1, cy + 3, r, "#4a332255");
    disc(x, cy, r, "#6b6359");
    disc(x, cy, r * 0.92, brushed(g, x, cy, reelTurn * 4));
    disc(x, cy, r * 0.26, "#5a5248");
  }
}

/* Two VU meters */
const VU = [-20, -10, -7, -5, -3, -1, 0, 1, 3],
  vuTurn = (db) => {
    // Loudness is spread the way a real meter spreads it.
    const v = 10 ** (clamp(db, -40, 4) / 20) / 10 ** (3 / 20);
    return -Math.PI / 2 + (v - 0.5) * 1.55;
  };
function paintVU(w, h, px) {
  const c = document.createElement("canvas"),
    g = c.getContext("2d");
  c.width = Math.round(w * px);
  c.height = Math.round(h * px);
  g.scale(px, px);
  g.fillStyle = "#1a1512";
  g.beginPath();
  g.roundRect(0, 0, w, h, 11);
  g.fill();
  const paper = g.createRadialGradient(
    w / 2,
    h * 0.75,
    0,
    w / 2,
    h * 0.6,
    w * 0.66,
  );
  paper.addColorStop(0, "#fff3cf");
  paper.addColorStop(0.55, "#f7d796");
  paper.addColorStop(1, "#cd923f");
  g.fillStyle = paper;
  g.beginPath();
  g.roundRect(7, 7, w - 14, h - 14, 6);
  g.fill();
  // As wide as the paper allows with "+3" still on it
  const size = Math.max(11, Math.min(h * 0.1, w * 0.085)),
    cx = w * 0.485,
    R = Math.min(h * 0.88, (w * 0.515 - 12 - size * 0.5) / 0.7 - size * 1.2),
    cy = h * 0.34 + R,
    dot = (db, r) => [
      cx + r * Math.cos(vuTurn(db)),
      cy + r * Math.sin(vuTurn(db)),
    ];
  g.lineWidth = 1.8;
  g.strokeStyle = "#2b2018";
  g.beginPath();
  g.arc(cx, cy, R, vuTurn(-20), vuTurn(0));
  g.stroke();
  g.lineWidth = 5;
  g.strokeStyle = "#d0361b";
  g.beginPath();
  g.arc(cx, cy, R + 1.5, vuTurn(0), vuTurn(3));
  g.stroke();
  for (const db of VU) {
    g.lineWidth = 1.6;
    g.strokeStyle = db > 0 ? "#d0361b" : "#2b2018";
    g.beginPath();
    g.moveTo(...dot(db, R));
    g.lineTo(...dot(db, R + size * 0.52));
    g.stroke();
    say(
      ...[g, (db > 0 ? "+" : "") + Math.abs(db), ...dot(db, R + size * 1.2)],
      ...[db > 0 ? "#c22d14" : "#2b2018", face(size)],
    );
  }
  say(g, "VU", cx, h * 0.7, "#2b2018", face(h * 0.17));
  return { c, cx, cy, R };
}
function drawMeters() {
  const w = vu.clientWidth,
    h = vu.clientHeight,
    px = sharp(w, h),
    // 0 on the meter is a healthy level, not the loudest possible one.
    goal = loud.map((v) => decibels(v) + 14);
  needles = needles.map((n, i) => mix(n, goal[i], 0.2));
  const key = [w, h, needles.map((n) => n.toFixed(1))].join();
  if (key === vuKey || w < 40) return;
  vuKey = key;
  if (skinned) return drawBars();
  const mw = (w - 14 * 3) / 2,
    mh = h - 24;
  if (vuArt?.key !== w + "/" + h)
    vuArt = { key: w + "/" + h, ...paintVU(mw, mh, px) };
  fresh(vu, vg);
  needles.forEach((db, i) => {
    const g = vg,
      x = 14 + i * (mw + 14);
    g.save();
    g.translate(x, 12);
    g.drawImage(vuArt.c, 0, 0, mw, mh);
    g.beginPath();
    g.roundRect(7, 7, mw - 14, mh - 14, 6);
    g.clip();
    const a = vuTurn(db),
      { cx, cy, R } = vuArt;
    g.lineWidth = 2;
    g.strokeStyle = "#5a3a1c44";
    g.beginPath();
    g.moveTo(cx + 4, cy);
    g.lineTo(cx + 4 + R * 1.08 * Math.cos(a), cy + 3 + R * 1.08 * Math.sin(a));
    g.stroke();
    g.strokeStyle = "#c22d14";
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + R * 1.08 * Math.cos(a), cy + R * 1.08 * Math.sin(a));
    g.stroke();
    // Glass
    g.fillStyle = "#ffffff1f";
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(mw * 0.62, 0);
    g.lineTo(mw * 0.4, mh);
    g.lineTo(0, mh);
    g.fill();
    g.restore();
  });
}

// The same two levels as bars
function drawBars() {
  const g = vg,
    [w, h] = fresh(vu, g),
    left = 34,
    x = (db) => mix(left, w - 18, clamp((db + 36) / 40, 0, 1)),
    tall = clamp(h * 0.11, 8, 16);
  for (const [i, db] of needles.entries()) {
    const y = h * (0.34 + i * 0.22);
    say(g, "LR"[i], 18, y + 1, "#a89f94", face(16));
    for (const [from, to, dim, lit] of [
      [-36, -6, "#24423b", "#5fe3c4"],
      [-6, 0, "#4a381f", "#ffb55a"],
      [0, 4, "#4a231b", "#ff5b3d"],
    ]) {
      g.fillStyle = dim;
      g.fillRect(x(from), y - tall / 2, x(to) - x(from) - 2, tall);
      if (db <= from) continue;
      g.fillStyle = lit;
      g.fillRect(
        ...[x(from), y - tall / 2],
        ...[Math.min(x(db), x(to) - 2) - x(from), tall],
      );
    }
  }
  for (const db of [-30, -20, -10, 0])
    say(g, db || "0 dB", x(db), h * 0.8, "#a89f94", face(14, 600));
}

/* The take over the guide */
function takeGraph(g, { w, h, top, low, left, right, key, curve }) {
  const t = current,
    range = t?.range || shownPassage(),
    x = (ms) => mix(left, right, (ms - range[0]) / (range[1] - range[0])),
    events =
      k < 2
        ? part[3].filter(
            (e) => e[3] >= 0 && e[0] < range[1] && e[0] + e[1] > range[0],
          )
        : [];
  const away = t ? 110 : 20, // room for the score
    keyed = w > 430,
    title = t ? t.name.replace(/^\d+ /, "") : phraseList[phraseAt(pos)].name;
  say(
    g,
    cut(g, title, w - away - left - (keyed ? 186 : 0), face(21)),
    left + 4,
    25,
    "#f1e8db",
    face(21),
    "left",
  );
  if (!events.length)
    return say(
      g,
      "Choisis une partie de guitare ou de basse",
      w / 2,
      h / 2,
      "#8f8373",
      face(18),
    );
  let lowest = 200,
    highest = 0;
  const lines = events.map((e) => {
    const s = trace(e),
      m = midiOf(e);
    lowest = Math.min(lowest, m + Math.min(...s));
    highest = Math.max(highest, m + Math.max(...s));
    return Array.from(s, (v, i) => [e[0] + (e[1] * i) / (s.length - 1), m + v]);
  });
  const y = (m) =>
    mix(low - 4, top + 4, (m - lowest + 1) / (highest - lowest + 2));
  for (const line of lines)
    curve(
      line.map(([a, m]) => [x(a), y(m)]),
      "#ff9d3c",
    );
  if (t) {
    const { from, step, midi } = t.curve,
      first = Math.max(0, Math.floor((range[0] - from) / step));
    curve(
      Array.from(midi.subarray(first), (m, i) => [
        x(from + (first + i) * step),
        y(m),
      ]),
      "#5fe3c4",
      y(0) - y(LEAP),
    );
    say(g, percent(t.score), w - 20, 27, "#ff9d3c", face(34, 800), "right");
  }
  if (keyed) {
    key(w - away - 172, "#ff9d3c", "Modèle");
    key(w - away - 90, "#5fe3c4", t?.demo ? "Démo" : "Toi");
  }
  const at = x(clamp(pos, range[0], range[1]));
  shine(g, "#ff7a1a", at, (top + low) / 2, 26);
  g.fillStyle = "#ff8a30";
  g.fillRect(at - 1, top - 5, 2, low - top + 9);
  g.beginPath();
  g.moveTo(at - 6, top - 11);
  g.lineTo(at + 6, top - 11);
  g.lineTo(at, top - 1);
  g.fill();
}
