// Finds the pitch of a single line in recorded sound, a few milliseconds at a
// time. The method is McLeod's: how well does the sound match itself one period
// later? A coarse search at a low rate finds the period, then several periods
// at once pin it down to about a cent.

const TAPS = 15;
const half = Float32Array.from({ length: TAPS }, (_, i) => {
  const k = i - (TAPS - 1) / 2,
    s = k ? Math.sin((Math.PI * k) / 2) / (Math.PI * k) : 0.5;
  return s * (0.54 + 0.46 * Math.cos((2 * Math.PI * k) / (TAPS - 1)));
});
// Half the sample rate, with everything above the new limit removed first
export function halve(x) {
  const y = new Float32Array(x.length >> 1),
    mid = (TAPS - 1) / 2;
  for (let i = 0; i < y.length; i++) {
    let sum = 0;
    for (let k = 0; k < TAPS; k++) sum += half[k] * (x[2 * i + k - mid] || 0);
    y[i] = sum;
  }
  return y;
}

export class Listener {
  constructor(rate, { low = 70, high = 1450, span = 0.038 } = {}) {
    this.rate = rate;
    this.fine = rate / 2;
    this.slow = rate / 4;
    this.wide = Math.round(span * this.slow);
    this.least = Math.max(3, Math.floor(this.slow / high));
    this.most = Math.min(
      Math.ceil(this.slow / low),
      Math.round(this.wide * 0.7),
    );
    this.match = new Float32Array(this.most + 2);
  }
  // x at half rate, y at quarter rate; `at` in samples of the original sound.
  // Gives [midi, clarity 0..1], midi NaN when there is no clear pitch.
  hear(x, y, at) {
    const { wide, least, most, match } = this,
      from = Math.round(at / 4 - wide / 2);
    if (from < 0 || from + wide > y.length) return [NaN, 0];
    let power = 0;
    for (let i = 0; i < wide; i++) power += y[from + i] ** 2;
    if (power / wide < 1e-9) return [NaN, 0];
    power *= 2;
    for (let lag = 1; lag <= most + 1; lag++) {
      power -= y[from + lag - 1] ** 2 + y[from + wide - lag] ** 2;
      let sum = 0;
      for (let i = from, end = from + wide - lag; i < end; i++)
        sum += y[i] * y[i + lag];
      match[lag] = power > 0 ? (2 * sum) / power : 0;
    }
    // The first strong peak is the note. Later ones are its multiples.
    let peaks = [],
      top = 0,
      lag = 1;
    while (lag <= most && match[lag] > 0) lag++; // leave the peak at zero
    for (lag = Math.max(lag, least); lag <= most; lag++)
      if (
        match[lag] > 0 &&
        match[lag] >= match[lag - 1] &&
        match[lag] > match[lag + 1]
      ) {
        // The true top lies between two samples, which matters for high notes.
        const [a, b, c] = [match[lag - 1], match[lag], match[lag + 1]],
          height = b - (a - c) ** 2 / (8 * (a - 2 * b + c) || -1);
        peaks.push([lag, height]);
        top = Math.max(top, height);
      }
    const found = peaks.find(([, height]) => height >= top * 0.88)?.[0];
    if (!found || top < 0.5) return [NaN, top];
    const peak = (a, b, c) => (a - c) / (2 * (a - 2 * b + c) || 1),
      period =
        2 * (found + peak(match[found - 1], match[found], match[found + 1]));
    const W = wide * 2,
      start = Math.max(0, Math.round(at / 2 - W / 2)),
      like = (l) => {
        let sum = 0,
          e = 0;
        for (
          let i = start, end = Math.min(x.length, start + W) - l;
          i < end;
          i++
        ) {
          sum += x[i] * x[i + l];
          e += x[i] ** 2 + x[i + l] ** 2;
        }
        return e ? (2 * sum) / e : 0;
      };
    // A few periods first, then as many as fit. Never reach over to the next
    // multiple, which would be a different note.
    let exact = period;
    const all = Math.max(1, Math.floor((W * 0.55) / period));
    for (const many of all > 5 ? [4, all] : [all]) {
      const goal = Math.round(many * exact),
        reach = Math.max(
          1,
          Math.min(Math.ceil(many * 0.6) + 1, Math.floor(period * 0.4)),
        );
      let best = -1,
        where = goal;
      for (let l = Math.max(2, goal - reach); l <= goal + reach; l++) {
        const m = like(l);
        if (m > best) [best, where] = [m, l];
      }
      exact = (where + peak(like(where - 1), best, like(where + 1))) / many;
    }
    return [69 + 12 * Math.log2(this.fine / exact / (globalThis.__stageConcertA || 440)), top];
  }
}

// The exact frequency of a steady tone near `hz`, to a fraction of a cent: how
// far the phase of its first partials drifts between two stretches of sound.
export function exact(pcm, rate, hz) {
  const gap = Math.round(rate * 0.09),
    n = Math.min(pcm.length - gap, Math.round(rate * 0.2)),
    from = pcm.length - gap - n;
  if (n < rate * 0.05) return hz;
  // The strength and phase of one frequency
  const at = (start, w) => {
    const [c, s] = [Math.cos(w), Math.sin(w)];
    let [x, y] = [Math.cos(w * start), Math.sin(w * start)],
      [a, b] = [0, 0];
    for (let i = 0; i < n; i++) {
      const v = pcm[start + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
      a += v * x;
      b -= v * y;
      [x, y] = [x * c - y * s, x * s + y * c];
    }
    return [a, b];
  };
  for (let round = 0; round < 2; round++) {
    let sum = 0,
      all = 0;
    for (let k = 1; k <= 3 && k * hz < rate * 0.4; k++) {
      const w = (2 * Math.PI * k * hz) / rate,
        [a, b] = at(from, w),
        [c, d] = at(from + gap, w),
        drift = Math.atan2(a * d - b * c, a * c + b * d),
        weight = k * Math.hypot(a, b) * Math.hypot(c, d);
      sum += (weight * drift * rate) / (2 * Math.PI * gap * k);
      all += weight;
    }
    if (all) hz += sum / all;
  }
  return hz;
}

// The whole recording: pitch, loudness and note starts.
export function trackPitch(pcm, rate, { hop = 0.006, ...range } = {}) {
  const ear = new Listener(rate, range),
    x = halve(pcm),
    y = halve(x),
    n = Math.max(0, Math.floor(pcm.length / rate / hop)),
    midi = new Float32Array(n).fill(NaN),
    clear = new Float32Array(n),
    level = new Float32Array(n),
    step = hop * ear.fine;
  for (let i = 0; i < n; i++) {
    let sum = 1e-12;
    const a = Math.round(i * step - step),
      b = Math.round(i * step + step);
    for (let j = Math.max(0, a); j < Math.min(x.length, b); j++)
      sum += x[j] ** 2;
    level[i] = 10 * Math.log10(sum / (b - a));
  }
  const sorted = Float32Array.from(level).sort(),
    floor = sorted[Math.floor(n * 0.08)] ?? -90,
    loud = sorted[Math.floor(n * 0.95)] ?? -90,
    gate = Math.max(-68, Math.min(floor + 9, loud - 26), loud - 44);
  for (let i = 0; i < n; i++) {
    if (level[i] < gate) continue;
    const [m, c] = ear.hear(x, y, i * hop * rate);
    clear[i] = c;
    if (c > 0.74) midi[i] = m;
  }
  tidy(midi, hop);
  return { hop, midi, clear, level, gate, starts: starts(x, ear.fine, gate) };
}
// Drop blips and pull short octave slips back into line.
function tidy(midi, hop) {
  const reach = Math.max(2, Math.round(0.02 / hop)),
    was = Float32Array.from(midi);
  for (let i = 0; i < midi.length; i++) {
    if (Number.isNaN(was[i])) continue;
    const near = [];
    for (let j = Math.max(0, i - reach); j <= i + reach; j++)
      if (j < was.length && !Number.isNaN(was[j])) near.push(was[j]);
    if (near.length < reach) {
      midi[i] = NaN;
      continue;
    }
    const m = near.sort((a, b) => a - b)[near.length >> 1],
      off = Math.round((was[i] - m) / 12) * 12;
    if (off) midi[i] = Math.abs(was[i] - off - m) < 1 ? was[i] - off : NaN;
  }
}
// Pick attacks: a sudden rise in the bright part of the sound, in seconds.
function starts(x, rate, gate) {
  const step = Math.round(rate * 0.004),
    n = Math.floor(x.length / step),
    db = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 1e-12;
    for (let j = Math.max(1, i * step); j < (i + 1) * step; j++)
      sum += (x[j] - x[j - 1]) ** 2;
    db[i] = 10 * Math.log10(sum / step);
  }
  const out = [],
    rise = (i) => {
      let before = -200;
      for (let j = Math.max(0, i - 9); j < i - 1; j++)
        before = Math.max(before, db[j]);
      return db[i] - before;
    };
  for (let i = 2; i < n; i++) {
    const r = rise(i);
    if (r < 5 || db[i] < gate - 14 || r < rise(i + 1) || r < rise(i - 1))
      continue;
    const t = (i * step) / rate;
    if (!out.length || t - out.at(-1) > 0.045) out.push(t);
  }
  return out;
}

// Speed (Hz) and half-width (cents) of the wobble in a stretch of pitches,
// measured from one turning point to the next so that a drifting or bent note
// does not count as vibrato.
export function vibrato(midi, hop) {
  const raw = Array.from(midi).filter((v) => !Number.isNaN(v));
  if (raw.length * hop < 0.3) return null;
  const m = raw.map((v, i) => ((raw[i - 1] ?? v) + v + (raw[i + 1] ?? v)) / 3),
    sorted = [...m].sort((a, b) => a - b),
    range =
      sorted[Math.floor(m.length * 0.95)] - sorted[Math.floor(m.length * 0.05)],
    least = Math.max(0.06, range * 0.3),
    turns = [];
  let low = 0,
    high = 0,
    way = 0;
  for (let i = 1; i < m.length; i++) {
    if (m[i] > m[high]) high = i;
    if (m[i] < m[low]) low = i;
    if (way >= 0 && m[high] - m[i] > least) {
      turns.push([high, m[high]]);
      [way, low] = [-1, i];
    } else if (way <= 0 && m[i] - m[low] > least) {
      turns.push([low, m[low]]);
      [way, high] = [1, i];
    }
  }
  // The first point is where the note began, not where it turned.
  if (turns[0]?.[0] === 0) turns.shift();
  if (turns.length < 2) return { rate: 0, depth: 0 };
  const sizes = turns
      .slice(1)
      .map(([, v], i) => Math.abs(v - turns[i][1]) * 50)
      .sort((a, b) => a - b),
    time = (turns.at(-1)[0] - turns[0][0]) * hop;
  return {
    rate: (turns.length - 1) / 2 / time,
    depth: sizes[sizes.length >> 1],
  };
}

// Plays a line into a buffer: decaying strings, one voice at a time. Each voice
// is { at, long, midi(sec), soft }. Used for the demo take and by the tests.
export function pluck(voices, seconds, rate) {
  const out = new Float32Array(Math.ceil(seconds * rate));
  let seed = 7;
  for (let i = 0; i < out.length; i++) {
    seed = (seed * 16807) % 2147483647;
    out[i] = (seed / 2147483647 - 0.5) * 0.0012;
  }
  for (const { at, long, midi, soft } of voices) {
    const from = Math.max(0, Math.round(at * rate)),
      n = Math.min(out.length - from, Math.round((long + 0.02) * rate)),
      parts = [1, 0.62, 0.38, 0.3, 0.16, 0.1];
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate,
        gate =
          Math.min(1, t / 0.0025) *
          Math.min(1, Math.max(0, (long + 0.02 - t) / 0.02));
      phase += (2 * Math.PI * (globalThis.__stageConcertA || 440) * 2 ** ((midi(t) - 69) / 12)) / rate;
      let v = 0;
      for (let k = 0; k < parts.length; k++)
        v +=
          parts[k] * Math.exp(-t * (0.9 + k * 0.8)) * Math.sin((k + 1) * phase);
      if (!soft && t < 0.012) {
        seed = (seed * 16807) % 2147483647;
        v += (seed / 2147483647 - 0.5) * 1.1 * (1 - t / 0.012);
      }
      out[from + i] += v * gate * (soft ? 0.13 : 0.19);
    }
  }
  return out;
}
