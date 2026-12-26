// The electric: an early-sixties double-cutaway with a contoured body in metallic
// blue, a bolt-on maple neck and a rosewood board. The shapes were measured on
// 1:1 workshop drawings. Axes as in guitar.js, but in millimetres.
import * as THREE from "three";
import {
  FRET_H,
  boardZ,
  canvasTex,
  dice,
  grain,
  paintOnce,
  rosewood,
} from "./craft.js";
import {
  Kit,
  Peg,
  band,
  block,
  cap,
  corners,
  curve,
  inset,
  join,
  lathe,
  line,
  loft,
  plate,
  put,
  ring,
  tube,
} from "./shape.js";
import { drawDecal } from "./decal.js";

const TOP = -9.8, // the body's front, below the crown of the fretboard
  BACK = TOP - 44.45,
  HEEL = 179.4, // where the neck pocket ends
  FACE = -12, // front of the headstock
  UNDER = -25.5, // and its back
  TURN = Math.PI / 2;

/* ---- outlines: [x, y], bass side up ---- */
// From the neck joint round the bass horn and the tail to the treble cutaway
const BODY = [
  ...[250.8, 26.8, 244.5, 30, 240.6, 33.7, 236.2, 43.4, 236.6, 55.6],
  ...[239.9, 65.6, 247.3, 76.5, 256, 83.4, 274.5, 91, 299.5, 93.1],
  ...[305.9, 94.2, 310.2, 96.7, 314.9, 103.3, 315.8, 110.1, 314.2, 115.8],
  ...[308.7, 123.8, 290.7, 134.4, 263.2, 139.5, 242.5, 139.3, 218.8, 136.2],
  ...[203.2, 132.2, 180.2, 125, 158.1, 117.7, 137, 113.4, 117.8, 113.9],
  ...[93.2, 120.7, 72.2, 129.9, 32.5, 145.5, -10.8, 157.5, -52.6, 161.8],
  ...[-77.3, 157.6, -97.8, 148, -114.5, 133.7, -126, 118, -136.5, 93.5],
  ...[-140.4, 77.9, -144.4, 36.2, -144.4, -42.8, -143.3, -63.9, -138.4, -90.1],
  ...[-129.2, -112.8, -115.2, -132.3, -100.3, -145.5, -87, -152.8],
  ...[-72.9, -157.4, -50.2, -160.3, -27.3, -159.1, -5.1, -154.3, 38, -139.3],
  ...[80.4, -119.9, 101.5, -114, 120.9, -114.8, 142.3, -121.5, 158.7, -128.6],
  ...[180.7, -136.1, 199.3, -139.3, 218.5, -139, 234.2, -134.8, 244, -129.4],
  ...[250.1, -122.4, 251.1, -112.7, 246.2, -104.3, 236.7, -99.9, 226.5, -98],
  ...[209, -91.1, 195.3, -77.3, 190.2, -58.7, 194.4, -40.5, 199.2, -31.4],
  ...[202.9, -28.4, 206.3, -27.8],
];
const GUARD_BASS = [
  ...[210.9, 27.7, 217.6, 44.8, 216.4, 50.5, 209.6, 55, 194.4, 52.3],
  ...[170.7, 48.5, 152.3, 48.2, 135.3, 50.1, 116.2, 54.4, 71.5, 70.9],
  ...[55.5, 74.6, 40.5, 75.3, 22.2, 72.7, 9, 66, 2.2, 59.8, -2, 52.3],
  ...[-3.7, 44.9, -3.6, 37.6],
];
const GUARD_TREBLE = [
  ...[-3.5, -37.5, -4, -56.9, -6.6, -72.8, -14.1, -89.3, -44.6, -128.4],
  ...[-45.2, -137.6, -40.3, -145, -31.7, -148.1, -7.9, -144.1, 40.1, -125.9],
  ...[71.4, -111.5, 86.5, -106, 101.8, -102.5, 120, -103, 135.8, -106.6],
  ...[167.6, -119.2, 184.8, -124.4, 200.6, -127.2, 218.2, -126.4],
  ...[233.3, -121.8, 239.9, -116.4, 238.4, -112.5, 234.3, -111.5],
  ...[217.3, -108.2, 201.5, -101.6, 188.6, -90.5, 180.5, -75.1],
  ...[177.8, -59.5, 179.2, -50, 187.6, -27.9],
];
const HEAD_TREBLE = [
  ...[651.3, -21.1, 664.9, -23.4, 677.6, -28.6, 689.1, -37.4, 695.9, -46.8],
];
const HEAD_BASS = [
  ...[652.2, 21, 656.6, 21.5, 660.4, 23.1, 664.8, 26.5, 666.5, 28.8],
  ...[672.4, 33.9, 680, 34.9, 815.3, -6.3, 822.6, -9.9, 826.6, -13.4],
  ...[831, -20, 832.7, -25.1, 832.8, -35.6, 827, -47.3, 819.1, -53.4],
  ...[807.9, -56, 797.3, -53.7, 787.1, -45.3, 783.3, -37.3, 781.2, -34.6],
  ...[777.9, -33.3, 761.2, -36.1, 739.6, -41.6, 717.5, -46, 705.4, -47],
  ...[695.9, -46.8],
];
const JACK = [
  ...[-85.5, -121.8, -84.2, -109.2, -80.4, -98.7, -68, -78.6, -59.9, -68.8],
  ...[-50.5, -61, -44.4, -58.3, -39.2, -58.5, -33.3, -61.7, -30.8, -64.8],
  ...[-29.3, -72.5, -35.4, -87.6, -58, -114.4, -67, -121, -77.5, -125.5],
  ...[-83.2, -125.7],
];
const CUP = [
  ...[-78.4, -115.6, -78.9, -107.2, -77.1, -100.4, -65, -80.6, -60.4, -75.5],
  ...[-56.5, -76, -53.7, -78.1, -48.2, -82.4, -41.8, -88.3, -43.3, -92.9],
  ...[-54.7, -105.9, -60.1, -111.4, -65.9, -115.3, -73.1, -117.7],
  ...[-76.3, -117.4],
];
const pairs = (a) =>
  Array.from({ length: a.length / 2 }, (_, i) => [a[2 * i], a[2 * i + 1]]);
const ease = (t) => ((t = Math.min(1, Math.max(0, t))), t * t * (3 - 2 * t));

/* ---- the carved body ---- */
// Depth of a contour at a distance past its start: a soft bend, then a slope
const scoop = (u, soft, slope) =>
  u <= 0 ? 0 : u < soft ? (slope * u * u) / (2 * soft) : slope * (u - soft / 2);
const front = (x, y) =>
    // where the forearm rests
    TOP - scoop(-0.779 * (x + 144.45) + 0.627 * (y + 26.4), 56, 0.37),
  back = (x, y) =>
    // and where the ribs do
    BACK + scoop(196.85 - Math.hypot(x - 104, y - 261.6), 34, 0.6),
  middle = (x, y) => (front(x, y) + back(x, y)) / 2;

/* ---- materials ---- */
// Metal flakes under the lacquer, each leaning its own way
const flakes = () => {
  const n = 256,
    d = new Uint8Array(n * n * 4),
    r = dice(97);
  for (let i = 0; i < n * n; i++) {
    const a = r() * 6.283,
      k = r() ** 2 * 0.8;
    d[4 * i] = 128 + 127 * k * Math.cos(a);
    d[4 * i + 1] = 128 + 127 * k * Math.sin(a);
    d[4 * i + 2] = 128 + 127 * Math.sqrt(1 - k * k);
    d[4 * i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
};
// The knobs seen from above: numbers on the skirt, a word on the cap
const knobFace = (word) =>
  canvasTex(512, 512, (g, w) => {
    const px = w / 26;
    g.fillStyle = "#d6d0c3";
    g.fillRect(0, 0, w, w);
    g.translate(w / 2, w / 2);
    g.fillStyle = "#3d4643";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `600 ${2.5 * px}px Arial, sans-serif`;
    for (let i = 1; i <= 10; i++) {
      g.save();
      g.rotate(-1.05 + (i - 10) * 0.5236);
      g.translate(0, 10.9 * px);
      g.fillText(i, 0, 0);
      g.restore();
    }
    g.rotate(Math.PI);
    g.font = `700 ${3.5 * px}px "Arial Narrow", Arial, sans-serif`;
    g.fillText(word, 0, 0, 12.6 * px);
  });
const HEAD_X = 640,
  HEAD_Y = -72,
  HEAD_W = 210,
  HEAD_H = 124;
// Lacquered maple, the last of the rosewood in front of the nut, and the decal
const headFace = () => {
  const t = canvasTex(2100, 1240, (g, w, h) => {
    const px = w / HEAD_W,
      X = (x) => (x - HEAD_X) * px,
      Y = (y) => (HEAD_Y + HEAD_H - y) * px;
    grain(g, w, h, "#ab7d46", "#66390f", 330, true, 31);
    g.save();
    g.beginPath();
    g.moveTo(0, 0);
    for (let y = 30; y >= -30; y--)
      g.lineTo(X(657.2 + 1.9 * (y / 21) ** 2), Y(y));
    g.lineTo(0, h);
    g.clip();
    g.drawImage(rosewood().image, 0, 0, 700, 256, 0, Y(30), 400, 60 * px);
    g.restore();
    drawDecal(g, X, Y, px, () => (t.needsUpdate = true));
  });
  t.repeat.set(100 / HEAD_W, 100 / HEAD_H);
  t.offset.set(-HEAD_X / HEAD_W, -HEAD_Y / HEAD_H);
  return t;
};
// Fiesta Red under stage lights, and what gives the same red on the bench
const PAINT = [0x9e1b1e, 0xd12c26];
function looks() {
  const P = THREE.MeshPhysicalMaterial,
    S = THREE.MeshStandardMaterial,
    maple = paintOnce("neck maple", () => {
      const t = canvasTex(2048, 512, (g, w, h) =>
        grain(g, w, h, "#ab7743", "#663811", 280, true, 13),
      );
      // One picture for the whole neck, 690 by 140 mm
      t.repeat.set(100 / 690, 100 / 140);
      t.offset.set(-170 / 690, 0.55);
      return t;
    }),
    lacquer = { roughness: 0.4, clearcoat: 0.7, clearcoatRoughness: 0.18 },
    metal = (color, roughness) => new S({ color, metalness: 1, roughness });
  return {
    paint: new P({
      color: PAINT[0],
      metalness: 0.92,
      roughness: 0.46,
      normalMap: paintOnce("flakes", flakes),
      normalScale: new THREE.Vector2(0.1, 0.1),
      clearcoat: 1,
    }),
    white: new P({ color: 0xd0d4ca, roughness: 0.34, clearcoat: 0.35 }),
    ply: new S({ color: 0x15171a, roughness: 0.5 }),
    cover: new P({ color: 0xd3cdc0, roughness: 0.36, clearcoat: 0.3 }),
    chrome: metal(0xe4e6e8, 0.16),
    nickel: metal(0xcfcbc2, 0.26),
    pole: metal(0x8d8983, 0.46),
    dark: new S({ color: 0x0c0c0d, roughness: 0.7 }),
    clay: new S({ color: 0xb09876, roughness: 0.62 }),
    maple: new P({ map: maple, ...lacquer }),
    head: new P({ map: paintOnce("head", headFace), ...lacquer }),
    board: new S({
      map: rosewood(),
      roughness: 0.6,
      side: THREE.DoubleSide,
    }),
    volume: new P({
      map: paintOnce("volume", () => knobFace("VOLUME")),
      roughness: 0.4,
    }),
    tone: new P({
      map: paintOnce("tone", () => knobFace("TONE")),
      roughness: 0.4,
    }),
  };
}

export class Strat {
  // `mat.fret` and `mat.bone` come from the shared guitar.
  constructor(neck, mat) {
    this.neck = neck;
    this.m = { ...looks(), fret: mat.fret, bone: mat.bone };
    this.kit = new Kit();
    this.dice = dice(41);
    this.group = new THREE.Group();
    // More than six strings need more room at the joint, the bridge and the head.
    this.extra = Math.max(0, neck.n - 6);
    this.wide = Math.max(0, this.neck.width(HEEL / 1000) * 500 - 27.4);
    this.#body();
    this.#guard();
    this.#pickups();
    this.#controls();
    this.#bridge();
    this.#jack();
    this.#rear();
    this.#neck();
    this.#board();
    this.#head();
    this.#tuners();
    this.kit.build(this.group);
    this.#arm();
  }
  // Spread an outline where the neck and the bridge pass through it.
  #room(p) {
    return p.map(([x, y]) => [
      x,
      y + Math.sign(y) * this.wide * (1 - ease((Math.abs(y) - 40) / 45)),
    ]);
  }
  #screw(place, r = 3.1, m = this.m.nickel) {
    const turn = put(0, 0, 0, 0, 0, this.dice() * 3);
    this.kit.add(
      m,
      lathe(
        [
          [
            [r, -0.6],
            [r, 0],
          ],
          [
            [r, 0],
            [r * 0.86, 0.45],
            [r * 0.55, 0.9],
            [0, 1.1],
          ],
        ],
        18,
      ),
      place,
    );
    for (const [w, h] of [
      [1.06, 0.3],
      [0.3, 1.06],
    ])
      this.kit.add(
        this.m.dark,
        block(r * w, r * h, 0.3),
        place
          .clone()
          .multiply(turn)
          .multiply(put(0, 0, 0.98)),
      );
  }
  #body() {
    const { kit, m } = this,
      e = this.wide,
      run = this.#room(curve(pairs(BODY), 3)),
      [ax, ay] = run[0],
      [bx, by] = run.at(-1),
      edge = 27.9 + e,
      outline = join(
        run,
        line([bx, by], [HEEL, -edge], 5),
        line([HEEL, -edge], [HEEL, edge], 5),
        line([HEEL, edge], [ax, ay], 5),
      ),
      // Full round everywhere but at the neck joint, where the edges are crisp
      r = (x, y) =>
        x > HEEL - 0.5 && Math.abs(y) <= edge + 0.05
          ? 0
          : Math.min(12.7, 0.49 * (front(x, y) - back(x, y))) *
            ease(
              Math.min(Math.hypot(x - ax, y - ay), Math.hypot(x - bx, y - by)) /
                40,
            ),
      flake = { tile: 25, base: middle, grid: 7 };
    kit.add(
      m.paint,
      cap(outline, {
        ...{ z: front, r, ...flake },
        holes: [inset(curve(pairs(CUP), 1.4, true), -0.4)],
      }),
    );
    kit.add(m.paint, cap(outline, { z: back, r, down: true, ...flake }));
    // The shelf under the neck, seen from the cutaway and from behind
    const shelf = corners([
        [HEEL, -edge],
        [bx, by],
        [254, by + 0.6, 6],
        [255.6, 0],
        [254.6, ay - 0.4, 4],
        [ax, ay],
        [HEEL, edge],
      ]),
      free = (x, y) =>
        x > ax + 0.2 || (y < 0 && x > bx) ? 3 * ease((x - bx) / 16) : 0;
    kit.add(m.paint, cap(shelf, { z: -25.4, tile: 25 }));
    kit.add(
      m.paint,
      cap(shelf, { z: BACK, base: -25.4, r: free, down: true, tile: 25 }),
    );
    const flat = (p) =>
      p.map(([x, y]) => new THREE.Vector2(x / 1000, y / 1000));
    this.outline = flat(outline);
    // What a hand can touch: the shelf fills the pocket.
    this.solid = {
      outline: flat([...run, [254, by + 0.6], [255.6, 0], [254.6, ay - 0.4]]),
      front: (x, y) => front(x * 1000, y * 1000) / 1000,
      back: (x, y) => back(x * 1000, y * 1000) / 1000,
    };
    this.backZ = BACK / 1000;
    // Strap buttons at the horn and the tail
    const button = [
      [
        [7.2, 0],
        [7, 1.4],
        [4.6, 3.6],
        [4, 6.4],
        [5, 8.8],
        [7.4, 10],
      ],
      [
        [7.4, 10],
        [7.2, 11.2],
        [5.4, 11.9],
        [0, 12.2],
      ],
    ];
    for (const [x, y, a] of [
      [313.4, 104.2, -0.46],
      [-144, 0, Math.PI],
    ]) {
      const p = put(x, y, -32, 0, TURN, a);
      kit.add(m.nickel, lathe(button, 28), p);
      this.#screw(p.clone().multiply(put(0, 0, 12)), 2.6);
    }
    this.strapEnds = [
      [new THREE.Vector3(0.3195, 0.1012, -0.032), new THREE.Vector3(1, 0, 0)],
      [new THREE.Vector3(-0.1505, 0, -0.032), new THREE.Vector3(-1, 0, 0)],
    ];
  }
  // White, black, white, with the edge cut at an angle so every ply shows
  #guard() {
    const { kit, m, extra } = this,
      o = this.#room(
        join(
          curve(pairs(GUARD_BASS), 2.5),
          corners([
            [-3.6, 37.6],
            [11.2, 37.6, 3],
            [11.2, -37.5, 3],
            [-3.5, -37.5],
          ]),
          curve(pairs(GUARD_TREBLE), 2.5),
          [
            [HEEL - 0.4, -27.6],
            [HEEL - 0.4, 27.6],
          ],
        ),
      ),
      z = TOP + 0.05;
    this.deck = z + 2.3;
    kit
      .add(m.white, band(o, [0, z], [0.6, z + 0.75]))
      .add(m.ply, band(o, [0.6, z + 0.75], [1.3, z + 1.5]))
      .add(m.white, band(o, [1.3, z + 1.5], [1.9, z + 2.3]))
      .add(m.white, cap(inset(o, 1.9), { z: z + 2.3 }));
    for (const [x, y] of [
      [-33.5, -136],
      [3.9, -43.5 - extra * 4.6],
      [5.3, 49.9 + extra * 4.6],
      [22.3, -125.5],
      [56.8, 66.6],
      [72.1, -103.2],
      [107.5, 49.7 + extra * 3],
      [166.3, -110.5],
      [176.8, -34.8 - extra * 5],
      [208.5, 45.7],
      [226, -117],
    ])
      this.#screw(put(x, y, this.deck + 0.1), 3);
  }
  #pickups() {
    const { kit, m, neck } = this,
      n = neck.n,
      reach = ((n - 1) * 10.46) / 2,
      long = reach + 8.85,
      // A 24-fret board takes the place of the front pickup.
      shift = neck.frets > 22 ? -21 : 0,
      rise = [0.9, 1.3, 2.1, 2.3, 0.3, 0.8];
    for (const [x, y, turn, top] of [
      [157.3 + shift, 0, 0, -2.7],
      [97.3 + shift * 0.4, 0, 0, -2.2],
      [40.5, 0.7, -0.176, -1.4],
    ]) {
      const at = put(x, y, 0, 0, 0, turn);
      const shape = plate(-9, -long, 9, long, 8.99, 14);
      kit
        .add(
          m.cover,
          cap(shape, { z: top, r: 1.3, steps: 5, base: this.deck - 1 }),
          at,
        )
        // the gap round the cover
        .add(m.dark, cap(inset(shape, -0.5), { z: this.deck + 0.03 }), at);
      for (let s = 0; s < n; s++) {
        const h = top + rise[n === 6 ? s : s % 6];
        kit.add(
          m.pole,
          lathe(
            [
              [
                [2.38, top - 0.5],
                [2.38, h - 0.25],
              ],
              [
                [2.38, h - 0.25],
                [2.15, h],
              ],
              [
                [2.15, h],
                [0, h],
              ],
            ],
            20,
          ),
          at.clone().multiply(put(0, reach - s * 10.46, 0)),
        );
      }
      for (const side of [-1, 1])
        this.#screw(
          at.clone().multiply(put(0, side * (long + 3.4), this.deck + 0.1)),
          3,
        );
    }
  }
  #controls() {
    const { kit, m } = this,
      z = this.deck,
      body = [
        [
          [12.7, 1],
          [12.7, 2],
        ],
        [
          [12.7, 2],
          [12.45, 2.5],
          [12, 2.8],
        ],
        [
          [12, 2.8],
          [9.5, 4.8],
        ],
      ],
      crown = [
        [
          [8.6, 14.4],
          [8.35, 15],
          [7.9, 15.2],
        ],
        [
          [7.9, 15.2],
          [6.4, 14.9],
          [3, 14.55],
          [0, 14.5],
        ],
      ];
    // Numbers and words are painted on from above.
    const above = (g) => {
      const p = g.attributes.position,
        u = g.attributes.uv;
      for (let i = 0; i < p.count; i++)
        u.setXY(i, p.getX(i) / 26 + 0.5, p.getY(i) / 26 + 0.5);
      return g;
    };
    [
      [31.1, -54.4, m.volume, 0.35],
      [10.2, -93, m.tone, 0],
      [-18.5, -126.5, m.tone, 0.12],
    ].forEach(([x, y, face, turn]) => {
      y -= this.extra * 4;
      const at = put(x, y, z, 0, 0, turn);
      kit
        .add(m.dark, ringDisc(12.95, 40), at.clone().multiply(put(0, 0, 0.04)))
        .add(face, above(lathe([...body, ...crown], 48)), at)
        .add(
          m.cover,
          lathe(
            [
              [
                [9.4, 4.7],
                [8.7, 14.5],
              ],
            ],
            176,
            44,
            0.42,
          ),
          at,
        );
    });
    // Five-way switch
    const slot = put(53.6, -96.85, z + 0.03, 0, 0, Math.atan2(18.7, 19.8));
    kit
      .add(m.dark, cap(plate(-14.5, -0.9, 14.5, 0.9, 0.85, 5), { z: 0 }), slot)
      .add(m.nickel, block(4.6, 1.1, 6), slot.clone().multiply(put(7, 0, 2.6)))
      .add(
        m.cover,
        lathe(
          [
            [
              [2.7, 3.6],
              [3.4, 4.2],
              [3.8, 5.6],
              [3.8, 9.4],
              [3.4, 11.4],
              [2.2, 12.5],
              [0, 12.9],
            ],
          ],
          24,
        ),
        slot.clone().multiply(put(7, 0, 0)),
      );
    this.#screw(put(69, -82.6, z + 0.1), 3);
    this.#screw(put(38.8, -110.7, z + 0.1), 3);
  }
  #bridge() {
    const { kit, m, neck, wide: more } = this,
      hi = 36.9 + more,
      lo = -36.3 - more,
      z = TOP + 4.6, // it floats a little above the body
      tab = lo - 7.6;
    kit.add(
      m.chrome,
      cap(
        corners([
          [10.45, lo, 1.2],
          [10.45, hi, 1.2],
          [-29.4, hi, 1.2],
          [-29.4, tab, 2],
          [-7, tab, 2.4],
          [-6.6, lo, 0.6],
        ]),
        { z, r: 0.5, steps: 3, base: z - 2.4 },
      ),
    );
    // The bent-up flange that carries the length screws
    kit.add(
      m.chrome,
      block(2.4, hi - lo - 0.6, 8.6),
      put(-28.2, (hi + lo) / 2, z + 4.1),
    );
    this.armAt = [-18, lo - 1.6, z];
    this.ends = [];
    const nose = [[0, -4.6]];
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * TURN;
      nose.push([-2 + 2 * Math.cos(a), -2 + 2 * Math.sin(a)]);
    }
    const heel = [];
    for (let i = 0; i <= 6; i++) {
      const a = TURN + (i / 6) * TURN;
      heel.push([-18.4 + 2.4 * Math.cos(a), -2.4 + 2.4 * Math.sin(a)]);
    }
    // A side view pushed out to a width
    const prism = (side, w) => {
      const g = new THREE.ExtrudeGeometry(
        new THREE.Shape(side.map((p) => new THREE.Vector2(...p))),
        { depth: w, bevelEnabled: false },
      );
      return g.applyMatrix4(put(0, w / 2, 0, TURN));
    };
    for (let s = 0; s < neck.n; s++) {
      const y = neck.stringY(s, 0) * 1000,
        r = neck.gauge[s][1] / 2,
        top = neck.stringZ(s, 0) * 1000 - r,
        axis = z + 4.4,
        tilt = Math.atan((top - axis - 1.4) / 20),
        at = put(1, y, top + 0.15, 0, -tilt),
        w = 10.1,
        on = (...p) => at.clone().multiply(put(...p));
      const long = [...nose, ...heel, [-20.8, -9], [-19.4, -9], [-19.4, -3]],
        rail = [...long, [-18, -1.5], [-1.6, -1.5], [-1.5, -4.6]],
        gap = 2.7,
        strip = (w - gap) / 2;
      for (const side of [-1, 1])
        kit.add(
          m.nickel,
          prism(rail, strip),
          on(0, (side * (w - strip)) / 2, 0),
        );
      // Between the rails: the front lip, the slot for the string, the rear
      kit
        .add(
          m.nickel,
          prism(
            [...nose, [-5.6, 0], [-5.6, -1.5], [-1.5, -1.5], [-1.5, -4.6]],
            gap,
          ),
          on(),
        )
        .add(
          m.nickel,
          prism(
            [
              [-13.2, 0],
              ...heel,
              [-20.8, -9],
              [-19.4, -9],
              [-19.4, -1.5],
              [-13.2, -1.5],
            ],
            gap,
          ),
          on(),
        )
        .add(m.dark, block(8.4, gap, 0.6), on(-9.4, 0, -2.6));
      for (const side of [-1, 1]) {
        const p = on(-3.9, side * 3.3, 0);
        kit
          .add(
            m.pole,
            lathe(
              [
                [
                  [1.35, -9],
                  [1.35, 0.5],
                  [1.1, 0.8],
                ],
                [
                  [1.1, 0.8],
                  [0, 0.8],
                ],
              ],
              14,
            ),
            p,
          )
          .add(m.dark, ringDisc(0.62, 6), p.clone().multiply(put(0, 0, 0.84)));
      }
      // Length screw and its spring
      const coil = [];
      for (let i = 0; i <= 78; i++) {
        const a = (i / 12) * 2 * Math.PI;
        coil.push([
          -20.4 - (6.4 * i) / 78,
          y + 2.05 * Math.cos(a),
          axis + 2.05 * Math.sin(a),
        ]);
      }
      kit
        .add(
          m.pole,
          lathe(
            [
              [
                [1.15, 0],
                [1.15, 10],
              ],
            ],
            10,
          ),
          put(-29.5, y, axis, 0, TURN),
        )
        .add(m.pole, tube(coil, 0.36, 5, 0.9));
      this.#screw(put(-29.5, y, axis, 0, -TURN), 2.6);
      this.#screw(put(6.6, neck.stringY(s, 0.0066) * 1000, z + 0.1), 3.1);
      // The string goes over the lip and down through its slot.
      const dip = (x, d) => {
        const q = new THREE.Vector3(x, 0, d + r).applyMatrix4(at);
        return q.multiplyScalar(0.001);
      };
      this.ends.push([
        dip(-10.6, -6),
        dip(-8, -2.6),
        dip(-5.4, -0.35),
        dip(-2.4, 0),
      ]);
    }
  }
  // The arm turns on its own: aimed at the neck on the bench, hanging in play.
  #arm() {
    const kit = new Kit(),
      { m } = this;
    kit
      .add(
        m.chrome,
        tube(
          [
            [0, 0, -6],
            [0, 0, 5],
            [0.6, 0, 11],
            [4.5, 0, 17],
            [13, 0, 20.4],
            [50, 0, 24.4],
            [96, 0, 27],
            [112, 0, 27],
          ],
          2.45,
          14,
          2,
        ),
      )
      .add(
        m.cover,
        lathe(
          [
            [
              [2.5, 0],
              [3.6, 0.4],
              [4.3, 3],
              [4.75, 9],
              [4.6, 20],
              [4, 32],
              [3.4, 37],
              [2, 39.6],
              [0, 40.2],
            ],
          ],
          24,
        ),
        put(107, 0, 27, 0, TURN - 0.03),
      );
    this.arm = kit.build(new THREE.Group());
    this.arm.position.set(...this.armAt.map((v) => v / 1000));
    this.group.add(this.arm);
  }
  // Get ready for the bench (seen flat, from the front) or the stage.
  dress(flat, shine) {
    const { paint, chrome, nickel, pole } = this.m;
    this.arm.rotation.z = flat ? -0.24 : -1.95;
    paint.color.set(PAINT[+!!flat]);
    paint.clearcoatRoughness = flat ? 0.16 : 0.05;
    // Metal shows only what it reflects, so it gets more of the room.
    for (const m of [chrome, nickel, pole]) shine(m, flat ? 0.75 : 0.85);
  }
  #jack() {
    const { kit, m } = this,
      cup = curve(pairs(CUP), 1.4, true),
      z = TOP + 1.3,
      // Along the cup, from the shallow end to the wall with the socket
      along = (x, y) => (0.596 * (x + 77) + 0.803 * (y + 117)) / 43.6,
      depth = (x, y) => {
        const q = along(x, y);
        return (
          17 *
          (q < 0.74
            ? Math.sin((Math.max(0, q) / 0.74) * TURN) ** 1.2
            : Math.cos(((q - 0.74) / 0.36) * TURN))
        );
      };
    kit.add(
      m.chrome,
      cap(curve(pairs(JACK), 1.4, true), {
        ...{ z, r: 0.8, steps: 4, base: TOP - 0.2 },
        holes: [cup],
      }),
    );
    // The dish: rings that close in on its long axis
    const rings = [],
      n = 9;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      rings.push(
        [...cup, cup[0]].map(([x, y]) => {
          const q = Math.min(0.86, Math.max(0.14, along(x, y))),
            [sx, sy] = [-77 + 0.596 * 43.6 * q, -117 + 0.803 * 43.6 * q],
            [px, py] = [x + (sx - x) * t, y + (sy - y) * t];
          return [px, py, z - depth(px, py) * Math.sin(t * TURN) ** 0.55];
        }),
      );
    }
    kit.add(m.chrome, loft(rings, 100, true));
    // The socket in the steep wall
    const place = put(
      -54.2,
      -86.4,
      z - 9.4,
      0,
      0,
      Math.atan2(-0.803, -0.596),
    ).multiply(put(0, 0, 0, 0, 0.92));
    kit
      .add(
        m.nickel,
        lathe(
          [
            [
              [6.6, -4],
              [6.6, 1.4],
            ],
            [
              [6.6, 1.4],
              [3.4, 1.6],
            ],
          ],
          6,
        ),
        place,
      )
      .add(m.dark, ringDisc(3.4, 20), place.clone().multiply(put(0, 0, 1.55)));
    this.#screw(put(-80.3, -121.3, z + 0.1), 2.8);
    this.#screw(put(-37.2, -64.4, z + 0.1), 2.8);
  }
  // Neck plate and spring cover on the back
  #rear() {
    const { kit, m } = this,
      over = (x, y, z) => put(x, y, z, Math.PI);
    kit.add(
      m.chrome,
      cap(plate(185.5, -25.4, 249.5, 25.4, 5), {
        ...{ z: BACK - 1.6, r: 0.8, steps: 4, down: true, base: BACK },
      }),
    );
    for (const x of [192.5, 242.5])
      for (const y of [-18.6, 18.6]) this.#screw(over(x, y, BACK - 1.7), 4);
    kit.add(
      m.white,
      cap(plate(-24, -30, 118, 30, 5), {
        ...{ z: BACK - 1.9, r: 0.7, steps: 3, down: true, base: BACK },
      }),
    );
    for (const x of [-18.5, 47, 112.5])
      for (const y of [-25, 25]) this.#screw(over(x, y, BACK - 2), 2.8);
    for (let s = 0; s < this.neck.n; s++)
      kit.add(
        m.dark,
        cap(plate(-14, -2.6, -2, 2.6, 2.55, 6), {
          z: BACK - 1.93,
          down: true,
        }),
        put(0, this.neck.stringY(s, 0) * 1000, 0),
      );
  }
  /* ---- the neck ---- */
  // Half-width of the neck, and past the nut the two edges of the headstock
  #edges(x) {
    const nut = this.neck.scale * 1000;
    if (x <= nut + 3.2) {
      const w = this.neck.width(x / 1000) * 500;
      return [w, -w];
    }
    const at = (run) => {
      let i = run.findIndex((p) => p[0] >= x);
      if (i < 1) i = i < 0 ? run.length - 1 : 1;
      const [a, b] = [run[i - 1], run[i]];
      return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1);
    };
    return [at(this.headBass), at(this.headTreble)];
  }
  // The scoop from the board down to the headstock: a cut with a round tool
  #ramp(x) {
    const x0 = this.neck.scale * 1000 + 3.2,
      R = 30,
      end = x0 + 23.7;
    return x >= end ? FACE : FACE + R - Math.sqrt(R * R - (end - x) ** 2);
  }
  // Where the back of the neck meets its side
  #seam(x) {
    return x <= this.neck.scale * 1000 + 3.2
      ? -4.8
      : Math.min(-4.8, this.#ramp(x) - 2.4);
  }
  #neck() {
    const { neck, kit, m, extra } = this,
      nut = neck.scale * 1000,
      half = neck.nutW * 500,
      grow = (p) =>
        // stretched along the tuner row for a seventh string
        p.map(([x, y]) => {
          const k = extra * ease((x - 690) / 24);
          return [x + 23.345 * k, y - 7.14 * k];
        });
    const meet = (p, sign) => [
      [nut + 3.2, sign * half],
      ...pairs(p)
        .slice(1)
        .map(([x, y]) => [
          x,
          y + sign * (half - 21.25) * (1 - ease((x - 655) / 30)),
        ]),
    ];
    this.headTreble = grow(curve(meet(HEAD_TREBLE, -1), 1.6));
    this.headBass = grow(curve(meet(HEAD_BASS, 1), 1.6));
    const xs = [HEEL - 0.2, 205, 230, 248];
    for (let x = 252; x < 290; x += 3) xs.push(x);
    for (let x = 300; x < nut - 25; x += 18) xs.push(x);
    for (let x = nut - 22; x < 690; x += 2.6) xs.push(x);
    xs.push(690.4);
    const M = 44;
    kit.add(
      m.maple,
      loft(
        xs.map((x) => {
          const [hi, lo] = this.#edges(x),
            mid = (hi + lo) / 2,
            w = (hi - lo) / 2,
            z = this.#seam(x),
            heel = 1 - ease((x - 250) / 36),
            head = ease((x - nut + 14) / 54),
            box = Math.max(heel, head),
            deep = -neck.depth(x / 1000) * 1000,
            floor = heel > 0 ? -25.4 : UNDER,
            out = [];
          for (let j = 0; j <= M; j++) {
            const a = (Math.PI * j) / M,
              c = Math.cos(a),
              s = Math.max(0, Math.sin(a)),
              // the round back
              cy = Math.sign(c) * Math.abs(c) ** 0.82,
              cz = z + (deep - z) * s ** 0.86,
              // the square heel and headstock
              k = (Math.abs(c) ** 14 + s ** 14) ** (-1 / 14),
              by = c * k,
              bz = z + (floor - z) * Math.min(1, s * k);
            out.push([
              x,
              mid + w * (cy + (by - cy) * box),
              cz + (bz - cz) * box,
            ]);
          }
          return out;
        }),
        100,
        true,
      ),
    );
    const w = neck.width(HEEL / 1000) * 500;
    kit.add(
      m.maple,
      new THREE.PlaneGeometry(2 * w, 20.6),
      put(HEEL - 0.2, 0, -15.1, TURN, 0, -TURN),
    );
  }
  #board() {
    const { neck, kit, m } = this,
      nut = neck.scale * 1000,
      from = neck.fretX(neck.frets) * 1000 - 5.6,
      wAt = (x) => neck.width(x / 1000) * 500,
      camber = (y) => boardZ(y / 1000) * 1000,
      // The end of the board is a wide arc with rounded corners.
      end = (y) => {
        const c = Math.abs(y) - (wAt(from) - 6.35);
        return (
          from +
          (y * y) / 254 +
          (c > 0 ? 6.35 - Math.sqrt(Math.max(0, 6.35 ** 2 - c * c)) : 0)
        );
      };
    // Across the board: the edges are rolled over half a millimetre.
    const cols = [];
    for (const [d, a] of [
      [0, 1],
      [0.08, 0.7],
      [0.3, 0.35],
      [0.6, 0],
    ])
      cols.push([-1, d, a]);
    for (const t of [-0.95, -0.9, -0.84, -0.76, -0.6, -0.4, -0.2, 0])
      cols.push([t, 0, 0]);
    const all = [
        ...cols,
        ...cols
          .slice(0, -1)
          .reverse()
          .map(([t, d, a]) => [-t, d, -a]),
      ],
      pos = [],
      nor = [],
      uv = [],
      idx = [],
      rows = 30;
    const add = (list) => {
      const at = pos.length / 3;
      for (const [p, n, u] of list) {
        pos.push(...p);
        nor.push(...n);
        uv.push(...u);
      }
      return at;
    };
    const point = (i, [t, d, a], low) => {
      const u = i / rows,
        guess = from + (nut + 3.2 - from) * u,
        edge = Math.abs(t) === 1,
        w = wAt(guess),
        y = t * (w - (edge ? d : 0)),
        x = guess + (1 - u) ** 6 * (end(y) - from),
        drop = edge ? 0.6 - Math.sqrt(0.36 - (0.6 - Math.min(0.6, d)) ** 2) : 0,
        lean = Math.atan(-y / 254) * -1 - a * 1.35 * Math.sign(1);
      return {
        p: [x, y, low ? -4.8 : camber(y) - drop],
        n: [0, Math.sin(lean), Math.cos(lean)],
        u: [u, 0.5 + (0.48 * y) / w],
      };
    };
    const K = all.length,
      base = add(
        Array.from({ length: (rows + 1) * K }, (_, q) => {
          const { p, n, u } = point(Math.floor(q / K), all[q % K]);
          return [p, n, u];
        }),
      );
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < K - 1; j++) {
        const a = base + i * K + j,
          b = a + K;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    // Sides, the end over the body, and the underside of the overhang
    const wall = (list, n) => {
      const at = add(
        list.flatMap(({ p, u }, i) => {
          const m = typeof n === "function" ? n(i) : n;
          return [
            [p, m, u],
            [[p[0], p[1], -4.8], m, [u[0], u[1] + 0.03]],
          ];
        }),
      );
      for (let i = 0; i < list.length - 1; i++) {
        const a = at + 2 * i;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    };
    for (const j of [0, K - 1])
      wall(
        Array.from({ length: rows + 1 }, (_, i) => point(i, all[j])),
        [0, j ? 1 : -1, 0],
      );
    const tip = all.map((c) => point(0, c));
    wall(tip, (i) => {
      const [a, b] = [tip[Math.max(0, i - 1)].p, tip[Math.min(K - 1, i + 1)].p],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l, 0];
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    kit.add(m.board, g);
    this.#frets(wAt, camber);
    // Clay dots, a pair at the octave
    const dot = (x, y) => {
      const c = new THREE.CircleGeometry(3.18, 30),
        p = c.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, camber(p.getY(i) + y) + 0.05);
      kit.add(m.clay, c, put(x, y));
    };
    for (const f of [3, 5, 7, 9, 12, 15, 17, 19, 21, 24]) {
      if (f > neck.frets) continue;
      const x = (neck.fretX(f) + neck.fretX(f - 1)) * 500,
        two = f % 12 === 0;
      for (const y of two ? [-10.7, 10.7] : [0]) dot(x, y);
      for (const d of two ? [-3.4, 3.4] : [0])
        kit.add(
          m.clay,
          new THREE.CircleGeometry(1.05, 16),
          put(x + d, wAt(x) + 0.04, -2.9, -TURN),
        );
    }
    // The nut, crowned like the board, with the strings sunk into it
    const w = neck.nutW * 500;
    kit.add(
      m.bone,
      cap(plate(nut, -w, nut + 3.2, w, 0.25, 2), {
        ...{ z: (x, y) => camber(y) + 1.75 - 0.12 * (x - nut), r: 0.5 },
        ...{ steps: 4, base: -4.8 },
      }),
    );
  }
  // All the wires in one piece: a low crown with ends filed to the board's edge
  #frets(wAt, camber) {
    const { neck, kit, m } = this,
      h = FRET_H * 1000,
      side = [
        [-1.25, 0],
        [-1.12, 0.5],
        [-0.8, 0.93],
        [-0.4, 1.14],
        [0, 1.2],
        [0.4, 1.14],
        [0.8, 0.93],
        [1.12, 0.5],
        [1.25, 0],
      ].map(([x, z]) => [x, (z * h) / 1.2]),
      N = 12;
    for (let f = 1; f <= neck.frets; f++) {
      const x = neck.fretX(f) * 1000,
        w = wAt(x) - 0.15,
        cuts = [];
      for (let i = 0; i <= N; i++) {
        const t = (2 * i) / N - 1;
        cuts.push(
          side.map(([dx, z]) => {
            const y = t * (w - z * 0.72);
            return [x + dx, y, camber(y) + z];
          }),
        );
      }
      kit.add(m.fret, loft(cuts));
      for (const c of [cuts[0], cuts[N]]) {
        const s = Math.sign(c[0][1]),
          g = new THREE.BufferGeometry(),
          p = [],
          mid = [x, c[0][1], c[0][2] - 0.2];
        for (let i = 0; i < c.length - 1; i++)
          p.push(
            ...mid,
            ...(s < 0 ? [...c[i + 1], ...c[i]] : [...c[i], ...c[i + 1]]),
          );
        g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
        g.computeVertexNormals();
        kit.add(m.fret, g);
      }
    }
  }
  #head() {
    const { kit, m } = this,
      all = join(this.headTreble, [...this.headBass].reverse()),
      x0 = this.neck.scale * 1000 + 3.2,
      camber = (y) => boardZ(y / 1000) * 1000,
      r = (x) => 0.3 + 1.5 * ease((x - x0) / 24),
      seam = (x) => this.#seam(x);
    kit.add(
      m.head,
      cap(all, {
        z: (x, y) => Math.min(camber(y) - 0.12, this.#ramp(x)),
        ...{ r, base: seam, open: true, steps: 5, grid: 3.5 },
      }),
    );
    // The back starts where the neck's own back has flattened out.
    const cut = 690,
      rear = all.filter((p) => p[0] >= cut),
      [a, b] = [this.#edges(cut)[1], this.#edges(cut)[0]];
    kit.add(
      m.maple,
      cap([[cut, a], ...rear, [cut, b]], {
        ...{ z: UNDER, r: 2.2, base: seam, open: true, steps: 5, down: true },
      }),
    );
    // How far it reaches: the tip, and the lowest point on the treble side
    this.headEnd = [
      Math.max(...all.map((p) => p[0])) / 1000,
      Math.min(...all.map((p) => p[1])) / 1000,
    ];
  }
  #tuners() {
    const { kit, m, neck } = this,
      n = Math.max(6, neck.n),
      along = [0.9563, -0.2924],
      over = [0.2924, 0.9563],
      spin = Math.atan2(-0.2924, 0.9563);
    this.posts = [];
    this.runs = [];
    this.pegs = [];
    for (let i = 0; i < n; i++) {
      const x = 689.51 + 23.345 * i,
        y = 20.32 - 7.14 * i + (neck.nutW * 500 - 21.25) * 0.8,
        turn = this.dice();
      kit
        .add(
          m.nickel,
          lathe(
            [
              [
                [5.5, 0],
                [5.3, 1],
                [4.6, 1.5],
              ],
              [
                [4.6, 1.5],
                [3.2, 1.6],
              ],
              [
                [3.17, 1.4],
                [3.17, 3.4],
                [2.75, 4.2],
                [2.75, 7.6],
                [3.17, 8.4],
                [3.17, 10.4],
              ],
              [
                [3.17, 10.4],
                [2.8, 10.9],
              ],
              [
                [2.8, 10.9],
                [0, 10.9],
              ],
            ],
            26,
          ),
          put(x, y, FACE),
        )
        .add(
          m.dark,
          block(1.5, 5.7, 0.4),
          put(x, y, FACE + 10.76, 0, 0, turn * 3),
        )
        // housing, shaft and button behind
        .add(
          m.nickel,
          cap(plate(-9.3, -8.6, 9.3, 9.6, 3.4), {
            ...{ z: UNDER - 9.4, r: 2.6, steps: 5, base: UNDER, down: true },
          }),
          put(x + 1.4 * along[0], y + 1.4 * along[1], 0, 0, 0, spin),
        );
      const shaft = put(
        x + 5.9 * along[0],
        y + 5.9 * along[1],
        UNDER - 4.6,
        0,
        TURN,
        Math.atan2(over[1], over[0]),
      );
      kit.add(
        m.nickel,
        lathe(
          [
            [
              [3.1, 8],
              [3.1, 10.4],
              [2, 11.4],
              [2, 15.6],
              [2.6, 17.4],
              [3.2, 18.6],
            ],
          ],
          18,
        ),
        shaft,
      );
      const oval = new THREE.SphereGeometry(1, 28, 18);
      oval.scale(8.6, 3.1, 6.6);
      this.pegs[i] = new Peg(
        new THREE.Mesh(oval, m.nickel),
        shaft.clone().multiply(put(0, 0, 24.3)),
        ...[(turn - 0.5) * 1.3, 1],
      );
      this.group.add(this.pegs[i].mesh);
      if (i >= neck.n) continue;
      // Along the treble side of the post, round it, and down
      const g = neck.gauge[i][1],
        R = 2.78 + g / 2,
        held = i >= n - 2 && n > 4, // the two under the string tree
        z = FACE + (held ? 5.4 : 6.8),
        list = [];
      if (held) list.push([716.7 + 23.345 * this.extra, 0, FACE + 4.1 - g / 2]);
      const wraps = i < 2 ? 1.9 : 2.7;
      for (let k = 0; k <= wraps * 18; k++) {
        const a = -TURN - 0.02 + (k / 18) * 2 * Math.PI;
        list.push([
          x + R * Math.cos(a),
          y + R * Math.sin(a),
          z - (g * 1.04 * k) / 18,
        ]);
      }
      const start = [
        neck.scale * 1000 + 3.2,
        neck.stringY(i, neck.scale) * 1000,
      ];
      if (held) {
        // on the straight line from the nut to the post
        const [px, py] = list[1],
          t = (list[0][0] - start[0]) / (px - start[0]);
        list[0][1] = start[1] + (py - start[1]) * t;
      }
      this.posts[i] = new THREE.Vector3(x / 1000, y / 1000, z / 1000);
      this.runs[i] = list.map((p) =>
        new THREE.Vector3(...p).multiplyScalar(0.001),
      );
    }
    // A bent clip holds the two thinnest strings down.
    const [t1, t2] = [this.runs[neck.n - 2]?.[0], this.runs[neck.n - 1]?.[0]];
    if (n > 4 && t1 && t2) {
      const x = t1.x * 1000,
        y = (t1.y + t2.y) * 500,
        half = (t1.y - t2.y) * 500,
        wing = [];
      for (let j = 0; j <= 16; j++) {
        const u = j / 8 - 1,
          v = Math.abs(u) * (half + 1.7);
        wing.push([
          v * Math.sign(u),
          3.7 +
            0.5 * Math.exp(-(((v - half) / 1.3) ** 2)) -
            Math.max(0, v - half - 0.6),
        ]);
      }
      const strip = [];
      for (const dz of [0.9, 0])
        strip.push(
          loft(
            [-2.6, 2.6].map((dx) => wing.map(([v, h]) => [dx, v, h + dz])),
            100,
            !dz,
          ),
        );
      for (const g of strip) kit.add(m.nickel, g, put(x, y, FACE));
      for (const dx of [-2.6, 2.6])
        kit.add(
          m.nickel,
          loft(
            [0.9, 0].map((dz) => wing.map(([v, h]) => [dx, v, h + dz])),
            100,
            dx > 0,
          ),
          put(x, y, FACE),
        );
      kit.add(
        m.nickel,
        lathe(
          [
            [
              [2, 0],
              [2, 3.8],
            ],
          ],
          14,
        ),
        put(x, y, FACE),
      );
      this.#screw(put(x, y, FACE + 4.6), 2.3);
    }
  }
}
function ringDisc(r, n) {
  const g = new THREE.CircleGeometry(r, n);
  return g;
}
