// The coach: one phrase after the other, each looped and sped up until it is
// clean at full speed. And the book it keeps, see progress.mjs: how fast every
// phrase is clean, what is due again, and how much was played today.
const book = { ...newBook(), ...JSON.parse(keep("progress") || "{}") },
  tutor = { range: null, speed: 0.6, slow: 0, weak: "", focus: null },
  SLOWEST = 0.4;
let bookTurn = 0; // how often something was written into the book

function startCoach() {
  aimCoach(loopRange || rangeOf(phraseList[phraseAt(pos)]));
  coachRound(
    "Départ à " + percent(tutor.speed) + ". Joue quand le décompte finit.",
  );
}
// From which speed on? From what was clean last time.
function aimCoach(range) {
  const known = bestOf(range);
  Object.assign(tutor, {
    ...{ range, slow: 0, weak: "", focus: null },
    speed: clamp(known ? known + 0.1 : 0.6, SLOWEST, 1),
  });
}
const coachRange = () => tutor.focus?.range || tutor.range;
function coachRound(words) {
  const range = coachRange();
  tell(words);
  loopRange = range;
  repeat = false;
  pos = range[0];
  setSpeed(tutor.focus ? Math.max(SLOWEST, tutor.speed - 0.1) : tutor.speed);
  if (!playing) toggle();
}
// Play was pressed. In another passage than the coach's, it starts there.
function coachTakesOver() {
  if (live.mode !== "coach" || (loopRange && loopRange === coachRange()))
    return false;
  startCoach();
  return true;
}
// What to do after a round
function coachOn(round) {
  const share = round.right / (round.n || 1),
    { focus } = tutor;
  if (!round.heard) return tell(...noSound);
  // Somebody went to another phrase, or paused and went on.
  if (loopRange !== coachRange()) return startCoach();
  if (round.from > lo + 2) return coachRound("On reprend du début.");
  if (focus) {
    focus.left--;
    if (share < CLEAN && focus.left)
      return coachRound(percent(share) + ". Ce passage encore une fois.");
    tutor.focus = null;
    return coachRound(
      (share < CLEAN ? "" : "C’est ça ! ") + "Retour à la phrase entière.",
    );
  }
  const { speed: pace } = round;
  tutor.speed = pace;
  if (share >= CLEAN) {
    tutor.slow = 0;
    if (pace > 0.99) return nextPhrase(share);
    tutor.speed = Math.min(1, pace + (share < 0.97 ? 0.1 : 0.15));
    return coachRound(
      percent(share) + ", propre. On monte à " + percent(tutor.speed) + ".",
    );
  }
  if (share < 0.7 && ++tutor.slow > 1 && pace > SLOWEST) {
    tutor.slow = 0;
    tutor.speed = Math.max(SLOWEST, pace - 0.1);
    return coachRound("Plus lent pour l’instant : " + percent(tutor.speed) + ".");
  }
  // The same spot twice, while the rest is fine: only that for a moment
  const weak = weakest(round);
  if (weak && weak.name === tutor.weak && share >= 0.6) {
    tutor.weak = "";
    tutor.focus = { range: spotRange(weak), left: 3 };
    return coachRound("Juste ce passage pour un moment : " + weak.name + ".");
  }
  tutor.weak = weak?.name || "";
  coachRound(
    percent(share) +
      ". Encore une fois." +
      (weak ? " À surveiller : " + weak.name + "." : ""),
  );
}
function nextPhrase(share) {
  const [start, end] = tutor.range,
    i = phraseList.findIndex((p) => p.start === start && p.end === end),
    next = i < 0 ? null : phraseList.slice(i + 1).find(hasNotes);
  if (!next)
    return tell(
      percent(share) + " à vitesse normale. Tu l’as !",
      i < 0 ? null : ["Jouer le morceau entier", wholeSong],
    );
  aimCoach(rangeOf(next));
  coachRound("Appris ! Suivant : " + next.name + ", " + percent(tutor.speed) + ".");
}
const hasNotes = (p) => groupsOf(p.start - 1, p.end - 1).length > 0;
async function wholeSong() {
  await setLive("along");
  loopRange = null;
  setSpeed(1);
  seek(0);
  toggle();
}
// The speeds on the way to the original, lit up to the one that was clean
function showSteps() {
  const row = $("liveSteps");
  row.hidden = live.mode !== "coach" || !tutor.range;
  if (row.hidden) return;
  while (row.children.length < 7) row.append(document.createElement("i"));
  const best = bestOf(tutor.range);
  row.title = best ? "Propre à " + percent(best) : "Pas encore propre";
  [...row.children].forEach((el, i) => {
    const step = SLOWEST + i * 0.1;
    el.classList.toggle("done", best > step - 0.05);
    el.classList.toggle("now", Math.round(tutor.speed * 10 - 4) === i);
    el.style.setProperty("--n", i);
  });
}

/* The book */
const keyOf = ({ start, end }) =>
    phraseKey(song.id || song.name, part[0], { start, end }),
  bestOf = ([start, end]) => book.phrases[keyOf({ start, end })]?.best || 0;
// A note was played or missed: that is time spent playing. Was it the last of a
// phrase? Then the phrase is written down, too.
let wroteAt = 0;
function writeDown({ t, round }) {
  const at = Date.now(),
    inside = (g, p) => g.t > p.start - 2 && g.t < p.end - 2,
    p = phraseList.find((p) => inside({ t }, p));
  played(book, at, Math.min((at - wroteAt) / 1000, 5), 1);
  wroteAt = at;
  if (!p || p.start < round.from - 2 || p.end > round.to + 2) return;
  const mine = resultsOf(round).filter((g) => inside(g, p));
  if (!mine.every((g) => g.judged)) return;
  const right = mine.reduce((a, g) => a + g.right, 0) / mine.length,
    // Without a beat it says nothing about the speed.
    pace = waiting() ? 0 : round.speed;
  if (passed(book, keyOf(p), { right, speed: pace, at }).better)
    round.better = true;
  saveBook();
}
function saveBook() {
  keep("progress", JSON.stringify(book));
  bookTurn++;
}
// How well every phrase sits, along the timeline and in the list of phrases
const KNOWN = ["#0000", "#8a5a34", "#d99a3f", "#a9c46a", "#43d3b0"];
let knownKey = "";
function showKnown() {
  const key = [phrasesFor, bookTurn, song.dur].join();
  if (key === knownKey) return;
  knownKey = key;
  const at = (t) => " " + (100 * t) / song.dur + "%",
    stops = phraseList.map(
      (p) => KNOWN[level(book.phrases[keyOf(p)])] + at(p.start) + at(p.end),
    );
  $("seek").style.setProperty(
    "--known",
    k > 1 ? "none" : "linear-gradient(90deg," + stops.join() + ")",
  );
}
function levelLamp(row, p) {
  const known = book.phrases[keyOf(p)],
    lamp = document.createElement("i");
  lamp.dataset.level = level(known);
  lamp.title = !known
    ? "Nouveau"
    : known.best
      ? "Propre à " + percent(known.best)
      : "Essayé";
  row.append(lamp);
}
// What to practise next, on top of the list of phrases
function nextRows() {
  const now = Date.now(),
    list = phraseList.filter(hasNotes),
    today = book.days[dayOf(now)],
    days = daysInRow(book, now);
  if (k > 1 || !Object.keys(book.phrases).length) return [];
  const title = document.createElement("h3"),
    small = document.createElement("small");
  title.textContent = "À travailler";
  small.textContent = [
    today && Math.max(1, Math.round(today.seconds / 60)) + " min aujourd’hui",
    days > 1 && days + " jours de suite",
  ]
    .filter(Boolean)
    .join(" · ");
  title.append(small);
  const rows = nextUp(book, list.map(keyOf), now).map(({ i, why }) => {
    const p = list[i],
      n = phraseList.indexOf(p),
      best = bestOf([p.start, p.end]),
      row = phraseRow(
        ...[twoDigits(n + 1), p.name],
        why === "review"
          ? "À revoir"
          : why === "new"
            ? "Nouveau"
            : best
              ? "Propre à " + percent(best)
              : "Essayé",
        ...[false, () => pickPhrase(n)],
      );
    levelLamp(row, p);
    return row;
  });
  return rows.length ? [title, ...rows] : [];
}

/* How long your notes take to get here: pluck along with eight clicks */
async function testTiming() {
  if (!(await openMic())) return;
  if (playing) pause();
  audio();
  const ear = new Ear(ac.sampleRate, { low: 60 }),
    hear = (time, data) => ear.feed(time, data),
    first = ac.currentTime + 0.3,
    clicks = Array.from({ length: 12 }, (_, i) => first + i * 0.6),
    until = (t) =>
      new Promise((done) => setTimeout(done, (t - ac.currentTime) * 1000)),
    say = (words) => {
      $("timingSays").textContent = words;
    };
  $("timing").disabled = true;
  hearers.push(hear);
  clicks.forEach((t, i) => tock(t, i % 4 === 0));
  for (const [i, t] of clicks.entries()) {
    await until(t);
    say(
      i < 4 ? "Prépare-toi : " + (4 - i) : "Pince une corde avec le clic : " + (i - 3),
    );
  }
  await until(clicks[11] + 0.6);
  hearers.splice(hearers.indexOf(hear), 1);
  $("timing").disabled = false;
  const late = clicks.slice(4).flatMap((t) => {
      const s = ear.strokes.find(
        (o) => o.up > 1.1 && o.t > t - 0.14 && o.t < t + 0.4,
      );
      return s ? [s.t - t] : [];
    }),
    usual = midOf(late),
    wide = midOf(late.map((v) => Math.abs(v - usual)));
  if (late.length < 5) return say("Trop peu de notes sont passées. Réessaie.");
  if (wide > 0.045) return say("Trop irrégulier pour mesurer. Réessaie.");
  learnLateness(usual);
  keep("timed." + ears.name, "on");
  live.lags = [];
  say(
    "Enregistré : tes notes arrivent " +
      Math.round(usual * 1000) +
      " ms après le clic.",
  );
}
$("timing").onclick = testTiming;
