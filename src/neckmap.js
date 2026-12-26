// Neck map: an upright fretboard beside the 3D view. It draws the same planned
// fingers and the same string displacement, so the two always agree.
let neckOn = innerWidth > 720,
  neckWhole = false,
  neckTop = 0,
  neckAim = 0,
  neckClock = 0,
  neckKey = "";
try {
  const saved = localStorage.getItem("stage.live.neck");
  if (saved) neckOn = saved === "on";
} catch {}
const neckBox = $("neck"),
  neckInk = $("neckMap").getContext("2d"),
  NECK_ZOOM = 9;
const neckFits = () =>
  deck === "player" && k < 2 && !bandView && !!part.frames?.length;
const neckRoom = () => (neckBox.hidden ? 0 : neckBox.offsetWidth);
function neckFrame() {
  const fits = neckFits();
  // On a narrow stage it takes turns with the second picture.
  const beside = stage.clientWidth > 860 || !splitOn();
  neckBox.hidden = !(neckOn && fits && beside);
  stage.classList.toggle("mapped", !neckBox.hidden);
  stage.style.setProperty("--neck", neckRoom() + "px");
  // No room for the names of the keys below the picture
  stage.classList.toggle(
    "tight",
    !!layout && (live.mode !== "off" || stage.clientWidth - neckRoom() < 240),
  );
  $("neckToggle").hidden = !fits;
  $("neckToggle").classList.toggle("on", !neckBox.hidden);
  $("neckToggle").setAttribute("aria-pressed", String(!neckBox.hidden));
}
$("neckToggle").onclick = () => {
  neckOn = neckBox.hidden;
  if (neckOn && stage.clientWidth <= 860) {
    if (layout && split) angle = 5;
    split = false;
  }
  dirty = true;
  try {
    localStorage.setItem("stage.live.neck", neckOn ? "on" : "off");
  } catch {}
};
neckBox.onclick = () => {
  neckWhole = !neckWhole;
  dirty = true;
};
// Frets shrink towards the body, gently enough that the top ones stay readable.
const neckAt = (f) => f * (1 - f * 0.008);
const bendName = (semis) =>
  ({ 0.5: "¼", 1: "½", 2: "1", 3: "1½", 4: "2" })[
    Math.round(semis * 2) / 2
  ] || semis.toFixed(1);
// The lowest and highest frets the hand needs around now.
function neckSpan(from, to) {
  if (jam) return [jam.e[3], jam.e[3]];
  let low = 99,
    high = 0;
  const frames = part.frames;
  for (let i = Math.max(0, ix(frames, from)); i < frames.length; i++) {
    if (frames[i][0] > to && low < 99) break;
    for (const e of frames[i][1].incoming)
      if (e[3] > 0) {
        const end = e[3] + (e[5]?.s > 0 ? e[5].d || 0 : 0);
        low = Math.min(low, e[3], end);
        high = Math.max(high, e[3], end);
      }
  }
  return low > 24 ? null : [low, high];
}
function drawNeck(changed = false) {
  if (neckBox.hidden) return;
  const now = performance.now(),
    dt = Math.min(60, now - neckClock);
  neckClock = now;
  const map = $("neckMap"),
    w = map.clientWidth,
    h = map.clientHeight,
    tune = part[2],
    n = tune.length,
    frets = part[3].reduce((a, e) => Math.max(a, e[3]), 0) > 22 ? 24 : 22,
    show = neckWhole ? frets : NECK_ZOOM;
  // Stay put while the phrase fits with a fret to spare at either end, and move
  // early enough to see what is next.
  const span = neckSpan(pos - 150, pos + 1300 * speed);
  if (neckWhole) neckAim = 0;
  else if (
    span &&
    (span[0] < neckAim + 2 ||
      span[1] > neckAim + show - 1 ||
      neckAim > frets - show)
  ) {
    const here = neckSpan(pos - 1, pos) || span,
      wide = span[1] - span[0] >= show ? here : span;
    neckAim = clamp(
      Math.round((wide[0] + wide[1] - 1 - show) / 2),
      0,
      frets - show,
    );
  }
  const there = Math.abs(neckAim - neckTop) < 0.01 || still.matches;
  neckTop = there ? neckAim : mix(neckTop, neckAim, 1 - Math.exp(-dt / 130));
  if (!there) dirty = true;
  const key = [pos, si, fi, neckTop, neckWhole, w, h, bypass].join();
  if (!changed && key === neckKey) return;
  neckKey = key;

  const px = sharp(w, h),
    g = neckInk;
  if (map.width !== Math.round(w * px) || map.height !== Math.round(h * px)) {
    map.width = Math.round(w * px);
    map.height = Math.round(h * px);
  }
  g.setTransform(px, 0, 0, px, 0, 0);
  g.clearRect(0, 0, w, h);
  const top = 34,
    foot = h - 48,
    left = 30,
    right = w - 14,
    gap = (right - left - 28) / (n - 1),
    a = neckAt(neckTop),
    scale = (foot - top) / (neckAt(neckTop + show) - a);
  const y = (f) => top + (neckAt(f) - a) * scale,
    x = (s) => left + 14 + s * gap,
    // A fingertip sits just behind the wire.
    seat = (f) => y(f) - Math.min(0.42 * (y(f) - y(f - 1)), 15),
    size = clamp((y(neckTop + show) - y(neckTop + show - 1)) * 0.42, 6, 12.5);
  const say = (text, tx, ty, color, font = 12, align = "center") => {
    g.font = face(font * 1.18);
    g.textAlign = align;
    g.textBaseline = "middle";
    g.fillStyle = color;
    g.fillText(text, tx, ty);
  };
  const disc = (cx, cy, r, fill, line, width = 2) => {
    g.beginPath();
    g.arc(cx, cy, r, 0, 7);
    if (fill) {
      g.fillStyle = fill;
      g.fill();
    }
    if (line) {
      g.lineWidth = width;
      g.strokeStyle = line;
      g.stroke();
    }
  };

  // Board, wires and inlays
  g.save();
  g.beginPath();
  g.rect(0, top, w, foot - top);
  g.clip();
  g.fillStyle = "#3a261b";
  g.fillRect(left, top, right - left, foot - top);
  for (let f = Math.max(0, Math.floor(neckTop)); f <= frets; f++) {
    const at = y(f);
    if (at > foot + 30) break;
    g.fillStyle = f ? "#a9a8a2" : "#efe8d4";
    g.fillRect(left, at - (f ? 1 : 3), right - left, f ? 2 : 6);
    if (!f) continue;
    const middle = (y(f - 1) + at) / 2;
    if ([3, 5, 7, 9, 15, 17, 19, 21].includes(f))
      disc((left + right) / 2, middle, 4, "#d8d2c42e");
    if (f % 12 === 0)
      for (const s of [0.27, 0.73])
        disc(mix(left, right, s), middle, 4, "#d8d2c42e");
    const marked = f % 12 === 0 || [3, 5, 7, 9].includes(f % 12);
    if (!neckWhole || marked)
      say(f, left - 14, middle, marked ? "#e4e1d9" : "#8a8d90", 11);
  }
  g.restore();

  // What is sounding now, with the live bend, slide and vibrato
  const hand = handNow(3),
    { held, bars, ahead } = hand,
    playing = [...hand.live, ...hand.mutes].sort((p, q) => p[0] - q[0]);
  const neck = neckNow(),
    dir = (s) => (s >= n / 2 ? -1 : 1); // thin strings are pushed towards the thick ones
  const shift = (s, f, semis) => {
    if (!semis) return 0;
    if (!neck) return dir(s) * semis * gap * 0.95;
    const hx = neck.pressX(Math.max(1, f)),
      wide = neck.stringY(0, hx) - neck.stringY(1, hx);
    return (
      ((-neck.bendDir(s) *
        Math.sign(semis) *
        neck.bendPush(s, Math.max(1, f), Math.abs(semis))) /
        wide) *
      gap
    );
  };
  const live = playing.map((e) => {
    const u = clamp((pos - e[0]) / e[1], 0, 1),
      [bend, , slid] = motion(e, u),
      top = e[5]?.b ? Math.max(...e[5].b.filter((_, i) => i % 2)) / 2 : 0;
    return { e, bend, top, at: e[3] + slid, dx: shift(e[2], e[3], bend) };
  });
  const pushed = Array(n).fill(null);
  for (const o of live) if (o.dx) pushed[o.e[2]] = { dx: o.dx, f: o.at };
  // Strings shoved aside by a bend come straight from the 3D view.
  if (neck)
    human.strings?.forEach((s, i) => {
      if (!s.dragged || !s.push) return;
      const hx = neck.pressX(Math.max(1, s.fret));
      pushed[i] = {
        dx: (-s.push / (neck.stringY(0, hx) - neck.stringY(1, hx))) * gap,
        f: s.fret,
      };
    });
  g.save();
  g.beginPath();
  g.rect(0, top - 3, w, foot - top + 3);
  g.clip();
  for (let s = 0; s < n; s++) {
    const p = pushed[s],
      lit = live.some((o) => o.e[2] === s);
    g.lineWidth = 1 + (n - 1 - s) * 0.34 + (lit ? 0.6 : 0);
    g.strokeStyle = lit ? "#ffd9c9" : "#a39c8d";
    g.beginPath();
    if (p) {
      // Straight from nut to finger to bridge, as a stretched string runs.
      const d = (f) => 1 - 2 ** (-f / 12),
        near = clamp(d(Math.max(0, neckTop)) / d(p.f), 0, 1),
        far = clamp((1 - d(neckTop + show)) / (1 - d(p.f)), 0, 1);
      g.moveTo(x(s) + p.dx * near, top - 3);
      g.lineTo(x(s) + p.dx, seat(p.f));
      g.lineTo(x(s) + p.dx * far, foot);
    } else {
      g.moveTo(x(s), top - 3);
      g.lineTo(x(s), foot);
    }
    g.stroke();
  }

  // One finger across several strings reads as a bar
  const lie = ({ f, from, to }, color) => {
    g.lineCap = "round";
    g.lineWidth = size * 1.5;
    g.strokeStyle = color;
    g.beginPath();
    g.moveTo(x(from), seat(f));
    g.lineTo(x(to), seat(f));
    g.stroke();
    g.lineCap = "butt";
  };
  // Where the fingers go next, nearest first, and what they keep down now
  for (const [i, { spots, bars }] of [...ahead.entries()].reverse()) {
    g.globalAlpha = [1, 0.5, 0.26][i];
    for (const b of bars) lie(b, "#7ae4ce55");
    for (const { s, f, finger } of spots) {
      disc(x(s), seat(f), size * 0.86, "#122024d9", "#7ae4ce");
      say(finger || "", x(s), seat(f) + 0.5, "#7ae4ce", size * 1.1);
    }
  }
  g.globalAlpha = 1;
  for (const b of bars) lie(b, b.lit ? "#ff784a88" : "#8f452b99");
  for (const { s, f, finger, soon } of held) {
    disc(x(s), seat(f), size, "#7d3b22", soon ? "#fff" : "#ff9c78", 1.5);
    say(finger, x(s), seat(f) + 0.5, "#ffe1d6", size * 1.25);
  }
  for (const o of live) {
    const { e, top: goal } = o;
    if (e[3] <= 0) continue;
    const cy = seat(Math.max(0.6, o.at)),
      cx = x(e[2]) + o.dx;
    if (goal) {
      // Ring: how far the bend must go. It turns solid when the pitch is there.
      const tx = x(e[2]) + shift(e[2], e[3], goal),
        there = Math.abs(o.bend - goal) < 0.2,
        side = Math.sign(tx - x(e[2])) || 1;
      disc(x(e[2]), cy, 3, "#ffce77");
      g.setLineDash(there ? [] : [4, 3]);
      disc(tx, cy, size + 4, null, there ? "#8dff9e" : "#ffce77", 2.5);
      g.setLineDash([]);
      const room = tx + side * (size + 26),
        ok = room > left && room < right;
      say(
        bendName(goal),
        ok ? tx + side * (size + 9) : tx,
        ok ? cy : cy - size - 13,
        there ? "#8dff9e" : "#ffce77",
        12,
        ok ? (side < 0 ? "right" : "left") : "center",
      );
    } else if (e[5]?.s > 0 && e[5].d) {
      const to = seat(e[3] + e[5].d),
        d = Math.sign(to - cy);
      if (Math.abs(to - cy) > size) {
        g.strokeStyle = g.fillStyle = "#ffce77";
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx, to);
        g.stroke();
        g.beginPath();
        g.moveTo(cx - 5, to - 7 * d);
        g.lineTo(cx + 5, to - 7 * d);
        g.lineTo(cx, to);
        g.fill();
      }
    }
    disc(cx, cy, size, "#ff784a", "#1a0f0a", 1.5);
    say(
      e[5]?.a === "tapping" ? "T" : e.finger || "",
      cx,
      cy + 0.5,
      "#16100d",
      size * 1.25,
    );
  }
  g.restore();

  // String names, lit when the open string rings
  for (let s = 0; s < n; s++) {
    const e = live.find((o) => o.e[2] === s && o.e[3] <= 0)?.e,
      name = stringLetter(s);
    if (e) disc(x(s), 17, 10, e[3] < 0 ? "#6d7073" : "#ff784a");
    say(e?.[3] < 0 ? "×" : name, x(s), 17.5, e ? "#16100d" : "#c9cbc9", 12);
  }

  // Sounding pitch, and what the finger is doing to it
  const lead = live.findLast((o) => o.top || o.e[5]?.s > 0) || live.at(-1);
  const tone = (e, up = 0) => pitch(tune[e[2]] + e[3] + up);
  let title = "",
    under = neckWhole ? "Touche pour zoomer" : "Touche pour tout le manche";
  if (lead && lead.e[3] >= 0) {
    const { e, top: goal } = lead,
      fx = e[5] || {},
      names = live
        .filter((o) => o.e[3] >= 0)
        .sort((p, q) => p.e[2] - q.e[2])
        .map((o) => tone(o.e));
    title = goal ? tone(e) + " → " + tone(e, goal) : names.slice(-4).join(" ");
    const pct = goal ? Math.round(clamp(lead.bend / goal, 0, 1.1) * 20) * 5 : 0;
    if (goal) under = steps(goal).replace(/^une? /, "") + " bend · " + pct + "%";
    else if (fx.s > 0 && fx.d) under = "Slide vers " + fret(e[3] + fx.d);
    else if (fx.v) under = "Vibrato";
    else if (fx.a === "tapping") under = "Tap";
    else if (fx.j === "H") under = "Hammer-on";
    else if (fx.j === "P") under = "Pull-off";
    else if (e[4] < 0) under = "Palm mute";
    under = under[0].toUpperCase() + under.slice(1);
  } else if (lead) title = "Étouffé";
  say(title, w / 2, h - 30, "#f1eee5", title.length > 14 ? 13 : 17);
  say(under, w / 2, h - 11, "#a6a9ab", 11);
}
