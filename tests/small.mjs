// Phones, foldables and low windows, offline. On every screen nothing may
// scroll, be cut off, lie on something else or be too small for a finger.
// BROWSER=webkit runs it in the engine of Safari, without fingers and hinge.
import { chromium, webkit } from "playwright-core";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// What Safari leaves for the page on an iPhone Duo, and where it folds
const SCREENS = [
  ["closed, upright", 382, 580, "tall"],
  ["closed, on its side", 594, 368, "low"],
  ["beside another app", 385, 571, "tall"],
  ["open, upright", 669, 867, "tall"],
  ["open, on its side", 951, 585, "low"],
  ["folded like a laptop", 669, 867, "stand"],
  ["folded like a book", 951, 585, "book"],
  // The same from the Home Screen. There the page is the whole screen, with the
  // clock, the camera and a bar on it: this much at the top, right, bottom, left.
  ["full screen, closed", 466, 678, "tall", [50, 0, 21, 0]],
  ["full screen, closed on its side", 678, 466, "low", [0, 59, 21, 59]],
  ["full screen, open", 669, 951, "tall", [50, 0, 21, 0]],
  ["full screen, open on its side", 951, 669, "low", [32, 0, 21, 0]],
  ["full screen, like a laptop", 669, 951, "stand", [50, 0, 21, 0]],
  ["full screen, like a book", 951, 669, "book", [32, 0, 21, 0]],
  ["a tablet", 1210, 834, "low", [24, 0, 20, 0]],
];
const VIEWS = ["practice", "training", "player", "studio", "takes"];
const safari = process.env.BROWSER === "webkit";

// These run in the page.
function silence() {
  MediaDevices.prototype.getUserMedia = async () =>
    new AudioContext().createMediaStreamDestination().stream;
  window.AudioContext = class extends AudioContext {
    constructor(...o) {
      super(...o);
      window.testSound ??= this;
    }
  };
}
function faults([above, right, below, left] = [0, 0, 0, 0]) {
  const found = [],
    name = (e) =>
      e.id || Object.values(e.dataset)[0] || e.textContent.trim() || e.tagName,
    // As much of it as the boxes around it let through
    seen = (e) => {
      const whole = e.getBoundingClientRect();
      let { left, top, right, bottom } = whole;
      for (let box = e; (box = box.parentElement) !== document.body;) {
        const { overflow, display } = getComputedStyle(box);
        if (overflow === "visible" || display === "contents") continue;
        const r = box.getBoundingClientRect();
        [left, top] = [Math.max(left, r.left), Math.max(top, r.top)];
        [right, bottom] = [
          Math.min(right, r.right),
          Math.min(bottom, r.bottom),
        ];
      }
      const cut = whole.width - (right - left) + whole.height - (bottom - top);
      return { left, top, right, bottom, whole, cut };
    },
    all = [...document.querySelectorAll("main :is(button,select,input,canvas)")]
      .filter(
        (e) =>
          e.checkVisibility({ visibilityProperty: true }) &&
          !e.closest("#below > :not(#shelfOfTakes)"),
      )
      .map((e) => [e, seen(e)])
      .filter(([, q]) => q.whole.width && q.whole.height);
  for (const [e, q] of all) {
    const { left, top, right, bottom, width, height } = q.whole,
      off = left < -1 || top < -1 || right > innerWidth + 1,
      size = Math.round(width) + " by " + Math.round(height);
    if (off || bottom > innerHeight + 1) found.push(name(e) + " off screen");
    // (Lists scroll.)
    else if (q.cut > 3 && !e.closest("#shelfOfTakes"))
      found.push(name(e) + " cut");
    if (e.matches("button,select") && Math.min(width, height) < 30)
      found.push(name(e) + " small, " + size);
  }
  const keys = all.filter(([e]) => e.matches("button,select"));
  for (const [e, { whole }] of keys)
    if (
      whole.top < above - 1 ||
      whole.left < left - 1 ||
      whole.right > innerWidth - right + 1 ||
      whole.bottom > innerHeight - below + 1
    )
      found.push(name(e) + " under the clock, the camera or the bar");
  keys.forEach(([a, p], i) => {
    for (const [b, q] of keys.slice(i + 1))
      if (
        Math.min(p.right, q.right) - Math.max(p.left, q.left) > 3 &&
        Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 3
      )
        found.push(name(a) + " on " + name(b));
  });
  for (const line of document.querySelectorAll(
    "#coach p, #liveSays, #tuneSays",
  ))
    if (
      line.checkVisibility() &&
      (line.scrollWidth > line.clientWidth + 2 ||
        line.scrollHeight > line.clientHeight + 4)
    )
      found.push("too long: " + line.textContent.trim());
  const { scrollWidth, scrollHeight } = document.scrollingElement;
  if (scrollWidth > innerWidth + 1 || scrollHeight > innerHeight + 1)
    found.push("the page scrolls");
  return found;
}
// Whatever is open lies on the screen, on the half that you press.
function sheetFaults() {
  const sheet = document.querySelector(
    "dialog[open], #below > :is(#panel, #tools, #scores):not([hidden])",
  );
  if (!sheet) return ["nothing opened"];
  const found = [],
    { layout } = document.documentElement.dataset,
    fold = document.documentElement.style.getPropertyValue("--b"),
    r = sheet.getBoundingClientRect(),
    from = (side) => (layout === side ? parseFloat(fold) - 1 : -1);
  if (
    r.left < from("book") ||
    r.top < from("stand") ||
    r.right > innerWidth + 1 ||
    r.bottom > innerHeight + 1
  )
    found.push("does not fit");
  if (sheet.scrollWidth > sheet.clientWidth + 1) found.push("moves sideways");
  for (const e of sheet.querySelectorAll("button, select, input")) {
    if (!e.checkVisibility()) continue;
    const q = e.getBoundingClientRect(),
      name = e.id || e.textContent.trim();
    if (q.left < r.left - 1 || q.right > r.right + 1) found.push(name + " cut");
    if (e.matches("button, select") && Math.min(q.width, q.height) < 28)
      found.push(name + " small");
  }
  return found;
}

const browser = await (safari ? webkit : chromium).launch(
  safari
    ? {}
    : {
        channel: process.env.BROWSER_CHANNEL || "chrome",
        args: [
          "--enable-unsafe-swiftshader",
          "--autoplay-policy=no-user-gesture-required",
          "--mute-audio",
        ],
      },
);
const errors = [];
async function open(width, height, layout = "", edges) {
  const context = await browser.newContext({
      ...{ viewport: { width, height }, deviceScaleFactor: 1 },
      ...{ hasTouch: true, isMobile: true },
    }),
    page = await context.newPage(),
    devtools = safari ? null : await context.newCDPSession(page),
    halves = layout === "stand" || layout === "book",
    keep = safari && halves ? { halves: "on" } : {};
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => errors.push(e.message));
  if (edges && !safari) {
    const [top, right, bottom, left] = edges;
    await devtools.send("Emulation.setSafeAreaInsetsOverride", {
      insets: { top, right, bottom, left },
    });
  }
  if (halves && !safari) {
    // The browser knows the hinge.
    const upright = layout === "stand";
    await devtools.send("Emulation.setDeviceMetricsOverride", {
      ...{ width, height, deviceScaleFactor: 1, mobile: true },
      displayFeature: {
        orientation: upright ? "horizontal" : "vertical",
        offset: Math.floor((upright ? height : width) / 2),
        maskLength: 0,
      },
    });
    await devtools.send("Emulation.setDevicePostureOverride", {
      posture: { type: "folded" },
    });
  }
  await page.addInitScript(silence);
  await page.addInitScript((keep) => {
    for (const key in keep)
      localStorage.setItem("stage.live." + key, keep[key]);
  }, keep);
  if (!safari) await context.setOffline(true);
  await page.goto(pathToFileURL(resolve("dist/Stage-Live.html")).href);
  await page.waitForFunction(() => window.humanStage, null, { timeout: 40000 });
  return page;
}
const root = (page) =>
  page.evaluate(() => ({ ...document.documentElement.dataset }));

try {
  for (const [pose, width, height, layout, edges] of SCREENS) {
    const page = await open(width, height, layout, edges),
      check = async (where) => {
        await page.waitForTimeout(350);
        // (A message lies on top until it is closed.)
        await page.evaluate(
          () => (document.getElementById("notice").hidden = true),
        );
        const found = await page.evaluate(faults, safari ? undefined : edges);
        assert.deepEqual(found, [], pose + ", " + where);
      },
      sheet = async (where) => {
        await page.waitForTimeout(250);
        const found = await page.evaluate(sheetFaults);
        assert.deepEqual(found, [], pose + ", " + where);
        await page.evaluate(() => {
          document.querySelector("dialog[open]")?.close();
          document.getElementById("veil").click();
        });
      },
      menu = async (name) => {
        await page.click("#more");
        await page.locator("#menuKeys button", { hasText: name }).click();
      };
    const { layout: found, skin } = await root(page);
    assert.equal(found, layout, pose);
    assert.equal(skin, "", "the machine is what you see first");

    // Both looks, every view, the tuner, and the tab waiting for you
    for (const look of ["machine", "clean look"]) {
      for (const view of VIEWS) {
        await page.click(`[data-to=${view}]`);
        await check(view + ", " + look);
      }
      await page.click("#tuneChip");
      await check("tuner, " + look);
      for (const view of ["practice", "player"]) {
        await page.click(`[data-to=${view}]`);
        await page.click("[data-live=wait]");
        await page.waitForSelector("[data-live] #live");
        await check(view + ", waiting, " + look);
        await page.evaluate(() =>
          document.querySelector("#liveMode [data-live=off]").click(),
        );
      }
      if (look === "machine") await menu("Apparence sobre");
    }
    assert.equal((await root(page)).skin, "clean");

    // What opens
    await page.click("#more");
    await sheet("menu");
    for (const name of ["Morceaux", "Mixage", "Outils", "À propos"]) {
      await menu(name);
      await sheet(name);
    }
    await page.click("#phraseBtn");
    await sheet("phrases");
    await page.click("#tuneChip");
    await page.click("#phraseBtn");
    await sheet("tunings");
    await page.click("[data-to=player]");
    await page.click("#angleBtn");
    await sheet("camera angles");
    await page.context().close();
  }

  // A phone that unfolds while it plays keeps playing, and shows more at once.
  const page = await open(382, 580),
    pos = async () => +(await page.inputValue("#seek"));
  await page.click("#play");
  for (const [, width, height, layout] of SCREENS.slice(0, 5)) {
    const before = await pos();
    await page.setViewportSize({ width, height });
    await page.waitForFunction(
      ([at, layout]) =>
        +document.getElementById("seek").value > at + 100 &&
        document.documentElement.dataset.layout === layout,
      [before, layout],
    );
    assert.deepEqual(await page.evaluate(faults), [], "unfolding");
  }
  // A call takes the sound away. When you are back, the song goes on.
  await page.evaluate(() => window.testSound.suspend());
  await page.waitForTimeout(200);
  const silent = await pos();
  await page.waitForTimeout(300);
  assert.equal(await pos(), silent, "without sound the song stands still");
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await page.waitForFunction(
    (at) => +document.getElementById("seek").value > at + 100,
    silent,
  );
  await page.click("#play");
  await page.context().close();

  if (!safari) {
    // Fingers
    const page = await open(382, 580),
      devtools = await page.context().newCDPSession(page),
      touch = (type, points) =>
        devtools.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: points.map(([x, y], id) => ({ x, y, id })),
        }),
      drag = async (...fingers) => {
        const at = (part) =>
          fingers.map(([x, y, dx, dy]) => [x + dx * part, y + dy * part]);
        await touch("touchStart", at(0));
        for (let i = 1; i <= 8; i++) {
          await touch("touchMove", at(i / 8));
          await page.waitForTimeout(16);
        }
        await touch("touchEnd", []);
        await page.waitForTimeout(300);
      },
      tap = async (x, y) => {
        await touch("touchStart", [[x, y]]);
        await touch("touchEnd", []);
      },
      middle = async (selector) => {
        const { x, y, width, height } = await page
          .locator(selector)
          .boundingBox();
        return [x + width / 2, y + height / 2, x, y, width];
      },
      pos = async () => +(await page.inputValue("#seek")),
      camera = () =>
        page.evaluate(() =>
          window.humanStage.cam.position.toArray().map((v) => +v.toFixed(4)),
        ),
      picture = () =>
        page.evaluate(() => document.getElementById("tab").toDataURL());

    await page.click("[data-to=player]");
    await page.waitForTimeout(800);
    const [x, y] = await middle("#stage"),
      home = await camera();
    let last = home;
    for (const [name, ...fingers] of [
      ["one finger turns it", [x, y, 70, 20]],
      ["two zoom it", [x - 30, y, -50, 0], [x + 30, y, 50, 0]],
      ["two move it", [x - 40, y, 50, 30], [x + 40, y, 50, 30]],
    ]) {
      await drag(...fingers);
      const now = await camera();
      assert.notDeepEqual(now, last, name);
      last = now;
    }
    await tap(x, y);
    await page.waitForTimeout(80);
    await tap(x, y);
    await page.waitForTimeout(700);
    assert.deepEqual(await camera(), home, "two taps put it back");

    await page.click("[data-to=practice]");
    await page.waitForTimeout(500);
    const [u, v, left, top, wide] = await middle("#tab");
    await tap(left + wide * 0.6, v);
    await page.waitForTimeout(400);
    const tapped = await pos();
    assert.ok(tapped > 300, "a tap on the tab goes there: " + tapped);
    const plain = await picture();
    await drag([u - 25, v, -55, 0], [u + 25, v, 55, 0]);
    assert.notEqual(await picture(), plain, "two fingers stretch the tab");
    assert.equal(await pos(), tapped, "and the song stays where it was");
    await drag([u + 100, v, -140, 0]);
    assert.notEqual(await pos(), tapped, "one finger pulls the tab along");
    await drag([left + 90, top + 12, 160, 0]);
    assert.equal(await page.getAttribute("#loop", "aria-pressed"), "true");
    assert.match(await page.textContent("#phraseName"), / à /);

    await page.click("[data-to=studio]");
    const gain = page.locator("#knobs input").first(),
      was = +(await gain.inputValue()),
      [kx, ky] = await middle("#knobs .knob >> nth=0");
    await drag([kx, ky, 0, -60]);
    assert.ok(+(await gain.inputValue()) > was, "a knob turns");
    const still = await page.evaluate(() => [
      scrollX,
      scrollY,
      visualViewport.scale,
    ]);
    assert.deepEqual(still, [0, 0, 1], "none of it moves the page");
    await page.context().close();
  }

  // Where the browser does not tell about the hinge, a line marks it.
  const half = await open(669, 867),
    line = () => half.locator("#fold").boundingBox();
  await half.click("#more");
  const fold = half.locator("#menuKeys button", { hasText: "À moitié plié" });
  await fold.click();
  await half.waitForSelector("[data-layout=stand]", { state: "attached" });
  const from = await line();
  await half.mouse.move(334, from.y + from.height / 2);
  await half.mouse.down();
  await half.mouse.move(334, from.y + from.height / 2 + 40, { steps: 5 });
  await half.mouse.up();
  assert.ok(Math.abs((await line()).y - from.y - 40) < 2, "the line moves");
  await half.waitForTimeout(300);
  assert.deepEqual(await half.evaluate(faults), [], "with the fold elsewhere");
  await half.click("#more");
  await fold.click();
  assert.equal((await root(half)).layout, "tall");

  assert.deepEqual(errors, []);
  console.log("All small screens work" + (safari ? " in WebKit." : "."));
} finally {
  await browser.close();
}
