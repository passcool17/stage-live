// Reference pitch. A4 is 440 Hz in the samples and in the pitch maths;
// the app can move it, and 432 Hz is the default in the player.
// Stored on globalThis so a copied pluck() still sees the same reference.
const slot = globalThis;
if (slot.__stageConcertA == null) slot.__stageConcertA = 440;

export function setConcertA(hz) {
  const n = +hz;
  slot.__stageConcertA = n >= 430 && n <= 450 ? n : 432;
  return slot.__stageConcertA;
}

export function concertPitch() {
  return slot.__stageConcertA || 440;
}

// Multiply a 440 Hz frequency, or a sample playback rate, by this.
export function concertRatio() {
  return concertPitch() / 440;
}
