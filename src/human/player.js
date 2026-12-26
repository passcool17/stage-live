// Loads the human, dresses it, and drives the skeleton: torso, two-bone arms, wrists, fingers.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Hand } from "./hand.js";
import { fleshOut } from "./flesh.js";
const V = THREE.Vector3,
  Q = THREE.Quaternion;

export class Player {
  // files: name -> Uint8Array (human.glb and its textures)
  async load(files) {
    const glb = files["human.glb"],
      gltf = await new GLTFLoader().parseAsync(
        glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength),
        "",
      );
    const tex = async (n, srgb = true) => {
      const url = URL.createObjectURL(
        new Blob([files[n]], {
          type: n.endsWith("png") ? "image/png" : "image/jpeg",
        }),
      );
      const t = await new THREE.TextureLoader().loadAsync(url);
      URL.revokeObjectURL(url);
      t.flipY = false;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      return t;
    };
    const [skin, suit, suitN, shoes, hair, brow, lash, eyes] =
      await Promise.all([
        tex("skin.jpg"),
        tex("suit.jpg"),
        tex("suit_n.jpg", false),
        tex("shoes.jpg"),
        tex("hair.png"),
        tex("brow.png"),
        tex("lash.png"),
        tex("eyes.jpg"),
      ]);
    const S = THREE.MeshStandardMaterial,
      P = THREE.MeshPhysicalMaterial;
    this.skin = new P({
      map: skin,
      color: 0xf3dccd,
      bumpMap: skin,
      bumpScale: 1.4,
      roughness: 0.52,
      sheen: 0.35,
      sheenRoughness: 0.5,
      sheenColor: new THREE.Color(0xff8a66),
      specularIntensity: 0.55,
    });
    const mats = {
      body: this.skin,
      suit: new S({
        map: suit,
        normalMap: suitN,
        roughness: 0.88,
        side: THREE.DoubleSide,
      }),
      shoes: new S({ map: shoes, roughness: 0.5 }),
      hair: new S({
        map: hair,
        alphaTest: 0.35,
        roughness: 0.6,
        side: THREE.DoubleSide,
        color: 0xf0dcc8,
      }),
      brow: new S({
        map: brow,
        transparent: true,
        roughness: 0.8,
        color: 0xc4a07a,
        depthWrite: false,
      }),
      lash: new S({
        map: lash,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      eyes: new P({ map: eyes, roughness: 0.15, clearcoat: 1 }),
    };
    this.root = gltf.scene;
    this.bones = {};
    this.meshes = {};
    this.root.traverse((o) => {
      if (o.isBone) this.bones[o.name] = o;
      if (o.isSkinnedMesh) {
        const k = Object.keys(mats).find((k) => o.name.startsWith(k));
        this.meshes[k] = o;
        o.material = mats[k];
        o.frustumCulled = false;
        o.castShadow = !["brow", "lash", "eyes"].includes(k);
        o.receiveShadow = true;
      }
    });
    this.root.updateMatrixWorld(true);
    this.order = [];
    const walk = (b) => {
      this.order.push(b);
      b.children.forEach((c) => c.isBone && walk(c));
    };
    walk(this.bones.root);
    this.restP = {};
    this.restQ = {};
    this.D = {};
    this.P = {};
    this.ov = {};
    this.localRestP = {};
    for (const b of this.order) {
      this.restP[b.name] = b.getWorldPosition(new V());
      this.restQ[b.name] = b.getWorldQuaternion(new Q());
      this.D[b.name] = new Q();
      this.P[b.name] = new V();
      this.localRestP[b.name] = b.position.clone();
    }
    this.rootParentQ = this.bones.root.parent.getWorldQuaternion(new Q());
    this.hands = { L: this.#hand("L"), R: this.#hand("R") };
    this.arm = { L: this.#armRest("L"), R: this.#armRest("R") };
    return this;
  }
  #hand(side) {
    // measure pads and tips from the skin itself
    const m = this.meshes.body,
      g = m.geometry,
      pos = g.attributes.position,
      si = g.attributes.skinIndex,
      sw = g.attributes.skinWeight,
      names = m.skeleton.bones.map((b) => b.name),
      pads = [],
      tips = [],
      v = new V();
    const wrist = this.restP["wrist" + side],
      m2 = this.restP["finger2-1" + side],
      m3 = this.restP["finger3-1" + side],
      m5 = this.restP["finger5-1" + side];
    const F = m3.clone().sub(wrist).normalize(),
      N = new V().crossVectors(m2.clone().sub(m5), F).normalize(),
      cu = this.restP["finger3-3" + side]
        .clone()
        .sub(this.restP["finger3-2" + side])
        .normalize();
    if (cu.dot(N) < 0) N.negate();
    const thumbN = m2
      .clone()
      .add(m5)
      .multiplyScalar(0.5)
      .sub(this.restP["finger1-3" + side]);
    for (let f = 1; f <= 5; f++) {
      const bn = names.indexOf(`finger${f}-3${side}`),
        h = this.restP[`finger${f}-3${side}`],
        prev = this.restP[`finger${f}-2${side}`],
        pts = [];
      for (let i = 0; i < pos.count; i++)
        for (let k = 0; k < 4; k++)
          if (si.getComponent(i, k) === bn && sw.getComponent(i, k) > 0.55) {
            v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
            pts.push(v.clone());
          }
      const c = pts
          .reduce((a, p) => a.add(p), new V())
          .divideScalar(pts.length),
        d = c
          .clone()
          .sub(h)
          .normalize()
          .lerp(h.clone().sub(prev).normalize(), 0.25)
          .normalize();
      const L = Math.max(...pts.map((p) => p.clone().sub(h).dot(d))),
        n0 = (f === 1 ? thumbN : N).clone();
      const n = n0.addScaledVector(d, -n0.dot(d)).normalize(),
        s = new V().crossVectors(d, n);
      const near = pts.filter((p) => {
        const q = p.clone().sub(h),
          t = q.dot(d) / L;
        return (
          t > 0.55 &&
          t < 0.9 &&
          Math.abs(q.clone().sub(c.clone().sub(h)).dot(s)) < 0.004
        );
      });
      const depth = Math.max(...near.map((p) => p.clone().sub(c).dot(n)));
      tips.push(h.clone().addScaledVector(d, L));
      pads.push(
        h
          .clone()
          .addScaledVector(d, L * (f === 1 ? 0.62 : 0.74))
          .addScaledVector(n, depth * 0.93 + c.clone().sub(h).dot(n)),
      );
    }
    const t = tips.slice(1);
    t.thumb = tips[0];
    const hand = new Hand(side, this.restP, pads, t),
      index = new Map(names.map((n, i) => [n, i]));
    fleshOut(hand, this.restP, {
      count: pos.count,
      at: (i) =>
        new V().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld),
      weight: (i, bone) => {
        const b = index.get(bone);
        let w = 0;
        for (let k = 0; k < 4; k++)
          if (si.getComponent(i, k) === b) w += sw.getComponent(i, k);
        return w;
      },
    });
    return hand;
  }
  #armRest(s) {
    const S = this.restP["upperarm01" + s],
      E = this.restP["lowerarm01" + s],
      W = this.restP["wrist" + s];
    const u = E.clone().sub(S),
      f = W.clone().sub(E),
      n = new V().crossVectors(u, f).normalize();
    return {
      L1: u.length(),
      L2: f.length(),
      u: u.normalize(),
      f: f.normalize(),
      n,
    };
  }
  #q(d0, n0, d1, n1) {
    const b = (d, n) => {
      const z = n.clone().addScaledVector(d, -n.dot(d)).normalize();
      return new THREE.Matrix4().makeBasis(d, z, new V().crossVectors(d, z));
    };
    return new Q().setFromRotationMatrix(
      b(d1, n1).multiply(b(d0, n0).transpose()),
    );
  }
  begin() {
    this.ov = {};
    this.pin = {};
  }
  set(name, q) {
    this.ov[name] = q;
  } // rotation relative to the parent's delta
  // fk over the bones named so far (needed for shoulder position)
  #posOf(name) {
    const chain = [];
    for (let b = this.bones[name]; b?.isBone; b = b.parent)
      chain.unshift(b.name);
    let D = new Q(),
      P = null,
      prev;
    for (const n of chain) {
      P = P
        ? P.add(this.restP[n].clone().sub(this.restP[prev]).applyQuaternion(D))
        : this.restP[n].clone().add(this.rootShift || new V());
      if (this.ov[n]) D.multiply(this.ov[n]);
      prev = n;
    }
    return { P, D };
  }
  shoulder(side) {
    return this.#posOf("upperarm01" + side).P;
  }
  arm_(side, W, Dh, pole) {
    // clavicle follows the elbow a little
    const s = side,
      a = this.arm[s];
    let { P: S, D } = this.#posOf("upperarm01" + s);
    const toW = W.clone().sub(S),
      d = Math.min(toW.length(), (a.L1 + a.L2) * 0.9995),
      dir = toW.clone().normalize();
    const ca = THREE.MathUtils.clamp(
        (a.L1 ** 2 + d * d - a.L2 ** 2) / (2 * a.L1 * d),
        -1,
        1,
      ),
      h = a.L1 * Math.sqrt(1 - ca * ca);
    const pl = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize(),
      E = S.clone()
        .addScaledVector(dir, a.L1 * ca)
        .addScaledVector(pl, h);
    const u = E.clone().sub(S).normalize(),
      f = W.clone().sub(E).normalize(),
      n = new V().crossVectors(u, f).normalize();
    const Du = this.#q(a.u, a.n, u, n),
      Df0 = this.#q(a.f, a.n, f, n);
    // hand roll relative to forearm, spread along the forearm (radius over ulna)
    const rel = Df0.clone().invert().multiply(Dh),
      pr = a.f.x * rel.x + a.f.y * rel.y + a.f.z * rel.z;
    let tw = 2 * Math.atan2(pr, rel.w);
    if (tw > Math.PI) tw -= 2 * Math.PI;
    if (tw < -Math.PI) tw += 2 * Math.PI;
    this["twist" + s] = tw;
    this["elbow" + s] = E;
    const T = (k) => new Q().setFromAxisAngle(a.f, tw * k),
      inv = (q) => q.clone().invert();
    const Du1 = D.clone().slerp(Du, 1);
    this.ov["upperarm01" + s] = inv(D).multiply(Du1);
    const D1 = Df0.clone().multiply(T(0.25)),
      D2 = Df0.clone().multiply(T(0.68));
    this.ov["lowerarm01" + s] = inv(Du).multiply(D1);
    this.ov["lowerarm02" + s] = inv(D1).multiply(D2);
    this.ov["wrist" + s] = inv(D2).multiply(Dh);
    this.pin["wrist" + s] = W;
    return W.distanceTo(S) - (a.L1 + a.L2);
  }
  fingers(side, Dh, ang, thumb) {
    const h = this.hands[side],
      o = [];
    for (let i = 0; i < 4; i++) {
      h.fingerDeltas(i, ang[i], new Q(), o);
      let p = new Q();
      for (let j = 0; j < 3; j++) {
        this.ov[`finger${i + 2}-${j + 1}${side}`] = p
          .clone()
          .invert()
          .multiply(o[j]);
        p = o[j];
      }
    }
    if (thumb?.R) {
      let p = new Q();
      for (let j = 0; j < 3; j++) {
        this.ov[`finger1-${j + 1}${side}`] = p
          .clone()
          .invert()
          .multiply(thumb.R[j]);
        p = thumb.R[j];
      }
    }
  }
  commit() {
    for (const b of this.order) {
      const n = b.name,
        par = b.parent.isBone ? b.parent.name : null,
        Dp = par ? this.D[par] : new Q(),
        D = this.D[n].copy(Dp);
      if (this.ov[n]) D.multiply(this.ov[n]);
      const Wp = par ? Dp.clone().multiply(this.restQ[par]) : this.rootParentQ;
      b.quaternion.copy(
        Wp.clone().invert().multiply(D).multiply(this.restQ[n]),
      );
      if (par)
        this.P[n]
          .copy(this.restP[n])
          .sub(this.restP[par])
          .applyQuaternion(Dp)
          .add(this.P[par]);
      else this.P[n].copy(this.restP[n]).add(this.rootShift || new V());
      if (this.pin[n]) {
        this.P[n].copy(this.pin[n]);
        b.position.copy(
          this.P[n]
            .clone()
            .sub(this.P[par])
            .applyQuaternion(Wp.clone().invert()),
        );
      } else if (par) b.position.copy(this.localRestP[n]);
      else
        b.position
          .copy(this.localRestP[n])
          .add(
            (this.rootShift || new V())
              .clone()
              .applyQuaternion(this.rootParentQ.clone().invert()),
          );
    }
  }
}
