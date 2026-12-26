// The display: the tab over its pitch curve, with one playhead through both.
const sheet = $("tab"),
  sg = sheet.getContext("2d"),
  RULER = 25;
let GUTTER = 74, // room for the names of the strings
  EDGE = 20,
  fitted = true, // the phrase fills the width; otherwise the tab scrolls
  near = 1, // 2 shows half as much time
  showMutes = true,
  shown = [0, 1000], // first and last moment on show
  aimed = null,
  slip = [0, 0],
  slid = 1,
  sheetClock = 0,
  dragged = null,
  marked = null, // a scored group to point out
  plan = { lanes: [], x: () => 0 };

// The chosen passage, or the phrase being played when it is long or not chosen
function shownPassage() {
  if (loopRange && loopRange[1] - loopRange[0] < 15000) return loopRange;
  const p = phraseList[phraseAt(pos)];
  return p ? [p.start, p.end] : [0, song.dur];
}
// Notes closer together than a tile is wide would cover each other, so a dense
// phrase scrolls instead of being squeezed in.
// Half folded, the screen stands on the table and you read it from there.
const afar = () => layout === "stand",
  tileOf = (gap) => clamp(gap - 2.5, 11, afar() ? 29 : 21);
let tight = 1,
  tightFor = "";
function squeeze([a, b]) {
  // Two digits, a hair apart
  const tile = k < 2 ? tileOf(plan.gap || 16) * 0.88 + 13 : 15,
    key = [si, fi, a, b, sheet.clientWidth, tile].join();
  if (key !== tightFor) {
    tightFor = key;
    const starts = part[3]
        .slice(ix(part[3], a - 1) + 1, ix(part[3], b - 1) + 1)
        .map((e) => e[0]),
      gaps = starts
        .slice(1)
        .map((t, i) => t - starts[i])
        .filter((gap) => gap > 20)
        .sort((p, q) => p - q),
      gap = gaps[gaps.length >> 2] || b - a;
    tight = clamp(
      (tile * (b - a)) / (gap * (sheet.clientWidth - GUTTER - EDGE)),
      1,
      5,
    );
  }
  return tight;
}
function wantedWindow() {
  if (!fitted) {
    const long = 6500 / near;
    return [pos - long * 0.3, pos + long * 0.7];
  }
  const [a, b] = shownPassage(),
    from = a - (b - a) * 0.03,
    long = (b - a) * 1.07,
    zoom = near * squeeze([a, b]);
  if (zoom <= 1) {
    const more = long / zoom - long;
    return [from - more / 2, from + long + more / 2];
  }
  const less = long / zoom,
    at = clamp(pos - less * 0.32, from, from + long - less);
  return [at, at + less];
}
// Slide to another phrase instead of jumping there.
function moveWindow() {
  const now = performance.now(),
    dt = Math.min(60, now - sheetClock),
    goal = wantedWindow();
  sheetClock = now;
  if (
    aimed &&
    Math.abs(goal[0] - aimed[0]) + Math.abs(goal[1] - aimed[1]) >
      (goal[1] - goal[0]) * 0.12
  ) {
    slip = [shown[0] - goal[0], shown[1] - goal[1]];
    slid = still.matches ? 1 : 0;
  }
  if (!aimed) slid = 1;
  aimed = goal;
  slid = Math.min(1, slid + dt / 260);
  const left = (1 - slid) ** 3;
  shown = [goal[0] + slip[0] * left, goal[1] + slip[1] * left];
  if (slid < 1) dirty = true;
}

// How the pitch of a note moves while it rings, in semitones
const traces = new WeakMap();
function trace(e) {
  let t = traces.get(e);
  if (t?.off === bypass) return t;
  const f = e[5] || {},
    moves =
      !bypass && (f.b || f.w || f.v || f.s || f.g != null || f.h === "PH"),
    n = moves ? clamp(Math.ceil(e[1] / 9), 8, 260) : 1;
  t = Float32Array.from({ length: n + 1 }, (_, i) =>
    motion(e, i / n).reduce((a, b) => a + b),
  );
  t.off = bypass;
  traces.set(e, t);
  return t;
}
const midiOf = (e) => (k < 2 ? part[2][e[2]] + Math.max(0, e[3]) : e[2]);
const drumRow = (m) =>
  [0, 1, 6, 6, 8, 7, 5, 4, 3, 9, 2, 8, 8, 8, 7, 7, 0][piece(m)];
const DRUM_ROWS = "Grosse caisse,Caisse claire,Tom basse,Tom 3,Tom 2,Tom 1,Charleston,Ride,Crash,Aux".split(
  ",",
);
// Only the drums this part plays get a lane.
const lanesOf = new WeakMap();
function drumLanes() {
  if (!lanesOf.has(part)) {
    const used = new Set(part[3].map((e) => drumRow(e[2])));
    lanesOf.set(
      part,
      DRUM_ROWS.map((_, i) => i).filter((i) => used.has(i)),
    );
  }
  return lanesOf.get(part);
}
const BANDS = ["Sub", "Grave", "Corps", "Médium", "Aigu", "Air"];

function drawDisplay() {
  if (!sheet.clientWidth) return;
  const slim = sheet.clientWidth < 440;
  GUTTER = slim ? 50 : 74;
  EDGE = slim ? 13 : 20;
  moveWindow();
  const g = sg,
    [w, h] = fresh(sheet, g),
    [t0, t1] = shown,
    x = (t) => GUTTER + ((t - t0) / (t1 - t0)) * (w - GUTTER - EDGE),
    events = part[3],
    strings = k < 2,
    lanes = k === 2 ? drumLanes() : [],
    rows = strings ? part[2].length : k === 2 ? lanes.length : k === 4 ? 6 : 0,
    margin = clamp(h * 0.095, 7, afar() ? 20 : 12),
    top = RULER + (h > 170 ? 20 : margin),
    low = h - margin,
    spare = low - top - 22,
    // The pitch lane shows up once the strings have room to spare.
    lean = afar() ? 24 : 14.5,
    pitched = k === 3 || (strings && spare - 52 > (rows - 1) * lean),
    gap = rows
      ? clamp(
          (strings && pitched ? spare - clamp(h * 0.3, 52, 150) : low - top) /
            Math.max(1, rows - 1),
          pitched ? lean : 0,
          afar() ? 40 : 30,
        )
      : 0,
    curveH = !pitched ? 0 : rows ? spare - gap * (rows - 1) : low - top,
    y = (row) => top + (rows - 1 - row) * gap,
    foot = rows ? top + (rows - 1) * gap : top,
    now = x(pos);
  plan = { x, y, rows, gap, top, foot, w, h, t0, t1 };

  const first = Math.max(0, ix(events, t0) - 60),
    list = [];
  for (let i = first; i < events.length && events[i][0] < t1; i++)
    if (events[i][0] + events[i][1] > t0) list.push(events[i]);
  const current = new Set(
      strings ? ringing() : active(part).filter((e) => e[0] <= pos),
    ),
    // Everything looks fresh while stopped; notes fade once they are played.
    state = (e) =>
      current.has(e)
        ? 1
        : (playing || taping || waiting()) && e[0] < pos
          ? -1
          : 0;

  // Bars and beats
  g.save();
  g.beginPath();
  g.rect(GUTTER - 8, 0, w - GUTTER + 8, h);
  g.clip();
  const [pa, pb] = shownPassage();
  let label = -99;
  for (let i = Math.max(0, ix(song.bars, t0)); i < song.bars.length; i++) {
    const [start, beats] = song.bars[i],
      end = barEnd(i);
    if (start > t1) break;
    const room = (x(end) - x(start)) / beats;
    for (let b = 0; b < beats; b++) {
      const at = start + ((end - start) * b) / beats,
        u = x(at),
        inside = at >= pa - 1 && at < pb - 1;
      g.fillStyle = b ? "#ffffff0c" : "#ffffff2b";
      g.fillRect(u, b ? RULER : RULER - 7, 1, h - RULER);
      if ((b && room < 46) || u - label < (b ? 30 : 24)) continue;
      label = u + (b ? 0 : 12);
      say(
        ...[g, b ? "." + (b + 1) : String(i + 1), u + 5, 13],
        inside ? (b ? "#8f8373" : "#f1e8db") : "#5d544a",
        ...[face(b ? 13 : 15), "left"],
      );
    }
  }
  if (marked) {
    g.fillStyle = "#ff7a1a1c";
    g.fillRect(x(marked[0]), RULER, x(marked[1]) - x(marked[0]), h - RULER);
  }
  if (dragged) {
    const [a, b] = [x(dragged[0]), x(dragged[1])].sort((p, q) => p - q);
    g.fillStyle = "#ff7a1a33";
    g.fillRect(a, 0, b - a, h);
  }
  // The passage as a rail, lit up to the playhead
  g.fillStyle = loopRange ? "#7d4a20" : "#4b4137";
  g.fillRect(x(pa), RULER - 1.5, x(pb) - x(pa), 2);
  g.fillStyle = "#ff7a1a";
  g.fillRect(x(pa), RULER - 1.5, clamp(now, x(pa), x(pb)) - x(pa), 2);
  if (repeat && loopRange)
    for (const [u, way] of [
      [x(pa), 1],
      [x(pb), -1],
    ]) {
      g.fillRect(u - 1, RULER - 9, 2.5, 15);
      g.beginPath();
      g.arc(u + way * 5, RULER - 5, 1.6, 0, 7);
      g.arc(u + way * 5, RULER + 1.5, 1.6, 0, 7);
      g.fill();
    }
  g.restore();

  // Lanes
  const busy = new Set([...current].map((e) => (strings ? e[2] : -1)));
  for (let r = 0; r < rows; r++) {
    const on = busy.has(r),
      v = Math.round(y(r));
    g.fillStyle = on ? "#ff7a1a66" : "#ffffff17";
    g.fillRect(GUTTER - 8, v, w - GUTTER - EDGE + 8, 1);
    if (on) {
      g.fillStyle = "#ff7a1a";
      g.fillRect(0, v - gap / 2 + 1, 3, gap - 2);
    }
    const name = strings
      ? stringLetter(r)
      : k === 2
        ? DRUM_ROWS[lanes[r]]
        : BANDS[r];
    if (strings)
      say(
        ...[g, rows - r, slim ? 13 : 26, v + 1, on ? "#ff9a4d" : "#75695c"],
        face(clamp(gap * 0.86, 10, 13), 600),
      );
    say(
      ...[g, name, slim ? (strings ? 30 : 24) : strings ? 48 : 34, v + 1],
      ...[on ? "#ff9a4d" : "#e6dac9", face(clamp(gap, 10, strings ? 16 : 13))],
    );
  }

  // The playhead goes over the notes, but not where the tab waits at one.
  const drawNow = () => {
    if (now < GUTTER - 8 || now > w - EDGE + 9) return;
    const beam = g.createLinearGradient(now - 13, 0, now + 13, 0);
    beam.addColorStop(0, "#ff7a1a00");
    beam.addColorStop(0.5, "#ff7a1a55");
    beam.addColorStop(1, "#ff7a1a00");
    g.fillStyle = beam;
    g.fillRect(now - 13, RULER, 26, h - RULER);
    g.fillStyle = "#ff8a30";
    g.fillRect(now - 0.9, RULER, 1.8, h - RULER);
    g.beginPath();
    g.moveTo(now - 6, RULER - 8);
    g.lineTo(now + 6, RULER - 8);
    g.lineTo(now, RULER + 2);
    g.fillStyle = "#ffa04d";
    g.fill();
  };
  if (waiting()) drawNow();
  g.save();
  g.beginPath();
  g.rect(GUTTER - 7, RULER + 1, w - GUTTER + 7, h);
  g.clip();
  if (strings) drawNotes(g, list, state, { x, y, gap, w, top, pitched });
  else if (k !== 3)
    for (const e of list) {
      const s = state(e),
        u = x(e[0]),
        v = y(k === 2 ? lanes.indexOf(drumRow(e[2])) : e[2]),
        size = k === 2 ? 3 + 3.6 * clamp(e[4] / 16, 0.12, 1) : 4;
      g.globalAlpha =
        (k === 2 && !isolated(e[2]) ? 0.2 : 1) * (s < 0 ? 0.4 : 1);
      if (s > 0) shine(g, "#ff7a1a", u, v, 20);
      g.fillStyle =
        s > 0 ? "#fff" : k === 2 ? palette[family[piece(e[2])]] : "#ffb55a";
      g.beginPath();
      g.roundRect(
        ...[u - size, v - size],
        ...[k === 2 ? 2 * size : Math.max(6, x(e[0] + e[1]) - u), 2 * size, 2],
      );
      g.fill();
      if (k === 2 && gap > 14 && e.hand != null)
        say(g, e.hand ? "R" : "L", u, v + 0.5, "#16120e", face(11));
      g.globalAlpha = 1;
    }
  g.restore();
  if (pitched) drawPitch(g, list, state, { x, now, w, low, curveH });

  if (!waiting()) drawNow();
}

function drawNotes(g, list, state, { x, y, gap, w, top, pitched }) {
  const tall = tileOf(gap),
    type = face(clamp(tall * 0.92, 11, afar() ? 26 : 16)),
    small = face(12.5, 600),
    lastOn = {};
  g.font = type;
  const digit = g.measureText("0").width;
  let muting = null;
  for (const e of list) {
    const s = state(e),
      f = e[5] || {},
      v = Math.round(y(e[2])) + 0.5,
      u = x(e[0]),
      end = Math.max(u + 4, x(e[0] + e[1]) - 2),
      next = nextOnString(e),
      wire = s > 0 ? "#ffae5c" : s < 0 ? "#7d5a38" : "#a88e70";
    if (e[3] < 0) {
      if (showMutes) {
        g.strokeStyle = s > 0 ? "#ff9f86" : "#d9553f";
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(u - 4, v - 4);
        g.lineTo(u + 4, v + 4);
        g.moveTo(u + 4, v - 4);
        g.lineTo(u - 4, v + 4);
        g.stroke();
      }
      continue;
    }
    // How long it rings
    g.fillStyle = wire;
    if (e[4] > 0) {
      g.fillRect(u, v - 0.8, end - u, 1.7);
      if (end - u > 34) g.fillRect(end - 1, v - 5, 1.8, 10);
    }
    // Notes that follow closely on the same string share the room.
    const text = fret(e[3]),
      full = Math.max(tall + 3, text.length * tall * 0.44 + 10),
      room = Math.min(
        ...[u - (lastOn[e[2]] ?? -999), next ? x(next[0]) - u : 999],
      ),
      wide = clamp(room - 1, Math.min(full, text.length * digit + 2), full),
      pale = s < 0 ? "#a08d78" : "#e9ddcb",
      over = v - tall / 2 - 7;
    // A slur from the note before
    if ((f.j === "H" || f.j === "P") && lastOn[e[2]] != null) {
      const from = lastOn[e[2]],
        mid = (from + u) / 2,
        rise = Math.min(12, 5 + (u - from) * 0.08);
      g.strokeStyle = pale;
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(from, v - tall / 2 - 1);
      g.quadraticCurveTo(mid, v - tall / 2 - rise * 1.5, u, v - tall / 2 - 1);
      g.stroke();
      if (u - from > 19) say(g, f.j, mid, v - tall / 2 - rise + 1, pale, small);
    }
    lastOn[e[2]] = u;
    let after = u + wide / 2 + 5;
    const word = bypass
      ? ""
      : f.b
        ? bendName(bendTop(f)).replace(/^f/, "F")
        : f.a === "tapping"
          ? "T"
          : f.h
            ? f.h
            : f.a
              ? { popping: "Pop", slapping: "Slap" }[f.a]
              : "";
    if (f.b && !bypass) {
      // Up to the note, straight up when it is bent before the pick
      const a = f.b[1] ? after + 3 : after - 3;
      g.strokeStyle = g.fillStyle = "#ffb55a";
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(a, over + 9);
      g.quadraticCurveTo(after + 5, over + 8, after + 5, over + 1);
      g.stroke();
      g.beginPath();
      g.moveTo(after + 5, over - 4);
      g.lineTo(after + 1.5, over + 2);
      g.lineTo(after + 8.5, over + 2);
      g.fill();
      after += 12;
    }
    if (word) {
      say(g, word, after, over + 1, "#ffcf92", small, "left");
      after += g.measureText(word).width + 6;
    }
    if (f.v && !bypass && end - after > 22) {
      const a = Math.max(after, u + (end - u) * 0.28),
        b = Math.min(end - 4, a + 84);
      if (b - a > 14) {
        g.strokeStyle = pale;
        g.lineWidth = 1.4;
        g.beginPath();
        for (let q = a; q <= b; q++)
          g.lineTo(q, over + 1 + 2.4 * Math.sin((q - a) * 0.72));
        g.stroke();
        if (end - b > 40)
          say(g, "5.7 Hz", b + 6, over + 1, "#a4978a", small, "left");
      }
    }
    if (f.s > 0 && f.d && !bypass) {
      const up = f.d > 0,
        a = Math.max(u + wide / 2 + 3, x(e[0] + e[1] * 0.36)),
        b = Math.max(a + 9, end - 3);
      g.strokeStyle = "#ffb55a";
      g.lineWidth = 1.7;
      g.beginPath();
      g.moveTo(a, v + (up ? 4 : -4));
      g.lineTo(b, v + (up ? -4 : 4));
      g.stroke();
      if (!next || next[3] !== e[3] + f.d)
        say(g, fret(e[3] + f.d), b + 8, v - 9, "#ffcf92", small);
    }
    // Your own playing colors a note as soon as it has been heard.
    const [fill, ink, line] =
      markOf(e) ||
      (s > 0
        ? ["#ff8b2c", "#231207", "#ffd9ac"]
        : s < 0
          ? ["#382a1e", "#dcc9b2", "#7b5a3c"]
          : ["#f6eee1", "#1f1a16", "#00000060"]);
    if (s > 0) shine(g, "#ff7a1a", u, v, tall * 2.1);
    g.beginPath();
    g.roundRect(u - wide / 2, v - tall / 2, wide, tall, 4);
    g.fillStyle = fill;
    g.fill();
    g.lineWidth = 1;
    g.strokeStyle = line;
    g.stroke();
    say(g, text, u, v + 0.8, ink, type);
    if (missedBefore(e)) {
      g.fillStyle = "#e2503a";
      g.beginPath();
      g.arc(u + wide / 2 - 1, v - tall / 2 + 1, 3, 0, 7);
      g.fill();
    }
    // Palm mutes share one bracket for as long as they last.
    if (e[4] < 0) {
      if (muting && u - muting[1] < 90) muting[1] = u;
      else {
        bracket(g, muting, top);
        muting = [u, u];
      }
    }
  }
  bracket(g, muting, top);
}
// The next note on the same string
function nextOnString(e) {
  const a = part[3];
  for (let i = ix(a, e[0]) + 1; i < a.length && a[i][0] < e[0] + 6000; i++)
    if (a[i][2] === e[2]) return a[i];
}
function bracket(g, span, top) {
  if (!span) return;
  const [a, b] = span,
    v = top - 13;
  say(g, "PM", a - 5, v, "#a4978a", face(12, 600), "left");
  if (b - a < 24) return;
  g.fillStyle = "#a4978a99";
  for (let u = a + 14; u < b; u += 7) g.fillRect(u, v, 4, 1);
  g.fillRect(b + 3, v - 3, 1.5, 7);
}

function drawPitch(g, list, state, { x, now, w, low, curveH }) {
  const real = list.filter((e) => e[3] >= 0 || k === 3);
  let lowest = 200,
    highest = 0;
  for (const e of real) {
    const m = midiOf(e),
      t = k < 2 ? trace(e) : [0];
    lowest = Math.min(lowest, m + Math.min(...t));
    highest = Math.max(highest, m + Math.max(...t));
  }
  if (lowest > highest) [lowest, highest] = [52, 64];
  const spare = Math.max(2, (10 - (highest - lowest)) / 2);
  lowest -= spare;
  highest += spare;
  // Ease the scale too, or the curve would jump when the phrase slides in.
  const goal = [lowest, highest];
  plan.scale =
    slid < 1 && scaleWas ? scaleWas.map((v, i) => mix(goal[i], v, 0.8)) : goal;
  scaleWas = plan.scale;
  const [a, b] = plan.scale,
    v = (m) => low - ((m - a) / (b - a)) * curveH;
  plan.v = v;
  const room = Math.max(1, Math.floor(curveH / 17)),
    step = [1, 2, 3, 4, 5, 7, 12, 24].find((s) => (b - a) / s <= room) || 24;
  for (let m = Math.ceil(a); m <= b; m++) {
    if (m % step) continue;
    say(g, pitch(m), GUTTER * 0.6, v(m) + 1, "#85796b", face(12.5, 600));
    g.fillStyle = "#ffffff0b";
    g.fillRect(GUTTER - 8, v(m), w - GUTTER - EDGE + 8, 1);
  }
  g.save();
  g.beginPath();
  g.rect(GUTTER - 7, low - curveH - 6, w - GUTTER + 7, curveH + 14);
  g.clip();
  for (const e of real) {
    const m = midiOf(e),
      s = state(e),
      t = k < 2 ? trace(e) : [0, 0],
      from = x(e[0]),
      long = x(e[0] + e[1]) - from,
      line = new Path2D();
    for (let i = 0; i < t.length; i++)
      line.lineTo(from + (long * i) / (t.length - 1), v(m + t[i]));
    const under = new Path2D(line);
    under.lineTo(from + long, low + 4);
    under.lineTo(from, low + 4);
    g.fillStyle = s > 0 ? "#ff9a3a26" : "#ff9a3a12";
    g.fill(under);
    g.lineWidth = s > 0 ? 2.2 : 1.8;
    g.strokeStyle = s > 0 ? "#ffc070" : s < 0 ? "#f5a243" : "#c98f4c";
    g.stroke(line);
  }
  const mine = heardCurve();
  if (mine) {
    // Your pitch, broken where nothing was heard
    g.strokeStyle = "#5fe3c4";
    g.lineWidth = 2;
    g.lineJoin = "round";
    g.beginPath();
    let last = NaN;
    const { from, step: gap, midi } = mine;
    for (
      let i = Math.max(0, Math.floor((shown[0] - from) / gap));
      i < midi.length;
      i++
    ) {
      const at = from + i * gap;
      if (at > shown[1]) break;
      const m = midi[i];
      if (Math.abs(m - last) < LEAP) g.lineTo(x(at), v(m));
      else if (m === m) g.moveTo(x(at), v(m));
      last = m;
    }
    g.stroke();
  }
  const you = youNow();
  if (you === you) {
    // The note you play while the tab waits
    shine(g, "#5fe3c4", now, v(you), 15);
    g.fillStyle = "#d9fff5";
    g.beginPath();
    g.arc(now, v(you), 3.2, 0, 7);
    g.fill();
  }
  for (const e of real)
    if (state(e) > 0 && k < 2) {
      const t = trace(e),
        u = clamp((pos - e[0]) / e[1], 0, 1),
        spot = v(midiOf(e) + t[Math.round(u * (t.length - 1))]);
      shine(g, "#ff9a3a", now, spot, 13);
      g.fillStyle = "#fff3dc";
      g.beginPath();
      g.arc(now, spot, 2.6, 0, 7);
      g.fill();
    }
  g.restore();
}
let scaleWas = null;

/* Click a note to go there, drag to scrub, drag along the ruler to loop. Two
   fingers zoom. */
const timeAt = (px) =>
  plan.t0 + ((px - GUTTER) / (plan.w - GUTTER - EDGE)) * (plan.t1 - plan.t0);
// Pull a time onto the nearest beat
function onBeat(t) {
  const i = Math.max(0, ix(song.bars, t)),
    [start, beats] = song.bars[i],
    gap = (barEnd(i) - start) / beats;
  return clamp(start + Math.round((t - start) / gap) * gap, 0, song.dur);
}
let holding = null;
const spread = new Map(), // the fingers on the tab: where each one is
  apart = () => {
    const [a, b] = [...spread.values()];
    return Math.max(24, Math.abs(a - b));
  };
let zooming = null; // how far apart the two were, and the zoom then
sheet.onpointerdown = (e) => {
  if (e.button) return;
  sheet.setPointerCapture(e.pointerId);
  spread.set(e.pointerId, e.offsetX);
  if (spread.size > 1) {
    zooming = [apart(), near];
    holding = dragged = null;
    return;
  }
  const t = timeAt(e.offsetX);
  holding = { x: e.offsetX, ruler: e.offsetY < RULER + 6 };
  if (holding.ruler) dragged = [onBeat(t), onBeat(t)];
};
sheet.onpointermove = (e) => {
  if (spread.has(e.pointerId)) spread.set(e.pointerId, e.offsetX);
  if (zooming && spread.size > 1) {
    near = clamp((zooming[1] * apart()) / zooming[0], 0.5, 4);
    dirty = true;
  }
  if (!holding) return;
  const t = timeAt(e.offsetX);
  if (Math.abs(e.offsetX - holding.x) > 5) holding.moved = true;
  if (holding.ruler) {
    dragged[1] = onBeat(t);
    dirty = true;
  } else if (holding.moved && !playing) seek(clamp(t, 0, song.dur - 1));
};
const lift = (e) => {
  spread.delete(e.pointerId);
  if (spread.size < 2) zooming = null;
};
sheet.onpointercancel = (e) => {
  lift(e);
  holding = dragged = null;
};
sheet.onpointerup = (e) => {
  lift(e);
  const was = holding,
    range = dragged;
  holding = dragged = null;
  dirty = true;
  if (!was) return;
  if (was.ruler && range) {
    const [a, b] = range.sort((p, q) => p - q);
    if (b - a > 60) {
      const passage = [a, b, ix(song.bars, a + 1), ix(song.bars, b - 2)],
        [beatA, beatB] = [a, b].map(beatName);
      if (song.bars[passage[2]][0] !== a || barEnd(passage[3]) !== b)
        passage.name = ["A–B", beatA + " à " + beatB];
      loopRange = passage;
      repeat = true;
      seek(a);
      return;
    }
  }
  if (was.moved) return;
  const t = timeAt(e.offsetX),
    reach = ((plan.t1 - plan.t0) / plan.w) * 22,
    row = plan.rows
      ? clamp(Math.round((plan.foot - e.offsetY) / plan.gap), 0, plan.rows - 1)
      : -1,
    close = part[3]
      .filter((n) => Math.abs(n[0] - t) < reach)
      .sort(
        (p, q) =>
          Math.abs(p[0] - t) +
          (p[2] !== row) * reach * 0.4 -
          Math.abs(q[0] - t) -
          (q[2] !== row) * reach * 0.4,
      )[0],
    lab = !$("notePanel").hidden;
  seek(close ? close[0] : clamp(t, 0, song.dur - 1), !lab);
  if (!lab || !close || !noteRefs.length) return;
  const i = noteRefs.findIndex((r) => r.e[2] === row);
  if (i >= 0) {
    $("chosenNote").value = i;
    noteRef = noteRefs[i];
    updateNote();
  }
  audition();
};
const beatName = (t) => {
  const i = Math.max(0, ix(song.bars, t + 1)),
    [start, beats] = song.bars[i];
  return (
    i + 1 + "." + (Math.round(((t - start) / (barEnd(i) - start)) * beats) + 1)
  );
};
$("mutes").onclick = () => {
  showMutes = !showMutes;
  press("mutes", showMutes);
  dirty = true;
};
$("range").onclick = () => {
  fitted = !fitted;
  near = 1;
  press("range", fitted);
  dirty = true;
};
const zoomBy = (way) => {
  const steps = [0.5, 0.75, 1, 1.5, 2, 3, 4];
  near =
    (way > 0
      ? steps.find((s) => s > near * 1.05)
      : steps.findLast((s) => s < near * 0.95)) ?? near;
  dirty = true;
};
$("zoomIn").onclick = () => zoomBy(1);
$("zoomOut").onclick = () => zoomBy(-1);
