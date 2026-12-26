// Part names written in English on the built-in songs, shown in French.
const PART_FR = {
  "lead guitar": "Guitare lead",
  lead: "Lead",
  rhythm: "Rythmique",
  "rhythm guitar": "Guitare rythmique",
  "finger bass": "Basse aux doigts",
  bass: "Basse",
  drums: "Batterie",
  acoustic: "Acoustique",
  "clean guitar": "Guitare claire",
  guitar: "Guitare",
};
function partLabel(name) {
  const key = String(name || "").trim().toLowerCase();
  if (PART_FR[key]) return PART_FR[key];
  return String(name || "").replace(
    /\b(Lead guitar|Finger bass|Rhythm guitar|Clean guitar|Rhythm|Drums|Acoustic|Bass)\b/gi,
    (m) => PART_FR[m.toLowerCase()] || m,
  );
}

const $ = (s) => document.getElementById(s),
  clamp = (x, l, h) => Math.min(h, Math.max(l, x)),
  mix = (a, b, t) => a + (b - a) * t,
  fmt = (ms) =>
    Math.floor(ms / 60000) +
    ":" +
    String(Math.floor(ms / 1000) % 60).padStart(2, "0"),
  freq = (m) => 440 * 2 ** ((m - 69) / 12),
  pitch = (m) =>
    ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"][
      Math.floor(m) % 12
    ] +
    (Math.floor(m / 12) - 1) +
    (m % 1 ? " +50¢" : ""),
  fret = (f) => (f < 0 ? "×" : Math.floor(f) + (f % 1 ? "½" : ""));
const colors = ["#ff784a", "#76e6ce", "#f6c362", "#b7acff", "#8ad1ff"];
function ix(a, t) {
  let l = 0,
    h = a.length;
  while (l < h) {
    let m = (l + h) >> 1;
    if (a[m][0] <= t) l = m + 1;
    else h = m;
  }
  return l - 1;
}
const tracksBySong = window.songsData;
let followAuto = true,
  song,
  si,
  channels,
  fi = 0,
  part,
  k,
  bar = 0,
  pos = 0,
  started = 0,
  anchor = 0,
  speed = 1,
  lo = 0,
  hi,
  queue = [],
  head = 0,
  playing = false,
  repeat = false,
  solo = false,
  muted = [],
  view = 0,
  angle = 0, // the camera chosen in the Player view
  dirty = true,
  ac,
  master,
  speakers, // the last gain before the sound leaves
  amp,
  pre,
  post,
  voices = new Set(),
  noise,
  local = new Audio(),
  url = "",
  mode = 0;

function gain(v) {
  let g = ac.createGain();
  g.gain.value = v;
  return g;
}
function filter(type, f) {
  let a = ac.createBiquadFilter();
  a.type = type;
  a.frequency.value = f;
  return a;
}
const amps = new Map();
function settings(d, lead) {
  return [1 + d * d * (lead ? 53 : 39), (lead ? 0.48 : 0.42) / (1 + 2.7 * d)];
}
const driven = () => (links.drive ? $("drive").value / 100 : 0);
// Every amp that is switched on, with the one your own guitar goes through
const allAmps = () => [...amps.values(), ...(ears.amp ? [ears.amp] : [])];
function drive() {
  if (!ac) return;
  for (let { boost, out, lead } of allAmps())
    if (boost) {
      let [a, b] = settings(driven(), lead);
      boost.gain.setTargetAtTime(a, ac.currentTime, 0.013);
      out.gain.setTargetAtTime(b, ac.currentTime, 0.013);
    }
}
function clearAmps() {
  for (let item of amps.values()) {
    item.bus.disconnect();
    for (let o of item.mod) o.stop();
  }
  amps.clear();
}
function route(j, clean = false, lead = false) {
  let key = j + "/" + clean + "/" + lead;
  if (!amps.has(key))
    amps.set(
      key,
      chain(j, clean, lead, detailed ? roomChannel(j, 0) : outputFor(j)),
    );
  return amps.get(key).input;
}
function chain(j, clean, lead, to) {
  let mod = [],
    bus = gain(1);
  bus.connect(to);
  let input = filter("highpass", clean ? 77 : lead ? 106 : 77),
    boost = null,
    out = gain(1),
    eq,
    room = null,
    wetness = 0,
    line;
  if (clean) {
    let tilt = filter("peaking", 1450);
    tilt.gain.value = -5;
    tilt.Q.value = 0.75;
    let shimmer = filter("highshelf", 2900);
    shimmer.gain.value = 5;
    line = input
      .connect(tilt)
      .connect(shimmer)
      .connect(filter("lowpass", 7100));
    [line, eq] = toneStack(line);
    line.connect(out);
    out.gain.value = 0.93;
    // Slow stereo modulation on the clean voices.
    for (let sign of [-1, 1]) {
      let delay = ac.createDelay(0.05),
        lfo = ac.createOscillator(),
        pan = ac.createStereoPanner();
      pan.pan.value = 0.72 * sign;
      delay.delayTime.value = 0.018 + 0.004 * sign;
      lfo.frequency.value = 0.53 + sign * 0.09;
      lfo.connect(gain(0.00104)).connect(delay.delayTime);
      lfo.start();
      mod.push(lfo);
      out.connect(delay).connect(gain(0.19)).connect(pan).connect(bus);
    }
  } else if (!links.amp) {
    // Straight from the pickups
    [line, eq] = toneStack(input);
    line.connect(out);
    out.gain.value = 1.15;
  } else {
    let [a, b] = settings(driven(), lead);
    boost = gain(a);
    out.gain.value = b;
    let sh = ac.createWaveShaper();
    sh.curve = Float32Array.from({ length: 2049 }, (_, i) => {
      let x = i / 1024 - 1;
      return Math.tanh(x * 1.8);
    });
    sh.oversample = "2x";
    let tone = filter("peaking", lead ? 1450 : 700);
    tone.Q.value = 0.85;
    tone.gain.value = lead ? 2.2 : 0;
    line = input;
    if (detailed) {
      let tighten = filter("lowshelf", 149);
      tighten.gain.value = lead ? -2 : -3.6;
      line = line.connect(tighten);
    }
    line = line.connect(boost).connect(sh).connect(tone);
    if (detailed && links.cab)
      line = speaker(line, lead, channels[j][2][0] <= 36);
    if (lead) {
      tone.frequency.value = 1430;
      tone.gain.value = -2;
      if (links.cab) line = line.connect(filter("lowpass", 4800));
    }
    if (links.cab) line = line.connect(filter("lowpass", lead ? 5600 : 4900));
    [line, eq] = toneStack(line);
    line.connect(out);
  }
  out.connect(bus);
  if (detailed && (lead || clean)) {
    let hall = ac.createConvolver(),
      size = ac.sampleRate * (clean ? 1.35 : 0.98);
    let ir = ac.createBuffer(2, size, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      let samples = ir.getChannelData(ch);
      for (let i = 0; i < samples.length; i++) {
        let t = i / ac.sampleRate;
        samples[i] =
          (Math.random() * 2 - 1) *
          Math.min(1, t * 44) *
          Math.exp(-t * (clean ? 4.2 : 5.7));
      }
    }
    hall.buffer = ir;
    wetness = clean ? 0.28 : 0.235;
    room = gain(wetness * roomLevel());
    out
      .connect(filter("highpass", 190))
      .connect(filter("lowpass", 5100))
      .connect(hall)
      .connect(room)
      .connect(bus);
  }
  let taps = !links.delay
    ? []
    : lead
      ? [
          [0.071, 0.115, -0.47],
          [0.282, 0.175, 0.52],
          [0.434, 0.097, -0.62],
          [0.571, 0.057, 0.4],
        ]
      : clean
        ? [
            [0.081, 0.1, 0.57],
            [0.328, 0.135, -0.63],
            [0.47, 0.076, 0.6],
          ]
        : [[0.123, 0.066, 0]];
  for (let [time, v, p] of taps) {
    let delay = ac.createDelay(1),
      pan = ac.createStereoPanner();
    pan.pan.value = p;
    delay.delayTime.value = time;
    out
      .connect(delay)
      .connect(filter("lowpass", 3700))
      .connect(gain(v))
      .connect(pan)
      .connect(bus);
  }
  return { input, boost, out, lead, bus, mod, eq, room, wetness };
}

// Phones: "playback" is heard in silent mode too, but in it Safari refuses to
// open a microphone, which needs "play-and-record".
function session(type) {
  if (navigator.audioSession) navigator.audioSession.type = type;
}
function audio() {
  if (!ac) {
    session("playback");
    ac = new AudioContext();
    master = gain(1.04);
    let comp = ac.createDynamicsCompressor();
    comp.threshold.value = -13;
    comp.ratio.value = 7;
    comp.attack.value = 0.001;
    comp.release.value = 0.14;
    // Several lead guitars at once can still pass full scale and crackle, so
    // hold the peaks just under it. Browsers add make-up gain to a compressor,
    // (1 / its gain at full scale) ** 0.6, which the last gain takes back out.
    let limit = ac.createDynamicsCompressor(),
      top = -1.5,
      slope = 20;
    limit.threshold.value = top;
    limit.knee.value = 0;
    limit.ratio.value = slope;
    limit.attack.value = 0.001;
    limit.release.value = 0.08;
    speakers = gain(10 ** ((0.6 * top * (1 - 1 / slope)) / 20));
    speakers.level = speakers.gain.value;
    master
      .connect(comp)
      .connect(gain(0.72))
      .connect(limit)
      .connect(speakers)
      .connect(ac.destination);

    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    let a = noise.getChannelData(0);
    for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
    drive();
    studio();
  }
  ac.resume();
}
// On a phone, a call or another app takes the sound away. It comes back with
// the page, at the latest when you touch it.
function revive() {
  if (ac && ac.state !== "running" && !document.hidden && (playing || ears.on))
    ac.resume().catch(() => {});
}
for (const sign of ["visibilitychange", "focus", "pointerdown"])
  addEventListener(sign, revive, true);
function unpack(row) {
  if (row.buf) return row.buf;
  let b = ac.createBuffer(1, row[6], 32000);
  b.copyToChannel(window.instrumentData.subarray(row[5], row[5] + row[6]), 0);
  row.buf = b;
  if (row[0] !== 2) {
    let a = b.getChannelData(0),
      hz = freq(row[1] + row[4] / 100),
      w = 1450,
      end = a.length - 1050,
      len = Math.round((Math.round(0.205 * hz) * 32000) / hz);
    let best = Infinity,
      q = end;
    for (let i = end; i > end - 2700; i -= 22) {
      let diff = 0,
        power = 0;
      for (let j = 1; j <= w; j += 5) {
        let l = a[i - j],
          r = a[i - j - len];
        diff += (l - r) ** 2;
        power += l * l + r * r;
      }
      if (diff / (power + 0.0001) < best) {
        best = diff / (power + 0.0001);
        q = i;
      }
    }
    for (let j = 1; j <= w; j++)
      a[q - j] = mix(
        a[q - j - len],
        a[q - j],
        0.5 - 0.5 * Math.cos((Math.PI * j) / w),
      );
    row.start = (q - len) / 32000;
    row.end = q / 32000;
  }
  return b;
}
function sound(event, when) {
  let [t, l, str, f, v, raw, j] = event,
    manual = raw?.live,
    F = manual || !bypass ? raw || {} : {};
  let touch = event.touch;
  if (!manual && silent(j)) return;
  let [label, kind, tune] = channels[j],
    dr = kind === 2;
  let offsetMs = touch?.delay || 0;
  when += (offsetMs * 0.001) / speed;
  let upstroke = touch?.stroke === -1,
    soft = F.q || Math.abs(v) < 9 || F.j;
  let take = !detailed
    ? 1
    : soft
      ? 0
      : ((touch?.pickNo ?? 0) + j) % 2 === 1
        ? 1
        : 2;
  let clean = kind === 0 && (!!raw?.clean || /clean|acoustic/i.test(label)),
    lead =
      kind === 0 &&
      !clean &&
      (manual ||
        !!F.h ||
        /solo|lead guitar|final lead/i.test(label) ||
        !!raw?.dbl);
  let detuning = 0;
  let tail =
    kind >= 3
      ? kind === 3
        ? 0.09
        : 0.017
      : dr
        ? 0.017
        : v < 0 || f < 0
          ? 0.027
          : F.h === "PH"
            ? 0.34
            : clean
              ? 0.17
              : lead
                ? 0.123
                : 0.061;
  if (dr && k === 2 && !isolated(str)) return;
  if (F.r > 0 && F.r < 100) {
    let period = Math.max(32, l * F.r * 0.01);
    for (let i = 0, step = 0; i < l - 4; i += period, step++) {
      let strike = [
        t + i,
        Math.min(period, l - i),
        str,
        f,
        v,
        { ...F, r: 0 },
        j,
      ];
      if (touch)
        strike.touch = {
          ...touch,
          delay: 0,
          stroke: touch.stroke * (step % 2 ? -1 : 1),
          pickNo: touch.pickNo + step,
        };
      sound(strike, when + i / 1000 / speed);
    }
    return;
  }
  let vol = Math.min(dr ? 1.32 : 1.13, Math.abs(v) / 12),
    dur = manual
      ? 8
      : Math.max(0.035, ((Math.max(l, F.o || 0) - offsetMs) * 0.001) / speed),
    pan = ac.createStereoPanner(),
    env = gain(0),
    s,
    offset = 0,
    amount = 0.5,
    fx = false;
  pan.pan.value =
    label.endsWith(" L") || label === "Low loop"
      ? -0.54
      : label.endsWith(" R") || label === "High loop"
        ? 0.54
        : j && kind === 0
          ? 0.15
          : 0;
  if (kind === 4) {
    s = ac.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    offset = Math.random();
    let bp = filter("bandpass", [78, 150, 365, 880, 1480, 3590][str]);
    bp.Q.value = 1.35;
    s.connect(bp).connect(env);
    amount = [1.25, 0.94, 0.45, 0.27, 0.18, 0.1][str];
    pan.pan.value = Math.sin(t * 0.0015 + str) * 0.68;
  } else if (kind === 3) {
    [s, amount] = keysVoice(label, str, when, dur, env);
    if (label === "Glockenspiel") dur = Math.max(0.39, dur);
  } else {
    let m = dr ? 0 : tune[str] + Math.max(f, 0),
      pad = piece(str),
      [id, rr] = dr ? dSample(pad, str, vol, t) : [0, 0],
      row,
      best = Infinity;
    let sampleType = kind === 0 && /acoustic/i.test(label) ? 6 : kind;
    for (let b of bank) {
      if (b[0] !== sampleType || (dr && id !== b[1])) continue;
      let bassTake = detailed && /finger/i.test(label) ? 0 : 1;
      let cost = dr
        ? 0
        : Math.abs(m - b[1]) + (kind === 1 && b[3] !== bassTake ? 0.7 : 0);
      if (sampleType === 0) {
        if (!detailed && b[3] !== 1) continue;
        cost +=
          (take === b[3] ? 0 : b[3] === 1 ? 0.35 : 0.72) +
          Math.abs(str - b[2]) * 0.046;
      }
      if (cost < best) {
        best = cost;
        row = b;
      }
    }
    if (!row) return;
    s = ac.createBufferSource();
    s.buffer = unpack(row);
    let rate = dr ? rr : 2 ** ((m + detuning - row[1] - row[4] / 100) / 12);
    s.playbackRate.value = rate * concertRatio();
    if (dr) {
      amount = dShape(pad, str, s, when, pan, env, vol);
      dur = s.buffer.duration / rate;
    } else {
      amount = kind ? 0.88 : 0.59;
      fx = !kind && mode === 0;
      {
        if (/delay|overdub|boost/i.test(label)) amount *= 0.48;
        if (kind === 1) {
          amount *= 1.25;
        }
        if (kind === 0 && / L$| R$/.test(label)) {
          amount *= 0.87;
          if (label.endsWith(" R")) s.playbackRate.value *= 1.0018;
        }
        if (clean) amount *= 1.16;
      }
      if (detailed) {
        let accent = 1 + 0.025 * Math.sin(t * 0.041 + str * 1.7 + j * 0.96);
        amount *= accent * (touch?.weight || 1) * (upstroke ? 0.942 : 1);
        if (!F.j && !raw?.resume && !manual)
          pickTexture(when, env, kind, f < 0 || v < 0, soft, upstroke, t);
      }
      if (clean && touch && touch.count > 1)
        amount *= 1 / Math.sqrt(touch.count);
      if (F.h === "PH") amount *= 1.08;
      if (f < 0 || v < 0) {
        dur = Math.min(dur, f < 0 ? 0.058 : 0.122);
        amount *= 0.76;
      }
      if (F.q) amount *= 0.43;
      if (F.a) amount *= F.a === "tapping" ? 0.78 : 1.23;
      if (F.j) {
        amount *= F.j === "P" ? 0.74 : 0.84;
        offset = detailed ? (F.j === "L" ? 0.091 : 0.044) : 0.019;
      }
      if (raw?.resume) {
        offset = 0.128;
        amount *= 0.84;
      }
      if (!bypass || manual)
        express(event, s, when, dur, m + detuning, env, tail);
      s.loop = true;
      s.loopEnd = row.end;
      s.loopStart = row.start;
      let node = s;
      if (detailed) {
        let tone = filter("highshelf", kind === 1 ? 1350 : 2300);
        tone.gain.value = clamp(
          (vol - 0.91) * 8 + (upstroke ? 1.15 : 0) - (soft ? 2.6 : 0),
          -7,
          3.4,
        );
        if (!F.h && v > 0 && f >= 0) {
          const bright = tone.gain.value;
          tone.gain.setValueAtTime(bright, when);
          tone.gain.setTargetAtTime(
            bright - (clean ? 5.2 : lead ? 2.55 : 3.85),
            when + 0.029,
            clean ? 0.34 : 0.2,
          );
        }
        node = node.connect(tone);
        if (f < 0 || v < 0) {
          let muffled = filter("lowpass", f < 0 ? 1400 : 3100);
          muffled.frequency.setTargetAtTime(
            f < 0 ? 430 : 680,
            when + 0.003,
            0.019,
          );
          node = node.connect(muffled);
        }
      }
      if (F.h) {
        let body = gain(1);
        body.gain.setTargetAtTime(
          F.h === "SH" ? 0.49 : F.h === "PH" ? 0.48 : 0.105,
          when + 0.014,
          0.029,
        );
        node = node.connect(body);
      }
      if (f < 0 || v < 0 || F.j || F.q)
        node = node.connect(
          filter("lowpass", f < 0 ? 730 : v < 0 ? 1270 : F.j ? 2450 : 3050),
        );
      if (F.a && F.a !== "tapping") {
        let bright = filter("highshelf", 1400);
        bright.gain.value = 5;
        node = node.connect(bright);
      }
      node.connect(env);
    }
  }
  let peak = Math.max(0.0003, amount * vol);
  let dest = fx
    ? route(j, clean, lead)
    : detailed && mode !== 1
      ? roomChannel(j, kind)
      : outputFor(j);
  if (detailed && kind < 2 && !manual)
    env
      .connect(muteOld(j, str, when))
      .connect(pan)
      .connect(dest);
  else env.connect(pan).connect(dest);
  env.gain.setValueAtTime(0, when);
  env.gain.linearRampToValueAtTime(
    peak,
    when + (F.i ? dur * 0.61 : F.j ? 0.009 : kind >= 3 ? 0.009 : 0.001),
  );
  if (kind === 3 && !/Cello|Strings|Synth|Organ/.test(label))
    env.gain.exponentialRampToValueAtTime(peak * 0.22, when + dur * 0.9);
  else if (kind < 2)
    env.gain.exponentialRampToValueAtTime(
      peak *
        Math.max(
          0.135,
          Math.exp(
            -dur * (F.h === "PH" ? 0.098 : lead ? 0.24 : clean ? 0.46 : 0.54),
          ),
        ),
      when + dur * 0.96,
    );
  else env.gain.setValueAtTime(peak, when + dur * (dr ? 0.98 : 0.87));
  if (kind < 2 && tail > 0.08) {
    let decay = F.h === "PH" ? 0.44 : clean ? 0.24 : 0.17;
    env.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, peak * decay * Math.exp(-dur * 0.41)),
      when + dur + tail * 0.38,
    );
  }
  env.gain.exponentialRampToValueAtTime(0.0001, when + dur + tail);
  // Unplug the whole voice once it ends. Left connected, finished notes keep
  // costing audio time until the browser cannot keep up with a fast solo.
  s.onended = () => {
    voices.delete(s);
    pan.disconnect();
  };
  voices.add(s);
  s.start(when, offset);
  s.stop(when + dur + tail + 0.018);
}
// Parts you do not hear: muted, left out by Solo, or making room for you.
const silent = (j) =>
  mode === 2 ||
  ((taping || timed()) && !bandMayPlay()) ||
  (!standby && channels[j][1] === 0) ||
  (j === fi && (taping || takeHeard() || (timed() && !live.guide))) ||
  (solo || mode === 1 || deck === "training" ? j !== fi : muted[j]);
let booked = 0,
  startLocal = 0;
function silence() {
  clearTimeout(startLocal);
  counted = [];
  stopTake();
  endJam();
  clearAmps();
  vibrating.clear();
  for (let { input, tail } of ambience.values()) {
    input.disconnect();
    tail.disconnect();
  }
  ambience.clear();
  openHat = null;
  booked = 0;
  voices.forEach((s) => s.stop());
  voices.clear();
  local.pause();
}
function tick() {
  if (!playing) return;
  let now =
    mode === 2
      ? audioToChart(local.currentTime)
      : anchor + Math.max(0, ac.currentTime - started) * 1000 * speed;
  if (now >= hi) {
    if (!repeat || taping) {
      pause();
      pos = hi - 1;
      showPlay("again");
      if (taping) endTake();
      else liveEnded();
      return;
    }
    if (mode === 2) {
      if (loopPassed()) return;
      seek(lo + ((now - hi) % (hi - lo)));
      return;
    }
    if (loopPassed()) return;
    tapLast = null;
    let n = Math.floor((now - lo) / (hi - lo));
    started += (hi - anchor + (n - 1) * (hi - lo)) / 1000 / speed;
    anchor = lo;
    now = lo + ((now - lo) % (hi - lo));
    playTake(started, lo);
    head = ix(queue, (booked >= n ? hi : lo) - 0.001) + 1;
    booked = Math.max(0, booked - n);
  }
  pos = Math.max(0, now);
  if (mode === 2) return;
  let until = now + 185 * speed;
  while (head < queue.length && queue[head][0] < Math.min(hi, until)) {
    let e = queue[head++];
    if (e[0] >= now - 65 && !booked)
      sound(
        e,
        Math.max(ac.currentTime, started + (e[0] - anchor) / 1000 / speed),
      );
  }
  if (repeat && !taping && until >= hi) {
    while (booked === 0 || hi + (booked - 1) * (hi - lo) < until) {
      let cycle = hi + booked * (hi - lo);
      if (cycle >= until) break;
      for (
        let i = ix(queue, lo - 0.001) + 1;
        i < queue.length && queue[i][0] < hi;
        i++
      )
        sound(
          queue[i],
          started + (cycle - anchor + queue[i][0] - lo) / 1000 / speed,
        );
      booked++;
    }
    if (booked) head = ix(queue, hi - 0.001) + 1;
  }
}

setInterval(tick, 22);
function pause() {
  playing = false;
  silence();
  showPlay("play");
  dirty = true;
}
// The big key shows what pressing it will do.
function showPlay(state, count = "") {
  const key = $("play");
  if (key.dataset.state === state && $("count").textContent === String(count))
    return;
  key.dataset.state = state;
  $("count").textContent = count;
  key.setAttribute(
    "aria-label",
    {
      play: "Lecture",
      pause: "Pause",
      again: "Rejouer",
      count: "Arrêter le décompte",
    }[state],
  );
  key
    .querySelector("use")
    .setAttribute(
      "href",
      "#i-" + ({ pause: "pause", again: "again" }[state] || "play"),
    );
}
// `count` clicks the beats of one bar before the music starts.
function seek(t, preview = false, count = false) {
  if (taping?.rolling) dropTake();
  tapLast = null;
  silence();
  pos = clamp(t, 0, song.dur - 1);
  bar = Math.max(0, ix(song.bars, pos));
  dirty = true;
  // A chosen passage plays as a whole. Leaving it ends the choice, and a loop
  // carries on with the phrase you went to.
  if (loopRange && (pos < loopRange[0] || pos >= loopRange[1]))
    loopRange = null;
  if (repeat && !loopRange) {
    loopRange = rangeOf(phraseList[phraseAt(pos)]);
    loopRange.auto = true;
    pos = clamp(pos, loopRange[0], loopRange[1] - 1);
  }
  lo = loopRange?.[0] ?? 0;
  hi = loopRange?.[1] ?? song.dur;
  head = ix(queue, pos - 0.001) + 1;
  if (!$("notePanel").hidden) pickNote();
  if (mode === 2 && url) {
    local.playbackRate = speed;
    local.currentTime = Math.max(0, chartToAudio(pos));
    if (!playing) return;
    const wait = count ? countBar() : 0;
    started = ac.currentTime + wait;
    startLocal = setTimeout(
      () =>
        local.play().catch((e) => {
          if (e.name !== "AbortError") pause();
        }),
      wait * 1000,
    );
    return;
  }
  if (playing) {
    const wait = count ? countBar() : 0;
    // Resume held strings without re-triggering their pick transient.
    for (let i = head - 1; !wait && i >= 0 && queue[i][0] > pos - 8000; i--) {
      let [t, l, str, f, v, fx, j] = queue[i],
        left = t + l - pos;
      if (
        channels[j][1] > 1 ||
        left < 60 ||
        v < 0 ||
        f < 0 ||
        fx?.r ||
        pos - t < 15
      )
        continue;
      let u = (pos - t) / l,
        r = { ...fx, resume: u, o: 0 };
      for (let key of ["b", "w"])
        if (fx?.[key])
          r[key] = Array.from({ length: 21 }, (_, h) => [
            h * 50,
            2 * lineAt(fx[key], u + ((1 - u) * h) / 20),
          ]).flat();
      sound([pos, left, str, f, v, r, j], ac.currentTime + 0.015);
    }
    anchor = pos;
    started = ac.currentTime + 0.015 + wait;
    playTake(started);
    tick();
  } else if (preview && mode !== 2) {
    audio();
    deafen(1.2);
    for (let i = head; i < queue.length && queue[i][0] <= pos + 1; i++)
      sound(queue[i], ac.currentTime);
  }
}
function toggle() {
  notePanelState(false);
  if (deck === "training") return playDrill();
  if (!playing && coachTakesOver()) return;
  if (taping?.rolling) return dropTake();
  if (playing) return pause();
  if (mode === 2 && !url) return $("file").click();
  audio();
  playing = true;
  showPlay("pause");
  let t = pos >= hi - 2 ? lo : pos;
  if (!loopRange && mode !== 2 && (solo || mode === 1) && t < part[3][0][0])
    t = part[3][0][0];
  seek(t, false, taping || timed() || isOn("countIn"));
}
function step(dir) {
  let a = part[3],
    i = dir === 1 ? ix(a, pos + 1) + 1 : ix(a, pos - 2);
  if (i < 0) i = a.length - 1;
  if (i >= a.length) i = 0;
  seek(a[i][0], true);
}
function choose() {
  let candidate = -1,
    rank = -999;
  for (let i = 0; i < channels.length; i++) {
    let [name, type, , a] = channels[i],
      j = ix(a, pos),
      e = a[Math.max(j, 0)];
    if (muted[i] || j < 0 || pos - e[0] > e[1] + 1250) continue;
    let weight = [40, 27, 15, 19, 4][type];
    if (/solo|lead guitar|final lead|melody/i.test(name)) weight += 16;
    if (/overdub|guitar fx|ambience|delay|guide|strings/i.test(name))
      weight -= 10;
    if (weight > rank) {
      candidate = i;
      rank = weight;
    }
  }
  return candidate < 0 ? fi : candidate;
}
function focus(j) {
  if (j !== fi) notePanelState(false);
  endJam();
  if (fi !== j) iso = -1;
  let old = k;
  fi = j;
  part = channels[j];
  k = part[1];
  $("follow").value = followAuto ? -1 : j;
  if (old !== k || !followAuto) {
    angle = 0;
    reset();
  }
  marked = null;
  dirty = true;
  $("closeup").textContent = ["Frettes", "Frettes", "Du dessus", "Touches", "Vumètres"][
    k
  ];
  $("pick").hidden = k > 1;
  $("hands").hidden = k >= 3;
  $("hands").textContent = k === 2 ? "Baguettes" : "Mains";
  drumMenu();
  if (bowed()) $("closeup").textContent = "Touche";
  if (bells()) $("closeup").textContent = "Lames";
  if (tapMode) resetTap();
  if (playing && (solo || mode === 1)) seek(pos);
}
// `told` says whether to mention the tuning the song needs.
function load(i, told = false) {
  wanted = i;
  if (tracksBySong[i].stub) {
    pause();
    fetchSong(i, told);
    return;
  }
  notePanelState(false);
  if (tapMode) setTap(false);
  pause();
  si = i;
  song = tracksBySong[i];
  channels = song.tracks;
  muted = channels.map(() => false);
  repeat = solo = followAuto = false;
  mode = 0;
  angle = 0;
  aimed = null;
  reset();
  if (url) URL.revokeObjectURL(url);
  url = "";
  $("file").value = "";
  $("local").hidden = true;
  $("sound").selectedIndex = 0;
  $("offset").value = song.offset;
  practiceReset();
  $("msg").textContent = "";
  $("name").textContent = song.name;
  $("songs").value = i;
  $("seek").max = song.dur - 1;
  $("status").textContent =
    song.tracks.length +
    (song.tracks.length === 1 ? " partie · " : " parties · ") +
    song.bars.length +
    " mesures · " +
    song.format;
  $("description").textContent =
    "L’audio simulé, le doigté et les coups de baguette sont des estimations. Utilise le sélecteur de partie pour suivre un instrument, puis clique sur Solo pour l’isoler.";
  $("follow").replaceChildren(new Option("Auto · tout le groupe", -1));
  $("mix").replaceChildren();
  queue = [];
  channels.forEach(([raw, type, notes, events], j) => {
    const name = partLabel(raw);
    $("follow").add(new Option(name, j));
    let b = document.createElement("button");
    b.textContent = name;
    b.title = "Couper ou rétablir " + name;
    b.onclick = () => {
      muted[j] = !muted[j];
      dirty = true;
      if (playing) seek(pos);
    };
    $("mix").append(b);
    for (let [index, e] of events.entries()) {
      stashNote(e, j, index);
      e.cue = [e[0], e[1], e[2], e[3], e[4], e[5] || 0, j];
      queue.push(e.cue);
    }
    if (type < 2) planTrack(channels[j]);
  });
  buildMixer();
  drillSetup();
  findTech();
  $("pads").hidden = true;
  $("jam").classList.remove("on");
  resetGain();
  queue.sort((a, b) => a[0] - b[0]);
  $("jump").replaceChildren();
  song.bars.forEach(([t, a, b, bpm, label], j) => {
    if (j === 0 || label || j % 16 === 0)
      $("jump").add(new Option(fmt(t) + "  " + (label || "Mesure " + (j + 1)), t));
  });
  optionsList.forEach((b, j) => b.classList.toggle("sel", j === i));
  forgetReset();
  const last = keep(partKey());
  focus(channels[last] ? +last : bestPart());
  takesFor();
  seek(0);
  if (deck === "training") enterTraining();
  if (told) tuneNotice();
}
