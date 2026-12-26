import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
const chrome = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await chrome.newPage({ viewport: { width: 1320, height: 890 } });
  page.setDefaultTimeout(20000);
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => {
    console.error(e.message.slice(0, 200));
    errors.push(e.message);
  });

  page.on("request", (r) => {
    if (r.url().startsWith("http")) requests.push(r.url());
  });
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(resolve("dist/Stage-Live.html")).href);
  await page.waitForSelector("main:not([inert])");
  assert.equal(await page.innerText("#name"), "Glass Circuit");
  const change = async (id, x) => page.selectOption("#" + id, String(x));
  const click = async (id) => page.click("#" + id);
  const view = async (name) => page.click("[data-to=" + name + "]");
  const openSong = async (i) => {
    await click("songsBtn");
    await page.locator("#list button").nth(i).click();
  };
  // A canvas keeps its old size until the next frame.
  const drawn = () =>
    page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        ),
    );
  const jump = async (t) =>
    page.locator("#seek").evaluate((el, t) => {
      el.value = t;
      el.dispatchEvent(new Event("input"));
    }, t);
  const snap = async (s) => {
    if (process.env.CAPTURE) {
      await page.waitForTimeout(160);
      await page.screenshot({ path: process.env.CAPTURE + "/" + s + ".png" });
    }
  };
  assert.equal(await page.locator("#songs option").count(), 17);
  await click("songsBtn");
  await click("agent");
  assert.match(
    await page.inputValue("#prompt"),
    /github.com\/[\w-]+\/stage-live/,
  );
  await page.locator("#handoff form button").click();
  // Each view shows its own things, for every part of the band
  const views = {
    ...{ practice: "#tab", training: "#dial", player: "#views" },
    ...{ studio: "#amp", takes: "#reels" },
  };
  for (const name of Object.keys(views)) {
    await view(name);
    for (let j = 0; j < 4; j++) {
      await change("follow", j);
      await drawn();
      for (const [other, box] of Object.entries(views))
        assert.equal(
          await page.locator(box).isVisible(),
          // Player has a tab too.
          other === name || (other === "practice" && name === "player"),
          box + " in " + name,
        );
    }
    await snap(name);
  }
  // Both looks have all of it.
  const look = () => page.getAttribute("html", "data-skin");
  assert.equal(await look(), "");
  await click("skin");
  assert.equal(await look(), "clean");
  for (const [name, box] of Object.entries(views)) {
    await view(name);
    await drawn();
    assert(await page.locator(box).isVisible(), box + " in the clean look");
    // It fills the window and never needs to scroll.
    const { x, y, width, height } = await page.locator("#unit").boundingBox();
    assert.deepEqual([x, y, width, height], [0, 0, 1320, 890], name);
    await snap("clean-" + name);
  }
  await page.reload();
  await page.waitForSelector("main:not([inert])");
  assert.equal(await look(), "clean");
  await page.keyboard.press("d");
  assert.equal(await look(), "");
  // The same from the keyboard
  const now = () => page.getAttribute("body", "data-deck");
  for (const [i, name] of Object.keys(views).entries()) {
    await page.keyboard.press(String(i + 1));
    assert.equal(await now(), name);
  }
  for (const [key, box] of [
    ["o", "#library"],
    ["p", "#phrases"],
  ]) {
    await page.keyboard.press("1");
    await page.keyboard.press(key);
    await page.locator(box).waitFor({ state: "visible" });
    await page.keyboard.press("Escape");
    await page.locator(box).waitFor({ state: "hidden" });
  }
  // The tuner opens for the part on show and follows it to another song.
  const strings = async () =>
    (await page.locator("#pegs b").allTextContents()).join(" ");
  await change("follow", 0);
  await page.keyboard.press("t");
  assert.equal(await strings(), "D2 A2 D3 G3 B3 E4");
  await openSong(1);
  await change("follow", 0);
  assert.equal(await page.locator("#pegs button").count(), 7);
  await change("follow", 1);
  assert.equal(await strings(), "B0 E1 A1 D2 G2");
  await drawn();
  assert.equal(await page.inputValue("#tuneKind"), "bass");
  await change("tuneKind", "acoustic");
  assert.equal(await strings(), "E2 A2 D3 G3 B3 E4");
  await click("phraseBtn");
  await page.locator("#phraseList button", { hasText: "DADGAD" }).click();
  assert.equal(await strings(), "D2 A2 D3 G3 A3 D4");
  await drawn();
  await page.keyboard.press("t");
  assert.equal(await now(), "practice");
  await openSong(0);
  await page.keyboard.press("l");
  await page.waitForSelector("#loop.on");
  await page.keyboard.press("l");
  await page.waitForSelector("#loop:not(.on)");
  await view("player");
  await click("wide");
  for (let i = 0; i < 4; i++) {
    await openSong(i);
    const count = await page.locator("#follow option").count();
    assert.equal(count, 5);
    for (let j = 0; j < count - 1; j++) {
      await change("follow", j);
      await jump(
        await page.evaluate(
          ([a, b]) => window.songsData[a].tracks[b][3][0][0],
          [i, j],
        ),
      );
      await drawn();
      assert(await page.locator("#note").innerText());
    }
    await page.evaluate((i) => {
      for (const tr of songsData[i].tracks) {
        if (tr[1] === 2) {
          for (const path of tr[3].strokes) {
            if (path.some((e, j) => j && e[0] <= path[j - 1][0]))
              throw Error("Simultaneous hits on one stick");
          }
        }
        if (tr[1] > 1) continue;
        const actions = new Set(tr.picks.map(([, f]) => f));
        for (const [, f] of tr.frames) {
          if (
            actions.has(f) !== !!(f.strokes.length || f.hit[5]?.a === "tapping")
          )
            throw Error("Pick path disagrees with articulation");
        }
        for (const path of tr.digits) {
          for (const [j, [time, g]] of path.entries()) {
            if (!(g.until > time && g.until <= (path[j + 1]?.[0] ?? Infinity)))
              throw Error("Overlapping finger contacts");
          }
        }
      }
    }, i);
    await click("play");
    await page.waitForTimeout(140);
    await click("play");
  }
  await openSong(0);
  await change("follow", 0);
  await jump(684);
  await snap("start");
  await click("closeup");
  await snap("frets");
  // An out-of-order seek should reproduce the same hand and camera pose.
  const stage = page.locator("#stage canvas[data-engine]");
  // The camera glides to its place, so wait until the picture is at rest.
  const capture = async () => {
    // Exclude the text overlays, which can differ in font antialiasing.
    const { x, y, width, height } = await stage.boundingBox(),
      clip = {
        x: x + width * 0.3,
        y: y + height * 0.12,
        width: width * 0.4,
        height: height * 0.7,
      };
    let last = null;
    for (let i = 0; i < 60; i++) {
      await drawn();
      const now = await page.screenshot({ clip });
      if (last?.equals(now)) return now;
      last = now;
    }
    throw Error("The picture never comes to rest");
  };
  for (const view of ["closeup", "pick"]) {
    await click(view);
    const before = await capture();
    await jump(1510);
    assert(!before.equals(await capture()));
    await jump(684);
    assert(
      before.equals(await capture()),
      "Pose changed after seeking in " + view,
    );
  }
  await click("closeup");
  await click("solo");
  await click("play");
  await page.waitForTimeout(460);
  await click("play");
  assert(+(await page.inputValue("#seek")) > 754);
  await click("solo");
  await change("follow", 3);
  await jump(4148);
  await click("closeup");
  await snap("kit");
  await click("band");
  await snap("band");
  await click("wide");
  await change("follow", 0);
  await jump(0);
  await click("toolsBtn");
  await click("noteEdit");
  const orig = await page.innerText("#noteValue");
  await click("pitchUp");
  assert.notEqual(await page.innerText("#noteValue"), orig);
  await click("noteUndo");
  assert.equal(await page.innerText("#noteValue"), orig);
  await click("noteDone");
  await click("toolsBtn");
  await page.setViewportSize({ width: 390, height: 844 });
  for (const name of Object.keys(views)) {
    await view(name);
    await drawn();
    assert.equal(
      await page.evaluate(() => document.body.scrollWidth),
      ...[390, name + " fits a phone"],
    );
    await snap("phone-" + name);
  }
  await view("player");
  await page.setInputFiles("#scoreFile", {
    name: "invalid.gp5",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("bad file"),
  });
  await page.waitForFunction(() =>
    document.querySelector("#notice").textContent.includes("Import échoué"),
  );
  assert.equal(await page.innerText("#name"), "Glass Circuit");
  const files = process.argv.slice(2);
  for (const file of [
    "examples/Glass Circuit.gp5",
    "tests/relay.gp4",
    ...files,
  ]) {
    await page.setInputFiles("#scoreFile", file);
    await page.waitForFunction(
      () => !document.querySelector("#openScore").disabled,
    );
    const msg = await page.innerText("#notice");
    console.log(msg.slice(0, 120));
    assert(!msg.includes("échoué"));
    if (file === "tests/relay.gp4")
      assert.equal(await page.innerText("#name"), "Relay");
    await click("play");
    await page.waitForTimeout(180);
    await click("play");
  }
  // Several at once: listed by artist, still there after a reload, removable.
  const songs = () => page.locator("#list button").count();
  const had = await songs();
  await page.setInputFiles("#scoreFile", [
    ...["examples/Low Orbit.gp5", "tests/relay.gp4"].map((path) => ({
      name: basename(path),
      mimeType: "x/y",
      buffer: readFileSync(path),
    })),
    ...["Zed", "Abe"].map((artist) => ({
      name: artist + ".txt",
      mimeType: "text/plain",
      buffer: Buffer.from(
        `Artist: ${artist}\nTitle: ${artist} song\n\n` +
          ["e", "B", "G", "D", "A", "E"]
            .map(
              (s) => s + (s === "G" ? "|--5--7--x--7--|" : "|--------x-----|"),
            )
            .join("\n"),
      ),
    })),
    { name: "broken.gp5", mimeType: "x/y", buffer: Buffer.from("no") },
  ]);
  await page.waitForFunction(() =>
    /2 morceaux ajoutés/.test(document.querySelector("#notice").textContent),
  );
  assert.match(
    await page.innerText("#notice"),
    /2 morceaux déjà présents.*Impossible de lire broken\.gp5/,
  );
  assert.equal(await songs(), had + 2);
  await page.reload();
  await page.waitForSelector("main:not([inert])");
  await page.waitForFunction(
    (n) => document.querySelectorAll("#list button").length === n,
    had + 2,
  );
  await click("titlebox");
  await page.locator("#list button", { hasText: "Zed song" }).click();
  await page.waitForFunction(
    () => document.querySelector("#name").textContent === "Zed song",
  );
  await click("titlebox");
  await click("forget");
  await click("forget");
  await page.waitForFunction(
    (n) => document.querySelectorAll("#list button").length === n,
    had + 1,
  );
  await page.reload();
  await page.waitForSelector("main:not([inert])");
  await page.waitForFunction(
    (n) => document.querySelectorAll("#list button").length === n,
    had + 1,
  );
  if (process.env.TEST_LIBRARY) {
    await page.goto(pathToFileURL(resolve("dist/My-Stage.html")).href);
    await page.waitForSelector("main:not([inert])");
    assert.equal(await page.locator("#songs option").count(), 5);
    await openSong(4);
    assert.equal(await page.innerText("#name"), "Relay");
    await click("play");
    await page.waitForTimeout(280);
    await click("play");
    assert(+(await page.inputValue("#seek")) > 0);
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  console.log("Browser checks passed offline.");
} finally {
  await chrome.close();
}
