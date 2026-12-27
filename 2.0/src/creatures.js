import * as THREE from 'three';
import { toonMat, rng, TAU } from './util.js';
import { PET_INFO } from './systems.js';

// Little critters: 瓜球 (round melon blobs with cute faces), 生蚝 (oysters) and 鸡鸭鹅.

const _g = new Map();
const geo = (key, make) => {
  let v = _g.get(key);
  if (!v) {
    v = make();
    _g.set(key, v);
  }
  return v;
};

const _m = new Map();
const mat = (key, make) => {
  let v = _m.get(key);
  if (!v) {
    v = make();
    _m.set(key, v);
  }
  return v;
};

const WHITE = () => mat('cWhite', () => toonMat(0xffffff));
const DARK = () => mat('cDark', () => toonMat(0x27221c));

/** Cute face on a sphere of radius R centered at origin, looking toward +Z. */
function face(group, R, { eye = 0.16, pupil = true, smile = true } = {}) {
  const eyeGeo = geo(`fEye${R}`, () => new THREE.SphereGeometry(eye * R, 10, 8));
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(eyeGeo, WHITE());
    e.position.set(s * 0.34 * R, 0.18 * R, 0.87 * R);
    e.scale.z = 0.55;
    group.add(e);
    if (pupil) {
      const p = new THREE.Mesh(geo(`fPup${R}`, () => new THREE.SphereGeometry(eye * R * 0.55, 8, 6)), DARK());
      p.position.set(s * 0.34 * R, 0.18 * R, 0.98 * R);
      p.scale.z = 0.5;
      group.add(p);
    }
  }
  if (smile) {
    const m = new THREE.Mesh(geo('fSmile', () => new THREE.TorusGeometry(0.2, 0.035, 6, 14, Math.PI)), DARK());
    m.position.set(0, -0.12 * R, 0.9 * R);
    m.rotation.z = Math.PI; // arc opens upward -> a smile
    group.add(m);
  }
}

/** 瓜球: a round melon with a sprout, tints/size by tier. */
export function melonMesh(tier, { faceOn = true } = {}) {
  const t = { color: 0x8fe06a, size: 0.16, ...tier };
  const g = new THREE.Group();
  const body = new THREE.Mesh(geo(`melon${t.size}`, () => new THREE.SphereGeometry(t.size, 22, 16)), toonMat(t.color));
  body.scale.y = 0.92;
  body.castShadow = true;
  g.add(body);
  // 条纹
  const stripeMat = toonMat(new THREE.Color(t.color).multiplyScalar(0.82));
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(geo('melonStripe', () => new THREE.TorusGeometry(1, 0.035, 6, 30)), stripeMat);
    s.scale.setScalar(t.size * 0.99);
    s.rotation.y = (i / 3) * Math.PI;
    s.rotation.x = 0.12;
    g.add(s);
  }
  // 头顶小芽
  const sprout = new THREE.Group();
  const stem = new THREE.Mesh(geo('melonStem', () => new THREE.CylinderGeometry(0.035, 0.05, 0.22, 6)), toonMat(0x5d8f3a));
  stem.position.y = t.size * 1.08;
  const leaf = new THREE.Mesh(geo('melonLeaf', () => new THREE.SphereGeometry(0.09, 8, 6)), toonMat(0x6fb04a));
  leaf.scale.set(1.4, 0.5, 0.8);
  leaf.position.set(0.08, t.size * 1.2, 0);
  sprout.add(stem, leaf);
  g.add(sprout);
  if (t.size >= 0.32) {
    const halo = new THREE.Mesh(
      geo(`mHalo${t.size}`, () => new THREE.TorusGeometry(t.size * 1.18, 0.014, 8, 28).rotateX(Math.PI / 2)),
      new THREE.MeshBasicMaterial({ color: t.size >= 0.42 ? 0xffd24a : 0x67e8f9, toneMapped: false }),
    );
    halo.position.y = t.size * 0.12;
    g.add(halo);
  }
  if (t.size >= 0.42) {
    const crown = new THREE.Mesh(
      geo('mMiniCrown', () => new THREE.ConeGeometry(0.085, 0.11, 5)),
      toonMat(0xffc53d),
    );
    crown.position.set(-0.07, t.size * 1.12, 0);
    crown.rotation.z = 0.25;
    g.add(crown);
  }
  if (faceOn) face(g, t.size);
  return g;
}

/** 生蚝: dark shell + pearl (with a face on the finer tiers). */
export function oysterMesh(tier, { faceOn = true } = {}) {
  const t = { color: 0xb9a88f, size: 0.16, ...tier };
  const g = new THREE.Group();
  const bottom = new THREE.Mesh(geo(`oshB${t.size}`, () => new THREE.SphereGeometry(t.size, 18, 12)), toonMat(0x8a7c6c));
  bottom.scale.set(1.15, 0.45, 1.05);
  const top = new THREE.Mesh(bottom.geometry, toonMat(0x4d4438));
  top.scale.set(1.1, 0.4, 1.0);
  top.position.y = t.size * 0.34;
  top.rotation.x = -0.35;
  top.castShadow = true;
  g.add(bottom, top);
  const pearl = new THREE.Mesh(geo(`oshP${t.size}`, () => new THREE.SphereGeometry(t.size * 0.5, 14, 10)), toonMat(t.color));
  pearl.position.y = t.size * 0.3;
  g.add(pearl);
  if (t.size >= 0.29) {
    const ring = new THREE.Mesh(
      geo(`oHalo${t.size}`, () => new THREE.TorusGeometry(t.size * 0.85, 0.012, 8, 26).rotateX(Math.PI / 2)),
      new THREE.MeshBasicMaterial({ color: t.size >= 0.38 ? 0xffd24a : 0x7dd3fc, toneMapped: false }),
    );
    ring.position.y = t.size * 0.42;
    g.add(ring);
  }
  if (faceOn) face(g, t.size * 0.5, { smile: t.size > 0.18 });
  return g;
}

/** 鸡 / 鸭 / 鹅（带可扇动双翼与呆萌瞪眼，贴脸扑腾时张力拉满）。 */
export function birdMesh(kind) {
  const palette = {
    chicken: [0xffffff, 0xe5534b, 0xf2e6d8],
    duck: [0xf7dc6f, 0xe8832a, 0xf2c94c],
    goose: [0xf5f5f0, 0xff7f2a, 0xe2ebf2],
  };
  const [body, beak, wingCol] = palette[kind] || palette.chicken;
  const s = kind === 'goose' ? 1.28 : kind === 'duck' ? 0.94 : 1.02;
  const g = new THREE.Group();
  const bodyMat = toonMat(body);
  const wingMat = toonMat(wingCol);
  const beakMat = toonMat(beak);

  const b = new THREE.Mesh(geo(`bBody${kind}`, () => new THREE.SphereGeometry(0.22, 14, 10)), bodyMat);
  b.scale.set(1, 0.86, 1.26);
  b.position.y = 0.26;

  const headY = kind === 'goose' ? 0.64 : 0.5;
  if (kind === 'goose') {
    const neck = new THREE.Mesh(geo('bNeckGoose', () => new THREE.CylinderGeometry(0.068, 0.085, 0.28, 10)), bodyMat);
    neck.position.set(0, 0.46, 0.12);
    neck.rotation.x = 0.22;
    g.add(neck);
  }
  const head = new THREE.Mesh(geo(`bHead${kind}`, () => new THREE.SphereGeometry(0.135, 12, 10)), bodyMat);
  head.position.set(0, headY, 0.15);

  for (const sx of [-1, 1]) {
    const eyeW = new THREE.Mesh(geo('bEyeW', () => new THREE.SphereGeometry(0.042, 10, 8)), WHITE());
    eyeW.position.set(sx * 0.095, headY + 0.03, 0.235);
    const pupil = new THREE.Mesh(geo('bEyeP', () => new THREE.SphereGeometry(0.023, 8, 6)), DARK());
    pupil.position.set(sx * 0.102, headY + 0.03, 0.268);
    g.add(eyeW, pupil);
  }

  const bkTop = new THREE.Mesh(geo('bBeak', () => new THREE.ConeGeometry(0.048, 0.15, 8)), beakMat);
  bkTop.rotation.x = Math.PI / 2 - 0.12;
  bkTop.position.set(0, headY + 0.005, 0.29);
  const bkBot = new THREE.Mesh(geo('bBeakBot', () => new THREE.ConeGeometry(0.038, 0.12, 8)), beakMat);
  bkBot.rotation.x = Math.PI / 2 + 0.22;
  bkBot.position.set(0, headY - 0.032, 0.275);

  const tail = new THREE.Mesh(geo('bTail', () => new THREE.ConeGeometry(0.085, 0.2, 6)), wingMat);
  tail.rotation.x = -Math.PI / 2.3;
  tail.position.set(0, 0.35, -0.27);
  g.add(b, head, bkTop, bkBot, tail);

  const wingGeo = geo('bWingFlap', () => new THREE.BoxGeometry(0.28, 0.045, 0.24));
  const wings = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.17, 0.3, 0.02);
    const wm = new THREE.Mesh(wingGeo, wingMat);
    wm.position.set(sx * 0.13, 0, -0.02);
    wm.rotation.y = -sx * 0.18;
    pivot.add(wm);
    g.add(pivot);
    wings.push({ pivot, side: sx });
  }
  g.userData.wings = wings;

  const legMat = toonMat(0xe8a13c);
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(geo('bLeg', () => new THREE.CylinderGeometry(0.018, 0.018, 0.14, 6)), legMat);
    leg.position.set(sx * 0.075, 0.07, 0.02);
    const foot = new THREE.Mesh(geo('bFoot', () => new THREE.BoxGeometry(0.065, 0.02, 0.09)), legMat);
    foot.position.set(sx * 0.075, 0.012, 0.045);
    g.add(leg, foot);
  }
  if (kind === 'chicken') {
    for (let c = 0; c < 3; c++) {
      const comb = new THREE.Mesh(geo('bComb', () => new THREE.SphereGeometry(0.044, 7, 6)), toonMat(0xe5534b));
      comb.position.set(0, headY + 0.125 - c * 0.012, 0.15 - c * 0.048);
      g.add(comb);
    }
    const wattle = new THREE.Mesh(geo('bWattle', () => new THREE.SphereGeometry(0.032, 6, 5)), toonMat(0xe5534b));
    wattle.position.set(0, headY - 0.075, 0.23);
    g.add(wattle);
  } else if (kind === 'goose') {
    const knob = new THREE.Mesh(geo('bKnob', () => new THREE.SphereGeometry(0.038, 7, 6)), toonMat(0xff5a1f));
    knob.position.set(0, headY + 0.055, 0.255);
    g.add(knob);
  }
  g.scale.setScalar(s);
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return g;
}

/**
 * A roaming critter with simple wander AI. Catchable ones live in the fairy realm.
 */
export class Critter {
  constructor(kind, tier, x, z, seed) {
    const t = PET_INFO[kind].tiers[tier];
    this.kind = kind;
    this.tier = tier;
    this.rnd = rng(seed);
    this.mesh = kind === 'melon' ? melonMesh({ color: t.color, size: t.size }) : oysterMesh({ color: t.color, size: t.size });
    this.mesh.position.set(x, 0, z);
    this.home = { x, z };
    this.dir = this.rnd() * TAU;
    this.timer = 0;
    this.bob = this.rnd() * TAU;
    this.moving = true;
  }
  update(dt, bounds) {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 1.5 + this.rnd() * 2.5;
      this.dir = this.rnd() * TAU;
      this.moving = this.rnd() < 0.7;
    }
    const p = this.mesh.position;
    if (this.moving) {
      const sp = 0.7;
      p.x += Math.sin(this.dir) * sp * dt;
      p.z += Math.cos(this.dir) * sp * dt;
      // stay near home / inside bounds
      const dx = p.x - this.home.x;
      const dz = p.z - this.home.z;
      if (Math.hypot(dx, dz) > (bounds?.r ?? 6)) this.dir = Math.atan2(-dx, -dz);
      if (bounds) {
        p.x = Math.max(bounds.x0, Math.min(bounds.x1, p.x));
        p.z = Math.max(bounds.z0, Math.min(bounds.z1, p.z));
      }
      this.mesh.rotation.y = this.dir;
    }
    this.bob += dt * 5;
    this.mesh.position.y = 0.05 + Math.abs(Math.sin(this.bob)) * 0.1;
    this.mesh.rotation.z = Math.sin(this.bob * 0.5) * 0.08;
  }
}
