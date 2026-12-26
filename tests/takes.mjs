// Records real takes offline: a made-up guitar goes in as the microphone, and
// the score, the advice, the drills and the tuner have to agree with it.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { pluck } from "../src/pitch.mjs";
import { readTab } from "../src/texttab.mjs";

const RATE = 48000,
  TAB = `Title: Mic check
Tempo: 100

e|-----------------|
B|-----------------|
G|-5---7---5---7b9-|
D|-----------------|
A|-----------------|
E|-----------------|`;
const dir = mkdtempSync(join(tmpdir(), "stage-live-"));
function wav(name, pcm) {
  const b = Buffer.alloc(44 + pcm.length * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + pcm.length * 2, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(pcm.length * 2, 40);
  pcm.forEach((v, i) =>
    b.writeInt16LE(
      Math.round(Math.max(-1, Math.min(1, v)) * 32767),
      44 + i * 2,
    ),
  );
  const path = join(dir, name + ".wav");
  writeFileSync(path, b);
  return path;
}
const along = (b, u) => {
  for (let i = 0; i + 3 < b.length; i += 2)
    if (u * 1000 <= b[i + 2])
      return (
        b[i + 1] +
        ((b[i + 3] - b[i + 1]) * (u * 1000 - b[i])) / (b[i + 2] - b[i] || 1)
      );
  return b.at(-1);
};
// The tab as somebody plays it, after the four clicks of the count-in
const [tuning, events] = readTab(TAB).tracks[0].slice(2),
  beat = 0.6;
const played = (name, bend) =>
  wav(
    name,
    pluck(
      events.map(([t, long, string, fret, , fx]) => ({
        at: 4 * beat + 0.3 + t / 1000,
        long: long / 1000,
        midi: (s) =>
          tuning[string] +
          fret +
          (fx?.b
            ? (bend * along(fx.b, Math.min(1, (s * 1000) / long))) / 2
            : 0),
      })),
      14,
      RATE,
    ),
  );

async function open(file) {
  const chrome = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
    args: [
      "--enable-unsafe-swiftshader",
      "--autoplay-policy=no-user-gesture-required",
      "--mute-audio",
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--use-file-for-fake-audio-capture=" + file,
    ],
  });
  const page = await chrome.newPage({ viewport: { width: 1320, height: 890 } }),
    errors = [];
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.context().setOffline(true);
  // These checks feed tones made at A = 440 Hz.
  await page.addInitScript(() => localStorage.setItem("stage.live.tuneA", "440"));
  await page.goto(pathToFileURL(resolve("dist/Stage-Live.html")).href);
  await page.waitForFunction(() => window.humanStage, null, { timeout: 30000 });
  return { chrome, page, errors };
}
async function takeOf(file, more = () => {}, tab = TAB) {
  const { chrome, page, errors } = await open(file);
  try {
    await page.click("#songsBtn");
    await page.click("#pasteTab");
    await page.fill("#pasteText", tab);
    await page.click("#pasteGo");
    await page.waitForFunction(
      () => document.querySelector("#name").textContent === "Mic check",
    );
    await page.click("#phraseNext");
    await page.click("#record");
    await page.waitForSelector("#play[data-state=count]");
    await page.waitForSelector("#scores:not([hidden]) #cards button", {
      timeout: 20000,
    });
    const text = await page.innerText("#scores");
    await more(page);
    assert.deepEqual(errors, []);
    return { text, score: +text.match(/(\d+)% au total/)[1] };
  } finally {
    await chrome.close();
  }
}
try {
  const checks = [
    async () => {
      const { text, score } = await takeOf(played("true", 1), async (page) => {
        // The take is on the shelf, also after a reload, and can be played.
        await page.click("[data-to=takes]");
        assert.equal(await page.locator("#takeList > div").count(), 1);
        await page.reload();
        await page.waitForSelector("main:not([inert])");
        await page.click("#songsBtn");
        await page.locator("#list button", { hasText: "Mic check" }).click();
        // From another place in the song, at another speed
        await page.click("#slower");
        await page.locator("#seek").evaluate((el) => {
          el.value = 1e9;
          el.dispatchEvent(new Event("input"));
        });
        await page.locator("#takeList button", { hasText: "Ouvrir" }).click();
        await page.waitForFunction(() =>
          /^100%/.test(document.querySelector("#speedText").textContent),
        );
        assert.equal(await page.innerText("#phraseNo"), "01");
        assert.equal(
          await page.getAttribute("#abSwitch", "aria-checked"),
          "true",
        );
        await page.click("#play");
        await page.waitForFunction(
          () => +document.querySelector("#seek").value > 400,
        );
        await page.click("#play");
        await page.locator("#takeList button", { hasText: "Supprimer" }).click();
        await page.locator("#takeList button", { hasText: "Sûr ?" }).click();
        await page.waitForFunction(
          () => !document.querySelector("#takeList > div"),
        );
      });
      assert(score > 90, "a true take scores high, not " + score + "\n" + text);
      console.log("True take: " + score + "%");
    },
    async () => {
      const { text, score } = await takeOf(
        played("flat", 0.7),
        async (page) => {
          // One key loops the weak spot, slower.
          await page.click("#fixIt");
          await page.waitForSelector("#loop.on");
          assert.equal(await page.innerText("#phraseNo"), "FIX");
          assert.match(await page.innerText("#speedText"), /75%/);
          await page.click("#play");
        },
      );
      assert(score < 90 && score > 50, "a flat bend costs marks: " + score);
      assert.match(text, /Monte le bend de [5-7]\d cents/);
      console.log("Flat bend: " + score + "%");
    },
    async () => {
      // Right notes on a guitar that was not tuned down for the song
      const { text, score } = await takeOf(
        played("high", 1),
        async (page) => {
          assert.match(await page.innerText("#tuneChip"), /1 demi-ton plus bas/);
          // ♭ and ♯ come with the page. Borrowed from another font they are
          // wide and leave a gap: "E ♭".
          const signs = await page.evaluate(() => {
            const g = document.createElement("canvas").getContext("2d"),
              root = getComputedStyle(document.documentElement);
            g.font = "700 100px " + root.getPropertyValue("--cond");
            return ["♭", "♯"].map((s) => Math.round(g.measureText(s).width));
          });
          assert.deepEqual(signs, [38, 43], "♭ and ♯ of the page's own font");
        },
        "Tuning: Eb Ab Db Gb Bb Eb\n" + TAB,
      );
      assert.match(text, /Tout sonne un demi-ton plus haut que la tablature/);
      assert.match(text, /Accorde-toi en E♭ A♭ D♭ G♭ B♭ E♭/);
      assert(score > 90, "judged as if in tune, not " + score);
      console.log("Guitar tuned a half step high: said so, " + score + "%");
    },
    async () => {
      const { text, score } = await takeOf(
        wav("silence", new Float32Array(RATE * 8)),
      ).catch((e) => ({ text: e.message, score: 0 }));
      assert.equal(score, 0);
      assert.match(text, /Timeout/, "silence must not get a score");
      console.log("Silence: no score");
    },
    async () => {
      // An A string 20 cents flat
      const { chrome, page, errors } = await open(
        wav("tuner", pluck([{ at: 0, long: 9, midi: () => 44.8 }], 9, RATE)),
      );
      try {
        await page.click("[data-to=training]");
        await page.click("[data-drill=tune]");
        await page.waitForFunction(() =>
          /^A2 Lo -(1[89]|2[0-2])/.test(
            document.querySelector("#dial").dataset.reading,
          ),
        );
        assert.deepEqual(errors, []);
        console.log("Tuner: A2, 20 cents low");
      } finally {
        await chrome.close();
      }
    },
    async () => {
      // A song in Drop D, a guitar in standard: from the song to the tuner,
      // the low E string down to D, and back
      const { chrome, page, errors } = await open(
        wav(
          "drop",
          pluck(
            [
              { at: 1.5, long: 3, midi: (t) => 40 - 0.9 * Math.min(t, 2.6) },
              { at: 4.6, long: 4, midi: (t) => 38 - 0.3 * Math.max(0, 1 - t) },
              { at: 8.7, long: 4, midi: () => 38 },
            ],
            13,
            RATE,
          ),
        ),
      );
      try {
        await page.click("#songsBtn");
        const row = page.locator("#list button", { hasText: "Fault Lines" });
        assert.match(await row.innerText(), /Drop D/);
        await row.click();
        await page.selectOption("#follow", "2");
        assert.match(await page.getAttribute("#tuneChip", "class"), /off/);
        assert.match(
          await page.innerText("#notice"),
          /Fault Lines est en Drop D. Corde 6 plus bas d’un ton, E à D./,
        );
        await page.locator("#notice button", { hasText: "Accorder" }).click();
        assert.equal(await page.innerText("#tuneName"), "Drop D");
        assert.equal(await page.getAttribute("#play", "data-say"), "Écouter D");
        // Too high at first: loosen, on a peg that tightens the other way
        await page.waitForFunction(() =>
          /^(Détends|Un poil plus lâche).*tourne la mécanique dans le sens horaire/.test(
            document.querySelector("#tuneSays").textContent,
          ),
        );
        await page.waitForSelector("#pegs button:first-child.ok", {
          timeout: 20000,
        });
        await page.waitForSelector("#tuneBack.hot");
        await page.keyboard.press("t");
        assert.equal(await page.getAttribute("body", "data-deck"), "practice");
        assert.doesNotMatch(
          (await page.getAttribute("#tuneChip", "class")) || "",
          /off/,
        );
        // The guitar is remembered: now the songs in standard want it back.
        await page.click("#songsBtn");
        await page.locator("#list button", { hasText: "Copper Rain" }).click();
        await page.selectOption("#follow", "1");
        await page.waitForFunction(() =>
          /Corde 6 plus haut d’un ton, D à E/.test(
            document.querySelector("#tuneChip").title,
          ),
        );
        assert.deepEqual(errors, []);
        console.log("Tuner: from standard to Drop D, as the song asks");
      } finally {
        await chrome.close();
      }
    },
  ];
  await Promise.all(checks.map((check) => check()));
  console.log("Recording checks passed offline.");
} finally {
  rmSync(dir, { recursive: true });
}
