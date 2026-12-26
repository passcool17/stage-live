// Plays into the page offline: a made-up guitarist sits in it, plugged in as an
// audio interface, and hits or misses what the tab shows. "Wait for me", "Play
// along", the coach and the timing test have to notice.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { pluck } from "../src/pitch.mjs";
import { readTab } from "../src/texttab.mjs";

const TAB = `Title: Plugged in
Tempo: 120

e|-----------------|-----------------|
B|---------5---8---|-5---------------|
G|-5---7-----------|-----7---5-------|
D|-----------------|-------------7---|
A|-----------------|-----------------|
E|-----------------|-----------------|`;
const [tune, events] = readTab(TAB).tracks[0].slice(2),
  NOTES = events.map(([t, long, string, fret]) => ({
    ...{ t, long: long / 1000 },
    midi: tune[string] + fret,
  }));

// Runs in the page, before anything else there.
function guitarist(source, notes) {
  const pluck = (0, eval)("(" + source + ")"),
    Real = AudioContext,
    $ = (id) => document.getElementById(id);
  let ac, jack;
  window.AudioContext = class extends Real {
    constructor(...o) {
      super(...o);
      ac ??= this;
    }
  };
  navigator.mediaDevices.getUserMedia = async () => {
    jack ??= ac.createMediaStreamDestination();
    for (const track of jack.stream.getTracks()) {
      Object.defineProperty(track, "label", { value: "USB Audio Interface" });
      track.stop = () => {};
    }
    return jack.stream;
  };
  const me = (window.guitarist = {
    now: () => ac.currentTime,
    // At once, or at `when` on the clock of the page
    play(midi, long = 0.4, when = 0) {
      const pcm = pluck(
          [{ at: 0, long, midi: () => midi }],
          long + 0.05,
          ac.sampleRate,
        ),
        buffer = ac.createBuffer(1, pcm.length, ac.sampleRate),
        source = ac.createBufferSource();
      buffer.copyToChannel(pcm, 0);
      source.buffer = buffer;
      source.connect(jack);
      source.start(Math.max(when, ac.currentTime));
    },
    // Keep playing along with the song. `by(i)` says how many frets off.
    join(by = () => 0) {
      let seen = Infinity;
      const done = new Set(),
        look = () => {
          const at = +$("seek").value,
            speed = +$("speed").value;
          if (at < seen) done.clear();
          if (at !== seen && $("play").dataset.state === "pause")
            notes.forEach((n, i) => {
              const wait = (n.t - at) / 1000 / speed;
              if (done.has(i) || wait < -0.02 || wait > 0.15) return;
              done.add(i);
              me.play(
                n.midi + by(i),
                n.long / speed - 0.02,
                ac.currentTime + wait,
              );
            });
          seen = at;
          requestAnimationFrame(look);
        };
      look();
    },
  });
}

const chrome = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
  args: [
    "--enable-unsafe-swiftshader",
    "--autoplay-policy=no-user-gesture-required",
    "--mute-audio",
  ],
});
async function open(name, check) {
  const page = await chrome.newPage({ viewport: { width: 1320, height: 890 } }),
    errors = [];
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.context().setOffline(true);
  // These checks feed tones made at A = 440 Hz.
  await page.addInitScript(() => localStorage.setItem("stage.live.tuneA", "440"));
  await page.addInitScript(
    `(${guitarist})(${JSON.stringify(pluck.toString())}, ${JSON.stringify(NOTES)})`,
  );
  await page.goto(pathToFileURL(resolve("dist/Stage-Live.html")).href);
  await page.waitForFunction(() => window.humanStage, null, { timeout: 30000 });
  await page.click("#songsBtn");
  await page.click("#pasteTab");
  await page.fill("#pasteText", TAB);
  await page.click("#pasteGo");
  await page.waitForFunction(
    () => document.querySelector("#name").textContent === "Plugged in",
  );
  page.reads = (id, words) =>
    page
      .waitForFunction(
        ([id, words]) =>
          new RegExp(words).test(document.getElementById(id).textContent),
        [id, words],
      )
      .catch(async () => {
        throw new Error(
          `${name}: #${id} says "${await page.textContent("#" + id)}", not ${words}`,
        );
      });
  await check(page);
  assert.deepEqual(errors, []);
  await page.close();
}
const play = (page, midi) =>
  page.evaluate((midi) => guitarist.play(midi), midi);

const checks = {
  async waits(page) {
    await page.click("[data-live=wait]");
    await page.reads("liveScore", "^1 / 8$");
    // Two frets too low. The tab stays, says so and shows it on the neck.
    await play(page, NOTES[0].midi - 2);
    await page.reads("liveSays", "C’était la frette 3. Va deux frettes plus haut");
    assert.equal(await page.innerText("#liveScore"), "1 / 8");
    // The string beside it, at the same fret
    await page.waitForTimeout(500);
    await play(page, NOTES[0].midi + 4);
    await page.reads("liveSays", "C’était la corde de B. Va sur celle de G");
    for (const [i, { midi }] of NOTES.entries()) {
      await page.reads("liveScore", `^${i + 1} / 8$`);
      await page.waitForTimeout(450);
      await play(page, midi);
    }
    await page.reads("liveSays", "^7 sur 8 du premier coup");
    await page.reads("liveScore", "^1 / 8$");
    // Off again: nothing is left on the tab.
    await page.keyboard.press("w");
    assert.equal(await page.getAttribute("body", "data-live"), null);
    console.log("Wait for me: names the mistakes, 7 of 8 at the first try");
  },
  async along(page) {
    await page.evaluate(() => guitarist.join((i) => (i === 3 ? 1 : 0)));
    await page.keyboard.press("a");
    await page.reads("liveSays", "Appuie sur Lecture");
    await page.click("#play");
    await page.reads("liveSays", "La corde de B : frette 8, pas frette 9");
    await page.reads("liveSays", "^88% juste");
    // Once more, in a loop: the next round is counted for itself.
    await page.click("#loop");
    await page.click("#play");
    await page.reads("liveScore", "^100%$");
    await page.reads("liveSays", "^88% juste");
    await page.click("#play");
    // What was played is remembered.
    await page.click("#phraseBtn");
    assert.match(await page.innerText("#phraseList"), /À TRAVAILLER/i);
    await page.keyboard.press("Escape");
    console.log("Play along: 7 of 8 notes right, twice in a loop");
  },
  async coach(page) {
    await page.evaluate(() => guitarist.join());
    await page.click("[data-live=coach]");
    await page.reads("speedText", "60%");
    await page.reads("speedText", "75%");
    await page.reads("liveSays", "propre. On monte à 75");
    assert.equal(await page.locator("#liveSteps .done").count(), 3);
    await page.keyboard.press("c");
    assert.equal(await page.getAttribute("body", "data-live"), null);
    console.log("Coach: clean at 60%, so on to 75%");
  },
  async timing(page) {
    await page.click("#mic");
    await page.waitForSelector("#mic.on");
    assert.match(await page.innerText("#inputDevice"), /USB Audio Interface/);
    // Every pluck comes 50 ms after its click.
    await page.evaluate(() => {
      const first = guitarist.now() + 0.3;
      document.getElementById("timing").click();
      for (let i = 4; i < 12; i++)
        guitarist.play(50, 0.3, first + i * 0.6 + 0.05);
    });
    await page.reads("timingSays", "^Enregistré : tes notes arrivent [4-7]. ms");
    console.log("Timing: " + (await page.innerText("#timingSays")));
  },
};
try {
  await Promise.all(
    Object.entries(checks).map(([name, check]) => open(name, check)),
  );
  console.log("Playing checks passed offline.");
} finally {
  await chrome.close();
}
