// Checks the player and the practice tools in a real browser, offline.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

// A second of silence per bar is enough to test recording sync.
function wav(seconds) {
  const n = 8000 * seconds,
    b = Buffer.alloc(44 + n, 128);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(8000, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write("data", 36);
  b.writeUInt32LE(n, 40);
  return b;
}
const chrome = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "chrome",
  args: [
    "--enable-unsafe-swiftshader",
    "--autoplay-policy=no-user-gesture-required",
  ],
});
try {
  const errors = [],
    open = async () => {
      const page = await chrome.newPage({
        viewport: { width: 1320, height: 890 },
      });
      page.setDefaultTimeout(20000);
      page.on("pageerror", (e) => errors.push(e.message));
      await page.context().setOffline(true);
      await page.goto(pathToFileURL(resolve("dist/Stage-Live.html")).href);
      await page.waitForFunction(() => window.humanStage, null, {
        timeout: 30000,
      });
      return page;
    };
  const page = await open();
  const text = (id, re) =>
    page.waitForFunction(
      ([id, re]) =>
        new RegExp(re).test(document.getElementById(id).textContent),
      [id, re],
    );
  const pos = async () => +(await page.inputValue("#seek"));
  const openSong = async (i, on = page) => {
    await on.click("#songsBtn");
    await on.locator("#list button").nth(i).click();
  };

  // Nothing shows half built, and no other guitar stands in for the real one:
  // the opening screen stays until it is there, and then it goes.
  const checkStart = async () => {
    const page = await chrome.newPage({
      viewport: { width: 1320, height: 890 },
    });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() => {
      // The model comes late, as it does on a phone.
      let open;
      Object.defineProperty(window, "humanFile", {
        get: () => async (name) => {
          await new Promise((done) => setTimeout(done, 700));
          return open(name);
        },
        set: (f) => (open = f),
      });
      window.bare = []; // for every picture without it: is the guitar there?
      const look = () => {
        if (
          document.querySelector("main") &&
          !document.querySelector("#curtain:not(.up)")
        )
          window.bare.push(!!window.humanStage?.part);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.goto(pathToFileURL(resolve("dist/Stage-Live.html")).href, {
      waitUntil: "commit",
    });
    await page.waitForSelector("#curtain");
    await page.waitForSelector("#curtain", {
      state: "detached",
      timeout: 30000,
    });
    const bare = await page.evaluate(() => window.bare);
    assert(bare.length > 5 && bare.every(Boolean), "the start shows too much");
    await page.close();
  };
  await checkStart();

  // Every planted fingertip must sit on its string and fret. A page per song.
  let poses = 0,
    off = 0;
  const checkSong = async (i) => {
    const page = await open();
    await openSong(i, page);
    const parts = await page.evaluate(
      (i) =>
        window.songsData[i].tracks.flatMap((t, j) => (t[1] < 2 ? [j] : [])),
      i,
    );
    for (const j of parts) {
      await page.selectOption("#follow", String(j));
      await page.waitForFunction(
        ([i, j]) => window.humanStage.part === window.songsData[i].tracks[j],
        [i, j],
      );
      const r = await page.evaluate(() => {
        const h = window.humanStage,
          errs = [];
        while (!h.prepare(50));
        for (const c of h.tl.all) {
          if (c.helps) continue;
          // A held chord at each of its strokes as well
          const at = [0.02, 0.5, 0.95].map(
            (u) => c.start + (c.up - c.start) * u,
          );
          if (c.grip) at.push(...c.notes.map((e) => e[0] + 15));
          for (const t of new Set(at)) {
            h.update(t);
            errs.push(h.stats.err);
          }
        }
        return {
          n: errs.length,
          off: errs.filter((e) => e > 0.002).length,
          max: Math.max(...errs),
        };
      });
      poses += r.n;
      off += r.off;
      assert(
        r.max < 0.009,
        "a fingertip is " + r.max * 1000 + " mm off its note",
      );
    }
    await page.close();
  };
  // A bend beside a held note asks the most of the hand, all the way up.
  const checkBends = async () => {
    const page = await open();
    await page.click("#songsBtn");
    await page.click("#pasteTab");
    await page.fill(
      "#pasteText",
      `Title: Unison bends
Tempo: 70

e|------------------------12------|
B|5-------7-------3-------15b17---|
G|7b9-----9b11----5b7-------------|
D|--------------------------------|
A|--------------------------------|
E|--------------------------------|`,
    );
    await page.click("#pasteGo");
    await page.waitForFunction(
      () => document.querySelector("#name").textContent === "Unison bends",
    );
    const worst = await page.evaluate(() => {
      const h = window.humanStage;
      let worst = 0;
      while (!h.prepare(50));
      for (const c of h.tl.all)
        for (let t = c.start; t < c.up; t += 30) {
          h.update(t);
          worst = Math.max(worst, h.stats.err);
        }
      return worst * 1000;
    });
    assert(worst < 3, "a unison bend misses by " + worst + " mm");
    await page.close();
  };
  // The skin itself, corner by corner: outside the wood, outside the other
  // fingers, and never in a hurry.
  let corners = 0;
  const checkSkin = async (i, j) => {
    const page = await open();
    await openSong(i, page);
    await page.selectOption("#follow", String(j));
    await page.waitForFunction(
      ([i, j]) => window.humanStage.part === window.songsData[i].tracks[j],
      [i, j],
    );
    const r = await page.evaluate(() => {
      const h = window.humanStage,
        m = h.player.meshes.body,
        { position, skinIndex, skinWeight } = m.geometry.attributes,
        names = m.skeleton.bones.map((b) => b.name),
        { wood } = h.guitar,
        // the bone that moves each corner most
        mine = [...Array(position.count).keys()].flatMap((i) => {
          let k = 0;
          for (let q = 1; q < 4; q++)
            if (skinWeight.getComponent(i, q) > skinWeight.getComponent(i, k))
              k = q;
          const bone = names[skinIndex.getComponent(i, k)];
          return /^(lowerarm|upperarm|wrist|metacarpal|finger)/.test(bone)
            ? [[i, bone]]
            : [];
        }),
        p = h.cam.position.clone(),
        // the four fretting fingers, each corner with the way out of its skin
        fingers = mine.flatMap(([i, bone]) => {
          const [, f, b] = /^finger([2-5])-(\d)L/.exec(bone) || [];
          return f ? [{ i, bone, f, b, at: p.clone(), out: p.clone() }] : [];
        }),
        // How far one finger reaches into another, in mm
        inside = () => {
          const cell = 0.004,
            grid = new Map(),
            key = (v, a, b, c) =>
              [v.x / cell + a, v.y / cell + b, v.z / cell + c]
                .map(Math.floor)
                .join();
          for (const v of fingers) {
            const j = names.indexOf(v.bone),
              bone = m.skeleton.bones[j];
            m.getVertexPosition(v.i, v.at).applyMatrix4(m.matrixWorld);
            v.out
              .fromBufferAttribute(m.geometry.attributes.normal, v.i)
              .transformDirection(m.bindMatrix)
              .transformDirection(m.skeleton.boneInverses[j])
              .transformDirection(bone.matrixWorld);
            const k = key(v.at, 0, 0, 0);
            grid.has(k) ? grid.get(k).push(v) : grid.set(k, [v]);
          }
          let most = 0;
          for (const v of fingers) {
            const near = {};
            for (const a of [-1, 0, 1])
              for (const b of [-1, 0, 1])
                for (const c of [-1, 0, 1])
                  for (const o of grid.get(key(v.at, a, b, c)) || []) {
                    if (o.f === v.f || o.b + v.b === "11") continue;
                    const d = o.at.distanceTo(v.at);
                    if (d < (near[o.f]?.d ?? cell)) near[o.f] = { d, o };
                  }
            for (const { d, o } of Object.values(near)) {
              const deep = o.at.clone().sub(v.at).dot(o.out);
              if (deep > 0.8 * d) most = Math.max(most, deep);
            }
          }
          return most * 1000;
        },
        deep = { neck: [], body: [], arm: [], cross: [] },
        jolt = [0, 0],
        starts = h.tl.starts,
        shown = [0.15, 0.4, 0.65, 0.9].map(
          (u) => starts[(starts.length * u) | 0],
        );
      while (!h.prepare(50));
      for (const from of shown) {
        const back = h.G.clone().invert(),
          past = [];
        for (let t = from; t < from + 1200; t += 8) {
          h.update(t, { live: 0 });
          const { p: at, q } = h.handL;
          past.push([at.clone(), q.clone()]);
          const [a, b, c] = past.slice(-3);
          if (c) {
            // how much its speed changes within 8 ms
            jolt[0] = Math.max(
              jolt[0],
              a[0].clone().add(c[0]).addScaledVector(b[0], -2).length(),
            );
            jolt[1] = Math.max(
              jolt[1],
              Math.abs(a[1].angleTo(b[1]) - b[1].angleTo(c[1])),
            );
          }
          if (past.length % 15 !== 1) continue;
          const worst = { neck: 0, body: 0, arm: 0 };
          for (const [i, bone] of mine) {
            m.getVertexPosition(i, p)
              .applyMatrix4(m.matrixWorld)
              .applyMatrix4(back);
            const hand = /^(wrist|metacarpal|finger)/.test(bone);
            if (hand && bone.endsWith("L"))
              worst.neck = Math.max(worst.neck, -wood.neckGap(p.x, p.y, p.z));
            if (p.x > 0.3) continue;
            const key = hand ? "body" : "arm";
            worst[key] = Math.max(worst[key], -wood.bodyGap(p.x, p.y, p.z));
          }
          for (const k in worst) deep[k].push(worst[k] * 1000);
          deep.cross.push(inside());
        }
      }
      for (const k in deep) deep[k].sort((a, b) => a - b);
      return {
        n: mine.length * deep.neck.length,
        // the worst and the usual worst
        ...Object.fromEntries(
          Object.entries(deep).map(([k, v]) => [
            k,
            [v.at(-1), v[(v.length * 0.8) | 0]].map((x) => +x.toFixed(2)),
          ]),
        ),
        jolt: [jolt[0] * 1000, (jolt[1] * 180) / Math.PI].map(
          (x) => +x.toFixed(2),
        ),
      };
    });
    corners += r.n;
    if (process.env.SHOW) console.log(i, j, JSON.stringify(r));
    // In mm, at the worst moment and for most of the time
    for (const [k, most, usual] of [
      ["neck", 2.5, 1.5],
      ["body", 3.5, 1.5],
      ["arm", 1, 1],
      ["cross", 5.5, 1.5],
    ])
      assert(
        r[k][0] <= most && r[k][1] <= usual,
        ["song", i, "part", j, k, "goes too deep:", ...r[k]].join(" "),
      );
    assert(r.jolt[0] < 3 && r.jolt[1] < 2, "the hand jumps: " + r.jolt);
    await page.close();
  };
  await Promise.all([...[0, 1, 2, 3].map(checkSong), checkBends()]);
  assert(off / poses < 0.01, off + " of " + poses + " poses miss by over 2 mm");
  console.log(poses + " fingertip poses checked, " + off + " over 2 mm.");
  await Promise.all(
    [
      [0, 0],
      [0, 1],
      [1, 0],
      [2, 0],
      [3, 2],
      [3, 3],
    ].map((o) => checkSkin(...o)),
  );
  console.log((corners / 1e6).toFixed(1) + " million points of skin checked.");

  const frame = () =>
      page.evaluate(
        () =>
          new Promise((done) =>
            requestAnimationFrame(() => requestAnimationFrame(done)),
          ),
      ),
    seek = (t) =>
      page.locator("#seek").evaluate((el, t) => {
        el.value = t;
        el.dispatchEvent(new Event("input"));
      }, t);

  // Practice puts a dot on every note that sounds, and keeps the rest of a
  // chord marked between strums. These pairs of parts share a tuning.
  await page.click("[data-to=practice]");
  const marked = (spots, color) =>
    page.evaluate(
      ([spots, color]) => {
        const h = window.humanStage,
          n = h.neck,
          c = document.getElementById("guide"),
          px = c.width / c.clientWidth;
        return spots.map(([s, f]) => {
          const x = n.pressX(f),
            [u, v] = h.spot(x, n.stringY(s, x), 0.001),
            { data } = c
              .getContext("2d")
              .getImageData((u - 9) * px, (v - 6) * px, 18 * px, 12 * px);
          let same = 0;
          for (let i = 0; i < data.length; i += 4)
            if (color.every((v, k) => Math.abs(data[i + k] - v) < 14)) same++;
          return same / (data.length / 4) > 0.2;
        });
      },
      [spots, color],
    );
  let dots = 0;
  for (const [i, parts] of [
    [0, [0, 1, 0]],
    [3, [2, 3, 2]],
  ]) {
    await openSong(i);
    for (const j of parts) {
      await page.selectOption("#follow", String(j));
      await page.waitForFunction(
        ([i, j]) => window.humanStage.part === window.songsData[i].tracks[j],
        [i, j],
      );
      const { sounding, resting } = await page.evaluate(
        ([i, j]) => {
          const { frames } = window.songsData[i].tracks[j],
            some = (list) =>
              [0.1, 0.4, 0.7, 0.95].map((u) => list[(list.length * u) | 0]);
          return {
            sounding: some(
              frames.filter(([, f]) =>
                f.incoming.some((e) => e[3] > 0 && !e[5]?.b && !e[5]?.s),
              ),
            ).map(([t, f]) => [
              t + 40,
              f.incoming
                .filter((e) => e[3] > 0 && !e[5]?.b && !e[5]?.s)
                .map((e) => [e[2], e[3]]),
            ]),
            resting: frames.flatMap(([, { grip, notes }], k) => {
              const next = frames[k + 1]?.[0],
                quiet = Math.max(...notes.map((e) => e[0] + 122));
              return grip &&
                next < grip.to &&
                next - quiet > 60 &&
                notes.every((e) => e[4] < 0)
                ? [[next - 20, grip.all.map((e) => [e[2], e[3]])]]
                : [];
            }),
          };
        },
        [i, j],
      );
      for (const [list, color] of [
        [sounding, [255, 138, 42]],
        [resting.slice(0, 3), [124, 67, 27]],
      ])
        for (const [t, spots] of list) {
          await seek(t);
          await frame();
          await page.waitForFunction(() => !window.humanStage.moving);
          await frame();
          const on = await marked(spots, color);
          assert(
            on.every(Boolean),
            ["song", i, "part", j, "at", t, JSON.stringify(spots), on].join(
              " ",
            ),
          );
          dots += on.length;
        }
      if (i === 3 && j === 2) assert(resting.length, "a chord to hold");
    }
  }
  console.log(dots + " dots on the neck checked.");

  // The player beside the close-up, each with a camera of its own
  await openSong(0);
  await page.selectOption("#follow", "0");
  await page.click("[data-to=player]");
  const // Edges of the picture drawn last, as shares of the canvas
    picture = () =>
      page.evaluate(() => {
        const { r } = window.humanStage,
          gl = r.getContext(),
          [x, , w] = gl.getParameter(gl.VIEWPORT);
        return [x, x + w].map((v) => v / gl.drawingBufferWidth);
      }),
    eyes = () =>
      page.evaluate(() => {
        const h = window.humanStage;
        return [h.cam, h.panes[1].shown].map((c) =>
          (c.position ?? c.p).toArray(),
        );
      }),
    apart = (a, b) => Math.hypot(...a.map((v, i) => v - b[i])),
    drag = async (share) => {
      const box = await page.locator("#stage").boundingBox(),
        x = box.x + box.width * share,
        y = box.y + box.height * 0.4;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 90, y + 24, { steps: 4 });
      await page.mouse.up();
      await frame();
    };
  await page.waitForFunction(() => window.humanStage.area?.[0] > 0);
  await page.waitForFunction(() => !window.humanStage.moving);
  const [close, body] = await eyes();
  await drag(0.2);
  let now = await eyes();
  assert(apart(now[1], body) > 0.05, "a drag on the left turns the player");
  assert(apart(now[0], close) < 0.002, "and leaves the close-up alone");
  await drag(0.55);
  assert(apart((await eyes())[0], close) > 0.02, "the right turns the hand");
  assert((await eyes()).every((p) => p.every(Number.isFinite)));
  await page.click("#reset");

  // What helps you read the hand, and one button to do without it
  const marks = () =>
    page.evaluate(() => {
      const { group, nails, names } = window.humanStage.marks,
        count = (list) => list.filter((o) => o.visible).length;
      return group.visible && [count(nails), count(names)];
    });
  await page.click("#closeup");
  await frame();
  assert.equal((await marks())[0], 4, "a number on every nail");
  await page.click("#pick");
  await frame();
  assert.equal((await marks())[1], 6, "a name on every string");
  const fingering = () =>
    page.locator("#fingerGuide").evaluate((b) => b.click());
  await fingering();
  await frame();
  assert.equal(await marks(), false);
  await fingering();
  await frame();
  assert(await marks());

  // On a folded phone the two pictures still stand side by side.
  const size = page.viewportSize();
  await page.setViewportSize({ width: 669, height: 867 });
  await page.click("[data-to=practice]");
  await frame();
  await page.click("[data-to=player]");
  await page.click("#angleBtn");
  await page.click("#split");
  await page.waitForFunction(() => {
    // Left and lower edge, width and height
    const [left, , wide] = window.humanStage.area || [];
    return left > 200 && wide > 200;
  });
  // The line between them lies on the edge, also after the neck map has gone.
  assert.equal(
    ...(await page.evaluate(() => [
      document.getElementById("stage").style.getPropertyValue("--split"),
      window.humanStage.area[0] + "px",
    ])),
  );
  await page.setViewportSize(size);
  await frame();

  // Views and the robot fallback
  for (const id of ["closeup", "pick", "behind", "eyes", "wide", "xray"])
    await page.click("#" + id);
  await frame();
  assert.deepEqual(await picture(), [0, 1], "one picture fills the stage");

  // One-click focus drops any orbit, picks the shot from the music and settles
  const settled = () =>
    page.waitForFunction(
      () => window.humanStage.shown.view > 4 && !window.humanStage.moving,
    );
  const bend = await page.evaluate(() => {
    const h = window.humanStage,
      e = window.songsData[0].tracks
        .find((t) => t === h.part)[3]
        .find((e) => e[5]?.b && !e[5].v);
    return { t: e[0] + e[1] * 0.9 };
  });
  await seek(bend.t);
  await page.click("#focusHand");
  await settled();
  const eye = () =>
    page.evaluate(() => window.humanStage.cam.position.toArray());
  const home = await eye();
  assert.equal(await page.evaluate(() => window.humanStage.kind), "bend");
  await drag(0.4);
  await page.waitForTimeout(80);
  assert(apart(await eye(), home) > 0.02, "dragging should orbit");
  await page.keyboard.press("f");
  await page.waitForFunction(
    (p) =>
      Math.hypot(
        ...window.humanStage.cam.position.toArray().map((v, i) => v - p[i]),
      ) < 0.002,
    home,
  );
  // Every fingertip in use stays inside the picture, in every close-up
  for (const id of ["focusHand", "focusBend", "focusRun", "focusChord"]) {
    await page.click("#" + id);
    await page.waitForTimeout(60);
    await settled();
    const out = await page.evaluate(() => {
      const h = window.humanStage;
      return h.on.filter((c, i) => {
        if (!c) return false;
        const p = h.toWorld(h.tipsL[i]).project(h.cam);
        return Math.abs(p.x) > 0.9 || Math.abs(p.y) > 0.9;
      }).length;
    });
    assert.equal(out, 0, id + " leaves a fingertip out of view");
  }

  // The neck map shares the stage, can zoom out, and gives its room back
  const ink = () =>
    page.evaluate(() => {
      const c = document.getElementById("neckMap"),
        d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let orange = 0;
      for (let i = 0; i < d.length; i += 4)
        if (d[i] > 240 && d[i + 1] > 100 && d[i + 1] < 140 && d[i + 2] < 95)
          orange++;
      return orange;
    });
  assert((await ink()) > 60, "the sounding note is marked on the neck map");
  const wide = () =>
    page.evaluate(() => window.humanStage.r.domElement.clientWidth);
  const before = await wide();
  await page.click("#neck");
  await page.click("#neck");
  await page.keyboard.press("n");
  await page.locator("#neck").waitFor({ state: "hidden" });
  await page.waitForTimeout(60);
  assert((await wide()) > before + 100);
  await page.keyboard.press("n");
  await page.locator("#neck").waitFor({ state: "visible" });

  await page.click("#look");
  await page.locator("#behind").waitFor({ state: "hidden" });
  await page.click("#look");
  await page.locator("#behind").waitFor({ state: "visible" });

  // A held pad is played on the same guitar by the same hand, which bends the
  // string with it. Then everything is back as it was.
  const press = (id) => page.locator(id).evaluate((b) => b.click()),
    kept = () =>
      page.evaluate(() =>
        ["guitar", "part", "tl"].map(
          (key) => window.humanStage[key] === window.was[key],
        ),
      ),
    onPad = () =>
      page.evaluate(() => {
        const h = window.humanStage,
          c = h.on.find((c) => c && !c.helps),
          { push, amp } = h.strings[c.low];
        return {
          ...{ fret: c.fret, string: c.low, rings: amp > 0 },
          ...{ push: Math.abs(push) * 1000, off: h.stats.err * 1000 },
          whole: Math.abs(h.neck.bendPush(c.low, c.fret, 2)) * 1000,
        };
      });
  await page.evaluate(() => {
    const { guitar, part, tl } = window.humanStage;
    window.was = { guitar, part, tl };
  });
  await press("#jam");
  await page.keyboard.down("d");
  await page.waitForFunction(() => window.humanStage.part !== window.was.part);
  await frame();
  assert.deepEqual(await kept(), [true, false, false]);
  const flat = await onPad();
  assert.deepEqual([flat.fret, flat.string, flat.rings], [7, 3, true]);
  assert(flat.push < 0.1 && flat.off < 2, JSON.stringify(flat));
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(400);
  const bent = await onPad();
  assert(
    Math.abs(bent.push - bent.whole) < 0.2 && bent.whole > 4 && bent.off < 2,
    JSON.stringify(bent),
  );
  await page.keyboard.up("ArrowUp");
  await page.keyboard.up("d");
  await page.waitForFunction(() => window.humanStage.part === window.was.part);
  assert.deepEqual(await kept(), [true, true, true]);
  await press("#jam");

  // A note that is edited takes its finger along.
  const agree = () =>
    page.evaluate(() => {
      const { part, tl } = window.humanStage;
      return part[3].every((e) => (tl.byNote.get(e)?.fret ?? e[3]) === e[3]);
    });
  await press("#noteEdit");
  for (const id of ["#pitchUp", "#noteUndo"]) {
    await press(id);
    await frame();
    assert(await agree(), "the hand is where the note was before " + id);
  }
  await press("#noteDone");

  // Loop a riff and speed up after each pass
  await page.click("#toolsBtn");
  const pick = (label) =>
    page
      .locator('#riffs optgroup[label="' + label + '"] option')
      .first()
      .getAttribute("value")
      .then((value) => page.selectOption("#riffs", value));
  assert.equal(await page.innerText("#phraseNo"), "TOUT");
  await pick("Sections");
  await page.waitForSelector("#loop.on");
  await text("phraseBtn", "^(?!TOUT)");
  await pick("Riffs");
  await page.click("#loopB");
  await page
    .locator("#bars button")
    .nth(2)
    .click({ modifiers: ["Shift"] });
  await text("phraseBtn", "Mesures 1 à 3");
  await pick("Riffs");
  await page.click("#ramp");
  await text("speedText", "^60%");
  await page.click("#play");
  await page.waitForFunction(() =>
    document.querySelector("#speedText").textContent.startsWith("65%"),
  );
  assert((await pos()) < 2100);
  await page.click("#play");
  await page.click("#ramp");

  // Pasted tab, coach text, count-in
  await page.click("#songsBtn");
  await page.click("#pasteTab");
  await page.click("#pasteGo");
  await page.waitForFunction(
    () => document.querySelector("#name").textContent === "Bend workout",
  );
  await page.locator("#seek").evaluate((el) => {
    el.value = 3100;
    el.dispatchEvent(new Event("input"));
  });
  await page.waitForFunction(() =>
    /bend de un ton \(pousse de \d+ mm vers le haut\)/.test(
      document.querySelector("#nowMove").textContent,
    ),
  );
  await page.click("#countIn");
  await page.click("#play");
  await page.waitForSelector("#play[data-state=count]");
  await page.click("#play");
  await page.waitForSelector("#play[data-state=play]");
  await page.click("#countIn");

  // Two sync points stretch the chart onto a recording at another tempo
  await page.setInputFiles("#file", {
    name: "band.wav",
    mimeType: "audio/wav",
    buffer: wav(20),
  });
  await page.selectOption("#sound", { index: 2 });
  const map = await page.evaluate(() => {
    const sync = window.stageSync;
    sync.set([
      [0, 1],
      [3000, 5],
    ]);
    return [0, 1500, 3000].map((t) => {
      const s = sync.toAudio(t);
      return [s, Math.round(sync.toChart(s))];
    });
  });
  assert.deepEqual(map, [
    [1, 0],
    [3, 1500],
    [5, 3000],
  ]);
  assert.deepEqual(errors, []);
  console.log("Player and practice checks passed offline.");
} finally {
  await chrome.close();
}
