// Practice tools: loop any passage, find riffs, ramp the speed, count in, keep
// time, explain each move, and line a recording up with the chart.
let loopRange = null, // [from ms, to ms, first bar, last bar]
  counted = [], // when each click of the count-in sounds
  clicked = -1,
  syncPoints = [];
const fingerNames = ["index", "majeur", "annulaire", "auriculaire"];
const barEnd = (i) => song.bars[i + 1]?.[0] ?? song.dur;
const isOn = (id) => $(id).classList.contains("on");
const flip = (id) => {
  $(id).classList.toggle("on");
  $(id).setAttribute("aria-pressed", String(isOn(id)));
};

/* Riffs: the longest bar patterns that come back, then whatever is left. */
function barPrint(i) {
  const [start] = song.bars[i],
    end = barEnd(i),
    events = part[3];
  let print = "",
    count = 0;
  for (
    let j = ix(events, start - 1) + 1;
    j < events.length && events[j][0] < end - 1;
    j++, count++
  )
    print +=
      Math.round(((events[j][0] - start) / (end - start)) * 48) +
      ":" +
      events[j][2] +
      "/" +
      events[j][3] +
      " ";
  return { print, count };
}
function findRiffs() {
  const n = song.bars.length,
    prints = song.bars.map((_, i) => barPrint(i)),
    used = new Set(),
    riffs = [];
  for (const size of [8, 4, 2, 1]) {
    const seen = new Map();
    for (let i = 0; i + size <= n; i++) {
      const bars = prints.slice(i, i + size);
      if (!bars[0].count || bars.reduce((a, b) => a + b.count, 0) < 3) continue;
      const key = bars.map((b) => b.print).join("|"),
        list = seen.get(key) || [];
      if (!list.length || i >= list.at(-1) + size) list.push(i);
      seen.set(key, list);
    }
    for (const list of seen.values()) {
      const cover = [...Array(size)].map((_, d) => list[0] + d);
      // A one-bar vamp repeated four times is one bar to learn, not four.
      const bars = cover.map((b) => prints[b].print);
      const inner = [1, 2, 4].some(
        (p) => p < size && bars.every((b, d) => b === bars[d % p]),
      );
      if (list.length < 2 || inner || cover.some((b) => used.has(b))) continue;
      for (const at of list) for (let d = 0; d < size; d++) used.add(at + d);
      riffs.push({ from: list[0], to: list[0] + size - 1, times: list.length });
    }
  }
  for (let i = 0; i < n; i++) {
    if (used.has(i) || !prints[i].count) continue;
    let to = i;
    while (
      to + 1 < n &&
      to - i < 3 &&
      !used.has(to + 1) &&
      prints[to + 1].count
    )
      to++;
    riffs.push({ from: i, to, times: 1 });
    i = to;
  }
  return riffs.sort((a, b) => a.from - b.from);
}
function riffMenu() {
  const menu = $("riffs");
  menu.replaceChildren(new Option("Apprendre un riff…", ""));
  if (k > 1) return;
  // Named sections first, for the parts of them this instrument plays
  const marks = song.bars.flatMap((b, i) => (b[4] ? [i] : [])),
    group = (label) => {
      const g = document.createElement("optgroup");
      g.label = label;
      menu.append(g);
      return g;
    };
  if (marks.length > 1) {
    const g = group("Sections");
    marks.forEach((from, i) => {
      const to = (marks[i + 1] ?? song.bars.length) - 1,
        next = ix(part[3], song.bars[from][0] - 1) + 1;
      if (part[3][next]?.[0] < barEnd(to) - 1)
        g.append(
          new Option(
            song.bars[from][4] + " · mesures " + (from + 1) + "–" + (to + 1),
            from + "-" + to,
          ),
        );
    });
  }
  const list = marks.length > 1 ? group("Riffs") : menu;
  for (const { from, to, times } of findRiffs().slice(0, 400)) {
    const name = song.bars.slice(0, from + 1).findLast((b) => b[4])?.[4];
    list.append(
      new Option(
        (to > from
          ? "Mesures " + (from + 1) + "–" + (to + 1)
          : "Mesure " + (from + 1)) +
          (times > 1 ? " · joué " + times + "×" : "") +
          (name ? " · " + name : ""),
        from + "-" + to,
      ),
    );
  }
}
function loopBars(from, to) {
  loopRange = [song.bars[from][0], barEnd(to), from, to];
  repeat = true;
  seek(loopRange[0], true);
}
function loopEdge(which) {
  let [, , from, to] = (repeat && loopRange) || [0, 0, bar, bar];
  if (which) to = Math.max(bar, from);
  else from = bar;
  if (!which && (to < from || !loopRange)) to = from;
  loopRange = [song.bars[from][0], barEnd(to), from, to];
  repeat = true;
  seek(clamp(pos, loopRange[0], loopRange[1] - 1));
}
$("riffs").onchange = (e) => {
  if (!e.target.value) return;
  const [a, b] = e.target.value.split("-").map(Number);
  followAuto = false;
  $("follow").value = fi;
  loopBars(a, b);
  e.target.blur();
};
$("loopA").onclick = () => loopEdge(0);
$("loopB").onclick = () => loopEdge(1);

/* Speed, with an optional step up after every clean pass of the loop. */
function setSpeed(v) {
  speed = clamp(Math.round(v * 100) / 100, 0.2, 1.2);
  $("speed").value = speed;
  seek(pos);
}
function loopPassed() {
  if (!isOn("ramp") || speed >= 1) return false;
  speed = Math.min(1, Math.round((speed + 0.05) * 100) / 100);
  $("speed").value = speed;
  seek(lo);
  return true;
}
$("ramp").onclick = () => {
  flip("ramp");
  if (isOn("ramp") && !repeat) $("loop").click();
  if (isOn("ramp") && speed > 0.95) setSpeed(0.6);
};

/* Count-in and click */
function tock(when, strong) {
  const o = ac.createOscillator(),
    a = gain(0),
    // A microphone hears the click, too. Far above all that a guitar plays it
    // does no harm.
    high = ears.on && !bandMayPlay(),
    loud = (strong ? 0.34 : 0.2) * (high ? 2 : 1);
  o.frequency.value = (strong ? 1760 : 1175) + (high ? 7600 : 0);
  a.gain.setValueAtTime(0, when);
  a.gain.linearRampToValueAtTime(loud, when + (high ? 0.003 : 0.001));
  a.gain.exponentialRampToValueAtTime(0.0001, when + 0.055);
  o.connect(a).connect(clicks());
  o.onended = () => {
    voices.delete(o);
    a.disconnect();
  };
  voices.add(o);
  o.start(when);
  o.stop(when + 0.06);
}
// Clicks one bar, or two short ones, and says how many seconds that takes.
function countBar() {
  const [start, beats] = song.bars[bar],
    gap = (barEnd(bar) - start) / beats / speed / 1000,
    n = beats < 3 ? beats * 2 : beats,
    from = ac.currentTime + 0.06;
  counted = Array.from({ length: n }, (_, i) => from + i * gap);
  counted.forEach((t, i) => tock(t, i % beats === 0));
  return 0.045 + n * gap;
}
setInterval(() => {
  const on = isOn("click") || taping || (timed() && !bandMayPlay());
  if (!playing || !on || !ac || ac.currentTime < started)
    return void (clicked = -1);
  const now =
    mode === 2
      ? audioToChart(local.currentTime)
      : anchor + (ac.currentTime - started) * 1000 * speed;
  const b = Math.max(0, ix(song.bars, now + 90 * speed));
  for (const i of [b, b + 1]) {
    if (!song.bars[i]) continue;
    const [start, beats] = song.bars[i],
      gap = (barEnd(i) - start) / beats;
    for (let n = 0; n < beats; n++) {
      const t = start + n * gap,
        wait = (t - now) / 1000 / speed;
      if (wait < 0 || wait > 0.11 || t >= hi || t === clicked) continue;
      clicked = t;
      tock(ac.currentTime + wait, n === 0);
    }
  }
}, 25);
for (const id of ["countIn", "click"]) $(id).onclick = () => flip(id);

/* Coach: the current and the next move in words */
const stringName = (s) => {
  const n = part[2].length,
    name = openLetter(s);
  return s === n - 1 && n > 5
    ? name + " aigu"
    : s === 0 && n > 5
      ? name + " grave"
      : name;
};
const steps = (semis) =>
  ({
    0.5: "un quart de ton",
    1: "un demi-ton",
    2: "un ton",
    3: "un ton et demi",
    4: "deux tons",
  })[Math.round(semis * 2) / 2] ||
  String(+semis.toFixed(1)).replace(".", ",") +
    (Math.abs(semis) > 1 ? " demi-tons" : " demi-ton");
function noteWords(e) {
  const f = e[5] || {},
    who =
      f.a === "tapping"
        ? "Tape avec la main du médiator,"
        : e.finger && e[3] > 0
          ? fingerNames[e.finger - 1][0].toUpperCase() +
            fingerNames[e.finger - 1].slice(1) +
            ","
          : "";
  const where =
    e[3] < 0
      ? "corde de " + stringName(e[2]) + " étouffée"
      : e[3] === 0
        ? "corde de " + stringName(e[2]) + " à vide"
        : "corde de " + stringName(e[2]) + ", frette " + fret(e[3]);
  const how = [];
  if (f.j === "H") how.push("hammer-on, sans médiator");
  if (f.j === "P") how.push("pull-off, en tirant la corde en partant");
  if (f.b) {
    const top = Math.max(...f.b.filter((_, i) => i % 2)) / 2,
      neck = neckNow(),
      push = neck ? neck.bendPush(e[2], Math.max(1, e[3]), top) : 0;
    how.push(
      (f.b[1] ? "pré-bend " : "bend de ") +
        steps(top) +
        (push
          ? " (pousse de " +
            (push * 1000).toFixed(0) +
            " mm vers le " +
            (neck.bendDir(e[2]) > 0 ? "haut" : "bas") +
            ")"
          : "") +
        (f.b.at(-1) < Math.max(...f.b.filter((_, i) => i % 2))
          ? ", puis relâche"
          : ""),
    );
  }
  if (f.s > 0 && f.d) how.push("slide vers la frette " + fret(e[3] + f.d));
  if (f.v) how.push("vibrato du poignet");
  if (f.h)
    how.push(
      f.h === "NH"
        ? "effleure au-dessus de la frette, sans appuyer"
        : names[f.h].toLowerCase(),
    );
  if (e[4] < 0) how.push("palm mute");
  if (f.o) how.push("laisse sonner");
  const line =
    (who ? who + " " : "") + where + (how.length ? ": " + how.join(", ") : "");
  return line[0].toUpperCase() + line.slice(1);
}
function moveWords(frame) {
  const notes = frame.incoming;
  let line;
  if (notes.length === 1) line = noteWords(notes[0]);
  else {
    const held = frame.slots
      .map((g, i) =>
        g && g.a.some((e) => notes.includes(e))
          ? fingerNames[i] +
            (g.a.length > 1 ? " barré " : " " + stringName(g.a[0][2]) + " ") +
            "frette " +
            fret(g.f)
          : null,
      )
      .filter(Boolean);
    const open = notes.filter((e) => e[3] === 0).length,
      dead = notes.filter((e) => e[3] < 0).length,
      ring = notes.length - dead;
    line = ring
      ? (ring > 1 ? ring + " cordes : " : "Une corde : ") +
        [...held, open && (open > 1 ? open + " cordes à vide" : "1 corde à vide"), dead && dead + " étouffée" + (dead > 1 ? "s" : "")]
          .filter(Boolean)
          .join(", ") +
        (notes.some((e) => e[4] < 0) ? ", palm mute" : "")
      : "Gratté étouffé sur " + dead + " cordes";
  }
  const pick = frame.strokes.length && !fingerBass();
  return (
    line +
    (pick
      ? frame.stroke > 0
        ? " · ↓\u00a0vers le bas"
        : " · ↑\u00a0vers le haut"
      : "")
  );
}
let coachKey = "";
function coach() {
  const frames = part.frames,
    on = !!frames?.length && k < 2;
  $("coach").hidden = !on;
  if (!on) return;
  const i = ix(frames, pos + 1),
    key = [si, fi, i, jam?.e[3], isOn("ramp"), !!neckNow()].join();
  if (key === coachKey) return;
  coachKey = key;
  $("nowMove").textContent = jam
    ? noteWords(jam.e)
    : i < 0
      ? "Prépare-toi"
      : moveWords(frames[i][1]);
  $("nextMove").textContent = frames[i + 1]
    ? moveWords(frames[i + 1][1])
    : "Fin de la partie";
  for (const line of $("coach").children) fitLine(line);
}

/* Recordings: every sync point pins one bar line to a moment in the audio. */
function chartToAudio(ms) {
  const p = syncPoints;
  if (!p.length) return ms / 1000 + +$("offset").value;
  if (p.length === 1) return p[0][1] + (ms - p[0][0]) / 1000;
  let i = clamp(ix(p, ms), 0, p.length - 2);
  const [a, b] = [p[i], p[i + 1]];
  return a[1] + ((ms - a[0]) * (b[1] - a[1])) / (b[0] - a[0]);
}
function audioToChart(s) {
  const p = syncPoints;
  if (!p.length) return (s - +$("offset").value) * 1000;
  if (p.length === 1) return p[0][0] + (s - p[0][1]) * 1000;
  let i = clamp(
    p.findLastIndex((q) => q[1] <= s),
    0,
    p.length - 2,
  );
  const [a, b] = [p[i], p[i + 1]];
  return a[0] + ((s - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
}
// Read by tests/human.mjs
window.stageSync = {
  set: (p) => (syncPoints = p),
  toAudio: chartToAudio,
  toChart: audioToChart,
};
const syncKey = () => "stage-sync-" + (song.id || song.name);
function showSync(save) {
  const n = syncPoints.length;
  $("syncInfo").textContent = n
    ? n + (n === 1 ? " point de synchro" : " points de synchro")
    : "Lance la lecture, puis appuie sur Commence maintenant quand cette mesure commence. Deux points ou plus suivent le tempo du groupe.";
  $("syncClear").hidden = !n;
  $("offset").disabled = !!n;
  if (save)
    try {
      localStorage.setItem(syncKey(), JSON.stringify(syncPoints));
    } catch {}
}
$("syncHere").onclick = () => {
  const i = clamp(Math.round(+$("syncBar").value) - 1, 0, song.bars.length - 1),
    ms = song.bars[i][0],
    s = local.currentTime;
  // Later bars must come later in the audio, or the map would run backwards.
  syncPoints = syncPoints.filter((p) => p[0] !== ms && p[0] < ms === p[1] < s);
  syncPoints.push([ms, s]);
  syncPoints.sort((a, b) => a[0] - b[0]);
  pos = ms;
  $("syncBar").value = Math.min(song.bars.length, i + 9);
  dirty = true;
  showSync(true);
};
$("syncClear").onclick = () => {
  syncPoints = [];
  $("syncBar").value = 1;
  showSync(true);
  seek(pos);
};

/* Hooks called by the player */
function practiceReset() {
  loopRange = null;
  if (isOn("ramp")) flip("ramp");
  coachKey = "";
  try {
    syncPoints = JSON.parse(localStorage.getItem(syncKey())) || [];
  } catch {
    syncPoints = [];
  }
  $("syncBar").value = 1;
  showSync();
}
let riffKey = "";
function practiceFrame() {
  const key = si + "/" + fi;
  if (key !== riffKey) {
    riffKey = key;
    riffMenu();
  }
  $("practice").hidden = k > 1 && !channels.some((t) => t[1] < 2);
  $("riffs").hidden = k > 1;
  for (const b of $("bars").children)
    b.classList.toggle(
      "inLoop",
      !!loopRange &&
        +b.dataset.index >= loopRange[2] &&
        +b.dataset.index <= loopRange[3],
    );
  coach();
}
addEventListener("keydown", (e) => {
  if (
    ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName) ||
    document.querySelector("dialog[open]") ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    jam
  )
    return;
  const act = {
    "[": () => loopEdge(0),
    "]": () => loopEdge(1),
    l: () => $("loop").click(),
    "-": () => setSpeed(speed - 0.05),
    "=": () => setSpeed(speed + 0.05),
    m: () => flip("click"),
    f: () => focusOn(5),
    n: () => neckFits() && $("neckToggle").click(),
  }[e.key.toLowerCase()];
  if (act && !e.repeat) act();
});

/* Paste a text tab */
$("pasteTab").onclick = () => {
  pause();
  $("library").close();
  $("paste").showModal();
};
$("pasteGo").onclick = () => {
  const text = $("pasteText").value;
  $("paste").close();
  openFiles([new File([text], "Tablature collée.txt", { type: "text/plain" })]);
};
