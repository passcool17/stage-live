// The panel: five views over one player, the phrase picker, and what is drawn
// on top of the neck.
const DECKS = ["practice", "training", "player", "studio", "takes"],
  still = matchMedia("(prefers-reduced-motion: reduce)");
let deck = "practice",
  phraseList = [],
  phrasesFor = "",
  flipped = false,
  wholeNeck = false,
  tilted = true,
  skinned = false; // the clean look instead of the hardware, see clean.css
const keep = (key, value) => {
  try {
    if (value === undefined) return localStorage.getItem("stage.live." + key);
    localStorage.setItem("stage.live." + key, value);
  } catch {}
};
const press = (id, on) => {
  const b = typeof id === "string" ? $(id) : id;
  b.classList.toggle("on", on);
  b.setAttribute("aria-pressed", String(on));
};

/* Views. The camera follows from the view, except in Player, where you choose. */
const angleNow = () =>
  !humanFits()
    ? deck === "player"
      ? Math.min(angle, 2)
      : 0
    : deck === "player"
      ? // Where two pictures do not fit, the hand is the one to learn from.
        splitOn() || (split && layout)
        ? Math.max(5, angle)
        : angle
      : deck === "practice"
        ? 9
        : tuning()
          ? 11
          : 10;
function setDeck(name) {
  if (!DECKS.includes(name)) name = "practice";
  if (deck === "training" && name !== deck) leaveTraining();
  if (name !== "player") setBand(false);
  deck = document.body.dataset.deck = name;
  for (const b of $("decks").children) {
    const on = b.dataset.to === name;
    b.classList.toggle("on", on);
    b.setAttribute("aria-current", on ? "page" : "false");
  }
  for (const el of document.querySelectorAll("[data-in]"))
    el.hidden = !el.dataset.in.split(" ").includes(name);
  placeParts();
  placeScores();
  if (human) human.look = null;
  if (name === "training") enterTraining();
  if (name === "takes") showTakes();
  $("face").scrollTop = 0;
  keep("deck", name);
  dirty = true;
}
for (const b of $("decks").children) b.onclick = () => setDeck(b.dataset.to);

/* The tilt: how tall must the leaning panel be to fill the window? */
function fitUnit() {
  const unit = $("unit").style,
    small = skinned || layout;
  dirty = true;
  if (small) {
    unit.cssText = "";
    return;
  }
  const lean = tilted ? (12.5 * Math.PI) / 180 : 0,
    depth = 1500,
    eye = innerHeight * 0.34,
    foot = innerHeight - 46,
    top = (tall) =>
      eye +
      ((foot - tall * Math.cos(lean) - eye) * depth) /
        (depth + tall * Math.sin(lean));
  let a = 300,
    b = 4000;
  for (let i = 0; i < 30; i++) {
    const tall = (a + b) / 2;
    if (top(tall) > 14) a = tall;
    else b = tall;
  }
  const tall = Math.max(590, Math.round(a));
  unit.setProperty("--lean", (lean * 180) / Math.PI + "deg");
  unit.setProperty("--tall", tall + "px");
  unit.setProperty("--lift", foot - tall - 16 + "px");
}
$("tilt").onclick = () => {
  tilted = !tilted;
  press("tilt", tilted);
  keep("tilt", tilted ? "on" : "off");
  fitUnit();
};
// Hardware or clean: the page follows from CSS, the drawings start over.
function setSkin(on) {
  skinned = on;
  document.documentElement.dataset.skin = on ? "clean" : "";
  press("skin", on);
  filmKey = dialKey = reelKey = vuKey = metersKey = tubeKey = "";
  // What the browser paints around the page
  document.querySelector("[name=theme-color]").content = on
    ? "#100f0e"
    : "#e3d6c3";
  fitPage();
}
$("skin").onclick = () => {
  setSkin(!skinned);
  keep("skin", skinned ? "clean" : "hardware");
};
$("mute").onclick = () => {
  const off = $("mute").getAttribute("aria-pressed") !== "true";
  press("mute", off);
  loudness();
};
const drawer = (button, box, open = $(box).hidden) => {
  $(box).hidden = !open;
  $(button).classList.toggle("on", open);
  $(button).setAttribute("aria-expanded", String(open));
  if (open && !layout)
    $(box).scrollIntoView({
      block: "nearest",
      behavior: still.matches ? "auto" : "smooth",
    });
  dirty = true;
};
$("toolsBtn").onclick = () => drawer("toolsBtn", "tools");

/* Knobs turn a hidden slider: drag up or down, scroll, or use the arrow keys. */
function knob(box) {
  const input = box.querySelector("input"),
    show = () =>
      box.style.setProperty(
        "--turn",
        ((input.value - input.min) / (input.max - input.min)) * 270 -
          135 +
          "deg",
      ),
    set = (v) => {
      const was = input.value;
      input.value = v;
      if (input.value !== was) input.dispatchEvent(new Event("input"));
    };
  let from = null;
  box.onpointerdown = (e) => {
    e.preventDefault();
    input.focus({ preventScroll: true });
    box.setPointerCapture(e.pointerId);
    from = [e.clientX, e.clientY, +input.value];
  };
  box.onpointermove = (e) => {
    if (!from) return;
    const far = e.clientX - from[0] - (e.clientY - from[1]);
    set(from[2] + (far * (input.max - input.min)) / (e.shiftKey ? 900 : 190));
  };
  box.onpointerup = box.onlostpointercapture = () => (from = null);
  box.ondblclick = () => set(input.defaultValue);
  box.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      set(+input.value - Math.sign(e.deltaY) * (+input.step || 1));
    },
    { passive: false },
  );
  input.addEventListener("input", show);
  show();
  return show;
}
const turnSpeed = knob(document.querySelector("#keys .knob"));
$("slower").onclick = () => setSpeed(speed - 0.05);
$("faster").onclick = () => setSpeed(speed + 0.05);

/* Phrases */
function listPhrases() {
  const key = si + "/" + fi;
  if (key === phrasesFor) return;
  phrasesFor = key;
  phraseList = findPhrases(song, part);
  if (!phraseList.length)
    phraseList = [
      {
        ...{ from: 0, to: song.bars.length - 1, start: 0, end: song.dur },
        ...{ section: "", id: 1, times: 1, name: "Morceau entier" },
      },
    ];
}
// The phrase at a moment, or the next one when nothing is played there.
function phraseAt(t) {
  listPhrases();
  const i = phraseList.findIndex((p) => p.end > t + 1);
  return i < 0 ? phraseList.length - 1 : i;
}
const rangeOf = (p) => [p.start, p.end, p.from, p.to];
const twoDigits = (n) => String(n).padStart(2, "0");
// What the orange key says about the chosen passage
function chosen() {
  if (!loopRange) return ["TOUT", "Morceau entier"];
  if (loopRange.name) return loopRange.name;
  const [start, end, from, to] = loopRange,
    i = phraseList.findIndex((p) => p.start === start && p.end === end);
  if (i >= 0) return [twoDigits(i + 1), phraseList[i].name];
  return [
    from === to ? String(from + 1) : from + 1 + "–" + (to + 1),
    from === to
      ? "Mesure " + (from + 1)
      : "Mesures " + (from + 1) + " à " + (to + 1),
  ];
}
function setPassage(range) {
  loopRange = range;
  seek(range ? range[0] : pos, !playing && !!range);
}
function pickPhrase(i) {
  listPhrases();
  setPassage(rangeOf(phraseList[clamp(i, 0, phraseList.length - 1)]));
}
function stepPhrase(way) {
  if (deck === "training") return stepDrill(way);
  const now = phraseAt(loopRange ? loopRange[0] : pos),
    next = clamp(now + way, 0, phraseList.length - 1);
  // While the whole song plays, these keys skip through it.
  if (playing && !loopRange) seek(phraseList[next].start);
  else if (!loopRange && way > 0 && pos < phraseList[now].start + 1)
    pickPhrase(now);
  else pickPhrase(next);
}
$("phrasePrev").onclick = () => stepPhrase(-1);
$("phraseNext").onclick = () => stepPhrase(1);
function phraseRow(number, name, note, sel, act) {
  const b = document.createElement("button");
  b.innerHTML = "<small></small><span></span><small></small>";
  b.children[0].textContent = number;
  b.children[1].textContent = name;
  b.children[2].textContent = note;
  b.classList.toggle("sel", sel);
  b.onclick = () => {
    $("phrases").close();
    act();
  };
  return b;
}
function openPhrases() {
  if (deck === "training") return openDrills();
  listPhrases();
  $("phrasesTitle").textContent = "Choisir une phrase";
  const list = $("phraseList"),
    [number] = chosen(),
    now = phraseAt(pos);
  list.replaceChildren(
    phraseRow("TOUT", "Morceau entier", fmt(song.dur), !loopRange, () =>
      setPassage(null),
    ),
    ...nextRows(),
  );
  let section = null;
  phraseList.forEach((p, i) => {
    if (p.section !== section) {
      section = p.section;
      let last = i;
      while (phraseList[last + 1]?.section === section) last++;
      if (section) {
        const h = document.createElement("h3");
        h.textContent = section;
        list.append(h);
        if (last > i) {
          const { from, start } = p,
            { to, end } = phraseList[last],
            range = [start, end, from, to];
          range.name = ["TOUT", section];
          list.append(
            phraseRow(
              "TOUT",
              section,
              fmt(start),
              loopRange?.[0] === start && loopRange[1] === end,
              () => setPassage(range),
            ),
          );
        }
      }
    }
    const row = phraseRow(
      twoDigits(i + 1),
      p.name + (p.times > 1 ? " ×" + p.times : ""),
      fmt(p.start),
      number === twoDigits(i + 1),
      () => pickPhrase(i),
    );
    if (i === now) row.dataset.now = "";
    if (k < 2) levelLamp(row, p);
    list.append(row);
  });
  $("phrases").showModal();
  (
    list.querySelector(".sel ~ .sel") ||
    list.querySelector("[data-now]") ||
    list
  ).scrollIntoView({ block: "center" });
}
$("phraseBtn").onclick = openPhrases;
const openSongs = () => {
  $("library").showModal();
  optionsList[si]?.scrollIntoView({ block: "center" });
};
$("songsBtn").onclick = $("titlebox").onclick = openSongs;

/* Which part to show first: the guitar with the most in it to learn */
function bestPart() {
  let best = 0,
    most = 0;
  channels.forEach((track, j) => {
    const much =
      worth(song, track) *
      (track[1] ? 0.25 : /solo|lead/i.test(track[0]) ? 1.5 : 1);
    // Of two that are much alike, the first
    if (much > most * 1.1) [best, most] = [j, much];
  });
  return best;
}
const partKey = () => "part." + (song.id || song.name);

/* On the neck: fret numbers, the finger to use, the way to bend or slide */
const film = $("guide"),
  filmPen = film.getContext("2d");
let filmKey = "";
const glows = {};
// A soft light, painted once: far cheaper than a blurred shadow every frame.
function glow(color, size = 96) {
  return (glows[color] ??= (() => {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d"),
      shade = g.createRadialGradient(
        ...[size / 2, size / 2, 0],
        ...[size / 2, size / 2, size / 2],
      );
    shade.addColorStop(0, color + "e0");
    shade.addColorStop(0.28, color + "80");
    shade.addColorStop(0.6, color + "24");
    shade.addColorStop(1, color + "00");
    g.fillStyle = shade;
    g.fillRect(0, 0, size, size);
    return c;
  })());
}
const shine = (g, color, x, y, r) =>
  g.drawImage(glow(color), x - r, y - r, 2 * r, 2 * r);
// Pixels per CSS pixel: a phone's small pictures may be as sharp as its screen.
const sharp = (w, h) => Math.min(devicePixelRatio, w * h > 600000 ? 2 : 3);
// Match a canvas to its box and give back its size in CSS pixels.
function fresh(canvas, g) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    px = sharp(w, h),
    W = Math.round(w * px),
    H = Math.round(h * px);
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  g.setTransform(px, 0, 0, px, 0, 0);
  g.clearRect(0, 0, w, h);
  return [w, h];
}
const face = (size, weight = 700, lean = "") =>
  lean +
  weight +
  " " +
  size +
  'px "Barlow Condensed","Stage Signs","Arial Narrow",Arial';
function say(g, text, x, y, color, font, align = "center") {
  g.font = font;
  g.textAlign = align;
  g.textBaseline = "middle";
  g.fillStyle = color;
  g.fillText(text, x, y);
}
// As much of a text as fits into `room`
function cut(g, text, room, font) {
  g.font = font;
  if (g.measureText(text).width <= room) return text;
  while (text && g.measureText(text + "…").width > room)
    text = text.slice(0, -1).trimEnd();
  return text + "…";
}
const ringing = (t = pos) =>
  k < 2 && part.frames?.length
    ? handGroup(t).notes.filter((e) => t >= e[0] && t - e[0] < heldFor(e))
    : [];
// Room above the neck for the fret numbers, and below it for the buttons
const neckHead = () =>
    !layout || layout === "stand" ? 34 : stage.clientHeight < 110 ? 21 : 26,
  neckFoot = () => (layout ? 7 : 34);
// Fill, outline and number of a finger on the neck
const NECK_INK = {
  live: ["#ff8a2a", "#fff2da", "#1f1208"],
  held: ["#7c431b", "#ffb978", "#ffe9cf"],
  next: ["#1a120ccc", "#ffd9a6", "#ffd9a6"],
};
// Lowest and highest fret of the phrase, so the picture rests while it lasts.
// Then of what comes soon and of what sounds now, in case that is too wide.
function neckReach() {
  const [from, to] = shownPassage();
  return [
    neckSpan(from, to - 1),
    neckSpan(pos - 150, pos + 1300 * speed),
    neckSpan(pos - 1, pos),
  ].filter(Boolean);
}
const moveName = (e) => {
  const f = e[5] || {};
  if (bypass) return "";
  if (f.b) return bendName(bendTop(f)).toUpperCase();
  if (f.a === "tapping") return "TAP";
  if (f.s > 0) return "SLIDE";
  if (f.h) return names[f.h].toUpperCase();
  if (f.j === "H") return "HAMMER-ON";
  if (f.j === "P") return "PULL-OFF";
  if (f.v) return "VIBRATO";
  if (e[3] < 0) return "ÉTOUFFÉ";
  return e[4] < 0 ? "PALM MUTE" : "";
};
function drawGuide(changed = false) {
  const n = view > 8 && neckNow(),
    key = [!!n, view, pos, si, fi, bypass, playing, deck, flipped]
      .concat(film.clientWidth, film.clientHeight, human?.look?.x)
      .concat(slipSpots().map(({ s, f }) => s + "/" + f))
      .join();
  if (!changed && key === filmKey) return;
  filmKey = key;
  const [w, h] = fresh(film, filmPen);
  if (!n) return;
  if (view === 11) return drawPegs(filmPen, w, h);
  const g = filmPen,
    whole = view === 10,
    line = Math.round(neckHead() * 0.55), // where the fret numbers stand
    { live, held, bars, ahead, mutes, home } = handNow(2),
    place = (s, f, push = 0) => {
      const x = f > 0.4 ? n.pressX(f) : n.fretX(0) + 0.002;
      return human.spot(x, n.stringY(s, x) + push, 0.001);
    };
  if (whole) {
    for (const e of live) {
      const [x, y] = place(e[2], e[3]);
      shine(g, "#ff8a2a", x, y, 17);
      shine(g, "#fff0c8", x, y, 7);
    }
    return;
  }
  // Fret numbers, with the current one on a badge
  const lit = new Set(
      [...live.map((e) => e[3]), ...held.map((o) => o.f)]
        .filter((f) => f > 0)
        .map(Math.ceil),
    ),
    shade = human.spot(0, 0)[0] - human.spot(0.036, 0)[0],
    middle = (f) => human.spot((n.fretX(f) + n.fretX(f - 1)) / 2, 0)[0];
  const big = Math.min(18, neckHead() * 0.8);
  g.font = face(big, 800);
  const badges = [...lit].map((f) => {
    const e = live.length === 1 && !held.length && live[0],
      text = e ? stringLetter(e[2]) + " · " + fret(e[3]) : String(f),
      x = middle(f),
      long = g.measureText(text).width,
      // Side by side where the frets are close together
      room = e ? 99 : Math.abs(x - middle(f + 1)) - 3;
    return { text, x, wide: Math.max(long + 6, Math.min(long + 24, room)) };
  });
  for (let f = 1; f <= 24; f++) {
    const x = middle(f);
    if (x < 26 || x > w - 26) continue;
    // Not under a badge, not on the body, nor in the shadow beside it
    if (
      badges.some((b) => Math.abs(b.x - x) < b.wide / 2 + 11) ||
      [0, 0.5, 1].some((d) => human.covered(x + shade * d, line))
    )
      continue;
    const mark = f % 12 === 0 || [3, 5, 7, 9].includes(f % 12);
    if (!mark && Math.abs(x - middle(f + 1)) < 18) continue;
    // Flipped, the numbers stand in the shadow of the neck.
    say(
      ...[g, f, x, line],
      (skinned
        ? ["#8b8278", "#ece5da"]
        : flipped
          ? ["#4f4337", "#1d1610"]
          : ["#8f7f6e", "#3f342a"])[+mark],
      face(big - 1),
    );
  }
  for (const { text, x, wide } of badges) {
    if (x < 26 || x > w - 26) continue;
    const tall = big * 1.28;
    g.fillStyle = "#b24a00";
    g.beginPath();
    if (!skinned) g.roundRect(x - wide / 2, line - tall / 2, wide, tall + 1, 6);
    g.fill();
    g.fillStyle = "#ff8426";
    g.beginPath();
    g.roundRect(x - wide / 2, line - tall / 2 - 0.5, wide, tall, 6);
    g.fill();
    say(g, text, x, line, "#24140a", face(big, 800));
  }
  // A dot per string, flatter where the strings run close together
  const size = layout ? clamp(h * 0.085, 9, 17) : clamp(h * 0.05, 9, 14),
    flat = (f) =>
      Math.min(size, Math.abs(place(1, f)[1] - place(0, f)[1]) * 0.54),
    dot = (x, y, f, [fill, line, ink], text, edge = 1.5) => {
      const tall = flat(f);
      g.beginPath();
      g.roundRect(x - size, y - tall, 2 * size, 2 * tall, tall);
      g.fillStyle = fill;
      g.fill();
      g.lineWidth = edge;
      g.strokeStyle = line;
      g.stroke();
      say(
        g,
        text,
        x,
        y + 0.5,
        ink,
        face(Math.min(size * 1.6, tall * 2.1), 800),
      );
    },
    // One finger lying across the strings
    lie = ({ f, from, to }, [fill, line]) => {
      g.lineCap = "round";
      for (const [color, more] of [
        [line, 3],
        [fill, 0],
      ]) {
        g.strokeStyle = color;
        g.lineWidth = size * 1.15 + more;
        g.beginPath();
        g.moveTo(...place(from, f));
        g.lineTo(...place(to, f));
        g.stroke();
      }
      g.lineCap = "butt";
    };
  // Each sounding note, wherever a bend or slide has taken it
  const sounding = [...live]
    .filter((e) => e[3] >= 0)
    .sort((a, b) => a[2] - b[2])
    .map((e) => {
      const [bend, , slid] = motion(e, clamp((pos - e[0]) / e[1], 0, 1)),
        f = Math.max(0, e[3] + slid),
        off = (semis) =>
          Math.sign(semis) *
          n.bendDir(e[2]) *
          n.bendPush(e[2], Math.max(1, e[3]), Math.abs(semis));
      return { e, f, bend, off, at: place(e[2], f, bend ? off(bend) : 0) };
    });
  // The light jumps up with every stroke. It stays under all the dots.
  for (const { e, f, at } of sounding)
    shine(
      ...[g, "#ff7a1a", ...at],
      flat(f) * (2.9 + 1.6 * Math.exp((e[0] - pos) / 130)),
    );
  // Where the fingers go next, then what they keep down now
  [...ahead].reverse().forEach(({ spots, bars }, i) => {
    g.globalAlpha = i === ahead.length - 1 ? 1 : 0.45;
    for (const b of bars) lie(b, NECK_INK.next);
    for (const { s, f, finger } of spots)
      dot(...place(s, f), f, NECK_INK.next, finger || "", 2);
  });
  g.globalAlpha = 1;
  for (const b of bars) lie(b, NECK_INK[b.lit ? "live" : "held"]);
  for (const { s, f, finger, soon } of held) {
    const [fill, line, ink] = NECK_INK.held,
      dead = mutes.some((e) => e[2] === s);
    dot(
      ...[...place(s, f), f, [fill, soon ? "#fff2da" : line, ink]],
      ...[dead ? "×" : finger, soon ? 2.5 : 1.5],
    );
  }
  for (const e of mutes)
    if (!held.some((o) => o.s === e[2]))
      say(g, "×", ...place(e[2], home + 1), "#ff6a4d", face(24));
  const outline = (text, x, y) => {
    g.font = face(17, 800);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.lineWidth = 5;
    g.strokeStyle = "#160d06d9";
    g.strokeText(text, x, y);
    g.fillStyle = "#ffb03c";
    g.fillText(text, x, y);
  };
  const said = new Set(),
    dots = [...held, ...ahead.flatMap((o) => o.spots)]
      .map((o) => place(o.s, o.f))
      .concat(sounding.map((o) => o.at));
  for (const { e, f, bend, off, at } of sounding) {
    const top = bypass ? 0 : bendTop(e[5]),
      [x, y] = at,
      [x0, y0] = place(e[2], f);
    if (top) {
      // Dashed until the string is where the pitch is right, then solid
      const [tx, ty] = place(e[2], f, off(top)),
        there = Math.abs(bend - top) < 0.2;
      g.lineWidth = 2.5;
      g.strokeStyle = there ? "#7dffb0" : "#ffb03c";
      g.setLineDash(there ? [] : [5, 4]);
      g.beginPath();
      g.arc(tx, ty, size + 5, 0, 7);
      g.stroke();
      g.setLineDash([]);
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x, y);
      g.stroke();
    }
    if (e[5]?.s > 0 && e[5].d && !bypass) {
      const [tx, ty] = place(e[2], e[3] + e[5].d),
        way = Math.sign(tx - x0);
      g.strokeStyle = g.fillStyle = "#ffb03c";
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(tx - way * 6, ty);
      g.stroke();
      g.beginPath();
      g.moveTo(tx, ty);
      g.lineTo(tx - way * 11, ty - 6);
      g.lineTo(tx - way * 11, ty + 6);
      g.fill();
    }
    dot(
      ...[x, y, f, NECK_INK.live],
      e[5]?.a === "tapping" ? "T" : e.finger || "",
    );
    const word = e[3] ? moveName(e) : "À VIDE";
    if (word && !said.has(word)) {
      said.add(word);
      g.font = face(17, 800);
      // Beside a bend's target, otherwise towards the middle of the neck, or
      // wherever it does not hide a finger
      const [, ty] = top ? place(e[2], f, off(top)) : [0, y],
        half = g.measureText(word).width / 2,
        far =
          (size + (top ? 19 : 14)) * ((top ? ty > y0 : y < h / 2 + 8) ? 1 : -1),
        side = half + size + 8,
        spots = [
          [0, far],
          [0, -far],
          [side, 0],
          [-side, 0],
          [0, 2 * far],
          [0, -2 * far],
        ].map(([dx, dy]) => [clamp(x + dx, half + 4, w - half - 4), ty + dy]),
        clear = ([a, b]) =>
          b > neckHead() + 6 &&
          b < h - 10 &&
          !dots.some(
            ([u, v]) =>
              Math.abs(u - a) < half + size + 2 &&
              Math.abs(v - b) < flat(f) + 9,
          );
      outline(word, ...(spots.find(clear) || spots[0]));
    }
  }
  // Where your finger was instead
  for (const { s, f } of slipSpots()) {
    const [x, y] = place(s, f),
      tall = Math.max(9, flat(f));
    if (x < 20 || x > w - 20) continue;
    shine(g, "#ff4a30", x, y, 34);
    g.beginPath();
    g.roundRect(x - 19, y - tall, 38, 2 * tall, tall);
    g.fillStyle = "#d8432c";
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = "#ffd3c8";
    g.stroke();
    say(g, "TOI", x, y + 0.5, "#fff4ec", face(Math.min(16, tall * 1.7), 800));
  }
}
const openLetter = (s) => letter(part[2][s], inFlats(part[2]));
// The thinnest string is written small, so the two E strings stay apart.
const stringLetter = (s) =>
  k === 0 && s === part[2].length - 1 && s > 4
    ? openLetter(s).toLowerCase()
    : openLetter(s);
$("flip").onclick = () => {
  flipped = !flipped;
  press("flip", flipped);
  keep("flip", flipped ? "on" : "off");
  human.look = null;
  dirty = true;
};
$("whole").onclick = () => {
  wholeNeck = !wholeNeck;
  press("whole", wholeNeck);
  dirty = true;
};

/* The strip and the keys, refreshed when something changed */
function deckFrame() {
  listPhrases();
  $("stageKeys").hidden = !humanFits();
  const [number, name] = deck === "training" ? drillTitle() : chosen();
  $("phraseNo").textContent = number;
  // On small screens the name alone has to do where there is no number.
  $("phraseNo").hidden = !!layout && !/\d/.test(number);
  $("phraseName").textContent = name;
  press("loop", repeat);
  showKnown();
  $("speedText").textContent = Math.round(speed * 100) + "%";
  turnSpeed();
  $("hint").textContent =
    number === "TOUT" && !loopRange && deck !== "training"
      ? twoDigits(phraseAt(pos) + 1) + "  " + phraseList[phraseAt(pos)].name
      : "";
}
addEventListener("keydown", (e) => {
  if (
    /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) ||
    document.querySelector("dialog[open]") ||
    [e.ctrlKey, e.metaKey, e.altKey, e.repeat, !!jam].includes(true)
  )
    return;
  const act = {
    ",": () => stepPhrase(-1),
    ".": () => stepPhrase(1),
    p: openPhrases,
    o: openSongs,
    d: () => $("skin").click(),
    r: () => $("record").click(),
    // While tapping along, T is the tap.
    t: tapMode ? null : () => (tuning() ? $("tuneBack").click() : openTuner()),
  }[e.key.toLowerCase()];
  if (act) {
    e.preventDefault();
    act();
  } else if (DECKS[e.key - 1]) setDeck(DECKS[e.key - 1]);
});
flipped = keep("flip") === "on";
tilted = keep("tilt") !== "off";
press("flip", flipped);
press("tilt", tilted);
// A canvas does not wait for its lettering: ask for ♭ and ♯ now, and draw again
// once everything is there.
const redraw = () => (dirty = true);
document.fonts?.load('700 16px "Stage Signs"', "♭♯").then(redraw, redraw);
document.fonts?.ready.then(redraw);
