import * as THREE from 'three';
import { RIG, cylGeo, ballGeo } from './rig.js';
import { toonMat, outline, canvasTexture, roundRect, starTexture, streakTexture, TAU, DEG, lerp, pulse, rng } from '../util.js';
import { Cloth } from './cloth.js';
import { PaperBits } from './paper.js';

/**
 * 角色皮肤库（四个等级：普通 / 限定 / 神明 / 终极BOSS —— 完整还原手绘设定原稿）
 *  - 普通皮肤（10 款，含原稿全部 9 款 + 机房版雷电法王）：100% 可通过操作任务或等待天数集齐碎片免费解锁，也可花 RP 买碎片
 *  - 限定皮肤（7 款，完整还原原稿 7 款；注：CG 与 ZAH 根本就没有限定级角色！）：RP 解锁，支持 SU 0 折特权
 *  - 神明皮肤（12 款，完整还原原稿 10 位神明 + 2 款王朝神尊）：凌空悬浮动态特效，RP 解锁，支持 SU 0 折特权
 *  - 终极 BOSS（2 款：电脑吞食者 · 终极大BOSS CCF 唯一）：全服镇场魔王级动态王座/巨翼皮肤，支持 SU 0 折特权
 */

const INK = 0x0b0b14;
const ZERO = new THREE.Vector3();
export const IDLE_STATE = { speed: 0, grounded: true, velocity: ZERO };

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _wind = new THREE.Vector3();
const FORWARD = new THREE.Vector3(0, 0, 1);

/* ---------- geometry & material caches ---------- */
const _g = new Map();
const geo = (key, make) => {
  let v = _g.get(key);
  if (!v) {
    v = make();
    _g.set(key, v);
  }
  return v;
};
const box = (x, y, z) => geo(`box|${x}|${y}|${z}`, () => new THREE.BoxGeometry(x, y, z));

const _m = new Map();
const mat = (key, make) => {
  let v = _m.get(key);
  if (!v) {
    v = make();
    _m.set(key, v);
  }
  return v;
};
const GOLD = () => mat('gold', () => new THREE.MeshStandardMaterial({ color: 0xffc23a, metalness: 1, roughness: 0.22, emissive: 0x8a5200, emissiveIntensity: 0.52 }));
const GOLD_DS = () => mat('goldDS', () => new THREE.MeshStandardMaterial({ color: 0xffc23a, metalness: 1, roughness: 0.22, emissive: 0x8a5200, emissiveIntensity: 0.52, side: THREE.DoubleSide }));
const STEEL = () => mat('steel', () => new THREE.MeshStandardMaterial({ color: 0xe6ecf3, metalness: 1, roughness: 0.13, emissive: 0x4a5f82, emissiveIntensity: 0.4 }));
const DARK_STEEL = () => mat('darkSteel', () => new THREE.MeshStandardMaterial({ color: 0x3b4252, metalness: 0.88, roughness: 0.34 }));
const CYAN_GLOW = () => mat('cyanGlow', () => new THREE.MeshStandardMaterial({ color: 0x5ef2ff, metalness: 0.3, roughness: 0.15, emissive: 0x00d8ff, emissiveIntensity: 1.32 }));
const EMERALD_GLOW = () => mat('emeraldGlow', () => new THREE.MeshStandardMaterial({ color: 0x4ade80, metalness: 0.35, roughness: 0.16, emissive: 0x10b981, emissiveIntensity: 1.22 }));
const CRIMSON_GLOW = () => mat('crimsonGlow', () => new THREE.MeshStandardMaterial({ color: 0xff4d5e, metalness: 0.55, roughness: 0.2, emissive: 0xe11d48, emissiveIntensity: 1.12 }));
const VIOLET_GLOW = () => mat('violetGlow', () => new THREE.MeshStandardMaterial({ color: 0xc084fc, metalness: 0.4, roughness: 0.18, emissive: 0x9333ea, emissiveIntensity: 1.18 }));
const AMBER_GLOW = () => mat('amberGlow', () => new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.4, roughness: 0.18, emissive: 0xf59e0b, emissiveIntensity: 1.2 }));
const SHADOW_GLOW = () => mat('shadowGlow', () => new THREE.MeshStandardMaterial({ color: 0x1e1b2e, metalness: 0.5, roughness: 0.25, emissive: 0x6d28d9, emissiveIntensity: 0.9 }));
const LINE = (color) => mat(`line|${color}`, () => new THREE.MeshBasicMaterial({ color, toneMapped: false }));
const PAINT = (key, color, opts) => mat(key, () => toonMat(color, opts));

/* ---------- shared small helpers ---------- */
function onHead(obj, x, y, roll = 0) {
  const R = RIG.headR;
  const z = Math.sqrt(Math.max(0, R * R - x * x - y * y));
  obj.position.set(x, y, z);
  obj.quaternion.setFromUnitVectors(FORWARD, _v.set(x, y, z).normalize());
  if (roll) obj.rotateZ(roll);
  return obj;
}

function mouth(points, y, radius, key) {
  const g = geo(key, () => {
    const R = RIG.headR + 0.003;
    const v = points.map(([x, dy]) => {
      const yy = y + dy;
      return new THREE.Vector3(x, yy, Math.sqrt(Math.max(0, R * R - x * x - yy * yy)));
    });
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v), 28, radius, 8, false);
  });
  return new THREE.Mesh(g, LINE(0x14141c));
}

function plus(len, t, material = GOLD()) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(box(len, t, t), material), new THREE.Mesh(box(t, len, t), material));
  return g;
}

function star4(size = 0.14, thick = 0.035, material = GOLD()) {
  const g = new THREE.Group();
  const s1 = new THREE.Mesh(geo(`s4a|${size}|${thick}`, () => new THREE.OctahedronGeometry(1)), material);
  s1.scale.set(thick, size, thick);
  const s2 = new THREE.Mesh(geo(`s4a|${size}|${thick}`, () => new THREE.OctahedronGeometry(1)), material);
  s2.scale.set(size, thick, thick);
  g.add(s1, s2);
  return g;
}

function buildCrownMesh({ rTop = 0.11, rBot = 0.125, h = 0.055, points = 5, spikeH = 0.085, matMain = GOLD(), tipMat = GOLD() } = {}) {
  const crown = new THREE.Group();
  const band = new THREE.Mesh(
    geo(`crBand|${rTop}|${rBot}|${h}`, () => new THREE.CylinderGeometry(rTop, rBot, h, 20, 1, true)),
    GOLD_DS(),
  );
  band.position.y = h / 2;
  crown.add(band);
  outline(band, INK, 0.005);
  const spGeo = geo(`crSp|${spikeH}`, () => new THREE.ConeGeometry(0.034, spikeH, 4));
  for (let i = 0; i < points; i++) {
    const a = (i / points) * TAU + Math.PI / 2;
    const sp = new THREE.Mesh(spGeo, matMain);
    sp.position.set(Math.cos(a) * rTop, h + spikeH * 0.45, Math.sin(a) * rTop);
    sp.rotation.y = -a;
    crown.add(sp);
    outline(sp, INK, 0.004);
    const tip = new THREE.Mesh(ballGeo(0.015), tipMat);
    tip.position.set(Math.cos(a) * rTop, h + spikeH * 0.92, Math.sin(a) * rTop);
    crown.add(tip);
  }
  return crown;
}

function buildHaloRing(r = 0.23, tube = 0.016, material = GOLD(), tiltZ = -0.18, tiltX = 0.08) {
  const h = new THREE.Mesh(
    geo(`halo|${r}|${tube}`, () => new THREE.TorusGeometry(r, tube, 12, 56).rotateX(Math.PI / 2)),
    material,
  );
  h.position.y = RIG.headR + 0.13;
  h.rotation.set(tiltX, 0, tiltZ);
  return h;
}

function buildRobeSkirt({ topR = 0.09, botR = 0.44, len = 0.86, y = 0.46, color = 0x1e293b, key = 'robe' } = {}) {
  const m = new THREE.Mesh(
    geo(`robeGeo|${topR}|${botR}|${len}`, () => new THREE.CylinderGeometry(topR, botR, len, 22, 1, true)),
    PAINT(`robeMat|${key}|${color}`, color, { side: THREE.DoubleSide }),
  );
  m.position.y = y - len / 2;
  outline(m, INK, 0.006);
  return m;
}

function buildFeatheredWings({ span = 0.85, layers = 3, feathers = 6, color = 0xf8fafc, tipColor = null, oneSided = false, key = 'fw' } = {}) {
  const root = new THREE.Group();
  root.position.set(0, 0.48, -0.08);
  const mainMat = PAINT(`fwM|${key}|${color}`, color, { side: THREE.DoubleSide });
  const accentMat = tipColor ? PAINT(`fwT|${key}|${tipColor}`, tipColor, { side: THREE.DoubleSide }) : mainMat;
  const fGeo = geo('plumeBlade', () => {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0);
    sh.quadraticCurveTo(0.18, 0.07, 0.55, 0.03);
    sh.quadraticCurveTo(0.82, 0, 1.0, -0.06);
    sh.quadraticCurveTo(0.65, -0.14, 0.14, -0.08);
    sh.closePath();
    return new THREE.ShapeGeometry(sh);
  });

  const sides = oneSided ? [1] : [1, -1];
  const pivots = [];
  for (const sgn of sides) {
    const w = new THREE.Group();
    w.position.x = sgn * 0.04;
    if (sgn < 0) w.scale.x = -1;
    for (let L = 0; L < layers; L++) {
      for (let i = 0; i < feathers; i++) {
        const u = i / Math.max(1, feathers - 1);
        const plume = new THREE.Mesh(fGeo, L === layers - 1 ? accentMat : mainMat);
        const sc = span * (0.58 + (1 - L * 0.2) * 0.42) * (1 - u * 0.28);
        plume.scale.set(sc, sc * 0.85, 1);
        plume.position.set(0.02 + L * 0.03, 0.08 - u * 0.22 - L * 0.05, -L * 0.018);
        plume.rotation.z = lerp(0.32, -0.68, u) - L * 0.08;
        plume.rotation.y = -0.12 - L * 0.05;
        w.add(plume);
      }
    }
    root.add(w);
    pivots.push({ w, sgn });
  }
  root.userData.pivots = pivots;
  return root;
}

function buildBatWings({ span = 0.88, color = 0x1e1b2e, ribMat = CRIMSON_GLOW(), key = 'bw' } = {}) {
  const root = new THREE.Group();
  root.position.set(0, 0.48, -0.085);
  const webGeo = geo(`batWeb|${span}`, () => {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0.04);
    sh.lineTo(span * 0.45, span * 0.34);
    sh.lineTo(span, span * 0.14);
    sh.quadraticCurveTo(span * 0.78, -span * 0.08, span * 0.72, -span * 0.28);
    sh.quadraticCurveTo(span * 0.48, -span * 0.1, span * 0.42, -span * 0.32);
    sh.quadraticCurveTo(span * 0.2, -span * 0.12, 0, -span * 0.22);
    sh.closePath();
    return new THREE.ShapeGeometry(sh);
  });
  const webMat = PAINT(`batMat|${key}|${color}`, color, { side: THREE.DoubleSide });
  const pivots = [];
  for (const sgn of [1, -1]) {
    const w = new THREE.Group();
    w.position.x = sgn * 0.04;
    if (sgn < 0) w.scale.x = -1;
    const web = new THREE.Mesh(webGeo, webMat);
    w.add(web);
    const topBone = new THREE.Mesh(cylGeo(0.014, span * 0.56, 8), ribMat);
    topBone.position.set(span * 0.23, span * 0.19, 0.008);
    topBone.rotation.z = -1.0;
    const claw = new THREE.Mesh(geo('batClaw', () => new THREE.ConeGeometry(0.025, 0.11, 5)), ribMat);
    claw.position.set(span * 0.45, span * 0.37, 0.008);
    w.add(topBone, claw);
    root.add(w);
    pivots.push({ w, sgn });
  }
  root.userData.pivots = pivots;
  return root;
}

function animateWings(wingGroup, t, speed = 1.6, amp = 0.14) {
  if (!wingGroup?.userData?.pivots) return;
  for (const { w, sgn } of wingGroup.userData.pivots) {
    const flap = Math.sin(t * speed) * amp;
    w.rotation.y = sgn * (0.16 + flap);
    w.rotation.z = sgn * flap * 0.35;
  }
}

function badgeTex(key, text, bg, fg, border = null) {
  return mat(`bTex|${key}`, () => {
    const tex = canvasTexture(256, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      roundRect(ctx, 10, 14, w - 20, h - 28, 22);
      ctx.fillStyle = bg;
      ctx.fill();
      if (border) {
        ctx.strokeStyle = border;
        ctx.lineWidth = 7;
        ctx.stroke();
      }
      ctx.font = '900 62px "Consolas", "Arial Black", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = fg;
      ctx.fillText(text, w / 2, h / 2 + 3);
    });
    return new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  });
}

/* ======================= 1. RP狂魔 (普通 · QZL) ======================= */

let _rp = null;
function rpTexture() {
  if (!_rp) {
    _rp = canvasTexture(512, 160, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.font = '900 118px "Arial Black", "Impact", "Segoe UI Black", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 16;
      ctx.strokeStyle = '#5a3600';
      ctx.strokeText('RP++', w / 2, h / 2 + 4);
      const g = ctx.createLinearGradient(0, 20, 0, 140);
      g.addColorStop(0, '#fff8d0');
      g.addColorStop(0.5, '#ffd24a');
      g.addColorStop(1, '#d58a12');
      ctx.fillStyle = g;
      ctx.fillText('RP++', w / 2, h / 2 + 4);
    });
  }
  return _rp;
}

function buildQZL(st) {
  const { rig } = st;
  const crown = buildCrownMesh({ rTop: 0.104, rBot: 0.13, h: 0.055, points: 5, spikeH: 0.085 });
  crown.position.y = RIG.headR * 0.8;
  rig.head.add(crown);
  rig.head.add(mouth([[-0.045, 0.014], [0, -0.02], [0.045, 0.014]], -0.058, 0.009, 'qzlSmile'));

  const R = 0.8;
  const halo = new THREE.Group();
  halo.position.y = RIG.hipY + 0.34;
  halo.rotation.z = 30 * DEG;
  rig.root.add(halo);
  const spin = new THREE.Group();
  halo.add(spin);

  const ring = new THREE.Mesh(geo('qzlRing', () => new THREE.TorusGeometry(R, 0.027, 18, 220)), GOLD());
  ring.rotation.x = Math.PI / 2;
  spin.add(ring);

  const onRing = (mesh, a, y = 0) => {
    mesh.position.set(Math.sin(a) * R, y, Math.cos(a) * R);
    mesh.rotation.y = a;
    spin.add(mesh);
  };
  const quadGeo = geo('qzlTextQuad', () => new THREE.PlaneGeometry(0.46, 0.15));
  const textMat = mat('qzlText', () => new THREE.MeshBasicMaterial({ map: rpTexture(), transparent: true, depthWrite: false, toneMapped: false }));
  for (let i = 0; i < 3; i++) onRing(new THREE.Mesh(quadGeo, textMat), (i / 3) * TAU);

  onRing(new THREE.Mesh(geo('qzlO', () => new THREE.TorusGeometry(0.026, 0.007, 8, 24)), GOLD()), 2.2, 0.04);
  onRing(plus(0.06, 0.011), 4.4, 0);
  const cross = plus(0.05, 0.009);
  onRing(cross, 5.5, -0.05);
  cross.rotateZ(Math.PI / 4);

  st.spin = spin;
}

/* ======================= 2. 修正者 (普通 · HYZ) ======================= */

function buildHYZ(st) {
  const { rig } = st;
  const helmet = new THREE.Group();
  const dome = new THREE.Mesh(
    geo('helmetDome', () => {
      const profile = [[0.244, 0], [0.244, 0.035], [0.238, 0.09], [0.22, 0.145], [0.185, 0.192], [0.135, 0.23], [0.07, 0.254], [0, 0.262]];
      return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 40);
    }),
    PAINT('helmet', 0x2f6be6, { side: THREE.DoubleSide }),
  );
  helmet.add(dome);
  outline(dome, INK, 0.008);
  const brim = new THREE.Mesh(cylGeo(0.272, 0.022, 40), PAINT('helmetTrim', 0x1b46a8));
  brim.position.y = -0.004;
  helmet.add(brim);
  outline(brim, INK, 0.007);
  const crest = new THREE.Mesh(box(0.036, 0.03, 0.11), PAINT('helmetTrim', 0x1b46a8));
  crest.position.y = 0.272;
  helmet.add(crest);
  outline(crest, INK, 0.006);

  const emblem = new THREE.Group();
  emblem.position.set(0, 0.128, 0.226);
  emblem.rotation.x = -0.34;
  const ering = new THREE.Mesh(geo('emblemRing', () => new THREE.TorusGeometry(0.04, 0.0105, 10, 28)), PAINT('white', 0xffffff));
  const edot = new THREE.Mesh(cylGeo(0.017, 0.014, 16), PAINT('orange', 0xff7a18));
  edot.rotation.x = Math.PI / 2;
  emblem.add(ering, edot);
  outline(ering, INK, 0.005);
  helmet.add(emblem);

  helmet.position.y = 0.045;
  rig.head.add(helmet);
  rig.head.add(mouth([[-0.03, 0], [0, -0.002], [0.03, 0]], -0.07, 0.0085, 'hyzMouth'));

  const tool = new THREE.Group();
  const PIVOT = 0.072;
  const pivot = new THREE.Mesh(cylGeo(0.023, 0.036, 14), STEEL());
  pivot.rotation.x = Math.PI / 2;
  pivot.position.y = PIVOT;
  tool.add(pivot);
  for (const sgn of [-1, 1]) {
    const h = new THREE.Group();
    h.position.y = PIVOT - 0.006;
    h.rotation.z = sgn * 0.17;
    const grip = new THREE.Mesh(geo('plierGrip', () => new THREE.CylinderGeometry(0.0165, 0.019, 0.2, 10)), PAINT('grip', 0x1b46a8));
    grip.position.y = -0.105;
    const cap = new THREE.Mesh(ballGeo(0.019), PAINT('grip', 0x1b46a8));
    cap.position.y = -0.205;
    h.add(grip, cap);
    outline(grip, INK, 0.006);
    outline(cap, INK, 0.005);
    tool.add(h);
  }
  st.jaws = [];
  for (const sgn of [-1, 1]) {
    const jaw = new THREE.Group();
    jaw.position.y = PIVOT;
    const jm = new THREE.Mesh(geo('plierJaw', () => new THREE.CylinderGeometry(0.0085, 0.018, 0.125, 8)), STEEL());
    jm.position.y = 0.0625;
    const tip = new THREE.Mesh(box(0.018, 0.05, 0.02), STEEL());
    tip.position.set(-sgn * 0.012, 0.135, 0);
    tip.rotation.z = -sgn * 0.5;
    jaw.add(jm, tip);
    outline(jm, INK, 0.005);
    outline(tip, INK, 0.004);
    tool.add(jaw);
    st.jaws.push({ g: jaw, sgn });
  }
  tool.rotation.z = -(0.52 + 0.26);
  rig.handL.add(tool);
}

function updateHYZ(st) {
  const open = 0.05 + 0.09 * (0.5 + 0.5 * Math.sin(st.time * 2.4));
  for (const j of st.jaws) j.g.rotation.z = j.sgn * open;
}

/* ======================= 3. 人体拆卸者 (普通 · TSQ) ======================= */

function buildSword(bladeMat = STEEL(), guardMat = DARK_STEEL()) {
  const g = new THREE.Group();
  const ABOVE = 0.74;
  const BELOW = 0.655;

  const pommel = new THREE.Mesh(ballGeo(0.047, 18, 12), guardMat);
  pommel.position.y = ABOVE;
  const collar = new THREE.Mesh(cylGeo(0.027, 0.03, 14), GOLD());
  collar.position.y = ABOVE - 0.046;
  const handle = new THREE.Mesh(cylGeo(0.021, ABOVE - 0.075, 12), PAINT('handle', 0x2a2220));
  handle.position.y = (ABOVE - 0.075) / 2 + 0.025;
  g.add(pommel, collar, handle);
  outline(pommel, INK, 0.006);
  outline(handle, INK, 0.005);
  const wrapGeo = geo('wrapRing', () => new THREE.TorusGeometry(0.023, 0.004, 6, 14));
  for (let i = 0; i < 6; i++) {
    const r = new THREE.Mesh(wrapGeo, GOLD());
    r.rotation.x = Math.PI / 2;
    r.position.y = 0.09 + i * 0.1;
    g.add(r);
  }

  const guard = new THREE.Mesh(box(0.22, 0.03, 0.055), guardMat);
  g.add(guard);
  outline(guard, INK, 0.006);

  const bladeGeo = geo('blade', () => {
    const sh = new THREE.Shape();
    sh.moveTo(-0.044, 0);
    sh.lineTo(0.052, 0);
    sh.bezierCurveTo(0.1, -0.1, 0.13, -0.26, 0.112, -0.4);
    sh.bezierCurveTo(0.096, -0.5, 0.045, -0.6, -0.03, -BELOW);
    sh.lineTo(-0.042, -0.3);
    sh.lineTo(-0.044, 0);
    const b = new THREE.ExtrudeGeometry(sh, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.007, bevelSegments: 2, curveSegments: 28 });
    b.translate(0, 0, -0.007);
    return b;
  });
  const blade = new THREE.Mesh(bladeGeo, bladeMat);
  blade.position.y = -0.012;
  g.add(blade);
  outline(blade, INK, 0.0055);
  const fuller = new THREE.Mesh(box(0.012, 0.4, 0.02), PAINT('fuller', 0x8d97a6));
  fuller.position.set(-0.006, -0.26, 0);
  g.add(fuller);

  const glint = new THREE.Mesh(
    geo('glint', () => new THREE.PlaneGeometry(0.3, 0.06)),
    new THREE.MeshBasicMaterial({ map: streakTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, color: new THREE.Color(2.4, 2.7, 3.2) }),
  );
  glint.position.z = 0.03;
  glint.visible = false;
  const star = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: starTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, color: new THREE.Color(3, 3.2, 3.6) }),
  );
  star.visible = false;
  g.add(glint, star);
  g.userData.glint = glint;
  g.userData.star = star;
  return g;
}

function capeMaterial(key = 'cape', hex = 0xd7262e) {
  return mat(key, () => {
    const m = toonMat(hex, { side: THREE.DoubleSide });
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n\tif ( ! gl_FrontFacing ) diffuseColor.rgb *= vec3( 0.6, 0.55, 0.66 );',
      );
    };
    return m;
  });
}

function buildTSQ(st) {
  const { rig } = st;
  const aid = new THREE.Group();
  const strip = new THREE.Mesh(box(0.1, 0.05, 0.008), PAINT('aid', 0xf4c893));
  const pad = new THREE.Mesh(box(0.04, 0.036, 0.01), PAINT('aidPad', 0xfdebd4));
  aid.add(strip, pad);
  outline(strip, INK, 0.005);
  outline(pad, INK, 0.003);
  rig.head.add(onHead(aid, -0.105, -0.03, 0.75));
  rig.head.add(mouth([[-0.03, 0], [0, -0.002], [0.03, 0]], -0.082, 0.0085, 'tsqMouth'));

  st.sword = buildSword();
  st.sword.rotation.z = -0.3;
  rig.handL.add(st.sword);

  const pins = [];
  for (let c = 0; c < 11; c++) pins.push(new THREE.Vector3(lerp(-0.165, 0.165, c / 10), RIG.torso - 0.055, -0.085));
  st.cape = new Cloth({ cols: 11, rows: 14, topWidth: 0.34, bottomWidth: 1.15, length: 1.32, pins, anchor: rig.spine, material: capeMaterial('cape', 0xd7262e) });
  st.extras.push(st.cape.mesh);
}

function updateTSQ(st, dt) {
  const t = st.time;
  st.sword.rotation.x = -(st.rig.shoulderL.rotation.x + st.rig.elbowL.rotation.x);
  st.sword.rotation.z = -st.rig.shoulderL.rotation.z;

  const gust = 0.7 + 0.3 * Math.sin(t * 1.7) + 0.18 * Math.sin(t * 3.9 + 1.0);
  _wind.set(-2.3 * gust, 0.8 + 0.5 * Math.sin(t * 2.3), -1.4 * gust);
  st.object.getWorldQuaternion(_q);
  _wind.applyQuaternion(_q);
  _wind.addScaledVector(st.velocity, -1.2);
  st.cape.step(dt, _wind);

  const { glint, star } = st.sword.userData;
  const u = (t % 2.6) / 2.6;
  if (u > 0.12 && u < 0.5) {
    const v = (u - 0.12) / 0.38;
    glint.visible = true;
    glint.position.set(0.04, lerp(-0.08, -0.58, v), 0.03);
    glint.material.opacity = pulse(v) * 0.9;
  } else {
    glint.visible = false;
  }
  if (u > 0.5 && u < 0.74) {
    const v = (u - 0.5) / 0.24;
    const k = pulse(v);
    star.visible = true;
    star.position.set(0.1, -0.36, 0.03);
    star.scale.setScalar(0.12 + 0.5 * k);
    star.material.opacity = k;
  } else {
    star.visible = false;
  }
}

/* ======================= 4. 撕裂者 (普通 · CZY) ======================= */

class ThreadCurve extends THREE.Curve {
  constructor(R, r, twists, phase) {
    super();
    this.R = R;
    this.r = r;
    this.twists = twists;
    this.phase = phase;
  }
  getPoint(t, target = new THREE.Vector3()) {
    const a = t * TAU;
    const p = a * this.twists + this.phase;
    const rr = this.R + this.r * Math.cos(p);
    return target.set(rr * Math.cos(a), this.r * Math.sin(p), rr * Math.sin(a));
  }
}

let _paper = null;
function paperTexture() {
  if (!_paper) {
    const r = rng(42);
    _paper = canvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#fff8e8';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = `rgba(150,130,90,${r() * 0.08})`;
        ctx.fillRect(r() * w, r() * h, 2 + r() * 5, 1 + r() * 2);
      }
      ctx.strokeStyle = 'rgba(120,150,190,0.32)';
      ctx.lineWidth = 1;
      for (let y = 18; y < h; y += 26) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(70,70,84,0.5)';
      ctx.lineCap = 'round';
      for (let i = 0; i < 26; i++) {
        let x = r() * w;
        let y = r() * h;
        ctx.lineWidth = 0.6 + r() * 1.2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let k = 0; k < 7; k++) {
          x += (r() - 0.5) * 46;
          y += (r() - 0.5) * 30;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    });
    _paper.wrapS = _paper.wrapT = THREE.RepeatWrapping;
  }
  return _paper;
}

let _scraps = null;
function scrapGeos() {
  if (!_scraps) {
    _scraps = [];
    for (let i = 0; i < 18; i++) {
      const r = rng(300 + i);
      const n = 6 + Math.floor(r() * 3);
      const shape = new THREE.Shape();
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU + (r() - 0.5) * 0.5;
        const rr = 0.62 + r() * 0.5;
        if (k === 0) shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      shape.closePath();
      const g = new THREE.ShapeGeometry(shape);
      const uv = g.attributes.uv;
      const pos = g.attributes.position;
      const ou = r() * 4;
      const ov = r() * 4;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, pos.getX(k) * 2.2 + ou, pos.getY(k) * 2.2 + ov);
      _scraps.push(g);
    }
  }
  return _scraps;
}

function paperMats() {
  const tints = [0xfff6e0, 0xf3e9d2, 0xeef1f6];
  return ['paperA', 'paperB', 'paperC'].map((key, i) =>
    mat(key, () => toonMat(tints[i], { map: paperTexture(), side: THREE.DoubleSide, emissive: 0x8a7448, emissiveIntensity: 0.45 })),
  );
}

const WING = (() => {
  const r = rng(21);
  const items = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const u = (col + 0.5) / 4;
      const v = (row + 0.5) / 4;
      items.push({
        x: 0.07 + u * 0.52 + (r() - 0.5) * 0.09,
        y: lerp(-0.42 + u * 0.05, 0.14 + u * 0.22, 1 - v) + (r() - 0.5) * 0.09,
        z: (r() - 0.5) * 0.02,
        r: 0.12 + r() * 0.06 + u * 0.02,
        rot: (r() - 0.5) * 1.4,
        phase: r() * TAU,
        tint: Math.floor(r() * 3),
        geo: Math.floor(r() * 18),
      });
    }
  }
  return items;
})();

function buildClaw(side) {
  const g = new THREE.Group();
  const ink = PAINT('ink', 0x14111f);
  const palm = new THREE.Mesh(ballGeo(0.078, 18, 12), ink);
  palm.scale.set(1, 0.82, 0.72);
  g.add(palm);
  outline(palm, INK, 0.008);
  const fingerGeo = geo('clawFinger', () => new THREE.ConeGeometry(0.022, 0.13, 6));
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Group();
    f.rotation.z = lerp(-0.3, 1.3, i / 3) * side;
    const cone = new THREE.Mesh(fingerGeo, ink);
    cone.rotation.z = Math.PI;
    cone.position.y = -0.115;
    f.add(cone);
    outline(cone, INK, 0.005);
    g.add(f);
  }
  return g;
}

function buildCZY(st) {
  const { rig } = st;
  const halo = new THREE.Group();
  halo.position.y = RIG.torso + RIG.neckGap + RIG.headR * 2 + 0.17;
  const spin = new THREE.Group();
  halo.add(spin);
  for (let i = 0; i < 3; i++) {
    const tube = geo(`thread${i}`, () => new THREE.TubeGeometry(new ThreadCurve(0.3, 0.02, 26, (i / 3) * TAU), 700, 0.0062, 6, true));
    spin.add(new THREE.Mesh(tube, GOLD()));
  }
  halo.rotation.set(0.08, 0, -0.14);
  rig.spine.add(halo);
  st.haloSpin = spin;

  const wingL = new THREE.Group();
  const wingR = new THREE.Group();
  wingL.position.set(0.03, 0.52, -0.075);
  wingR.position.set(-0.03, 0.52, -0.075);
  wingR.scale.x = -1;
  rig.spine.add(wingL, wingR);
  st.wingL = wingL;
  st.wingR = wingR;
  st.scraps = [];
  const geos = scrapGeos();
  const mats = paperMats();
  for (const o of WING) {
    for (const wing of [wingL, wingR]) {
      const m = new THREE.Mesh(geos[o.geo], mats[o.tint]);
      m.position.set(o.x, o.y, o.z);
      m.rotation.z = o.rot;
      m.scale.setScalar(o.r);
      wing.add(m);
      st.scraps.push({ m, rot: o.rot, phase: o.phase });
    }
  }

  rig.handL.add(buildClaw(1));
  rig.handR.add(buildClaw(-1));

  const arc = [];
  for (let i = 0; i <= 4; i++) {
    const a = lerp(25, 155, i / 4) * DEG;
    arc.push([Math.cos(a) * 0.064, Math.sin(a) * 0.064]);
  }
  rig.head.add(mouth(arc, -0.088, 0.0115, 'czyMouth'));

  st.bits = new PaperBits(60);
  st.extras.push(st.bits.mesh);
}

function updateCZY(st, dt) {
  const t = st.time;
  st.haloSpin.rotation.y = t * 0.55;
  for (const s of st.scraps) {
    s.m.rotation.z = s.rot + Math.sin(t * 2.3 + s.phase) * 0.08;
    s.m.rotation.y = Math.sin(t * 1.9 + s.phase * 1.7) * 0.16;
  }
  const spread = 0.1 + Math.sin(t * 0.9) * 0.08;
  const lift = Math.sin(t * 1.3) * 0.03;
  st.wingL.rotation.set(0, spread, lift);
  st.wingR.rotation.set(0, -spread, -lift);
  st.object.getWorldPosition(_v);
  st.bits.update(dt, _v, st.speed);
}

/* ======================= 5. 药师 (普通 · CG · 原稿第2页左上) ======================= */

function buildCG(st) {
  const { rig } = st;
  // 披肩长发兜帽轮廓 + 右上角方形发卡 + 温柔笑颜
  const hairMat = PAINT('cgHair', 0x2d6a62);
  const hoodCap = new THREE.Mesh(
    geo('cgHood', () => new THREE.SphereGeometry(RIG.headR + 0.018, 28, 18, 0, TAU, 0, Math.PI * 0.62)),
    hairMat,
  );
  hoodCap.rotation.x = -0.22;
  rig.head.add(hoodCap);
  outline(hoodCap, INK, 0.006);
  for (const sgn of [-1, 1]) {
    const lock = new THREE.Mesh(geo('cgLock', () => new THREE.ConeGeometry(0.055, 0.34, 8)), hairMat);
    lock.position.set(sgn * 0.185, -0.14, 0.03);
    lock.rotation.z = sgn * 0.12;
    rig.head.add(lock);
    outline(lock, INK, 0.005);
  }
  const clip = new THREE.Mesh(box(0.075, 0.032, 0.016), PAINT('cgClip', 0xfef08a));
  rig.head.add(onHead(clip, -0.115, 0.11, -0.45));
  outline(clip, INK, 0.004);
  rig.head.add(mouth([[-0.038, 0.01], [0, -0.012], [0.038, 0.01]], -0.068, 0.0085, 'cgSmile'));

  // 带双侧大口袋的 A 字炼金药师斗篷长袍
  const cloak = buildRobeSkirt({ topR: 0.095, botR: 0.5, len: 0.92, y: 0.54, color: 0x3b8c78, key: 'cgCloak' });
  rig.spine.add(cloak);
  for (const sgn of [-1, 1]) {
    const pocket = new THREE.Mesh(box(0.11, 0.12, 0.025), PAINT('cgPocket', 0xd1fae5));
    pocket.position.set(sgn * 0.16, 0.02, 0.25);
    pocket.rotation.x = -0.35;
    pocket.rotation.y = sgn * 0.35;
    rig.spine.add(pocket);
    outline(pocket, INK, 0.004);
  }

  // 左手斜握药剂试管
  const vial = new THREE.Group();
  const tube = new THREE.Mesh(cylGeo(0.034, 0.24, 14), PAINT('cgGlass', 0xe0f2fe));
  const liq = new THREE.Mesh(cylGeo(0.028, 0.14, 12), EMERALD_GLOW());
  liq.position.y = -0.035;
  const lip = new THREE.Mesh(geo('cgLip', () => new THREE.TorusGeometry(0.038, 0.008, 8, 18).rotateX(Math.PI / 2)), STEEL());
  lip.position.y = 0.12;
  const cork = new THREE.Mesh(cylGeo(0.026, 0.045, 10), PAINT('cgCork', 0xb45309));
  cork.position.y = 0.145;
  vial.add(tube, liq, lip, cork);
  outline(tube, INK, 0.005);
  vial.position.y = -0.03;
  vial.rotation.z = -0.45;
  rig.handL.add(vial);

  // 周身飘浮的药雾云团与小气泡（原稿特色）
  const clouds = new THREE.Group();
  clouds.position.y = RIG.hipY + 0.35;
  rig.root.add(clouds);
  st.cgClouds = [];
  const cloudMat = PAINT('cgMist', 0xd1fae5);
  const configs = [
    [-0.52, 0.22, 0.08, 1.0],
    [0.54, 0.34, -0.05, 1.15],
    [0.48, -0.08, 0.12, 0.82],
    [-0.44, -0.14, -0.06, 0.75],
  ];
  configs.forEach(([cx, cy, cz, sc], idx) => {
    const puff = new THREE.Group();
    puff.position.set(cx, cy, cz);
    for (const [ox, oy, rr] of [[-0.06, 0, 0.055], [0.02, 0.025, 0.068], [0.09, -0.01, 0.05]]) {
      const b = new THREE.Mesh(ballGeo(rr, 14, 10), cloudMat);
      b.position.set(ox * sc, oy * sc, 0);
      b.scale.z = 0.62;
      puff.add(b);
      outline(b, INK, 0.004);
    }
    clouds.add(puff);
    st.cgClouds.push({ puff, baseY: cy, phase: idx * 1.6 });
  });
}

function updateCG(st) {
  const t = st.time;
  for (const c of st.cgClouds) {
    c.puff.position.y = c.baseY + Math.sin(t * 1.9 + c.phase) * 0.055;
    c.puff.rotation.z = Math.sin(t * 1.3 + c.phase) * 0.08;
  }
}

/* ======================= 6. 窃取者 (普通 · DL · 原稿第2页右上) ======================= */

function buildDL(st) {
  const { rig } = st;
  const mask = new THREE.Mesh(
    geo('dlMask', () => new THREE.SphereGeometry(RIG.headR + 0.006, 40, 10, Math.PI / 2 - 1.08, 2.16, Math.PI / 2 - 0.19, 0.38)),
    PAINT('dlMask', 0x302b25, { side: THREE.DoubleSide }),
  );
  rig.head.add(mask);
  const knot = new THREE.Mesh(ballGeo(0.043, 14, 10), PAINT('dlMask', 0x302b25));
  knot.position.set(-0.17, 0.025, -0.085);
  rig.head.add(knot);

  const cape = new THREE.Mesh(
    geo('dlCape', () => {
      const sh = new THREE.Shape();
      sh.moveTo(-0.13, 0);
      sh.lineTo(0.13, 0);
      sh.lineTo(0.22, -0.7);
      sh.lineTo(0.1, -0.62);
      sh.lineTo(0.04, -0.94);
      sh.lineTo(-0.09, -0.8);
      sh.lineTo(-0.22, -1.08);
      sh.lineTo(-0.34, -0.76);
      sh.lineTo(-0.46, -0.88);
      sh.lineTo(-0.37, -0.3);
      sh.closePath();
      return new THREE.ShapeGeometry(sh);
    }),
    PAINT('dlCape', 0xb68116, { side: THREE.DoubleSide }),
  );
  cape.position.set(-0.015, RIG.torso - 0.035, -0.075);
  rig.spine.add(cape);
  st.dlCape = cape;

  // 原稿环绕战利品气泡环：十字、短刃、药水瓶、置换环
  const lootGroup = new THREE.Group();
  lootGroup.position.y = RIG.hipY + 0.44;
  rig.root.add(lootGroup);
  st.dlLoot = [];
  const positions = [
    [-0.56, 0.42, 0.05, 'plus'],
    [-0.64, 0.05, 0.08, 'blade'],
    [0.52, 0.28, -0.04, 'swap'],
    [0.48, -0.22, 0.08, 'vial'],
  ];
  positions.forEach(([lx, ly, lz, kind], idx) => {
    const bubble = new THREE.Group();
    bubble.position.set(lx, ly, lz);
    const ring = new THREE.Mesh(geo('dlLootRing', () => new THREE.TorusGeometry(0.13, 0.008, 8, 28)), GOLD());
    bubble.add(ring);
    if (kind === 'plus') {
      bubble.add(plus(0.13, 0.028, GOLD()));
    } else if (kind === 'blade') {
      const dg = new THREE.Mesh(geo('dlDagger', () => new THREE.ConeGeometry(0.032, 0.16, 4)), STEEL());
      dg.rotation.z = -0.4;
      bubble.add(dg);
    } else if (kind === 'vial') {
      const vl = new THREE.Mesh(cylGeo(0.024, 0.12, 10), EMERALD_GLOW());
      vl.rotation.z = 0.35;
      bubble.add(vl);
    } else {
      const sw = new THREE.Mesh(geo('dlSwap', () => new THREE.TorusGeometry(0.065, 0.011, 8, 20, Math.PI * 1.45)), AMBER_GLOW());
      bubble.add(sw);
    }
    lootGroup.add(bubble);
    st.dlLoot.push({ bubble, baseY: ly, phase: idx * 1.5 });
  });
}

function updateDL(st) {
  const t = st.time;
  st.dlCape.rotation.x = -0.06 + Math.sin(t * 1.7) * 0.025 - Math.min(st.speed, 5) * 0.018;
  st.dlCape.rotation.z = Math.sin(t * 1.15) * 0.025;
  for (const it of st.dlLoot) {
    it.bubble.position.y = it.baseY + Math.sin(t * 2.1 + it.phase) * 0.045;
    it.bubble.rotation.y = Math.sin(t * 1.2 + it.phase) * 0.28;
  }
}

/* ======================= 7. 投机者 (普通 · CHH · 原稿第2页右下) ======================= */

function buildCHH(st) {
  const { rig } = st;
  const earGeo = geo('chhEar', () => new THREE.ConeGeometry(0.073, 0.23, 4));
  const earMat = PAINT('chhEar', 0x513273);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, earMat);
    ear.position.set(side * 0.12, 0.205, -0.012);
    ear.rotation.z = -side * 0.25;
    ear.rotation.y = Math.PI / 4;
    rig.head.add(ear);
    outline(ear, INK, 0.005);
  }

  const grin = new THREE.Group();
  const dark = PAINT('chhMouth', 0x1b1028, { side: THREE.DoubleSide });
  const mouthMesh = new THREE.Mesh(
    geo('chhMouth', () => {
      const sh = new THREE.Shape();
      sh.moveTo(-0.058, 0.025);
      sh.quadraticCurveTo(0, 0.043, 0.058, 0.025);
      sh.lineTo(0.026, -0.035);
      sh.quadraticCurveTo(0, -0.052, -0.026, -0.035);
      sh.closePath();
      return new THREE.ShapeGeometry(sh);
    }),
    dark,
  );
  grin.add(mouthMesh);
  const fangGeo = geo('chhFang', () => {
    const sh = new THREE.Shape();
    sh.moveTo(-0.012, 0.018);
    sh.lineTo(0.012, 0.018);
    sh.lineTo(0, -0.018);
    close: sh.closePath();
    return new THREE.ShapeGeometry(sh);
  });
  for (const side of [-1, 1]) {
    const fang = new THREE.Mesh(fangGeo, PAINT('chhFang', 0xfff5df, { side: THREE.DoubleSide }));
    fang.position.set(side * 0.031, 0.013, 0.003);
    grin.add(fang);
  }
  rig.head.add(onHead(grin, 0, -0.06));

  // 原稿腰间暗金光环（印有 n%2==0 与 "No"）
  const orbitWrap = new THREE.Group();
  orbitWrap.position.y = RIG.hipY + 0.18;
  orbitWrap.rotation.z = -18 * DEG;
  rig.root.add(orbitWrap);
  const spin = new THREE.Group();
  orbitWrap.add(spin);
  const ring = new THREE.Mesh(geo('chhRing', () => new THREE.TorusGeometry(0.64, 0.016, 12, 120).rotateX(Math.PI / 2)), GOLD());
  spin.add(ring);
  const qGeo = geo('chhBadgeQ', () => new THREE.PlaneGeometry(0.32, 0.12));
  const t1 = new THREE.Mesh(qGeo, badgeTex('chhMod', 'n%2==0', 'rgba(27,16,40,0.9)', '#fde68a', '#c2a56a'));
  t1.position.set(0.64, 0.02, 0);
  t1.rotation.y = Math.PI / 2;
  const t2 = new THREE.Mesh(qGeo, badgeTex('chhNo', '"No"', 'rgba(27,16,40,0.9)', '#e9d5ff', '#a855f7'));
  t2.position.set(-0.64, -0.02, 0);
  t2.rotation.y = -Math.PI / 2;
  spin.add(t1, t2);
  st.chhSpin = spin;
}

/* ======================= 8. 后室者 (普通 · ZAH · 原稿第2页左下) ======================= */

let _zahFace = null;
function zahFaceTexture() {
  if (!_zahFace) {
    _zahFace = canvasTexture(256, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.font = '900 100px "Arial Black", "Segoe UI Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e8edf2';
      ctx.fillText('67', w / 2, h / 2 + 4);
    });
  }
  return _zahFace;
}

function buildZAH(st) {
  const { rig } = st;
  const furGeo = geo('zahFur', () => new THREE.ConeGeometry(0.055, 0.36, 5).rotateX(Math.PI));
  const darkFur = PAINT('zahFur', 0x343640);
  const silverFur = PAINT('zahFurSilver', 0x727985);
  st.zahFur = [];
  const addFur = (parent, x, y, z, scale, lean, phase, silver = false) => {
    const f = new THREE.Mesh(furGeo, silver ? silverFur : darkFur);
    f.position.set(x, y, z);
    f.scale.set(0.85 + (phase % 3) * 0.08, scale, 0.9);
    f.rotation.z = lean;
    parent.add(f);
    st.zahFur.push({ mesh: f, lean, phase });
  };

  for (let i = 0; i < 16; i++) {
    const a = lerp(0.88, TAU - 0.88, i / 15);
    addFur(rig.head, Math.sin(a) * 0.17, -0.055 - (i % 3) * 0.025, Math.cos(a) * 0.17, 1.05 + (i % 4) * 0.13, Math.sin(a) * 0.2, i * 0.7, i % 5 === 0);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    addFur(rig.spine, Math.sin(a) * 0.065, 0.39 - (i % 2) * 0.08, Math.cos(a) * 0.065, 1.1 + (i % 3) * 0.16, Math.sin(a) * 0.12, 12 + i, i % 6 === 0);
  }
  for (const [joint, sign] of [[rig.shoulderL, 1], [rig.shoulderR, -1], [rig.hipL, 1], [rig.hipR, -1]]) {
    addFur(joint, sign * 0.015, -0.18, -0.025, 0.9, -sign * 0.08, 25 + sign, false);
    addFur(joint, -sign * 0.025, -0.3, 0.02, 0.72, sign * 0.08, 28 + sign, true);
  }

  const face = new THREE.Mesh(
    geo('zahFace', () => new THREE.PlaneGeometry(0.255, 0.128)),
    mat('zahFace', () => new THREE.MeshBasicMaterial({ map: zahFaceTexture(), transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })),
  );
  rig.head.add(onHead(face, 0, -0.005));
}

function updateZAH(st) {
  for (const f of st.zahFur) f.mesh.rotation.z = f.lean + Math.sin(st.time * 1.6 + f.phase) * 0.025;
}

/* ======================= 9. 适应者 (普通 · WXZ · 原稿第3页 绿色系) ======================= */

function buildWXZ(st) {
  const { rig } = st;
  // 平顶圆筒帷帽（深绿圆顶盖 + 垂帘竖条）
  const hat = new THREE.Group();
  const topDisc = new THREE.Mesh(cylGeo(0.32, 0.036, 32), PAINT('wxzHatTop', 0x14532d));
  topDisc.position.y = 0.18;
  hat.add(topDisc);
  outline(topDisc, INK, 0.006);
  const botRing = new THREE.Mesh(geo('wxzHatRim', () => new THREE.TorusGeometry(0.31, 0.011, 8, 36).rotateX(Math.PI / 2)), PAINT('wxzRim', 0x166534));
  botRing.position.y = -0.11;
  hat.add(botRing);
  const barGeo = cylGeo(0.009, 0.29, 6);
  const barMat = PAINT('wxzVeilBar', 0x4ade80);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    // 正前方留出微透观察间隙，完全贴合原稿透出圆头竖帘感
    const bar = new THREE.Mesh(barGeo, barMat);
    bar.position.set(Math.sin(a) * 0.305, 0.035, Math.cos(a) * 0.305);
    hat.add(bar);
  }
  rig.head.add(hat);

  // 绿色系宽大三角形斗篷
  const poncho = buildRobeSkirt({ topR: 0.08, botR: 0.56, len: 0.9, y: 0.55, color: 0x15803d, key: 'wxzPoncho' });
  rig.spine.add(poncho);

  // 斜背巨型法杖/适应长棍（右上带双箍环，斜贯至左下）
  const rod = new THREE.Group();
  const pole = new THREE.Mesh(box(0.095, 1.72, 0.075), PAINT('wxzPole', 0x86efac));
  rod.add(pole);
  outline(pole, INK, 0.006);
  for (const yy of [0.64, 0.76]) {
    const band = new THREE.Mesh(box(0.112, 0.038, 0.092), PAINT('wxzBand', 0x14532d));
    band.position.y = yy;
    rod.add(band);
  }
  rod.position.set(0.02, 0.22, 0.14);
  rod.rotation.z = -0.78;
  rig.spine.add(rod);

  // 左右上下两枚悬浮绿色十字架 (+)
  const crosses = new THREE.Group();
  crosses.position.y = RIG.hipY + 0.42;
  rig.root.add(crosses);
  const cTop = plus(0.22, 0.058, EMERALD_GLOW());
  cTop.position.set(-0.56, 0.52, 0.06);
  const cBot = plus(0.22, 0.058, EMERALD_GLOW());
  cBot.position.set(0.56, -0.18, 0.06);
  crosses.add(cTop, cBot);
  st.wxzCrosses = [cTop, cBot];
}

function updateWXZ(st) {
  const t = st.time;
  st.wxzCrosses[0].position.y = 0.52 + Math.sin(t * 2.2) * 0.05;
  st.wxzCrosses[1].position.y = -0.18 + Math.cos(t * 2.2) * 0.05;
}

/* ======================= 10. 雷电法王·机房版 (普通 · LDFW · 存档兼容保留) ======================= */

function buildBoltGeo(key, radius = 0.58, jags = 18, amp = 0.065) {
  return geo(key, () => {
    const r = rng(key.length * 97 + 13);
    const pts = [];
    for (let i = 0; i < jags; i++) {
      const a = (i / jags) * TAU;
      const rr = radius + (r() - 0.5) * amp * 2;
      const yy = (r() - 0.5) * amp * 2.2;
      pts.push(new THREE.Vector3(Math.cos(a) * rr, yy, Math.sin(a) * rr));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 96, 0.011, 6, true);
  });
}

function buildZigzagBolt(key, points) {
  return geo(key, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 24, 0.022, 6, false));
}

function buildLDFW(st) {
  const { rig } = st;
  const coil = new THREE.Group();
  const base = new THREE.Mesh(cylGeo(0.12, 0.04, 20), DARK_STEEL());
  base.position.y = 0.02;
  coil.add(base);
  outline(base, INK, 0.005);
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(
      geo(`teslaRing${i}`, () => new THREE.TorusGeometry(0.095 - i * 0.02, 0.011, 8, 28).rotateX(Math.PI / 2)),
      CYAN_GLOW(),
    );
    ring.position.y = 0.055 + i * 0.042;
    coil.add(ring);
  }
  const spire = new THREE.Mesh(cylGeo(0.014, 0.16, 10), STEEL());
  spire.position.y = 0.1;
  const orb = new THREE.Mesh(ballGeo(0.042, 16, 12), CYAN_GLOW());
  orb.position.y = 0.2;
  coil.add(spire, orb);
  coil.position.y = RIG.headR * 0.88;
  rig.head.add(coil);
  st.ldfwOrb = orb;

  for (const side of [-1, 1]) {
    const boltEye = new THREE.Group();
    const b1 = new THREE.Mesh(box(0.068, 0.018, 0.012), CYAN_GLOW());
    b1.rotation.z = side * 0.32;
    const b2 = new THREE.Mesh(box(0.045, 0.015, 0.012), CYAN_GLOW());
    b2.position.set(side * 0.02, -0.018, 0);
    b2.rotation.z = -side * 0.45;
    boltEye.add(b1, b2);
    rig.head.add(onHead(boltEye, side * 0.072, 0.025));
  }
  rig.head.add(mouth([[-0.038, -0.004], [0, 0.008], [0.038, -0.004]], -0.078, 0.009, 'ldfwMouth'));

  const storm = new THREE.Group();
  storm.position.y = RIG.hipY + 0.32;
  rig.root.add(storm);
  const arcA = new THREE.Mesh(buildBoltGeo('ldfwBoltA', 0.62, 22, 0.07), CYAN_GLOW());
  arcA.rotation.z = 0.38;
  const arcB = new THREE.Mesh(buildBoltGeo('ldfwBoltB', 0.54, 20, 0.06), LINE(0xc8fbff));
  arcB.rotation.x = -0.44;
  storm.add(arcA, arcB);
  st.ldfwArcA = arcA;
  st.ldfwArcB = arcB;
}

function updateLDFW(st, dt) {
  const t = st.time;
  st.ldfwArcA.rotation.y += dt * 3.8;
  st.ldfwArcB.rotation.y -= dt * 4.6;
  st.ldfwArcA.scale.setScalar(0.88 + 0.22 * Math.sin(t * 28.0));
  st.ldfwOrb.scale.setScalar(0.92 + 0.16 * Math.sin(t * 9.5));
}

/* ======================= 限定级 1. 天罡倒转者 (QZL · 原稿第4页左上) ======================= */

function buildMoebiusGeo() {
  return geo('moebiusStrip', () => {
    const segU = 72;
    const segV = 8;
    const R = 0.23;
    const W = 0.055;
    const positions = [];
    const indices = [];
    for (let i = 0; i <= segU; i++) {
      const u = (i / segU) * TAU;
      for (let j = 0; j <= segV; j++) {
        const v = ((j / segV) - 0.5) * 2 * W;
        const hu = u * 0.5;
        const rr = R + v * Math.cos(hu);
        positions.push(rr * Math.cos(u), v * Math.sin(hu), rr * Math.sin(u));
      }
    }
    for (let i = 0; i < segU; i++) {
      for (let j = 0; j < segV; j++) {
        const a = i * (segV + 1) + j;
        const b = a + segV + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  });
}

function buildQZLLimited(st) {
  const { rig } = st;
  // 头顶莫比乌斯环 (原稿特别标注：→ 莫比乌斯环)
  const moebius = new THREE.Mesh(buildMoebiusGeo(), GOLD_DS());
  moebius.position.y = RIG.headR + 0.15;
  moebius.rotation.z = -0.14;
  rig.head.add(moebius);
  st.qzlMoebius = moebius;
  rig.head.add(mouth([[-0.042, 0.012], [0, -0.018], [0.042, 0.012]], -0.062, 0.0085, 'qzlLimSmile'));

  // 双肩羽翼披肩
  const mantle = buildFeatheredWings({ span: 0.72, layers: 2, feathers: 5, color: 0xfef3c7, tipColor: 0xf59e0b, key: 'qzlLim' });
  rig.spine.add(mantle);
  st.qzlMantle = mantle;

  // 左手高托时光沙漏
  const hg = new THREE.Group();
  for (const sy of [-0.14, 0.14]) {
    const cap = new THREE.Mesh(cylGeo(0.085, 0.022, 6), GOLD());
    cap.position.y = sy;
    hg.add(cap);
  }
  const cTop = new THREE.Mesh(geo('hgCone', () => new THREE.ConeGeometry(0.072, 0.13, 14)), CYAN_GLOW());
  cTop.position.y = 0.068;
  cTop.rotation.x = Math.PI;
  const cBot = new THREE.Mesh(geo('hgCone', () => new THREE.ConeGeometry(0.072, 0.13, 14)), GOLD());
  cBot.position.y = -0.068;
  hg.add(cTop, cBot);
  hg.position.set(0.04, -0.02, 0.08);
  rig.handL.add(hg);
  st.qzlHg = hg;

  // 右手垂挂怀表
  const watch = new THREE.Group();
  const chain = new THREE.Mesh(cylGeo(0.005, 0.14, 6), GOLD());
  chain.position.y = -0.07;
  const body = new THREE.Mesh(cylGeo(0.058, 0.022, 20), GOLD());
  body.rotation.x = Math.PI / 2;
  body.position.y = -0.17;
  const face = new THREE.Mesh(cylGeo(0.046, 0.025, 18), PAINT('watchFace', 0xffffff));
  face.rotation.x = Math.PI / 2;
  face.position.y = -0.17;
  const hand1 = new THREE.Mesh(box(0.008, 0.034, 0.03), LINE(0x111827));
  hand1.position.set(0, -0.158, 0);
  watch.add(chain, body, face, hand1);
  rig.handR.add(watch);
  st.qzlWatch = watch;
}

function updateQZLLimited(st, dt) {
  const t = st.time;
  st.qzlMoebius.rotation.y += dt * 1.4;
  st.qzlHg.rotation.y = Math.sin(t * 1.5) * 0.4;
  st.qzlWatch.rotation.z = Math.sin(t * 2.6) * 0.18;
  animateWings(st.qzlMantle, t, 1.5, 0.08);
}

/* ======================= 限定级 2. 凌乱者 (HYZ · 原稿第4页右上) ======================= */

function buildHYZLimited(st) {
  const { rig } = st;
  // 狂乱冲天焰发
  const hairGroup = new THREE.Group();
  const hMat = PAINT('hyzLimHair', 0xf97316);
  const hMat2 = PAINT('hyzLimHair2', 0xfbbf24);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU;
    const spike = new THREE.Mesh(geo('hyzFlameSpike', () => new THREE.ConeGeometry(0.045, 0.24, 5)), i % 2 === 0 ? hMat : hMat2);
    spike.position.set(Math.cos(a) * 0.13, RIG.headR * 0.85 + (i % 3) * 0.035, Math.sin(a) * 0.11);
    spike.rotation.z = -Math.cos(a) * 0.42;
    spike.rotation.x = Math.sin(a) * 0.3;
    hairGroup.add(spike);
    outline(spike, INK, 0.004);
  }
  rig.head.add(hairGroup);
  st.hyzHair = hairGroup;

  // 横展尖角披风
  const flareGeo = geo('hyzFlareCape', () => {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0.08);
    sh.quadraticCurveTo(0.45, 0.14, 0.92, 0.32);
    sh.quadraticCurveTo(0.58, -0.1, 0.18, -0.34);
    sh.lineTo(0, -0.24);
    sh.lineTo(-0.18, -0.34);
    sh.quadraticCurveTo(-0.58, -0.1, -0.92, 0.32);
    sh.quadraticCurveTo(-0.45, 0.14, 0, 0.08);
    return new THREE.ShapeGeometry(sh);
  });
  const cape = new THREE.Mesh(flareGeo, PAINT('hyzFlareMat', 0xc2410c, { side: THREE.DoubleSide }));
  cape.position.set(0, 0.52, -0.09);
  outline(cape, INK, 0.005);
  rig.spine.add(cape);
  st.hyzCape = cape;

  // 横持双头三叉长戟（一端三叉戟，另一端单刃枪尖）
  const polearm = new THREE.Group();
  const shaft = new THREE.Mesh(cylGeo(0.018, 1.88, 10), DARK_STEEL());
  shaft.rotation.z = Math.PI / 2;
  polearm.add(shaft);
  // 左端（+X）三叉戟头
  for (const offY of [-0.085, 0, 0.085]) {
    const prong = new THREE.Mesh(geo('tridentProng', () => new THREE.ConeGeometry(0.022, 0.24, 4)), AMBER_GLOW());
    prong.position.set(1.02 + (offY === 0 ? 0.05 : 0), offY, 0);
    prong.rotation.z = -Math.PI / 2;
    polearm.add(prong);
  }
  const crossBar = new THREE.Mesh(box(0.03, 0.2, 0.03), GOLD());
  crossBar.position.set(0.91, 0, 0);
  polearm.add(crossBar);
  // 右端（-X）流线枪刃
  const spearBlade = new THREE.Mesh(geo('spearTip', () => new THREE.ConeGeometry(0.038, 0.32, 4)), STEEL());
  spearBlade.position.set(-1.08, 0, 0);
  spearBlade.rotation.z = Math.PI / 2;
  polearm.add(spearBlade);
  polearm.position.set(0, 0.14, 0.18);
  polearm.rotation.z = -0.14;
  rig.spine.add(polearm);
  st.hyzPole = polearm;
}

function updateHYZLimited(st) {
  const t = st.time;
  st.hyzHair.rotation.y = Math.sin(t * 3.5) * 0.08;
  st.hyzCape.rotation.x = -0.06 + Math.sin(t * 2.2) * 0.06;
  st.hyzPole.rotation.z = -0.14 + Math.sin(t * 1.8) * 0.04;
}

/* ======================= 限定级 3. 空间拆卸者 (TSQ · 原稿第4页左下) ======================= */

function buildTSQLimited(st) {
  const { rig } = st;
  // 方块战术目镜
  const visor = new THREE.Mesh(box(0.11, 0.085, 0.035), CYAN_GLOW());
  outline(visor, INK, 0.005);
  rig.head.add(onHead(visor, 0.085, 0.02));

  // 扛肩巨型空间重炮 + 垂落能量缆带
  const cannon = new THREE.Group();
  const barrel = new THREE.Mesh(cylGeo(0.155, 1.38, 20), DARK_STEEL());
  cannon.add(barrel);
  outline(barrel, INK, 0.006);
  const muzzle = new THREE.Mesh(geo('tsqMuzzle', () => new THREE.TorusGeometry(0.16, 0.028, 10, 24).rotateX(Math.PI / 2)), CRIMSON_GLOW());
  muzzle.position.y = 0.69;
  const core = new THREE.Mesh(cylGeo(0.168, 0.26, 18), PAINT('tsqCanCore', 0x1e3a8a));
  core.position.y = -0.15;
  cannon.add(muzzle, core);
  cannon.position.set(0.18, 0.48, -0.02);
  cannon.rotation.z = 0.68;
  cannon.rotation.x = 0.15;
  rig.spine.add(cannon);

  // 身旁悬浮立式弹药舱（顶端露出一排弹头 + 侧提手）
  const pod = new THREE.Group();
  const podBody = new THREE.Mesh(cylGeo(0.135, 0.88, 18), PAINT('tsqPod', 0x334155));
  pod.add(podBody);
  outline(podBody, INK, 0.006);
  const handle = new THREE.Mesh(box(0.04, 0.34, 0.08), STEEL());
  handle.position.set(-0.16, 0.02, 0);
  pod.add(handle);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    const warhead = new THREE.Mesh(ballGeo(0.036, 10, 8), CRIMSON_GLOW());
    warhead.position.set(Math.cos(a) * 0.065, 0.45, Math.sin(a) * 0.065);
    pod.add(warhead);
  }
  pod.position.set(-0.44, 0.48, 0.12);
  rig.root.add(pod);
  st.tsqPod = pod;

  // 四周悬浮空间解构方块
  const cubes = new THREE.Group();
  cubes.position.y = RIG.hipY + 0.4;
  rig.root.add(cubes);
  st.tsqCubes = [];
  const cCoords = [
    [0.58, 0.42, 0.16, 0.12],
    [0.72, -0.08, -0.1, 0.15],
    [-0.64, 0.32, 0.12, 0.11],
    [-0.58, -0.22, 0.2, 0.14],
    [0.36, 0.72, -0.12, 0.09],
  ];
  cCoords.forEach(([cx, cy, cz, sz], idx) => {
    const cb = new THREE.Mesh(box(sz, sz, sz), idx % 2 === 0 ? CYAN_GLOW() : CRIMSON_GLOW());
    cb.position.set(cx, cy, cz);
    outline(cb, INK, 0.004);
    cubes.add(cb);
    st.tsqCubes.push({ cb, baseY: cy, phase: idx * 1.3 });
  });
}

function updateTSQLimited(st, dt) {
  const t = st.time;
  st.tsqPod.position.y = 0.48 + Math.sin(t * 2.1) * 0.035;
  for (const c of st.tsqCubes) {
    c.cb.rotation.x += dt * 1.5;
    c.cb.rotation.y += dt * 2.1;
    c.cb.position.y = c.baseY + Math.sin(t * 2.4 + c.phase) * 0.05;
  }
}

/* ======================= 限定级 4. 爆破者 (CZY · 原稿第4页右下) ======================= */

function buildCZYLimited(st) {
  const { rig } = st;
  // 斜纹护目眼罩 + 坏笑
  const blindfold = new THREE.Mesh(
    geo('czyVisorBand', () => new THREE.SphereGeometry(RIG.headR + 0.008, 32, 8, Math.PI / 2 - 1.25, 2.5, Math.PI / 2 - 0.22, 0.42)),
    PAINT('czyBlind', 0x27272a, { side: THREE.DoubleSide }),
  );
  rig.head.add(blindfold);
  rig.head.add(mouth([[-0.035, -0.004], [0.01, -0.01], [0.048, 0.014]], -0.075, 0.0085, 'czySmirk'));

  // 斜挎炸药腰带 + 右手遥控引爆器
  const strap = new THREE.Mesh(box(0.09, 0.68, 0.14), PAINT('czyStrap', 0x7c2d12));
  strap.position.set(0, 0.3, 0);
  strap.rotation.z = 0.52;
  rig.spine.add(strap);
  const det = new THREE.Group();
  const detBox = new THREE.Mesh(box(0.065, 0.11, 0.04), DARK_STEEL());
  const detBtn = new THREE.Mesh(cylGeo(0.018, 0.03, 10), CRIMSON_GLOW());
  detBtn.position.y = 0.068;
  det.add(detBox, detBtn);
  det.position.y = -0.04;
  rig.handR.add(det);

  // 背后两只系绳气球：一只印 TNT，一只印 404
  const balloons = new THREE.Group();
  balloons.position.set(-0.24, 0.55, -0.08);
  rig.spine.add(balloons);
  st.czyBalloons = [];
  const bSpecs = [
    [-0.18, 0.72, 0xef4444, 'TNT'],
    [0.12, 0.88, 0xf59e0b, '404'],
  ];
  bSpecs.forEach(([bx, by, col, txt], idx) => {
    const bg = new THREE.Group();
    bg.position.set(bx, by, 0);
    const sph = new THREE.Mesh(ballGeo(0.17, 18, 14), PAINT(`bal|${txt}`, col));
    sph.scale.y = 1.18;
    outline(sph, INK, 0.005);
    const tag = new THREE.Mesh(geo('balTagQ', () => new THREE.PlaneGeometry(0.22, 0.11)), badgeTex(`bal|${txt}`, txt, 'rgba(0,0,0,0.65)', '#fffbeb'));
    tag.position.z = 0.175;
    const cord = new THREE.Mesh(cylGeo(0.004, by, 6), LINE(0xd4d4d8));
    cord.position.y = -by / 2 - 0.1;
    bg.add(sph, tag, cord);
    balloons.add(bg);
    st.czyBalloons.push({ bg, baseY: by, phase: idx * 1.9 });
  });

  // 脚边骷髅炸弹 + 空中爆炸星芒
  const bomb = new THREE.Group();
  const bSphere = new THREE.Mesh(ballGeo(0.18, 18, 14), PAINT('skullBomb', 0x18181b));
  outline(bSphere, INK, 0.006);
  const skullTag = new THREE.Mesh(geo('skullQ', () => new THREE.PlaneGeometry(0.24, 0.14)), badgeTex('skullFace', '☠', 'rgba(24,24,27,0.1)', '#f8fafc'));
  skullTag.position.z = 0.182;
  const fuse = new THREE.Mesh(cylGeo(0.012, 0.14, 8), PAINT('fuse', 0xd97706));
  fuse.position.set(0.03, 0.21, 0);
  fuse.rotation.z = -0.35;
  const spark = star4(0.09, 0.025, AMBER_GLOW());
  spark.position.set(0.06, 0.28, 0);
  bomb.add(bSphere, skullTag, fuse, spark);
  bomb.position.set(0.48, 0.22, 0.16);
  rig.root.add(bomb);
  st.czySpark = spark;

  const blast = star4(0.24, 0.065, CRIMSON_GLOW());
  blast.position.set(0.46, 1.18, 0.12);
  rig.root.add(blast);
  st.czyBlast = blast;
}

function updateCZYLimited(st, dt) {
  const t = st.time;
  for (const b of st.czyBalloons) {
    b.bg.position.y = b.baseY + Math.sin(t * 2.0 + b.phase) * 0.045;
    b.bg.rotation.z = Math.sin(t * 1.4 + b.phase) * 0.07;
  }
  st.czySpark.rotation.z += dt * 8.0;
  st.czyBlast.scale.setScalar(0.85 + 0.25 * Math.sin(t * 6.5));
  st.czyBlast.rotation.z -= dt * 1.8;
}

/* ======================= 限定级 5. 音波释放者 (QL · 原稿第5页右上) ======================= */

function buildQLLimited(st) {
  const { rig } = st;
  rig.head.add(buildHaloRing(0.2, 0.014, CYAN_GLOW(), -0.2, 0.1));

  // 头戴式耳机 + 酷墨镜
  const band = new THREE.Mesh(geo('qlHeadBand', () => new THREE.TorusGeometry(RIG.headR + 0.02, 0.018, 10, 28, Math.PI)), DARK_STEEL());
  rig.head.add(band);
  for (const sgn of [-1, 1]) {
    const cup = new THREE.Mesh(cylGeo(0.068, 0.045, 16), CYAN_GLOW());
    cup.rotation.z = Math.PI / 2;
    cup.position.set(sgn * (RIG.headR + 0.02), 0.01, 0);
    rig.head.add(cup);
    outline(cup, INK, 0.004);
    const lens = new THREE.Mesh(box(0.095, 0.055, 0.02), PAINT('qlShade', 0x090d16));
    rig.head.add(onHead(lens, sgn * 0.075, 0.02));
  }

  // 斜立舞台麦克风支架
  const micStand = new THREE.Group();
  const pole = new THREE.Mesh(cylGeo(0.013, 1.52, 10), STEEL());
  const micHead = new THREE.Mesh(ballGeo(0.052, 14, 12), CYAN_GLOW());
  micHead.scale.y = 1.3;
  micHead.position.y = 0.78;
  micStand.add(pole, micHead);
  micStand.position.set(-0.24, 0.74, 0.22);
  micStand.rotation.z = -0.22;
  rig.root.add(micStand);

  // 背后 8 枚放射状声波菱晶翼
  const shards = new THREE.Group();
  shards.position.set(0, 0.48, -0.09);
  rig.spine.add(shards);
  st.qlShards = [];
  const shGeo = geo('qlCrystalShard', () => new THREE.OctahedronGeometry(1));
  for (const sgn of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const ang = lerp(0.38, -0.52, i / 3);
      const cry = new THREE.Mesh(shGeo, i % 2 === 0 ? CYAN_GLOW() : VIOLET_GLOW());
      cry.scale.set(0.34, 0.055, 0.035);
      const dist = 0.56 + (i % 2) * 0.12;
      cry.position.set(sgn * Math.cos(ang) * dist, Math.sin(ang) * dist, 0);
      cry.rotation.z = sgn * ang;
      outline(cry, INK, 0.004);
      shards.add(cry);
      st.qlShards.push({ cry, baseDist: dist, sgn, ang, phase: i * 0.9 });
    }
  }

  // 脚边跳动的 3D 音频频谱柱
  const eq = new THREE.Group();
  rig.root.add(eq);
  st.qlBars = [];
  for (let i = 0; i < 10; i++) {
    const a = lerp(-2.3, 2.3, i / 9);
    const bar = new THREE.Mesh(box(0.075, 0.32, 0.075), i % 2 === 0 ? CYAN_GLOW() : VIOLET_GLOW());
    bar.position.set(Math.sin(a) * 0.55, 0.16, Math.cos(a) * 0.48 - 0.08);
    outline(bar, INK, 0.004);
    eq.add(bar);
    st.qlBars.push({ bar, phase: i * 0.75 });
  }
}

function updateQLLimited(st) {
  const t = st.time;
  for (const b of st.qlBars) {
    const sy = 0.45 + 0.95 * Math.abs(Math.sin(t * 6.2 + b.phase));
    b.bar.scale.y = sy;
    b.bar.position.y = 0.16 * sy;
  }
  for (const s of st.qlShards) {
    const d = s.baseDist + Math.sin(t * 4.5 + s.phase) * 0.045;
    s.cry.position.set(s.sgn * Math.cos(s.ang) * d, Math.sin(s.ang) * d, 0);
  }
}

/* ======================= 限定级 6. 长存者 (WXZ · 原稿第5页左下) ======================= */

function buildWXZLimited(st) {
  const { rig } = st;
  rig.head.add(buildHaloRing(0.24, 0.015, EMERALD_GLOW(), -0.45, 0.12));

  // 暗影兜帽遮面 + 长袍下摆
  const hood = new THREE.Mesh(
    geo('wxzLimHood', () => new THREE.SphereGeometry(RIG.headR + 0.02, 24, 18, 0, TAU, 0, Math.PI * 0.68)),
    PAINT('wxzDarkHood', 0x0f172a, { side: THREE.DoubleSide }),
  );
  hood.rotation.x = 0.25;
  rig.head.add(hood);
  const veil = new THREE.Mesh(box(0.24, 0.16, 0.02), PAINT('wxzVeil', 0x1e293b));
  rig.head.add(onHead(veil, 0, -0.02));
  rig.spine.add(buildRobeSkirt({ topR: 0.09, botR: 0.44, len: 0.95, y: 0.5, color: 0x064e3b, key: 'wxzLimRobe' }));

  // 垂挂图论节点链条的双翼（o-o-o 树链悬摆）
  const wings = new THREE.Group();
  wings.position.set(0, 0.52, -0.08);
  rig.spine.add(wings);
  st.wxzChains = [];
  for (const sgn of [-1, 1]) {
    const arch = new THREE.Mesh(
      geo('wxzArchArm', () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.45, 0.12, 0),
        new THREE.Vector3(0.95, 0.04, 0),
      ]), 18, 0.018, 8, false)),
      EMERALD_GLOW(),
    );
    if (sgn < 0) arch.scale.x = -1;
    wings.add(arch);
    for (let c = 0; c < 4; c++) {
      const cx = sgn * (0.24 + c * 0.21);
      const chain = new THREE.Group();
      chain.position.set(cx, 0.06, 0);
      const nodes = 3 + (c % 2);
      const line = new THREE.Mesh(cylGeo(0.006, nodes * 0.17, 6), DARK_STEEL());
      line.position.y = -(nodes * 0.17) / 2;
      chain.add(line);
      for (let n = 1; n <= nodes; n++) {
        const nd = new THREE.Mesh(ballGeo(0.028, 10, 8), n === nodes ? EMERALD_GLOW() : GOLD());
        nd.position.y = -n * 0.17;
        outline(nd, INK, 0.004);
        chain.add(nd);
      }
      wings.add(chain);
      st.wxzChains.push({ chain, phase: c * 0.8 + sgn });
    }
  }
}

function updateWXZLimited(st) {
  const t = st.time;
  for (const c of st.wxzChains) {
    c.chain.rotation.z = Math.sin(t * 2.0 + c.phase) * 0.12;
  }
}

/* ======================= 限定级 7. 雷电法王 (CHH · 原稿第5页右下) ======================= */

function buildCHHLimited(st) {
  const { rig } = st;
  // 皇冠 + 侧脸雷纹
  const crown = buildCrownMesh({ rTop: 0.12, rBot: 0.135, h: 0.06, points: 3, spikeH: 0.11, tipMat: CYAN_GLOW() });
  crown.position.y = RIG.headR * 0.8;
  rig.head.add(crown);
  const scar = new THREE.Mesh(box(0.075, 0.02, 0.015), CYAN_GLOW());
  rig.head.add(onHead(scar, 0.12, -0.02, -0.5));

  // 分叉雷电披风尾摆
  for (const sgn of [-1, 1]) {
    const tail = new THREE.Mesh(
      geo('chhTailCape', () => {
        const sh = new THREE.Shape();
        sh.moveTo(0, 0);
        sh.quadraticCurveTo(0.35, -0.1, 0.55, -0.78);
        sh.lineTo(0.22, -0.86);
        sh.quadraticCurveTo(0.12, -0.35, 0, -0.2);
        sh.closePath();
        return new THREE.ShapeGeometry(sh);
      }),
      PAINT('chhLimCape', 0x312e81, { side: THREE.DoubleSide }),
    );
    tail.position.set(sgn * 0.05, 0.45, -0.09);
    if (sgn < 0) tail.scale.x = -1;
    rig.spine.add(tail);
  }

  // 巨型赛博雷电镰刀（刀身刻 000 + 外弧悬浮 24/HIL 铭牌）
  const scythe = new THREE.Group();
  const shaft = new THREE.Mesh(cylGeo(0.022, 1.92, 12), DARK_STEEL());
  scythe.add(shaft);
  const blade = new THREE.Mesh(
    geo('chhScytheBlade', () => {
      const sh = new THREE.Shape();
      sh.moveTo(0, 0.72);
      sh.lineTo(0.68, 1.04);
      sh.lineTo(0.76, 0.82);
      sh.quadraticCurveTo(0.35, 0.68, 0, 0.52);
      sh.closePath();
      return new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: false });
    }),
    CYAN_GLOW(),
  );
  blade.position.z = -0.011;
  outline(blade, INK, 0.005);
  scythe.add(blade);
  const tag000 = new THREE.Mesh(geo('scythe000Q', () => new THREE.PlaneGeometry(0.26, 0.11)), badgeTex('sc000', '000', 'rgba(15,23,42,0.88)', '#67e8f9', '#38bdf8'));
  tag000.position.set(0.42, 0.84, 0.03);
  tag000.rotation.z = 0.35;
  const tag24 = new THREE.Mesh(geo('scythe24Q', () => new THREE.PlaneGeometry(0.24, 0.14)), badgeTex('sc24', '24·HIL', 'rgba(30,27,75,0.9)', '#fde047', '#facc15'));
  tag24.position.set(0.72, 0.42, 0.03);
  scythe.add(tag000, tag24);
  scythe.position.set(0.08, 0.18, 0.15);
  scythe.rotation.z = 0.55;
  rig.spine.add(scythe);

  // 周身劈落的三道立体闪电
  const bolts = new THREE.Group();
  bolts.position.y = RIG.hipY + 0.3;
  rig.root.add(bolts);
  const b1 = new THREE.Mesh(buildZigzagBolt('chhZ1', [[0.55, 0.65, 0.1], [0.42, 0.32, 0.1], [0.58, 0.25, 0.1], [0.44, -0.18, 0.1]]), CYAN_GLOW());
  const b2 = new THREE.Mesh(buildZigzagBolt('chhZ2', [[-0.58, 0.55, 0.05], [-0.44, 0.26, 0.05], [-0.6, 0.18, 0.05], [-0.46, -0.22, 0.05]]), AMBER_GLOW());
  bolts.add(b1, b2);
  st.chhBolts = bolts;
}

function updateCHHLimited(st) {
  const t = st.time;
  st.chhBolts.position.y = RIG.hipY + 0.3 + Math.sin(t * 14.0) * 0.03;
}

/* ======================= 神明级 1. 相思者 (QZL · 原稿第6页左上) ======================= */

function buildGodQZL(st) {
  const { rig } = st;
  // 鹿角星芒神冠 + 悬星
  const tiara = new THREE.Group();
  for (const sgn of [-1, 1]) {
    const horn = new THREE.Mesh(geo('qzlGodAntler', () => new THREE.TorusGeometry(0.16, 0.016, 8, 20, Math.PI * 0.75)), GOLD());
    horn.position.set(sgn * 0.14, 0.12, 0.02);
    horn.rotation.z = sgn * 0.6;
    tiara.add(horn);
  }
  const topStar = star4(0.13, 0.032, GOLD());
  topStar.position.y = 0.34;
  tiara.add(topStar);
  rig.head.add(tiara);
  st.qzlGodStar = topStar;

  rig.spine.add(buildRobeSkirt({ topR: 0.1, botR: 0.46, len: 0.92, y: 0.54, color: 0x312e81, key: 'godQzlRobe' }));

  // 右手弯月法杖
  const staff = new THREE.Group();
  const shaft = new THREE.Mesh(cylGeo(0.018, 1.46, 12), GOLD());
  const moon = new THREE.Mesh(geo('qzlMoon', () => new THREE.TorusGeometry(0.16, 0.028, 10, 28, Math.PI * 1.35)), CYAN_GLOW());
  moon.position.y = 0.82;
  moon.rotation.z = 0.6;
  staff.add(shaft, moon);
  staff.rotation.z = 0.18;
  rig.handR.add(staff);

  // 左手托举烈阳日轮
  const sun = new THREE.Group();
  const core = new THREE.Mesh(ballGeo(0.12, 18, 14), AMBER_GLOW());
  sun.add(core);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const ray = new THREE.Mesh(geo('sunRay', () => new THREE.ConeGeometry(0.028, 0.08, 4)), GOLD());
    ray.position.set(Math.cos(a) * 0.185, Math.sin(a) * 0.185, 0);
    ray.rotation.z = a - Math.PI / 2;
    sun.add(ray);
  }
  sun.position.set(0.08, 0.12, 0.14);
  rig.handL.add(sun);
  st.qzlSun = sun;
}

function updateGodQZL(st, dt) {
  st.qzlSun.rotation.z += dt * 1.4;
  st.qzlGodStar.rotation.y += dt * 2.0;
}

/* ======================= 神明级 2. 炮手 (HYZ · 原稿第6页右上) ======================= */

function buildGodHYZ(st) {
  const { rig } = st;
  const crown = buildCrownMesh({ rTop: 0.115, rBot: 0.13, h: 0.05, points: 4, spikeH: 0.08 });
  crown.position.y = RIG.headR * 0.82;
  rig.head.add(crown);
  const eyeFlare = new THREE.Mesh(box(0.13, 0.075, 0.03), AMBER_GLOW());
  rig.head.add(onHead(eyeFlare, -0.09, 0.02, -0.2));
  rig.spine.add(buildRobeSkirt({ topR: 0.1, botR: 0.36, len: 0.88, y: 0.5, color: 0x7c2d12, key: 'godHyzCoat' }));

  // 左右双联悬浮巨型重炮柱 + 悬浮能量球
  st.hyzTurrets = [];
  for (const sgn of [-1, 1]) {
    const tur = new THREE.Group();
    const pillar = new THREE.Mesh(cylGeo(0.18, 1.36, 20), DARK_STEEL());
    outline(pillar, INK, 0.006);
    const ring = new THREE.Mesh(geo('turRing', () => new THREE.TorusGeometry(0.19, 0.022, 10, 24).rotateX(Math.PI / 2)), AMBER_GLOW());
    ring.position.y = 0.68;
    const orb = new THREE.Mesh(ballGeo(0.13, 16, 12), AMBER_GLOW());
    orb.position.y = 0.96;
    tur.add(pillar, ring, orb);
    tur.position.set(sgn * 0.66, 0.82, -0.08);
    rig.root.add(tur);
    st.hyzTurrets.push({ tur, orb, sgn });
  }
}

function updateGodHYZ(st) {
  const t = st.time;
  for (const tr of st.hyzTurrets) {
    tr.tur.position.y = 0.82 + Math.sin(t * 2.2 + tr.sgn) * 0.06;
    tr.orb.scale.setScalar(0.9 + 0.18 * Math.sin(t * 5.0 + tr.sgn));
  }
}

/* ======================= 神明级 3. 诡·辩·家 (TSQ · 原稿第6页左下) ======================= */

function buildGodTSQ(st) {
  const { rig } = st;
  rig.head.add(buildHaloRing(0.23, 0.015, GOLD(), 0.35, 0.1));
  const monocle = new THREE.Mesh(box(0.095, 0.085, 0.024), CRIMSON_GLOW());
  rig.head.add(onHead(monocle, 0.085, 0.015));
  rig.spine.add(buildRobeSkirt({ topR: 0.1, botR: 0.28, len: 0.56, y: 0.38, color: 0x1e293b, key: 'godTsqVest' }));

  // 杵地直立巨剑
  const gs = buildSword(STEEL(), GOLD());
  gs.position.set(-0.34, 0.72, 0.18);
  rig.root.add(gs);

  // 肩后延伸机械钥匙折臂
  const arm = new THREE.Group();
  const beam = new THREE.Mesh(box(0.07, 0.78, 0.05), GOLD());
  beam.position.set(-0.28, 0.36, 0);
  beam.rotation.z = 0.62;
  const keyHead = new THREE.Mesh(geo('tsqKeyRing', () => new THREE.TorusGeometry(0.09, 0.02, 8, 20)), CRIMSON_GLOW());
  keyHead.position.set(-0.56, 0.66, 0);
  arm.add(beam, keyHead);
  arm.position.set(0, 0.45, -0.08);
  rig.spine.add(arm);

  // 右侧黑曜十字裂星
  const abyss = star4(0.42, 0.085, CRIMSON_GLOW());
  abyss.position.set(0.62, 1.32, 0.05);
  rig.root.add(abyss);
  st.tsqAbyss = abyss;
}

function updateGodTSQ(st, dt) {
  st.tsqAbyss.rotation.z += dt * 1.1;
  st.tsqAbyss.scale.setScalar(0.92 + 0.14 * Math.sin(st.time * 3.6));
}

/* ======================= 神明级 4. 潜伏者·盲神 (LZH · 原稿第7页左上) ======================= */

function buildGodLZH(st) {
  const { rig } = st;
  // 宽檐斜月神帽 + 斜眼罩
  const crescentHat = new THREE.Mesh(geo('lzhHat', () => new THREE.ConeGeometry(0.46, 0.28, 24)), PAINT('lzhHatM', 0x1e1b4b));
  crescentHat.position.y = 0.18;
  crescentHat.rotation.z = -0.18;
  outline(crescentHat, INK, 0.006);
  rig.head.add(crescentHat);
  const patch = new THREE.Mesh(box(0.24, 0.065, 0.025), PAINT('lzhPatch', 0x090d16));
  rig.head.add(onHead(patch, 0.03, 0.02, -0.35));
  const eye = new THREE.Mesh(ballGeo(0.03, 10, 8), VIOLET_GLOW());
  rig.head.add(onHead(eye, -0.08, 0.01));

  rig.spine.add(buildRobeSkirt({ topR: 0.1, botR: 0.4, len: 0.9, y: 0.5, color: 0x1e1b4b, key: 'lzhCoat' }));
  st.lzhWings = buildFeatheredWings({ span: 0.96, layers: 3, feathers: 6, color: 0x312e81, tipColor: 0xc084fc, key: 'lzh' });
  rig.spine.add(st.lzhWings);

  // 星芒羽翼神杖
  const staff = new THREE.Group();
  const pole = new THREE.Mesh(cylGeo(0.018, 1.65, 10), GOLD());
  const headStar = star4(0.2, 0.048, VIOLET_GLOW());
  headStar.position.y = 0.88;
  staff.add(pole, headStar);
  staff.position.set(-0.52, 0.95, 0.1);
  rig.root.add(staff);
  st.lzhStaff = staff;
}

function updateGodLZH(st) {
  const t = st.time;
  animateWings(st.lzhWings, t, 1.7, 0.13);
  st.lzhStaff.position.y = 0.95 + Math.sin(t * 2.3) * 0.06;
}

/* ======================= 神明级 5. 天罚者 (QL · 原稿第7页右上) ======================= */

function buildGodQL(st) {
  const { rig } = st;
  const halo = buildHaloRing(0.28, 0.018, GOLD(), 0, 0);
  rig.head.add(halo);
  const crown = buildCrownMesh({ rTop: 0.13, rBot: 0.14, h: 0.055, points: 3, spikeH: 0.11, tipMat: CYAN_GLOW() });
  crown.position.y = RIG.headR + 0.13;
  rig.head.add(crown);

  rig.spine.add(buildRobeSkirt({ topR: 0.1, botR: 0.62, len: 0.96, y: 0.54, color: 0xf8fafc, key: 'godQlGown' }));

  // 右手天罚弯刀
  const sabre = new THREE.Mesh(box(0.045, 0.58, 0.09), GOLD());
  sabre.position.y = -0.22;
  sabre.rotation.x = 0.55;
  rig.handR.add(sabre);

  // 左手日蚀神环巨杖
  const staff = new THREE.Group();
  const shaft = new THREE.Mesh(cylGeo(0.02, 1.85, 12), GOLD());
  const ring = new THREE.Mesh(geo('qlSunRing', () => new THREE.TorusGeometry(0.22, 0.022, 10, 32)), GOLD());
  ring.position.y = 0.98;
  const sun = new THREE.Mesh(ballGeo(0.13, 16, 12), AMBER_GLOW());
  sun.position.y = 0.98;
  staff.add(shaft, ring, sun);
  staff.rotation.z = -0.26;
  rig.handL.add(staff);
  st.qlSun = ring;
}

function updateGodQL(st, dt) {
  st.qlSun.rotation.z += dt * 1.5;
}

/* ======================= 神明级 6. 不灭之神 (WXZ · 原稿第7页左下) ======================= */

function buildGodWXZ(st) {
  const { rig } = st;
  rig.head.add(buildHaloRing(0.2, 0.015, EMERALD_GLOW(), 0.12, 0.06));
  rig.spine.add(buildRobeSkirt({ topR: 0.11, botR: 0.48, len: 0.92, y: 0.52, color: 0x065f46, key: 'godWxzHaori' }));

  // 环绕周身的不灭符文火莲穹顶（10 枚悬浮灵焰碎晶）
  const dome = new THREE.Group();
  dome.position.y = RIG.hipY + 0.35;
  rig.root.add(dome);
  st.wxzFlames = [];
  const fGeo = geo('wxzLotusFlame', () => new THREE.OctahedronGeometry(0.075));
  for (let i = 0; i < 10; i++) {
    const a = lerp(-Math.PI * 0.85, Math.PI * 0.85, i / 9);
    const fl = new THREE.Mesh(fGeo, i % 2 === 0 ? EMERALD_GLOW() : GOLD());
    fl.position.set(Math.sin(a) * 0.78, Math.cos(a) * 0.72, -0.08);
    outline(fl, INK, 0.004);
    dome.add(fl);
    st.wxzFlames.push({ fl, a, phase: i * 0.7 });
  }
}

function updateGodWXZ(st, dt) {
  const t = st.time;
  for (const f of st.wxzFlames) {
    const r = 0.78 + Math.sin(t * 2.4 + f.phase) * 0.05;
    f.fl.position.set(Math.sin(f.a) * r, Math.cos(f.a) * (r * 0.92), -0.08);
    f.fl.rotation.y += dt * 2.5;
  }
}

/* ======================= 神明级 7. 木偶师 (CHH · 原稿第7页右下) ======================= */

function buildGodCHH(st) {
  const { rig } = st;
  // 机械礼帽神冠 + 面具
  const topHat = new THREE.Mesh(cylGeo(0.15, 0.18, 20), PAINT('chhTopHat', 0x3b0764));
  topHat.position.y = RIG.headR + 0.06;
  outline(topHat, INK, 0.005);
  rig.head.add(topHat);
  const mask = new THREE.Mesh(box(0.24, 0.09, 0.03), VIOLET_GLOW());
  rig.head.add(onHead(mask, 0, 0.01));
  rig.spine.add(buildRobeSkirt({ topR: 0.12, botR: 0.5, len: 0.88, y: 0.52, color: 0x4c1d95, key: 'godChhCape' }));

  // 身前悬浮受控 3D 小木偶替身 + 发光提线
  const doll = new THREE.Group();
  const dHead = new THREE.Mesh(ballGeo(0.11, 16, 12), PAINT('dollHead', 0xe9d5ff));
  dHead.position.y = 0.44;
  outline(dHead, INK, 0.005);
  for (const sgn of [-1, 1]) {
    const ear = new THREE.Mesh(geo('dollEar', () => new THREE.ConeGeometry(0.038, 0.13, 4)), PAINT('dollEarM', 0xc084fc));
    ear.position.set(sgn * 0.13, 0.46, 0);
    ear.rotation.z = -sgn * 1.15;
    doll.add(ear);
  }
  const dBody = buildRobeSkirt({ topR: 0.05, botR: 0.18, len: 0.34, y: 0.34, color: 0x6d28d9, key: 'dollRobe' });
  doll.add(dHead, dBody);
  for (const sgn of [-1, 1]) {
    const thread = new THREE.Mesh(cylGeo(0.004, 0.62, 6), VIOLET_GLOW());
    thread.position.set(sgn * 0.18, 0.72, -0.08);
    thread.rotation.z = -sgn * 0.18;
    doll.add(thread);
  }
  doll.position.set(0, 0.18, 0.42);
  rig.root.add(doll);
  st.chhDoll = doll;
}

function updateGodCHH(st) {
  const t = st.time;
  st.chhDoll.position.y = 0.18 + Math.sin(t * 2.8) * 0.06;
  st.chhDoll.rotation.z = Math.sin(t * 1.9) * 0.1;
}

/* ======================= 神明级 8. 破译者·黑客之神 (ZHC · 原稿第8页左上) ======================= */

function buildGodZHC(st) {
  const { rig } = st;
  // 恶魔双角黑客连帽衫
  const hood = new THREE.Mesh(
    geo('zhcHood', () => new THREE.SphereGeometry(RIG.headR + 0.022, 24, 18, 0, TAU, 0, Math.PI * 0.64)),
    PAINT('zhcHoodM', 0x0f172a, { side: THREE.DoubleSide }),
  );
  hood.rotation.x = 0.22;
  rig.head.add(hood);
  for (const sgn of [-1, 1]) {
    const horn = new THREE.Mesh(geo('zhcHorn', () => new THREE.ConeGeometry(0.045, 0.19, 6)), EMERALD_GLOW());
    horn.position.set(sgn * 0.13, 0.21, 0.04);
    horn.rotation.z = -sgn * 0.28;
    rig.head.add(horn);
    outline(horn, INK, 0.004);
  }

  // 恶魔蝙蝠巨翼
  st.zhcWings = buildBatWings({ span: 0.92, color: 0x0f172a, ribMat: EMERALD_GLOW(), key: 'zhc' });
  rig.spine.add(st.zhcWings);

  // 悬浮全息终端监控大屏 + 左手密码魔方
  const screen = new THREE.Mesh(
    geo('zhcHoloScreen', () => new THREE.PlaneGeometry(0.62, 0.36)),
    badgeTex('zhcTerm', 'ROOT://0xAC', 'rgba(6,78,59,0.86)', '#4ade80', '#10b981'),
  );
  screen.position.set(0.56, 0.72, 0.24);
  screen.rotation.y = -0.35;
  rig.root.add(screen);
  st.zhcScreen = screen;

  const cube = new THREE.Mesh(box(0.16, 0.16, 0.16), EMERALD_GLOW());
  cube.position.set(0, -0.06, 0.08);
  outline(cube, INK, 0.004);
  rig.handL.add(cube);
  st.zhcCube = cube;
}

function updateGodZHC(st, dt) {
  const t = st.time;
  animateWings(st.zhcWings, t, 1.9, 0.12);
  st.zhcCube.rotation.x += dt * 1.8;
  st.zhcCube.rotation.y += dt * 2.2;
  st.zhcScreen.position.y = 0.72 + Math.sin(t * 2.4) * 0.045;
}

/* ======================= 神明级 9. 夺权者 (YJY · 原稿第8页右上) ======================= */

function buildCatCompanion(color = 0xfef3c7, accent = 0xf472b6) {
  const cat = new THREE.Group();
  const body = new THREE.Mesh(ballGeo(0.11, 14, 12), PAINT(`catB|${color}`, color));
  body.scale.y = 1.15;
  body.position.y = 0.11;
  const head = new THREE.Mesh(ballGeo(0.095, 14, 12), PAINT(`catB|${color}`, color));
  head.position.set(0, 0.25, 0.02);
  outline(body, INK, 0.005);
  outline(head, INK, 0.005);
  for (const sgn of [-1, 1]) {
    const ear = new THREE.Mesh(geo('kittyEar', () => new THREE.ConeGeometry(0.036, 0.085, 4)), PAINT(`catE|${accent}`, accent));
    ear.position.set(sgn * 0.06, 0.33, 0.02);
    ear.rotation.z = -sgn * 0.32;
    cat.add(ear);
  }
  const tail = new THREE.Mesh(cylGeo(0.014, 0.2, 8), PAINT(`catE|${accent}`, accent));
  tail.position.set(-0.08, 0.16, -0.09);
  tail.rotation.x = -0.6;
  cat.add(body, head, tail);
  return cat;
}

function buildGodYJY(st) {
  const { rig } = st;
  // 猫耳 + 斜小皇冠 + 耳机
  for (const sgn of [-1, 1]) {
    const ear = new THREE.Mesh(geo('yjyCatEar', () => new THREE.ConeGeometry(0.065, 0.16, 4)), PAINT('yjyPink', 0xf472b6));
    ear.position.set(sgn * 0.13, 0.2, 0.02);
    ear.rotation.z = -sgn * 0.34;
    rig.head.add(ear);
    outline(ear, INK, 0.005);
  }
  const miniCrown = buildCrownMesh({ rTop: 0.065, rBot: 0.075, h: 0.04, points: 3, spikeH: 0.06 });
  miniCrown.position.set(0.08, RIG.headR + 0.04, 0);
  miniCrown.rotation.z = -0.28;
  rig.head.add(miniCrown);
  rig.head.add(mouth([[-0.04, 0.006], [-0.015, -0.01], [0, 0.006], [0.015, -0.01], [0.04, 0.006]], -0.068, 0.008, 'yjyCatMouth'));

  rig.spine.add(buildRobeSkirt({ topR: 0.095, botR: 0.42, len: 0.88, y: 0.5, color: 0xfdf2f8, key: 'yjyRobe' }));
  // 单侧天使翼（原稿特色）
  st.yjyWing = buildFeatheredWings({ span: 0.88, layers: 3, feathers: 5, color: 0xffffff, tipColor: 0xf472b6, oneSided: true, key: 'yjy' });
  rig.spine.add(st.yjyWing);

  // 弯月爱心权杖
  const scepter = new THREE.Group();
  const shaft = new THREE.Mesh(cylGeo(0.016, 1.38, 10), GOLD());
  const moon = new THREE.Mesh(geo('yjyMoon', () => new THREE.TorusGeometry(0.15, 0.024, 10, 26, Math.PI * 1.3)), GOLD());
  moon.position.y = 0.76;
  const heart = new THREE.Mesh(ballGeo(0.065, 14, 10), CRIMSON_GLOW());
  heart.position.y = 0.76;
  scepter.add(shaft, moon, heart);
  scepter.rotation.z = -0.25;
  rig.handL.add(scepter);

  // 脚边两只随行 3D 小猫咪
  const cat1 = buildCatCompanion(0xfffbeb, 0xf472b6);
  cat1.position.set(0.46, 0.02, 0.14);
  const cat2 = buildCatCompanion(0xfce7f3, 0xfbbf24);
  cat2.position.set(-0.48, 0.02, 0.18);
  cat2.rotation.y = -0.5;
  rig.root.add(cat1, cat2);
  st.yjyCats = [cat1, cat2];
}

function updateGodYJY(st) {
  const t = st.time;
  animateWings(st.yjyWing, t, 1.8, 0.12);
  st.yjyCats[0].position.y = 0.02 + Math.abs(Math.sin(t * 2.6)) * 0.05;
  st.yjyCats[1].rotation.z = Math.sin(t * 2.0) * 0.08;
}

/* ======================= 神明级 10. 降维打击者 (YTT · 原稿第8页左下) ======================= */

function buildGodYTT(st) {
  const { rig } = st;
  rig.head.add(buildHaloRing(0.24, 0.015, CYAN_GLOW(), 0.36, 0.08));
  const geoEye = new THREE.Mesh(box(0.095, 0.085, 0.025), CYAN_GLOW());
  rig.head.add(onHead(geoEye, -0.075, 0.015));

  st.yttWings = buildFeatheredWings({ span: 0.94, layers: 3, feathers: 6, color: 0xe0f2fe, tipColor: 0x38bdf8, key: 'ytt' });
  rig.spine.add(st.yttWings);

  // 水平环绕降维光环 + 脚下二维网格漩涡
  const orbit = new THREE.Mesh(geo('yttOrbit', () => new THREE.TorusGeometry(0.76, 0.014, 10, 96).rotateX(Math.PI / 2)), CYAN_GLOW());
  orbit.position.y = RIG.hipY + 0.36;
  orbit.rotation.z = 0.12;
  rig.root.add(orbit);
  const vortex = new THREE.Mesh(geo('yttVortex', () => new THREE.TorusGeometry(0.46, 0.018, 10, 64).rotateX(Math.PI / 2)), GOLD());
  vortex.position.y = 0.08;
  rig.root.add(vortex);

  // 高维正八面体超立方神杖
  const staff = new THREE.Group();
  const pole = new THREE.Mesh(cylGeo(0.017, 1.56, 10), STEEL());
  const hyper = new THREE.Mesh(geo('yttHyper', () => new THREE.OctahedronGeometry(0.16)), CYAN_GLOW());
  hyper.position.y = 0.88;
  outline(hyper, INK, 0.005);
  staff.add(pole, hyper);
  staff.rotation.z = -0.32;
  rig.handL.add(staff);
  st.yttHyper = hyper;
  st.yttOrbit = orbit;
}

function updateGodYTT(st, dt) {
  const t = st.time;
  animateWings(st.yttWings, t, 1.6, 0.11);
  st.yttHyper.rotation.x += dt * 1.9;
  st.yttHyper.rotation.y += dt * 2.3;
  st.yttOrbit.rotation.y += dt * 1.5;
}

/* ======================= 王朝神尊 11 & 12 (AC主宰 / 滚木神尊 · 兼容保留) ======================= */

let _acTex = null;
function acBadgeTexture() {
  if (!_acTex) {
    _acTex = canvasTexture(256, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      roundRect(ctx, 14, 14, w - 28, h - 28, 22);
      ctx.fillStyle = 'rgba(6, 78, 59, 0.88)';
      ctx.fill();
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.font = '900 72px "Consolas", "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#a7f3d0';
      ctx.fillText('AC', w / 2, h / 2 + 3);
    });
  }
  return _acTex;
}

function buildGodAC(st) {
  const { rig } = st;
  rig.head.add(buildHaloRing(0.24, 0.018, GOLD(), 0, 0));
  const wheel = new THREE.Group();
  wheel.position.set(0, RIG.torso * 0.65, -0.24);
  rig.spine.add(wheel);
  const outer = new THREE.Mesh(geo('godWheelOuter', () => new THREE.TorusGeometry(0.76, 0.02, 12, 120)), GOLD());
  const mid = new THREE.Mesh(geo('godWheelMid', () => new THREE.TorusGeometry(0.54, 0.015, 10, 96)), EMERALD_GLOW());
  wheel.add(outer, mid);
  st.acCrystals = [];
  const cryGeo = geo('godAcCrys', () => new THREE.OctahedronGeometry(0.085));
  const acQuad = geo('godAcQuad', () => new THREE.PlaneGeometry(0.24, 0.12));
  const acMat = mat('godAcBadge', () => new THREE.MeshBasicMaterial({ map: acBadgeTexture(), transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const node = new THREE.Group();
    node.position.set(Math.cos(a) * 0.76, Math.sin(a) * 0.76, 0);
    const cry = new THREE.Mesh(cryGeo, i % 2 === 0 ? EMERALD_GLOW() : GOLD());
    node.add(cry);
    if (i % 2 === 0) {
      const tag = new THREE.Mesh(acQuad, acMat);
      tag.position.z = 0.09;
      node.add(tag);
    }
    wheel.add(node);
    st.acCrystals.push(cry);
  }
  st.godWheel = wheel;
  st.godMid = mid;
}

function updateGodAC(st, dt) {
  st.godWheel.rotation.z += dt * 0.65;
  st.godMid.rotation.x = Math.sin(st.time * 1.4) * 0.35;
  st.godMid.rotation.y += dt * 1.2;
  for (const c of st.acCrystals) {
    c.rotation.y += dt * 2.2;
    c.rotation.x += dt * 1.5;
  }
}

function buildGodGunmu(st) {
  const { rig } = st;
  const crown = new THREE.Group();
  const circlet = new THREE.Mesh(geo('godGmCirc', () => new THREE.TorusGeometry(0.18, 0.018, 12, 48).rotateX(Math.PI / 2)), GOLD());
  circlet.position.y = 0.08;
  crown.add(circlet);
  for (let i = 0; i < 5; i++) {
    const a = lerp(-0.9, 0.9, i / 4);
    const fin = new THREE.Mesh(geo('godGmFin', () => new THREE.ConeGeometry(0.028, 0.19, 4)), i === 2 ? CYAN_GLOW() : GOLD());
    fin.position.set(Math.sin(a) * 0.17, 0.18 + (2 - Math.abs(i - 2)) * 0.03, Math.cos(a) * 0.17);
    crown.add(fin);
  }
  crown.position.y = RIG.headR * 0.66;
  rig.head.add(crown);

  const drumRing = new THREE.Group();
  drumRing.position.set(0, RIG.torso * 0.72, -0.26);
  rig.spine.add(drumRing);
  const ringFrame = new THREE.Mesh(geo('godGmFrame', () => new THREE.TorusGeometry(0.72, 0.018, 12, 96)), GOLD());
  drumRing.add(ringFrame);
  st.gmOrbs = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const drum = new THREE.Group();
    drum.position.set(Math.cos(a) * 0.72, Math.sin(a) * 0.72, 0);
    const rim = new THREE.Mesh(geo('godDrumRim', () => new THREE.TorusGeometry(0.105, 0.016, 10, 28)), GOLD());
    const core = new THREE.Mesh(ballGeo(0.072, 16, 12), CYAN_GLOW());
    drum.add(rim, core);
    drumRing.add(drum);
    st.gmOrbs.push(core);
  }
  st.gmWheel = drumRing;

  const scepter = new THREE.Group();
  const shaft = new THREE.Mesh(cylGeo(0.019, 1.48, 12), GOLD());
  shaft.position.y = 0.12;
  const spearTip = new THREE.Mesh(geo('godSpearTip', () => new THREE.ConeGeometry(0.052, 0.28, 4)), CYAN_GLOW());
  spearTip.position.y = 0.98;
  const crossCrescent = new THREE.Mesh(geo('godCrescent', () => new THREE.TorusGeometry(0.13, 0.016, 10, 32, Math.PI * 1.3)), GOLD());
  crossCrescent.position.y = 0.78;
  crossCrescent.rotation.z = -Math.PI * 0.15;
  scepter.add(shaft, spearTip, crossCrescent);
  scepter.rotation.z = 0.34;
  rig.handR.add(scepter);
  st.gmScepter = scepter;
}

function updateGodGunmu(st, dt) {
  st.gmWheel.rotation.z -= dt * 0.85;
  st.gmScepter.rotation.x = -(st.rig.shoulderR.rotation.x + st.rig.elbowR.rotation.x);
  for (let i = 0; i < st.gmOrbs.length; i++) {
    st.gmOrbs[i].scale.setScalar(0.88 + 0.2 * Math.sin(st.time * 7.5 + i));
  }
}

/* ======================= 终极 BOSS 1. 电脑吞食者 (UID 264 · 原稿第9页全幅) ======================= */

function buildBossEater(st) {
  const { rig } = st;
  // 恶魔双角 + 精灵尖耳 + 闪电黑曜魔眼 + 悬浮星环
  rig.head.add(buildHaloRing(0.25, 0.014, CRIMSON_GLOW(), 0.22, -0.1));
  for (const sgn of [-1, 1]) {
    const horn = new THREE.Mesh(geo('eaterHorn', () => new THREE.ConeGeometry(0.05, 0.24, 6)), CRIMSON_GLOW());
    horn.position.set(sgn * 0.135, 0.22, 0.03);
    horn.rotation.z = -sgn * 0.24;
    rig.head.add(horn);
    outline(horn, INK, 0.005);

    const elfEar = new THREE.Mesh(geo('eaterEar', () => new THREE.ConeGeometry(0.042, 0.16, 4)), PAINT('eaterSkin', 0x1e1b2e));
    elfEar.position.set(sgn * 0.23, 0.01, 0);
    elfEar.rotation.z = -sgn * 1.25;
    rig.head.add(elfEar);
  }
  const darkEye = new THREE.Mesh(box(0.105, 0.072, 0.025), CRIMSON_GLOW());
  rig.head.add(onHead(darkEye, -0.075, 0.015));

  // 立领围巾 + 分摆长燕尾战衣
  const scarf = new THREE.Mesh(cylGeo(0.135, 0.11, 18), PAINT('eaterScarf', 0x9f1239));
  scarf.position.y = RIG.torso - 0.02;
  rig.spine.add(scarf);
  rig.spine.add(buildRobeSkirt({ topR: 0.11, botR: 0.48, len: 0.96, y: 0.48, color: 0x181825, key: 'eaterCoat' }));

  // 超宽展翼堕天使巨翼（横跨全幅原稿）
  st.eaterWings = buildFeatheredWings({ span: 1.24, layers: 4, feathers: 7, color: 0x1e1b2e, tipColor: 0xf43f5e, key: 'eater' });
  rig.spine.add(st.eaterWings);

  // 右手黑星利爪长杖
  const staff = new THREE.Group();
  const shaft = new THREE.Mesh(cylGeo(0.02, 1.72, 12), DARK_STEEL());
  const star = star4(0.24, 0.06, CRIMSON_GLOW());
  star.position.y = 0.88;
  staff.add(shaft, star);
  staff.rotation.z = 0.52;
  rig.handR.add(staff);

  // 左手托起吞噬中的显卡芯片残骸与赛博黑火
  const flame = new THREE.Group();
  const chip = new THREE.Mesh(box(0.16, 0.11, 0.03), EMERALD_GLOW());
  const fire = new THREE.Mesh(geo('eaterFire', () => new THREE.OctahedronGeometry(0.095)), CRIMSON_GLOW());
  fire.position.y = 0.08;
  flame.add(chip, fire);
  flame.position.set(0.04, 0.08, 0.12);
  rig.handL.add(flame);
  st.eaterFlame = flame;
}

function updateBossEater(st, dt) {
  const t = st.time;
  animateWings(st.eaterWings, t, 1.5, 0.15);
  st.eaterFlame.rotation.y += dt * 2.6;
  st.eaterFlame.position.y = 0.08 + Math.sin(t * 4.2) * 0.04;
}

/* ======================= 终极 BOSS 2. 终极大BOSS · CCF (唯一 · 原稿第10页全幅) ======================= */

function buildBossCCF(st) {
  const { rig } = st;
  // 斜戴黄金帝冠 + 金钱之眼 ($)
  const crown = buildCrownMesh({ rTop: 0.115, rBot: 0.13, h: 0.055, points: 4, spikeH: 0.1 });
  crown.position.set(0.06, RIG.headR * 0.82, 0);
  crown.rotation.z = -0.26;
  rig.head.add(crown);
  const dollarEye = new THREE.Mesh(
    geo('ccfEyeQ', () => new THREE.PlaneGeometry(0.13, 0.11)),
    badgeTex('ccfEye', '$', 'rgba(120,53,15,0.9)', '#fde047', '#facc15'),
  );
  rig.head.add(onHead(dollarEye, -0.075, 0.02));
  rig.head.add(mouth([[-0.045, 0.012], [0, -0.022], [0.045, 0.012]], -0.062, 0.01, 'ccfGrin'));

  // 镶钻毛领帝王披风
  const furCollar = new THREE.Mesh(geo('ccfFur', () => new THREE.TorusGeometry(0.15, 0.045, 10, 22).rotateX(Math.PI / 2)), PAINT('ccfFurW', 0xfefce8));
  furCollar.position.y = RIG.torso - 0.03;
  rig.spine.add(furCollar);
  rig.spine.add(buildRobeSkirt({ topR: 0.13, botR: 0.56, len: 0.82, y: 0.52, color: 0x78350f, key: 'ccfMantle' }));

  // 悬浮黄金章鱼触手王座（双高柱靠背 + 6 条卷曲黄金吸盘触手 + 漫天 [100] 钞票 / 金砖 / 宝箱）
  const throne = new THREE.Group();
  const seat = new THREE.Mesh(cylGeo(0.48, 0.12, 24), GOLD());
  seat.position.y = 0.58;
  outline(seat, INK, 0.006);
  throne.add(seat);
  for (const sgn of [-1, 1]) {
    const post = new THREE.Mesh(cylGeo(0.055, 1.32, 12), GOLD());
    post.position.set(sgn * 0.42, 1.24, -0.24);
    post.rotation.z = -sgn * 0.08;
    const gem = new THREE.Mesh(geo('ccfPostGem', () => new THREE.OctahedronGeometry(0.075)), CRIMSON_GLOW());
    gem.position.set(sgn * 0.47, 1.94, -0.24);
    throne.add(post, gem);
  }
  const backPanel = new THREE.Mesh(box(0.78, 0.82, 0.06), PAINT('ccfBack', 0x451a03));
  backPanel.position.set(0, 1.12, -0.25);
  throne.add(backPanel);

  // 6 条卷曲章鱼金触手
  st.ccfTentacles = [];
  const tentGeo = geo('ccfTentacle', () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.16, -0.22, 0.06),
    new THREE.Vector3(0.28, -0.44, -0.04),
    new THREE.Vector3(0.18, -0.54, 0.1),
  ]), 20, 0.038, 8, false));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const tWrap = new THREE.Group();
    tWrap.position.set(Math.cos(a) * 0.34, 0.54, Math.sin(a) * 0.34);
    tWrap.rotation.y = -a;
    const tent = new THREE.Mesh(tentGeo, GOLD());
    outline(tent, INK, 0.004);
    tWrap.add(tent);
    throne.add(tWrap);
    st.ccfTentacles.push({ tWrap, phase: i * 1.05 });
  }

  // 环绕王座飞舞的 [100] 大钞、$ 金币与金砖宝箱
  const loot = new THREE.Group();
  loot.position.y = 0.95;
  throne.add(loot);
  const billGeo = geo('ccfBillQ', () => new THREE.PlaneGeometry(0.28, 0.14));
  const billMat = badgeTex('ccf100', '100', 'rgba(22,101,52,0.92)', '#fef08a', '#facc15');
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const bill = new THREE.Mesh(billGeo, billMat);
    bill.position.set(Math.cos(a) * 0.88, (i % 3) * 0.24 - 0.1, Math.sin(a) * 0.88);
    bill.rotation.y = -a + Math.PI / 2;
    loot.add(bill);
  }
  // 底座金砖与宝箱
  const chest = new THREE.Mesh(box(0.32, 0.22, 0.22), GOLD());
  chest.position.set(-0.62, 0.16, 0.28);
  outline(chest, INK, 0.005);
  throne.add(chest);
  st.ccfLoot = loot;
  st.ccfThrone = throne;
  rig.root.add(throne);
}

function updateBossCCF(st, dt) {
  const t = st.time;
  st.ccfLoot.rotation.y += dt * 0.95;
  st.ccfThrone.position.y = Math.sin(t * 2.0) * 0.04;
  for (const tc of st.ccfTentacles) {
    tc.tWrap.rotation.z = Math.sin(t * 2.6 + tc.phase) * 0.14;
  }
}

/* ======================= 等级定义与完整 31 款手绘图鉴 ======================= */

export const SKIN_TIERS = [
  { key: 'normal', label: '普通皮肤', badge: '普通', desc: '绝密：全部 10 款均可凭操作任务或等待天数 100% 免费集齐碎片（绝无抽奖概率），也可花 RP 直购碎片' },
  { key: 'limited', label: '限定皮肤', badge: '限定', desc: '原稿限定级 7 款全收录（注：CG 与 ZAH 根本就没有限定级角色！） · 支持专属折扣' },
  { key: 'god', label: '神明皮肤', badge: '神明', desc: '原稿神明级 10 神全降临 + 王朝双尊 · 凌空悬浮神姿（支持专属折扣）' },
  { key: 'boss', label: '终极 BOSS', badge: '魔王', desc: '全幅镇场终极大魔王 · 电脑吞食者 & 终极大BOSS CCF（唯一）' },
];

const GOD_FLOAT_IDLE = (p, t) => {
  p.hipsY = 0.14 + Math.sin(t * 2.1) * 0.036;
  p.lArmS = 0.48;
  p.rArmS = 0.48;
  p.lArmE = 0.18;
  p.rArmE = 0.18;
  p.lLegS = 0.09;
  p.rLegS = 0.09;
  p.lLegK = 0.18;
  p.rLegK = 0.32;
};

export const SKINS = [
  /* -------------------- 普通皮肤 (10 款 · 100% 可免费肝出) -------------------- */
  {
    id: 'qzl',
    name: 'RP狂魔',
    code: 'QZL',
    en: 'RP MANIAC',
    tier: 'normal',
    type: '普通',
    unlockedByDefault: true,
    tagline: '正蓝加金光——运气，也是一种实力。',
    body: '#0b3dff',
    accent: '#ffc53d',
    labelY: 2.34,
    portrait: { y: 1.6, dist: 2.2, yaw: 0.35, pitch: 0.08 },
    theme: { top: '#03071f', bottom: '#1a3378', rim: '#5b8cff', glow: '#ffc53d', portrait: '#223a86' },
    shards: [
      { id: 'qzl_1', cost: 15, kind: 'task', event: 'starter', hint: '踏入码力王国中央广场的那一刻，命运齿轮便已转动。' },
      { id: 'qzl_2', cost: 15, kind: 'task', event: 'starter', hint: '呼吸一口王国的空气，RP 自会眷顾新人。' },
      { id: 'qzl_3', cost: 15, kind: 'wait', waitDay: 1, hint: '第一缕晨光落下时便已齐备。' },
    ],
    build: buildQZL,
    idlePose: (p) => {
      p.lArmS = 0.52;
      p.rArmS = 0.52;
      p.lArmE = 0.05;
      p.rArmE = 0.05;
      p.lLegS = 0.2;
      p.rLegS = 0.2;
    },
    update: (st, dt) => {
      st.spin.rotation.y += dt * 1.15;
    },
  },
  {
    id: 'hyz',
    name: '修正者',
    code: 'HYZ',
    en: 'THE CORRECTOR',
    tier: 'normal',
    type: '普通',
    tagline: 'I have an idea，只需稍加修改即可……',
    body: '#FF7A18',
    accent: '#6ea4ff',
    labelY: 2.3,
    portrait: { y: 1.5, dist: 1.9, yaw: 0.42, pitch: 0.1 },
    theme: { top: '#0a0503', bottom: '#4a2410', rim: '#ff8a3d', glow: '#ffc53d', portrait: '#6a3412' },
    shards: [
      { id: 'hyz_1', cost: 35, kind: 'task', event: 'magic_untaxed_crystal', hint: '赶在东境税吏第一次扣走买路钱之前，触碰最深处的天蓝晶核。' },
      { id: 'hyz_2', cost: 30, kind: 'task', event: 'street_sprint_4', hint: '十八秒内连续巡检四座不同的街铺门廊，脚步不得停歇。' },
      { id: 'hyz_3', cost: 20, kind: 'wait', waitDay: 2, hint: '一切细微偏差都会在第 2 天清晨归零。' },
    ],
    build: buildHYZ,
    idlePose: (p) => {
      p.lArmS = 0.52;
      p.lArmE = 0;
      p.rArmS = 0.3;
      p.rArmE = 0.06;
      p.lLegS = 0.15;
      p.rLegS = 0.15;
    },
    update: updateHYZ,
  },
  {
    id: 'tsq',
    name: '人体拆卸者',
    code: 'TSQ',
    en: 'DISMANTLER',
    tier: 'normal',
    type: '普通',
    tagline: '刀锋所向，披风为证。',
    body: '#2453C9',
    accent: '#ff5a66',
    labelY: 2.22,
    portrait: { y: 1.46, dist: 1.9, yaw: 0.3, pitch: 0.08 },
    theme: { top: '#080307', bottom: '#47101c', rim: '#ff4d5e', glow: '#ffd27a', portrait: '#5a1826' },
    shards: [
      { id: 'tsq_1', cost: 38, kind: 'task', event: 'trial_quad_down', hint: '北境靶场之上，让四具草人同一时刻倒伏尘埃。' },
      { id: 'tsq_2', cost: 32, kind: 'task', event: 'trial_air_slash', hint: '唯有腾空跃至高处挥出的刀锋，才算干净利落。' },
      { id: 'tsq_3', cost: 22, kind: 'task', event: 'eat_cyber_sashimi', hint: '去尝一口步行街显卡味最重的赛博鱼生。' },
    ],
    build: buildTSQ,
    walkPose: (p, { phase: ph, run }) => {
      p.lArmF = -Math.sin(ph) * 0.085 * (1 + run * 0.2);
      p.lArmS = 0.3;
      p.lArmE = 0.045 + Math.max(0, Math.sin(ph)) * 0.025;
    },
    idlePose: (p) => {
      p.lArmS = 0.3;
      p.lArmE = 0;
      p.rArmS = 0.26;
      p.rArmE = 0.1;
      p.lLegS = 0.17;
      p.rLegS = 0.15;
      p.spineRX = -0.03;
      p.headRZ = 0.03;
    },
    update: updateTSQ,
  },
  {
    id: 'czy',
    name: '撕裂者',
    code: 'CZY',
    en: 'THE RIPPER',
    tier: 'normal',
    type: '普通',
    tagline: '撕裂的是纸，也是沉默。',
    body: '#DEA32C',
    accent: '#ffe3a0',
    labelY: 2.66,
    portrait: { y: 1.64, dist: 2.25, yaw: 0, pitch: 0.1 },
    theme: { top: '#07050e', bottom: '#2c2150', rim: '#b89cff', glow: '#ffe3a0', portrait: '#352b5c' },
    stageLight: 0.5,
    shards: [
      { id: 'czy_1', cost: 36, kind: 'task', event: 'poultry_dash_through', hint: '掀开店后透明帘幕，在四十五双翅膀围剿下三秒半内穿堂而出。' },
      { id: 'czy_2', cost: 26, kind: 'task', event: 'study_whiteboard_quake', hint: '在写满状态转移方程的白板前震碎沉默。' },
      { id: 'czy_3', cost: 24, kind: 'wait', waitDay: 4, hint: '写满演算的草稿纸会在第 4 天自己裂开。' },
    ],
    build: buildCZY,
    idlePose: (p) => {
      p.lArmS = 0.4;
      p.rArmS = 0.4;
      p.lArmE = 0.1;
      p.rArmE = 0.1;
      p.lLegS = 0.17;
      p.rLegS = 0.17;
      p.headRX = 0.06;
    },
    update: updateCZY,
  },
  {
    id: 'cg',
    name: '药师',
    code: 'CG',
    en: 'THE APOTHECARY',
    tier: 'normal',
    type: '普通',
    tagline: '口袋里装满草药与良方。（注：根本就没有限定级 CG！）',
    body: '#2d7a68',
    accent: '#6ee7b7',
    labelY: 2.34,
    portrait: { y: 1.52, dist: 2.0, yaw: 0.25, pitch: 0.08 },
    theme: { top: '#041311', bottom: '#11423a', rim: '#34d399', glow: '#a7f3d0', portrait: '#155e52' },
    shards: [
      { id: 'cg_1', cost: 24, kind: 'task', event: 'sit_on_chair', hint: '找任意一把长椅或机房转椅跳上去站稳歇口气，调药最忌心浮气躁。' },
      { id: 'cg_2', cost: 24, kind: 'task', event: 'eat_street_drink', hint: '去步行街尝一杯饮品（OJ 橙汁或阴间茶），以身试药辨百草。' },
      { id: 'cg_3', cost: 18, kind: 'wait', waitDay: 2, hint: '药炉文火慢煎至第 2 天自会凝香。' },
    ],
    build: buildCG,
    idlePose: (p) => {
      p.lArmS = 0.42;
      p.lArmE = 0.22;
      p.rArmS = 0.28;
      p.rArmE = 0.08;
      p.lLegS = 0.14;
      p.rLegS = 0.14;
    },
    update: updateCG,
  },
  {
    id: 'dl',
    name: '窃取者',
    code: 'DL',
    en: 'THE PILFERER',
    tier: 'normal',
    type: '普通',
    tagline: '黄配五彩斑斓的黑——擦肩而过，东西易主。',
    body: '#F2C94C',
    accent: '#ffe28a',
    labelY: 2.28,
    portrait: { y: 1.49, dist: 1.95, yaw: 0.28, pitch: 0.08 },
    theme: { top: '#100d03', bottom: '#55400b', rim: '#ffd75e', glow: '#ffe28a', portrait: '#665016' },
    shards: [
      { id: 'dl_1', cost: 28, kind: 'task', event: 'night_visit_3_homes', hint: '趁夜色深沉之时，去敲开三扇邻居家的大门。' },
      { id: 'dl_2', cost: 36, kind: 'task', event: 'lake_buoy_hop', hint: '跃入南湖碧波边缘，精准落向水面摇晃的红白浮标。' },
      { id: 'dl_3', cost: 22, kind: 'wait', waitDay: 3, hint: '耐心潜伏至第 3 天。' },
    ],
    build: buildDL,
    idlePose: (p) => {
      p.lArmS = 0.3;
      p.rArmS = 0.3;
      p.lArmE = 0.12;
      p.rArmE = 0.12;
      p.lLegS = 0.14;
      p.rLegS = 0.14;
      p.headRZ = -0.025;
    },
    update: updateDL,
  },
  {
    id: 'zah',
    name: '后室者',
    code: 'ZAH',
    en: 'THE BACKROOMS',
    tier: 'normal',
    type: '普通',
    tagline: '尊重本人意见！长毛深处只写着 67。（注：根本就没有限定级 ZAH！）',
    body: '#1B1B21',
    accent: '#c8ced8',
    labelY: 2.48,
    portrait: { y: 1.48, dist: 1.95, yaw: 0, pitch: 0.06 },
    theme: { top: '#050609', bottom: '#242831', rim: '#b8c2cf', glow: '#c8ced8', portrait: '#303540' },
    shards: [
      { id: 'zah_1', cost: 32, kind: 'task', event: 'world_sw_corner', hint: '走到世界西南折角的尽头，贴着看不见的边界聆听回音。' },
      { id: 'zah_2', cost: 28, kind: 'task', event: 'midnight_study', hint: '当午夜零点的钟声敲响时，独自留在二楼机房。' },
      { id: 'zah_3', cost: 25, kind: 'wait', waitDay: 5, hint: '第 5 天，夹层墙壁后传来了动静。' },
    ],
    build: buildZAH,
    idlePose: (p) => {
      p.lArmS = 0.24;
      p.rArmS = 0.24;
      p.lArmE = 0.16;
      p.rArmE = 0.16;
      p.lLegS = 0.13;
      p.rLegS = 0.13;
      p.headRZ = 0.015;
    },
    update: updateZAH,
  },
  {
    id: 'chh',
    name: '投机者',
    code: 'CHH',
    en: 'THE SPECULATOR',
    tier: 'normal',
    type: '普通',
    tagline: 'n%2==0 ? cout<<"No" —— 全看这一把。',
    body: '#8250C8',
    accent: '#c2a56a',
    labelY: 2.48,
    portrait: { y: 1.53, dist: 1.95, yaw: 0.2, pitch: 0.07 },
    theme: { top: '#0b0614', bottom: '#321b4c', rim: '#b185ed', glow: '#c2a56a', portrait: '#432663' },
    shards: [
      { id: 'chh_1', cost: 38, kind: 'task', event: 'oyster_3_streak', hint: '湖畔垂钩连出三竿，竿竿见货、绝不空手。' },
      { id: 'chh_2', cost: 26, kind: 'task', event: 'eat_yinjian_combo', hint: '敢把步行街最阴间与最不可名状的两样东西都咽下肚的人。' },
      { id: 'chh_3', cost: 20, kind: 'wait', waitDay: 2, hint: '盘口会在第 2 天准时开市。' },
    ],
    build: buildCHH,
    idlePose: (p) => {
      p.lArmS = 0.32;
      p.rArmS = 0.32;
      p.lArmE = 0.1;
      p.rArmE = 0.1;
      p.lLegS = 0.15;
      p.rLegS = 0.15;
      p.headRX = 0.025;
    },
    update: (st, dt) => {
      if (st.chhSpin) st.chhSpin.rotation.y -= dt * 1.1;
    },
  },
  {
    id: 'wxz',
    name: '适应者',
    code: 'WXZ',
    en: 'THE ADAPTER',
    tier: 'normal',
    type: '普通',
    tagline: '帷帽遮风雨，一杖定乾坤。',
    body: '#15803d',
    accent: '#4ade80',
    labelY: 2.42,
    portrait: { y: 1.54, dist: 2.08, yaw: 0.22, pitch: 0.08 },
    theme: { top: '#031208', bottom: '#0f4a23', rim: '#4ade80', glow: '#86efac', portrait: '#166534' },
    shards: [
      { id: 'wxz_1', cost: 26, kind: 'task', event: 'sit_on_chair', hint: '无论是广场长椅还是自习室转椅，跃上椅面稳立即是随遇而安。' },
      { id: 'wxz_2', cost: 28, kind: 'task', event: 'fairy_visit_tree', hint: '深入西侧仙境相思树旁，感受草木生长的律动。' },
      { id: 'wxz_3', cost: 20, kind: 'wait', waitDay: 3, hint: '万物皆可适应，第 3 天绿意自然生根。' },
    ],
    build: buildWXZ,
    idlePose: (p) => {
      p.lArmS = 0.3;
      p.rArmS = 0.3;
      p.lArmE = 0.12;
      p.rArmE = 0.12;
      p.lLegS = 0.14;
      p.rLegS = 0.14;
    },
    update: updateWXZ,
  },
  {
    id: 'ldfw',
    name: '雷电法王·初阶',
    code: 'LDFW',
    en: 'SPARK APPRENTICE',
    tier: 'normal',
    type: '普通',
    tagline: '机房走线千千万，绊倒一次就成仙。',
    body: '#0ea5e9',
    accent: '#67e8f9',
    labelY: 2.42,
    portrait: { y: 1.56, dist: 2.08, yaw: 0.26, pitch: 0.08 },
    theme: { top: '#030b1c', bottom: '#0d3b66', rim: '#38bdf8', glow: '#67e8f9', portrait: '#0f4c81' },
    shards: [
      { id: 'ldfw_1', cost: 28, kind: 'task', event: 'study_wire_trip', hint: '码力王国教室地板上的走线从不规范，莽撞赶路的人会先看见电光。' },
      { id: 'ldfw_2', cost: 36, kind: 'task', event: 'fountain_peak', hint: '双脚不沾广场尘土，跃上中央水柱最高处接住天光。' },
      { id: 'ldfw_3', cost: 24, kind: 'wait', waitDay: 3, hint: '雷云需要酝酿至第 3 天才会降下余响。' },
    ],
    build: buildLDFW,
    idlePose: (p, t) => {
      p.lArmS = 0.44;
      p.rArmS = 0.44;
      p.lArmE = 0.28;
      p.rArmE = 0.28;
      p.lLegS = 0.18;
      p.rLegS = 0.18;
      p.hipsY += Math.sin(t * 3.2) * 0.015;
    },
    update: updateLDFW,
  },

  /* -------------------- 限定皮肤 (7 款 · 原稿第4~5页全收录) -------------------- */
  {
    id: 'qzl_lim',
    name: '天罡倒转者',
    code: 'QZL·限定',
    en: 'MOBIUS REVERSER',
    tier: 'limited',
    type: '限定',
    priceCoin: 288,
    tagline: '莫比乌斯圣环加冕，左手沙漏、右手怀表，逆转因果天罡。',
    body: '#2563eb',
    accent: '#fde047',
    labelY: 2.52,
    portrait: { y: 1.58, dist: 2.2, yaw: 0.28, pitch: 0.08 },
    theme: { top: '#0c122e', bottom: '#3b2e7e', rim: '#facc15', glow: '#fde047', portrait: '#2e2569' },
    build: buildQZLLimited,
    idlePose: (p) => {
      p.lArmS = 0.54;
      p.lArmE = 0.65;
      p.rArmS = 0.34;
      p.rArmE = 0.14;
      p.lLegS = 0.18;
      p.rLegS = 0.18;
    },
    update: updateQZLLimited,
  },
  {
    id: 'hyz_lim',
    name: '凌乱者',
    code: 'HYZ·限定',
    en: 'THE DISHEVELED',
    tier: 'limited',
    type: '限定',
    priceCoin: 298,
    tagline: '怒发冲冠披风猎猎，双头三叉长戟横扫千军。',
    body: '#ea580c',
    accent: '#fbbf24',
    labelY: 2.5,
    portrait: { y: 1.58, dist: 2.18, yaw: 0.24, pitch: 0.08 },
    theme: { top: '#180802', bottom: '#6c2408', rim: '#fb923c', glow: '#fbbf24', portrait: '#7c2d12' },
    build: buildHYZLimited,
    idlePose: (p) => {
      p.lArmS = 0.42;
      p.rArmS = 0.42;
      p.lArmE = 0.35;
      p.rArmE = 0.35;
      p.lLegS = 0.2;
      p.rLegS = 0.2;
    },
    update: updateHYZLimited,
  },
  {
    id: 'tsq_lim',
    name: '空间拆卸者',
    code: 'TSQ·限定',
    en: 'SPATIAL DISMANTLER',
    tier: 'limited',
    type: '限定',
    priceCoin: 348,
    tagline: '重炮上肩、弹舱满载，连三维空间本身一并爆破拆卸。',
    body: '#1e3a8a',
    accent: '#38bdf8',
    labelY: 2.52,
    portrait: { y: 1.54, dist: 2.22, yaw: 0.28, pitch: 0.08 },
    theme: { top: '#060c1f', bottom: '#1e3a8a', rim: '#38bdf8', glow: '#fb7185', portrait: '#1d3478' },
    build: buildTSQLimited,
    idlePose: (p) => {
      p.lArmS = 0.38;
      p.lArmE = 0.4;
      p.rArmS = 0.46;
      p.rArmE = 0.55;
      p.lLegS = 0.19;
      p.rLegS = 0.19;
    },
    update: updateTSQLimited,
  },
  {
    id: 'czy_lim',
    name: '爆破者',
    code: 'CZY·限定',
    en: 'THE DEMOLITIONIST',
    tier: 'limited',
    type: '限定',
    priceCoin: 318,
    tagline: 'TNT 与 404 气球升空之时，按下引爆器便是艺术。',
    body: '#d97706',
    accent: '#f87171',
    labelY: 2.62,
    portrait: { y: 1.58, dist: 2.25, yaw: 0.2, pitch: 0.08 },
    theme: { top: '#1a0704', bottom: '#6b1d0f', rim: '#f97316', glow: '#fbbf24', portrait: '#7c2414' },
    build: buildCZYLimited,
    idlePose: (p) => {
      p.lArmS = 0.36;
      p.rArmS = 0.44;
      p.rArmE = 0.28;
      p.lLegS = 0.16;
      p.rLegS = 0.16;
    },
    update: updateCZYLimited,
  },
  {
    id: 'ql_lim',
    name: '音波释放者',
    code: 'QL·限定',
    en: 'SONIC UNLEASHER',
    tier: 'limited',
    type: '限定',
    priceCoin: 328,
    tagline: '墨镜耳麦就位，八翼声波棱晶引爆全场频谱！',
    body: '#0284c7',
    accent: '#67e8f9',
    labelY: 2.54,
    portrait: { y: 1.56, dist: 2.22, yaw: 0.22, pitch: 0.08 },
    theme: { top: '#040d21', bottom: '#0e487a', rim: '#38bdf8', glow: '#c084fc', portrait: '#0c4a6e' },
    build: buildQLLimited,
    idlePose: (p) => {
      p.lArmS = 0.46;
      p.lArmE = 0.32;
      p.rArmS = 0.3;
      p.lLegS = 0.17;
      p.rLegS = 0.17;
    },
    update: updateQLLimited,
  },
  {
    id: 'wxz_lim',
    name: '长存者',
    code: 'WXZ·限定',
    en: 'THE EVERLASTING',
    tier: 'limited',
    type: '限定',
    priceCoin: 338,
    tagline: '万千持久化节点垂翼成林，历史版本永不湮灭。',
    body: '#065f46',
    accent: '#34d399',
    labelY: 2.54,
    portrait: { y: 1.55, dist: 2.24, yaw: 0.18, pitch: 0.08 },
    theme: { top: '#020f0b', bottom: '#064e3b', rim: '#10b981', glow: '#6ee7b7', portrait: '#065f46' },
    build: buildWXZLimited,
    idlePose: (p) => {
      p.lArmS = 0.38;
      p.rArmS = 0.38;
      p.lLegS = 0.12;
      p.rLegS = 0.12;
    },
    update: updateWXZLimited,
  },
  {
    id: 'chh_lim',
    name: '雷电法王',
    code: 'CHH·限定',
    en: 'THUNDER SOVEREIGN',
    tier: 'limited',
    type: '限定',
    priceCoin: 368,
    tagline: '头戴王冕手执 24·HIL 零号巨镰，万钧雷霆皆听号令！',
    body: '#6d28d9',
    accent: '#67e8f9',
    labelY: 2.6,
    portrait: { y: 1.58, dist: 2.28, yaw: 0.24, pitch: 0.08 },
    theme: { top: '#09041c', bottom: '#3b0764', rim: '#38bdf8', glow: '#fde047', portrait: '#4c1d95' },
    build: buildCHHLimited,
    idlePose: (p) => {
      p.lArmS = 0.42;
      p.rArmS = 0.46;
      p.lArmE = 0.25;
      p.rArmE = 0.3;
      p.lLegS = 0.18;
      p.rLegS = 0.18;
    },
    update: updateCHHLimited,
  },

  /* -------------------- 神明皮肤 (12 款 · 原稿 10 神全收录 + 双神尊) -------------------- */
  {
    id: 'god_qzl',
    name: '相思者',
    code: 'QZL·神明',
    en: 'DIVINE ACACIA',
    tier: 'god',
    type: '神明',
    priceCoin: 648,
    tagline: '右执弯月、左托烈阳，相思树下日月同辉。',
    body: '#4338ca',
    accent: '#fde047',
    labelY: 2.68,
    portrait: { y: 1.64, dist: 2.32, yaw: 0.2, pitch: 0.08 },
    theme: { top: '#07051f', bottom: '#312e81', rim: '#60a5fa', glow: '#fde047', portrait: '#3730a3' },
    build: buildGodQZL,
    idlePose: GOD_FLOAT_IDLE,
    update: updateGodQZL,
  },
  {
    id: 'god_hyz',
    name: '炮手',
    code: 'HYZ·神明',
    en: 'CELESTIAL CANNONEER',
    tier: 'god',
    type: '神明',
    priceCoin: 668,
    tagline: '双联天基巨炮悬浮左右，弹指间星火燎原。',
    body: '#c2410c',
    accent: '#fbbf24',
    labelY: 2.68,
    portrait: { y: 1.62, dist: 2.36, yaw: 0.2, pitch: 0.08 },
    theme: { top: '#170702', bottom: '#7c2d12', rim: '#fb923c', glow: '#fde047', portrait: '#9a3412' },
    build: buildGodHYZ,
    idlePose: GOD_FLOAT_IDLE,
    update: updateGodHYZ,
  },
  {
    id: 'god_tsq',
    name: '诡·辩·家',
    code: 'TSQ·神明',
    en: 'THE SOPHIST DEITY',
    tier: 'god',
    type: '神明',
    priceCoin: 688,
    tagline: '黑曜裂星与悖论巨剑同在——用人类阴人类，传承神经精神。',
    body: '#1e293b',
    accent: '#fb7185',
    labelY: 2.68,
    portrait: { y: 1.62, dist: 2.32, yaw: 0.24, pitch: 0.08 },
    theme: { top: '#0b030c', bottom: '#4c0519', rim: '#fb7185', glow: '#fda4af', portrait: '#581c3c' },
    build: buildGodTSQ,
    idlePose: GOD_FLOAT_IDLE,
    update: updateGodTSQ,
  },
  {
    id: 'god_lzh',
    name: '潜伏者·盲神',
    code: 'LZH·神明',
    en: 'BLIND GOD OF SHADOWS',
    tier: 'god',
    type: '神明',
    priceCoin: 688,
    tagline: '阖目不见凡尘色，斜月神杖洞悉万物潜影。',
    body: '#312e81',
    accent: '#c084fc',
    labelY: 2.7,
    portrait: { y: 1.64, dist: 2.38, yaw: 0.2, pitch: 0.08 },
    theme: { top: '#060417', bottom: '#2e1065', rim: '#a855f7', glow: '#e9d5ff', portrait: '#3b0764' },
    build: buildGodLZH,
    idlePose: GOD_FLOAT_IDLE,
    update: updateGodLZH,
  },
  {
    id: 'god_ql',
    name: '天罚者',
    code: 'QL·神明',
    en: 'DIVINE PUNISHER',
    tier: 'god',
    type: '神明',
    priceCoin: 698,
    tagline: '冠冕悬珠、日蚀为杖，天罚所指万籁俱寂。',
    body: '#0369a1',
    accent: '#fde047',
    labelY: 2.72,
    portrait: { y: 1.66, dist: 2.38, yaw: 0.2, pitch: 0.08 },
    theme: { top: '#060d1f', bottom: '#1e3a8a', rim: '#facc15', glow: '#fef08a', portrait: '#1d4ed8' },
    build: buildGodQL,
    idlePose: GOD_FLOAT_IDLE,
    update: updateGodQL,
  },
  {
    id: 'god_wxz',
    name: '不灭之神',
    code: 'WXZ·神明',
    en: 'UNDYING DEITY',
    tier: 'god',
    type: '神明',
    priceCoin: 688,
    tagline: '十方灵焰碎晶环护仙衣，纵历万劫亦不灭不朽。',
    body: '#059669',
    accent: '#6ee7b7',
    labelY: 2.68,
    portrait: { y: 1.64, dist: 2.36, yaw: 0.18, pitch: 0.08 },
    theme: { top: '#02120c', bottom: '#065f46', rim: '#34d399', glow: '#fde68a', portrait: '#047857' },
    build: buildGodWXZ,
    idlePose: GOD_FLOAT_IDLE,
    update: updateGodWXZ,
  },
  {
    id: 'god_chh',
    name: '木偶师',
    code: 'CHH·神明',
    en: 'DIVINE PUPPETEER',
    tier: 'god',
    type: '神明',
    priceCoin: 728,
    tagline: '紫金丝线垂落指尖，台前替身亦真亦幻。',
    body: '#581c87',
    accent: '#d8b4fe',
    labelY: 2.7,
    portrait: { y: 1.6, dist: 2.38, yaw: 0.22, pitch: 0.08 },
    theme: { top: '#090314', bottom: '#3b0764', rim: '#c084fc', glow: '#e9d5ff', portrait: '#4c1d95' },
    build: buildGodCHH,
    idlePose: GOD_FLOAT_IDLE,
    update: updateGodCHH,
  },
  {
    id: 'god_zhc',
    name: '破译者·黑客之神',
    code: 'ZHC·神明',
    en: 'GOD OF HACKERS',
    tier: 'god',
    type: '神明',
    priceCoin: 688,
    tagline: '恶魔翼展全息屏开，世间一切密文皆在指掌间洞穿。',
    body: '#0f172a',
    accent: '#4ade80',
    labelY: 2.68,
    portrait: { y: 1.6, dist: 2.36, yaw: 0.22, pitch: 0.08 },
    theme: { top: '#020b07', bottom: '#064e3b', rim: '#22c55e', glow: '#4ade80', portrait: '#0f3d2e' },
    build: buildGodZHC,
    idlePose: GOD_FLOAT_IDLE,
    update: updateGodZHC,
  },
  {
    id: 'god_yjy',
    name: '夺权者',
    code: 'YJY·神明',
    en: 'CAT SOVEREIGN USURPER',
    tier: 'god',
    type: '神明',
    priceCoin: 728,
    tagline: '单翼猫耳加冕，双猫护驾左右，萌即是最高王权！',
    body: '#db2777',
    accent: '#fbcfe8',
    labelY: 2.68,
    portrait: { y: 1.58, dist: 2.36, yaw: 0.22, pitch: 0.08 },
    theme: { top: '#170412', bottom: '#701a49', rim: '#f472b6', glow: '#fde047', portrait: '#831843' },
    build: buildGodYJY,
    idlePose: GOD_FLOAT_IDLE,
    update: updateGodYJY,
  },
  {
    id: 'god_ytt',
    name: '降维打击者',
    code: 'YTT·神明',
    en: 'DIMENSIONAL STRIKER',
    tier: 'god',
    type: '神明',
    priceCoin: 748,
    tagline: '超立方神杖轻点，将三维敌手连同算法一并拍入二维平面。',
    body: '#0284c7',
    accent: '#7dd3fc',
    labelY: 2.7,
    portrait: { y: 1.62, dist: 2.38, yaw: 0.2, pitch: 0.08 },
    theme: { top: '#030b1a', bottom: '#0c4a6e', rim: '#38bdf8', glow: '#bae6fd', portrait: '#075985' },
    build: buildGodYTT,
    idlePose: GOD_FLOAT_IDLE,
    update: updateGodYTT,
  },
  {
    id: 'god_ac',
    name: '码力真神 · AC主宰',
    code: 'GOD·AC',
    en: 'DIVINE LORD OF ACCEPTED',
    tier: 'god',
    type: '神明',
    priceCoin: 648,
    tagline: '万千测试点皆俯首，绿光所至即是真理。',
    body: '#10b981',
    accent: '#6ee7b7',
    labelY: 2.68,
    portrait: { y: 1.66, dist: 2.35, yaw: 0.18, pitch: 0.08 },
    theme: { top: '#02130e', bottom: '#064e3b', rim: '#34d399', glow: '#a7f3d0', portrait: '#065f46' },
    build: buildGodAC,
    idlePose: GOD_FLOAT_IDLE,
    update: updateGodAC,
  },
  {
    id: 'god_gunmu',
    name: '九天雷帝 · 滚木神尊',
    code: 'GOD·GM',
    en: 'CELESTIAL THUNDER DEITY',
    tier: 'god',
    type: '神明',
    priceCoin: 888,
    tagline: '执掌雷公六鼓，俯瞰王朝众生。',
    body: '#312e81',
    accent: '#fcd34d',
    labelY: 2.7,
    portrait: { y: 1.66, dist: 2.38, yaw: 0.22, pitch: 0.08 },
    theme: { top: '#07041a', bottom: '#2e1065', rim: '#38bdf8', glow: '#fcd34d', portrait: '#3b0764' },
    build: buildGodGunmu,
    idlePose: GOD_FLOAT_IDLE,
    update: updateGodGunmu,
  },

  /* -------------------- 终极 BOSS (2 款 · 原稿第9~10页全幅镇场魔王) -------------------- */
  {
    id: 'boss_eater',
    name: '电脑吞食者',
    code: 'UID264·BOSS',
    en: 'DEVOURER OF COMPUTERS',
    tier: 'boss',
    type: '魔王',
    priceCoin: 999,
    tagline: '作弊一次生吞电脑，作弊两次生吞脑袋——堕天巨翼遮蔽机房苍穹！',
    body: '#11111b',
    accent: '#f43f5e',
    labelY: 2.78,
    portrait: { y: 1.64, dist: 2.55, yaw: 0.18, pitch: 0.08 },
    theme: { top: '#090208', bottom: '#4c0519', rim: '#f43f5e', glow: '#fb7185', portrait: '#580c24' },
    build: buildBossEater,
    idlePose: GOD_FLOAT_IDLE,
    update: updateBossEater,
  },
  {
    id: 'boss_ccf',
    name: '终极大BOSS · CCF',
    code: 'CCF·唯一',
    en: 'SUPREME BOSS OF ALGORITHM TAX',
    tier: 'boss',
    type: '唯一',
    priceCoin: 1145,
    tagline: '高踞黄金章鱼触手王座，漫天百元大钞飞舞——你交的不只是钱！',
    body: '#b45309',
    accent: '#fde047',
    labelY: 2.82,
    portrait: { y: 1.62, dist: 2.62, yaw: 0.15, pitch: 0.08 },
    theme: { top: '#140901', bottom: '#713f12', rim: '#facc15', glow: '#fde047', portrait: '#854d0e' },
    build: buildBossCCF,
    idlePose: (p, t) => {
      // 端坐悬浮黄金触手王座，二郎腿俯瞰众生
      p.hipsY = 0.24 + Math.sin(t * 2.0) * 0.04;
      p.lArmS = 0.72;
      p.rArmS = 0.72;
      p.lArmE = 0.35;
      p.rArmE = 0.35;
      p.lLegF = 0.68;
      p.lLegK = 1.05;
      p.rLegF = 0.85;
      p.rLegS = -0.35;
      p.rLegK = 1.18;
    },
    update: updateBossCCF,
  },
];

export const TOTAL_SKINS = SKINS.length;

export function getSkin(id) {
  return SKINS.find((s) => s.id === id) || null;
}
