// Phones, foldables and low windows. There the page is one screen that never
// scrolls (see small.css): some parts move to another place, drawers come up as
// sheets, two fingers zoom, and on a half-folded screen what you read stands up
// while what you press lies in front of you.
let layout = "", // "" on a desk, else tall, low, stand or book
  laying = false,
  scoresUp = false, // the scores are up as a sheet
  awake = null; // what keeps the screen from going dark
const hinges = ["vertical", "horizontal"].map((way) =>
    matchMedia(`(${way}-viewport-segments: 2)`),
  ),
  hinged = () => hinges.some((m) => m.matches),
  halved = () => layout === "stand" || layout === "book",
  // A phone on its side: the picture is beside the tab, not above it.
  lying = () => layout === "low" && innerHeight < 500;

// Where the screen folds: the end of its first half and the start of the second.
// A browser that does not tell gets a line to drag onto the fold.
function foldSpot() {
  const upright = layout === "stand",
    [one, two] = (hinged() && window.viewport?.segments) || [];
  if (one && two)
    return upright ? [one.bottom, two.top] : [one.right, two.left];
  const at =
    (upright ? innerHeight : innerWidth) *
    clamp(+keep("fold." + layout) || 0.5, 0.3, 0.7);
  return [at, at];
}
function fitPage() {
  const was = layout,
    lay = laying,
    root = document.documentElement;
  layout = window.stageLayout();
  laying = lying();
  root.toggleAttribute("data-hinge", hinged());
  if (halved()) {
    const [a, b] = foldSpot();
    root.style.setProperty("--a", a - 9 + "px");
    root.style.setProperty("--b", b + 9 + "px");
  }
  if (layout !== was || laying !== lay) {
    placeParts();
    shutSheets();
    $("angles").close();
    if (human) human.look = null;
    filmKey = "";
  }
  fitWords();
  fitUnit();
}
addEventListener("resize", fitPage);
// A line more of text below it makes the picture smaller.
new ResizeObserver(() => (dirty = true)).observe(stage);
for (const m of hinges) m.addEventListener("change", fitPage);
function placeParts() {
  const desk = $("desk"),
    // The words go below the neck, on the page across from the tab.
    paged = layout === "book" && deck === "practice";
  desk.classList.toggle("glass", paged);
  if (paged) desk.append($("live"), $("coach"));
  else {
    $("legend").after($("live"));
    $("tab").after($("coach"));
  }
  // In Player they lie on the picture, and the tab keeps its room.
  if (layout && !laying && deck === "player") stage.append($("liveSays"));
  else $("liveStreak").before($("liveSays"));
  if (layout === "stand") desk.append($("liveMode"), $("timeline"));
  else {
    $("screen").append($("timeline"));
    // On a desk the guitarist leaves the tab no line to spare above it.
    (deck === "player" && !layout
      ? $("restart")
      : $("legend").firstElementChild
    ).after($("liveMode"));
  }
  if (layout) $("angles").append($("views"));
  else $("angleBtn").before($("views"));
  $(layout ? "views" : "viewTools").prepend($("focus"));
  fitWords();
  if (!layout) $("tuneHead").append($("tuneKind"), $("pitchToggle"));
  tuneKey = "";
}
const foldLine = $("fold");
foldLine.onpointerdown = (e) => foldLine.setPointerCapture(e.pointerId);
foldLine.onpointermove = (e) => {
  if (!foldLine.hasPointerCapture(e.pointerId)) return;
  keep(
    "fold." + layout,
    layout === "stand" ? e.clientY / innerHeight : e.clientX / innerWidth,
  );
  fitPage();
};

/* Sheets */
function shutSheets() {
  drawer("mixer", "panel", false);
  drawer("toolsBtn", "tools", false);
  scoresUp = false;
  showScores();
}
$("veil").onclick = shutSheets;
for (const b of document.querySelectorAll(".done")) b.onclick = shutSheets;

// After the page has changed: the coach and the live bar write theirs again.
function fitWords() {
  liveKey = coachKey = "";
  fitLine($("says"));
}
// Smaller letters rather than words that are cut off. Before that goes what is
// in brackets, what an arrow says already, and how far a bend was off in mm.
function fitLine(line) {
  line.style.fontSize = "";
  if (!line.clientWidth) return;
  const words = (line.lastElementChild ?? line).lastChild,
    wide = () => line.clientWidth / line.scrollWidth,
    high = () => line.clientHeight / line.scrollHeight;
  for (const extra of [
    / \([^)]*\)/g,
    /(?<=[↓↑])\s(?:down|up)\b/g,
    /, about .*? mm \w+/,
  ])
    if (Math.min(wide(), high()) < 0.85 && words?.data)
      words.data = words.data.replace(extra, "");
  if (wide() < 1)
    line.style.fontSize =
      Math.max(0.7, wide() * 0.985) *
        parseFloat(getComputedStyle(line).fontSize) +
      "px";
}

/* One key for all camera angles, named after the one in use */
$("angleBtn").onclick = () => $("angles").showModal();
$("views").addEventListener("click", (e) => {
  if (e.target.closest("button")) $("angles").close();
});
function nameAngle() {
  const on = ["split", ...focusIds, ...buttons.map((b) => b.id), "band"].find(
    (id) => $(id).classList.contains("on"),
  );
  $("angleBtn").querySelector("span").textContent = on
    ? $(on).textContent.trim()
    : "Vue";
}

/* What there is no room for: behind the three dots */
const menuItems = () => [
  ["songs", "Morceaux", openSongs],
  ["fork", "Accordeur", openTuner],
  ["mixer", "Mixage", () => $("mixer").click()],
  ["tools", "Outils", () => $("toolsBtn").click()],
  ...(deck === "practice" && humanFits()
    ? [
        ["flip", "Inverser le manche", () => $("flip").click(), flipped],
        ["practice", "Tout le manche", () => $("whole").click(), wholeNeck],
      ]
    : []),
  ["mic", "Seulement ma partie", () => $("solo").click(), solo],
  ["look", "Apparence sobre", () => $("skin").click(), skinned],
  [
    "sound",
    "Couper le son",
    () => $("mute").click(),
    $("mute").ariaPressed === "true",
  ],
  // Wide enough to be a phone that unfolds
  ...(matchMedia("(pointer: coarse)").matches &&
  Math.min(innerWidth, innerHeight) > 540 &&
  !hinged()
    ? [["fold", "À moitié plié", swapHalves, halved()]]
    : []),
  ["help", "À propos", () => $("about").showModal()],
];
function swapHalves() {
  keep("halves", halved() ? "off" : "on");
  fitPage();
}
$("more").onclick = () => {
  $("menuKeys").replaceChildren(
    ...menuItems().map(([icon, name, act, on]) => {
      const b = document.createElement("button");
      b.innerHTML = `<svg class="ico"><use href="#i-${icon}" /></svg>`;
      b.append(name);
      if (on !== undefined) press(b, on);
      b.onclick = () => {
        $("menu").close();
        act();
      };
      return b;
    }),
  );
  $("menu").showModal();
};

/* The screen stays on while the band plays or your guitar is plugged in. */
async function stayAwake() {
  const want = (playing || ears.on) && !document.hidden;
  if (!navigator.wakeLock || want === !!awake) return;
  if (!want) {
    awake.release?.();
    awake = null;
    return;
  }
  const asked = (awake = {});
  try {
    const lock = await navigator.wakeLock.request("screen");
    lock.onrelease = () => {
      if (awake === lock) awake = null;
    };
    if (awake === asked) awake = lock;
    else lock.release();
  } catch {} // Not asked again before the next time it is wanted
}
setInterval(stayAwake, 1000);
