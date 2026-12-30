import * as THREE from 'three';
import { Stickman } from './characters/rig.js';
import { SKINS, IDLE_STATE } from './characters/skins.js';
import { systems, PET_INFO, OYSTER_COST } from './systems.js';
import { Critter, birdMesh, melonMesh, oysterMesh } from './creatures.js';
import { toonMat, canvasTexture, roundRect, makeSky, labelSprite, dotTexture, rng, clamp, damp, lerp, wrapAngle, TAU } from './util.js';
import { WorldClock } from './time.js';
import { SHOP_GOODS } from './shop.js';
import { getTravelSpot } from './travel-data.js';
import { sfx } from './sfx.js';

/**
 * The open world: 广场 (center) / 步行街·人间 (north) / 居民小区+湖 (south) /
 * 仙境 (west) / 魔界·CCF领地 (east). Home interiors live on a floor at y=60.
 */

const WALK = 3.6;
const RUN = 6.3;
const JUMP_V = 6.6;
const GRAVITY = 18;
const SENS = 0.0023;
const ROOM_Y = 60;
const BOUND = { x: 84, z: 104 }; // z 放宽到 104，给步行街后方的试炼场留地方
const CAM_PAD = 0.22; // 小于玩家墙体碰撞半径 0.36，避免玩家贴墙站立时 camT 落入外扩盒导致镜头来回闪跳
const SKILLS = {
  slash: { id: 'slash', name: '挥砍', cd: 0.45, dmg: 25, benqi: 8, range: 3.2, angle: 1.1, aoe: false },
  quake: { id: 'quake', name: '震地', cd: 2.4, dmg: 55, benqi: 18, range: 6.35, aoe: true },
};

const HOMES = [
  { id: 'qzl', name: 'RP狂魔', x: -16, z: -30, side: -1, color: 0x3b63e6, accent: '#ffc53d' },
  { id: 'hyz', name: '修正者', x: -16, z: -44, side: -1, color: 0xe67e35, accent: '#6ea4ff' },
  { id: 'czy', name: '撕裂者', x: 16, z: -30, side: 1, color: 0x3d78eb, accent: '#ffe3a0' },
  { id: 'tsq', name: '人体拆卸者', x: 16, z: -44, side: 1, color: 0xa13b4c, accent: '#ff5a66' },
];

const _v = new THREE.Vector3();
const _t = new THREE.Vector3();
const _m4 = new THREE.Matrix4();

/** 24 小时天色关键帧（稳重低伽马光影：压实天光漫反射与阴影对比）；魔界在此基础上叠一层暗紫夜幕。 */
const DAY = { top: new THREE.Color('#1c5cd6'), horizon: new THREE.Color('#b4d6f5'), fog: new THREE.Color(0xb2d1ee) };
const NIGHT = { top: new THREE.Color('#050817'), horizon: new THREE.Color('#1e1033'), fog: new THREE.Color('#120d26') };
const MAGIC_SUN = new THREE.Color('#b6a2fa');
const DAY_GROUND = new THREE.Color('#c8baa0');
const NIGHT_GROUND = new THREE.Color('#111728');
const BULB_DAY = new THREE.Color('#7c8598');
const BULB_NIGHT = new THREE.Color('#ffd07a');
const MOON_COLOR = new THREE.Color('#c4d4f8');
const TIME_KEYS = [
  { h: 0, top: '#050919', horizon: '#101933', fog: '#0d1429', sun: '#9ebef8', sunlight: 0.22, ambient: 0.36, night: 1, power: 0.16 },
  { h: 5, top: '#1e2f57', horizon: '#c4726c', fog: '#8c6b74', sun: '#f2a272', sunlight: 0.68, ambient: 0.52, night: 0.72, power: 0.58 },
  { h: 7, top: '#2b76d2', horizon: '#e8c494', fog: '#bfCEC9', sun: '#fce6bf', sunlight: 1.68, ambient: 0.68, night: 0.12, power: 0.88 },
  { h: 12, top: '#1c5cd6', horizon: '#b4d6f5', fog: '#b2d1ee', sun: '#fff1d4', sunlight: 2.05, ambient: 0.74, night: 0, power: 0.96 },
  { h: 17, top: '#2c6bc4', horizon: '#e5a572', fog: '#c7a789', sun: '#f7bf8a', sunlight: 1.55, ambient: 0.64, night: 0.14, power: 0.84 },
  { h: 19, top: '#172347', horizon: '#b86266', fog: '#69586e', sun: '#f08b70', sunlight: 0.5, ambient: 0.45, night: 0.65, power: 0.45 },
  { h: 22, top: '#060c21', horizon: '#141f3b', fog: '#10182e', sun: '#9ebef8', sunlight: 0.22, ambient: 0.36, night: 1, power: 0.16 },
  { h: 24, top: '#050919', horizon: '#101933', fog: '#0d1429', sun: '#9ebef8', sunlight: 0.22, ambient: 0.36, night: 1, power: 0.16 },
].map((k) => ({ ...k, top: new THREE.Color(k.top), horizon: new THREE.Color(k.horizon), fog: new THREE.Color(k.fog), sun: new THREE.Color(k.sun) }));
const _skyTop = new THREE.Color();
const _skyHorizon = new THREE.Color();
const _skyFog = new THREE.Color();
const _skySun = new THREE.Color();

function css(c) {
  return '#' + c.getHexString();
}
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
/** 风格化轻 PBR 材质：克制环境反射强度以保留扎实暗部与立体光影 */
const _paint = new Map();
function paint(color) {
  let m = _paint.get(color);
  if (!m) {
    const c = new THREE.Color(color);
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    c.setHSL(hsl.h, Math.min(1, hsl.s * 1.08), hsl.l * 0.93);
    m = new THREE.MeshStandardMaterial({
      color: c,
      roughness: 0.66,
      metalness: 0.04,
      envMapIntensity: 0.26,
    });
    _paint.set(color, m);
  }
  return m;
}

function signTexture(name, accent = '#48dbfb') {
  return canvasTexture(512, 136, (ctx, w, h) => {
    ctx.fillStyle = '#141a2c';
    roundRect(ctx, 0, 0, w, h, 20);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 5;
    roundRect(ctx, 5, 5, w - 10, h - 10, 16);
    ctx.stroke();
    ctx.shadowColor = accent;
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#eef6ff';
    ctx.font = '700 72px "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, w / 2, h / 2 + 4);
  });
}

function pavingTexture(base, grout, cells = 4) {
  const r = rng(hash(base + grout));
  const tex = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = grout;
    ctx.fillRect(0, 0, w, h);
    const s = w / cells;
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        const bx = x * s + 2;
        const by = y * s + 2;
        const bw = s - 4;
        const bh = s - 4;
        ctx.fillStyle = css(new THREE.Color(base).multiplyScalar(0.9 + r() * 0.18));
        ctx.fillRect(bx, by, bw, bh);
        // 顶边高光 + 底边阴影：给平铺地砖一点厚度
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.fillRect(bx, by, bw, 1.5);
        ctx.fillStyle = 'rgba(0,0,0,0.10)';
        ctx.fillRect(bx, by + bh - 2, bw, 2);
        // 磨损斑驳
        for (let k = 0; k < 7; k++) {
          ctx.fillStyle = r() < 0.5 ? `rgba(255,255,255,${0.02 + r() * 0.04})` : `rgba(0,0,0,${0.02 + r() * 0.04})`;
          ctx.beginPath();
          ctx.ellipse(bx + r() * bw, by + r() * bh, 1 + r() * 7, 1 + r() * 4, r() * Math.PI, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(0,0,0,${r() * 0.025})`;
      ctx.fillRect(r() * w, r() * h, 1, 1);
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** 浓郁自然草甸纹理：沉稳翠绿底色 + 草叶明暗细节，避免高亮泛白 */
function grassTexture(base = '#4e9e40') {
  const r = rng(hash(base));
  const c = new THREE.Color(base);
  const tex = canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = css(c);
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      ctx.globalAlpha = 0.34;
      const warm = r() < 0.55;
      const patchCol = warm
        ? c.clone().lerp(new THREE.Color('#a3e65c'), 0.25 + r() * 0.35)
        : c.clone().lerp(new THREE.Color('#3b8c40'), 0.2 + r() * 0.35);
      ctx.fillStyle = css(patchCol);
      ctx.beginPath();
      ctx.ellipse(r() * w, r() * h, 10 + r() * 36, 8 + r() * 24, r() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 1800; i++) {
      const x = r() * w;
      const y = r() * h;
      ctx.strokeStyle = r() < 0.48 ? 'rgba(225,255,165,0.22)' : 'rgba(24,78,32,0.18)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (r() - 0.5) * 3.2, y - 2 - r() * 4.5);
      ctx.stroke();
    }
    // 点缀细小雏菊与蒲公英花点
    const flowerCols = ['rgba(255,250,220,0.75)', 'rgba(255,222,105,0.72)', 'rgba(255,182,198,0.65)'];
    for (let i = 0; i < 42; i++) {
      ctx.fillStyle = flowerCols[i % flowerCols.length];
      ctx.beginPath();
      ctx.arc(r() * w, r() * h, 1.4 + r() * 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(46, 46);
  tex.anisotropy = 4;
  return tex;
}

/** 生态区羽化边缘地表贴图：彻底消灭生硬的直角纯色大方块，自然融入草甸 */
function biomePatchTexture(kind) {
  const r = rng(hash('biome::' + kind));
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    if (kind === 'fairy') {
      const g = ctx.createRadialGradient(cx, cy, w * 0.14, cx, cy, w * 0.49);
      g.addColorStop(0, 'rgba(138, 226, 178, 0.95)');
      g.addColorStop(0.65, 'rgba(116, 210, 165, 0.84)');
      g.addColorStop(0.88, 'rgba(110, 198, 146, 0.35)');
      g.addColorStop(1, 'rgba(110, 198, 146, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 160; i++) {
        const a = r() * TAU;
        const rad = Math.sqrt(r()) * w * 0.42;
        const x = cx + Math.cos(a) * rad;
        const y = cy + Math.sin(a) * rad;
        ctx.fillStyle = r() < 0.5 ? 'rgba(196, 250, 225, 0.25)' : 'rgba(167, 139, 250, 0.16)';
        ctx.beginPath();
        ctx.arc(x, y, 3 + r() * 11, 0, TAU);
        ctx.fill();
      }
    } else if (kind === 'magic') {
      const g = ctx.createRadialGradient(cx, cy, w * 0.16, cx, cy, w * 0.5);
      g.addColorStop(0, 'rgba(42, 30, 46, 0.97)');
      g.addColorStop(0.7, 'rgba(54, 38, 48, 0.88)');
      g.addColorStop(0.9, 'rgba(64, 46, 44, 0.38)');
      g.addColorStop(1, 'rgba(64, 46, 44, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // 黑曜石裂隙与暗红余烬纹理
      for (let i = 0; i < 95; i++) {
        const a = r() * TAU;
        const rad = r() * w * 0.41;
        let x = cx + Math.cos(a) * rad;
        let y = cy + Math.sin(a) * rad;
        ctx.strokeStyle = r() < 0.28 ? 'rgba(255, 92, 38, 0.36)' : 'rgba(18, 12, 24, 0.5)';
        ctx.lineWidth = 1.2 + r() * 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let k = 0; k < 4; k++) {
          x += (r() - 0.5) * 26;
          y += (r() - 0.5) * 26;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else if (kind === 'beach') {
      const g = ctx.createRadialGradient(cx, cy, w * 0.12, cx, cy, w * 0.49);
      g.addColorStop(0, 'rgba(244, 223, 168, 0.96)');
      g.addColorStop(0.68, 'rgba(235, 211, 152, 0.82)');
      g.addColorStop(1, 'rgba(225, 202, 145, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 240; i++) {
        const a = r() * TAU;
        const rad = Math.sqrt(r()) * w * 0.42;
        ctx.fillStyle = r() < 0.5 ? 'rgba(255,248,220,0.28)' : 'rgba(186,154,98,0.2)';
        ctx.fillRect(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, 3 + r() * 8, 1.5);
      }
    }
  });
}

let _waterTex = null;
function waterRippleTexture() {
  if (_waterTex) return _waterTex;
  const r = rng(8848);
  _waterTex = canvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#2b93e6');
    g.addColorStop(0.5, '#38a9f5');
    g.addColorStop(1, '#2382d4');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(215, 248, 255, 0.34)';
    for (let i = 0; i < 75; i++) {
      const x = r() * w;
      const y = r() * h;
      const rw = 12 + r() * 26;
      ctx.lineWidth = 1 + r() * 1.4;
      ctx.beginPath();
      ctx.arc(x, y, rw, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
  });
  _waterTex.wrapS = _waterTex.wrapT = THREE.RepeatWrapping;
  _waterTex.repeat.set(5, 5);
  return _waterTex;
}

/** 室内木地板程序化纹理：错缝木板 + 柔和木纹与板缝暗线。 */
let _woodFloorTex = null;
function woodFloorTexture() {
  if (_woodFloorTex) return _woodFloorTex;
  const r = rng(20240715);
  const tex = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#8b633f';
    ctx.fillRect(0, 0, w, h);
    const rows = 8;
    const rh = h / rows;
    for (let row = 0; row < rows; row++) {
      const y = row * rh;
      const offset = (row % 2) * (w * 0.35);
      const planks = 3;
      const pw = w / planks;
      for (let k = -1; k <= planks; k++) {
        const x0 = offset + k * pw;
        const shade = 0.92 + r() * 0.18;
        const base = new THREE.Color('#c29463').multiplyScalar(shade);
        ctx.fillStyle = css(base);
        ctx.fillRect(x0 + 1, y + 1, pw - 2, rh - 2);
        ctx.fillStyle = 'rgba(255,245,225,0.09)';
        ctx.fillRect(x0 + 1, y + 1, pw - 2, 1.2);
        for (let g = 0; g < 5; g++) {
          ctx.strokeStyle = `rgba(90,52,24,${0.06 + r() * 0.07})`;
          ctx.lineWidth = 1;
          const gy = y + 4 + r() * (rh - 8);
          ctx.beginPath();
          ctx.moveTo(x0 + 2, gy);
          ctx.bezierCurveTo(x0 + pw * 0.33, gy + (r() - 0.5) * 3, x0 + pw * 0.66, gy + (r() - 0.5) * 3, x0 + pw - 2, gy);
          ctx.stroke();
        }
      }
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3.5);
  tex.anisotropy = 4;
  _woodFloorTex = tex;
  return tex;
}

/** OJ 自习室电脑屏幕纹理：深色代码编辑器 + 绿色 AC 状态条。 */
let _ojScreenTex = null;
function ojScreenTexture() {
  if (_ojScreenTex) return _ojScreenTex;
  _ojScreenTex = canvasTexture(256, 160, (ctx, w, h) => {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, w, 22);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 13px monospace';
    ctx.fillText('main.cpp - CodeJudge 2024', 10, 15);
    const lines = [
      ['#38bdf8', 14, 42, 72], ['#f472b6', 92, 42, 48],
      ['#94a3b8', 24, 58, 110], ['#a7f3d0', 140, 58, 54],
      ['#c084fc', 24, 74, 42], ['#e2e8f0', 72, 74, 96],
      ['#fbbf24', 36, 90, 84], ['#38bdf8', 126, 90, 62],
      ['#e2e8f0', 36, 106, 116],
      ['#94a3b8', 14, 122, 34],
    ];
    for (const [col, x, y, lw] of lines) {
      ctx.fillStyle = col;
      roundRect(ctx, x, y - 6, lw, 7, 3);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
    roundRect(ctx, 12, 132, w - 24, 20, 5);
    ctx.fill();
    ctx.fillStyle = '#34d399';
    ctx.font = '700 13px "Microsoft YaHei", monospace';
    ctx.fillText('✓ Accepted · 100 pts · 12 ms', 20, 146);
  });
  return _ojScreenTex;
}

/** OJ 自习室北墙算法白板纹理。 */
let _whiteboardTex = null;
function whiteboardTexture() {
  if (_whiteboardTex) return _whiteboardTex;
  _whiteboardTex = canvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    for (let x = 32; x < w; x += 32) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 32; y < h; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    ctx.fillStyle = '#1e3a8a';
    ctx.font = '700 28px "Microsoft YaHei", sans-serif';
    ctx.fillText('码力王国 OJ 自习室 · 今日专题', 26, 44);
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 21px monospace';
    ctx.fillText('1. DP: f[i] = max(f[i-1], f[i-w] + v)', 30, 88);
    ctx.fillText('2. Dijkstra / 线段树  O(n log n)', 30, 124);
    ctx.fillStyle = '#dc2626';
    ctx.font = '700 20px "Microsoft YaHei", sans-serif';
    ctx.fillText('注意边界与 long long 溢出！', 30, 164);
    ctx.fillStyle = '#059669';
    ctx.font = '700 22px monospace';
    ctx.fillText('RP++   AC Rate: 99.8%', 30, 208);
    // 右侧小有向图示意
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 3;
    const pts = [[380, 96], [452, 76], [462, 152], [388, 174]];
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[1][0], pts[1][1]);
    ctx.lineTo(pts[2][0], pts[2][1]);
    ctx.lineTo(pts[3][0], pts[3][1]);
    ctx.closePath();
    ctx.lineTo(pts[2][0], pts[2][1]);
    ctx.stroke();
    for (const [px, py] of pts) {
      ctx.fillStyle = '#eff6ff';
      ctx.beginPath(); ctx.arc(px, py, 13, 0, Math.PI * 2); ctx.fill();
      ctx.stroke();
    }
  });
  return _whiteboardTex;
}

/**
 * 平滑的圆形 vs AABB 最近点推出：
 * 避免旧版在门框端头、薄墙转角因轴向距离未计入半径而产生 0.4~0.5m 的瞬移抖动。
 */
function pushOutBox(p, minX, maxX, minZ, maxZ, r = 0.36) {
  const cx = clamp(p.x, minX, maxX);
  const cz = clamp(p.z, minZ, maxZ);
  const dx = p.x - cx;
  const dz = p.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return false;
  if (d2 > 1e-8) {
    const d = Math.sqrt(d2);
    p.x = cx + (dx / d) * r;
    p.z = cz + (dz / d) * r;
    return true;
  }
  // 圆心已落入矩形内部：按含半径 r 的真实穿透深度从最近边推出
  const dl = (p.x - minX) + r;
  const dr = (maxX - p.x) + r;
  const dn = (p.z - minZ) + r;
  const df = (maxZ - p.z) + r;
  const m = Math.min(dl, dr, dn, df);
  if (m === dl) p.x = minX - r;
  else if (m === dr) p.x = maxX + r;
  else if (m === dn) p.z = minZ - r;
  else p.z = maxZ + r;
  return true;
}

const M = {
  glass: new THREE.MeshStandardMaterial({ color: 0xaad8f5, roughness: 0.08, metalness: 0.22, transparent: true, opacity: 0.4, depthWrite: false, emissive: 0xffcf82, emissiveIntensity: 0 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x7a889b, roughness: 0.32, metalness: 0.78 }),
  iron: new THREE.MeshStandardMaterial({ color: 0x353e4c, roughness: 0.32, metalness: 0.82 }),
  wood: new THREE.MeshStandardMaterial({ color: 0xa4794f, roughness: 0.62, metalness: 0.04 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x222630, roughness: 0.45, metalness: 0.32 }),
  bulb: new THREE.MeshBasicMaterial({ color: 0xfff4d6 }),
  water: new THREE.MeshStandardMaterial({ color: 0xffffff, map: waterRippleTexture(), roughness: 0.1, metalness: 0.35, transparent: true, opacity: 0.86, envMapIntensity: 1.25 }),
  lava: new THREE.MeshBasicMaterial({ color: 0xff5a1f, toneMapped: false }),
  rust: new THREE.MeshStandardMaterial({ color: 0x826756, roughness: 0.85 }),
};

function shadows(obj) {
  obj.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = !o.material.transparent && !o.userData.outline;
      o.receiveShadow = true;
    }
  });
}

/** 为全部街铺商品手工定制多部件微缩 3D 模型（彻底替换原先的单个方块/圆锥占位符） */
function buildProductModel(g) {
  const root = new THREE.Group();
  const id = g.id;
  const colMat = new THREE.MeshStandardMaterial({ color: g.color, roughness: 0.38, metalness: 0.15, emissive: g.color, emissiveIntensity: 0.16 });
  const creamMat = paint(0xfff5e4);
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.24, metalness: 0.88, emissive: 0x78350f, emissiveIntensity: 0.25 });

  if (id === 'seed') {
    // 神秘种子：麻布福袋 + 系带 + 发光嫩芽
    const bag = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), paint(0xc89d66));
    bag.scale.set(1, 0.88, 1);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.12, 12), paint(0xb58852));
    neck.position.y = 0.2;
    const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.025, 8, 20).rotateX(Math.PI / 2), paint(0xe5534b));
    ribbon.position.y = 0.18;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.22, 8), paint(0x4ade80));
    stem.position.y = 0.32;
    root.add(bag, neck, ribbon, stem);
    for (const s of [-1, 1]) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), colMat);
      leaf.scale.set(1.5, 0.45, 0.8);
      leaf.position.set(s * 0.09, 0.42, 0);
      leaf.rotation.z = -s * 0.35;
      root.add(leaf);
    }
  } else if (id === 'oysterTicket') {
    const card = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.3, 0.05), goldMat);
    card.rotation.x = -0.25;
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 10), creamMat);
    pearl.position.set(0, 0.02, 0.04);
    root.add(card, pearl);
  } else if (id === 'pc' || id === 'pcPlatter') {
    // 4090 显卡刺身拼盘：日式木盛台 + 三风扇 RTX 显卡切片 + 柠檬芥末
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 0.44), M.wood);
    board.position.y = -0.14;
    for (const lx of [-0.24, 0.24]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.42), M.wood);
      foot.position.set(lx, -0.2, 0);
      root.add(foot);
    }
    const gpu = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.26), M.dark);
    gpu.position.set(0, -0.04, -0.02);
    gpu.rotation.z = 0.08;
    const rgbBar = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.028, 0.03), new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false }));
    rgbBar.position.set(0, 0.03, 0.1);
    root.add(board, gpu, rgbBar);
    for (const fx of [-0.17, 0, 0.17]) {
      const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.13, 14), M.metal);
      fan.position.set(fx, -0.035, -0.02);
      root.add(fan);
    }
    const wasabi = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.09, 8), paint(0x65a30d));
    wasabi.position.set(0.24, -0.07, 0.13);
    root.add(wasabi);
  } else if (id === 'ram') {
    const pcb = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.18, 0.04), paint(0x15803d));
    pcb.rotation.z = 0.22;
    const goldEdge = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.035, 0.045), goldMat);
    goldEdge.position.set(0.02, -0.08, 0);
    goldEdge.rotation.z = 0.22;
    root.add(pcb, goldEdge);
    for (let i = -2; i <= 2; i++) {
      const chip = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.09, 0.052), M.dark);
      chip.position.set(i * 0.1, 0.02 + i * 0.022, 0);
      chip.rotation.z = 0.22;
      root.add(chip);
    }
  } else if (id === 'corn') {
    const cob = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.48, 14), paint(0xfacc15));
    cob.rotation.z = 0.35;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), paint(0xfacc15));
    tip.position.set(-0.08, 0.22, 0);
    root.add(cob, tip);
    for (const s of [-1, 1]) {
      const husk = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.42, 8), paint(0x4ade80));
      husk.position.set(0.04 + s * 0.06, -0.08, s * 0.04);
      husk.rotation.z = 0.35 + s * 0.32;
      root.add(husk);
    }
  } else if (id === 'oj' || id === 'yj' || id === 'water') {
    const isYj = id === 'yj';
    const isOj = id === 'oj';
    const cupCol = isOj ? 0xfb923c : isYj ? 0x9333ea : 0x60a5fa;
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.125, 0.44, 16),
      new THREE.MeshStandardMaterial({ color: cupCol, roughness: 0.14, metalness: 0.1, transparent: true, opacity: 0.88, emissive: isYj ? 0x7e22ce : cupCol, emissiveIntensity: isYj ? 0.55 : 0.12 }),
    );
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.172, 0.172, 0.04, 16), creamMat);
    lid.position.y = 0.23;
    const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 8), paint(isYj ? 0x4ade80 : 0xfef08a));
    straw.position.set(0.05, 0.32, 0);
    straw.rotation.z = -0.24;
    root.add(cup, lid, straw);
    if (isOj) {
      const slice = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.025, 14), paint(0xf97316));
      slice.rotation.x = Math.PI / 2;
      slice.position.set(-0.14, 0.22, 0.06);
      root.add(slice);
    }
  } else if (id === 'baozi' || id === 'ghostCombo') {
    // 竹蒸笼 + 鬼包子
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.14, 20), paint(0xd4a373));
    tray.position.y = -0.1;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.025, 8, 24).rotateX(Math.PI / 2), paint(0xb07d4f));
    rim.position.y = -0.03;
    root.add(tray, rim);
    const offsets = id === 'ghostCombo' ? [[-0.11, 0.08], [0.12, 0.06], [0, -0.11]] : [[0, 0]];
    for (const [bx, bz] of offsets) {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), paint(0xfdf4ff));
      bun.scale.y = 0.78;
      bun.position.set(bx, 0.03, bz);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), paint(0xe879f9));
      dot.position.set(bx, 0.11, bz);
      root.add(bun, dot);
    }
  } else if (id === 'kfc') {
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.38, 18), paint(0xdc2626));
    bucket.position.y = -0.04;
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.18, 0.12, 18), creamMat);
    stripe.position.y = -0.02;
    root.add(bucket, stripe);
    for (const dx of [-0.08, 0.08]) {
      const leg = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), paint(0xd97706));
      leg.scale.set(1.2, 0.85, 0.9);
      leg.position.set(dx, 0.19, 0);
      root.add(leg);
    }
  } else if (id === 'ren' || id === 'yao' || id === 'hao') {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.26, 0.06, 20), creamMat);
    plate.position.y = -0.12;
    const meat = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), colMat);
    meat.scale.set(1.25, 0.62, 0.95);
    meat.position.y = -0.02;
    const garnish = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), paint(0x22c55e));
    garnish.position.set(0.08, 0.08, 0.06);
    root.add(plate, meat, garnish);
  } else if (id === 'shi') {
    for (let i = 0; i < 3; i++) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.17 - i * 0.045, 0.052, 10, 20).rotateX(Math.PI / 2), paint(0x6b4423));
      coil.position.y = -0.1 + i * 0.085;
      root.add(coil);
    }
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.1, 10), paint(0x6b4423));
    tip.position.y = 0.16;
    root.add(tip);
  } else if (id === 'gadget') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.3), M.dark);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.2), new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false }));
    screen.position.set(0, 0.03, 0.155);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.16, 8), M.metal);
    ant.position.set(0.1, 0.24, 0);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), new THREE.MeshBasicMaterial({ color: 0xf43f5e, toneMapped: false }));
    ball.position.set(0.1, 0.33, 0);
    root.add(body, screen, ant, ball);
  } else if (id === 'cable') {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 10, 28), colMat);
    loop.rotation.x = 0.6;
    const plug1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.13, 0.05), M.metal);
    plug1.position.set(0.2, -0.05, 0.05);
    root.add(loop, plug1);
  } else {
    // 说明手册/指南类：翻开的精致立体手账书
    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.34), colMat);
    cover.rotation.x = 0.35;
    const pages = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.3), creamMat);
    pages.position.set(0, 0.03, -0.01);
    pages.rotation.x = 0.35;
    const bookmark = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.16), paint(0xef4444));
    bookmark.position.set(0.1, 0.04, 0.12);
    bookmark.rotation.x = 0.35;
    root.add(cover, pages, bookmark);
  }
  return root;
}

function rayBox(o, d, b, raw = null) {
  let tmin = 0;
  let tmax = Infinity;
  const axes = [[o.x, d.x, b.minX, b.maxX], [o.y, d.y, b.minY ?? 0, b.h], [o.z, d.z, b.minZ, b.maxZ]];
  for (const [ov, dv, mn, mx] of axes) {
    if (Math.abs(dv) < 1e-8) {
      if (ov < mn || ov > mx) return null;
      continue;
    }
    let t1 = (mn - ov) / dv;
    let t2 = (mx - ov) / dv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  // 若起点擦在外扩缓冲层边缘且相机射线正朝远离真实墙体的方向延伸，则绝不误拉近镜头
  if (tmin === 0 && raw) {
    const cx = clamp(o.x, raw.minX, raw.maxX);
    const cz = clamp(o.z, raw.minZ, raw.maxZ);
    if ((o.x - cx) * d.x + (o.z - cz) * d.z >= -1e-5) return null;
  }
  return tmin;
}

export class World {
  constructor({ envTex, ui, shadowSize = 2048 }) {
    this.ui = ui;
    this.scene = new THREE.Scene();
    this.scene.environment = envTex;
    this.scene.fog = new THREE.Fog(DAY.fog.getHex(), 70, 330);
    this.baseFov = 55;
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 800);
    this.circles = []; // round props the player bumps into
    this.benches = []; // 户外可跳上站立的长椅 (OBB)
    this.walls = []; // solid AABBs the player is pushed out of
    this.viewBoxes = []; // AABBs that block the camera
    this.interactables = []; // { x, y, z, r, area, label, action }
    this.mobs = [];
    this.critters = [];
    this.birds = [];
    this.clouds = [];
    this.rooms = {}; // roomId -> { x, z, spawn }
    this.zone = '';
    this.equippedId = SKINS[0].id;
    this.area = 'world';
    this.groundY = 0;
    this.swimming = false;
    this.speedBuff = 0;
    this.slowBuff = 0;
    this.studyT = 0;
    this.mobCd = 0;
    this.critterRespawn = [];
    this.time = 0;
    this.clock = new WorldClock();
    this.nightLights = [];
    this.fairyLights = [];
    this.fairyGlowMaterials = [];
    this.fairyFloaters = [];
    this.fairyLanterns = [];
    this.shopDisplays = [];
    this.shopInteriors = [];
    this._insideShopName = null;
    this.nightFactor = 0;
    this.sunOffset = new THREE.Vector3(14, 38, 10);
    this.magicMix = 0; // 0 = 普通昼夜, 1 = 魔界的紫黑夜色
    this.skillCd = {}; // 技能冷却剩余秒数
    this.skillFx = []; // 技能特效（扩散环）
    this.floaters = []; // 伤害飘字
    this.dummies = []; // 试炼场稻草人
    this.atkT = 0; // 攻击动作残留时间
    this.skillShakeT = 0;
    this.dustCd = 0;
    this.fountainJets = [];
    this.fountainTop = null;
    this.chronicleBook = null;
    this.chronicleRing = null;
    this.discussRing = null;
    this.discussFrontTex = null;
    this.moyuScreenTex = null;
    this._wbIdx = 0;
    this.lakeReeds = [];
    this.lakeBuoys = [];
    this.crystalRings = [];
    this.crystalCd = 0;
    this.ccfRadar = null;
    this.wireTripT = 0;
    this.wireTripCd = 0;
    this.shopVisitTimes = new Map();
    this.nightHomesVisited = new Set();
    this.poultryEnterAt = 0;
    this.poultryGroup = null;
    this.poultryCurtains = [];
    this.poultryFeathers = [];
    this.poultryShockT = 0;
    this.poultryFrenzyT = 0;
    this.poultryCallCd = 0;
    this._wasInPoultry = false;
    this.remotePlayers = new Map(); // uid -> 远程联机玩家实体
    this.selfBubble = null;
    this.selfBubbleT = 0;
    this.onSkill = null;
    this.onArchive = null;

    this.player = { x: 0, y: 0, z: 8, vx: 0, vy: 0, vz: 0, yaw: Math.PI, grounded: true, coyote: 0, buffer: 0 };
    this.yaw = Math.PI;
    this.pitch = 0.62; // 蛋仔派对式：默认俯角，可按住鼠标拖动微调
    this.dist = 5.6;
    this.distTarget = 5.6;
    this.camDist = 5.6;
    this.camT = new THREE.Vector3(0, 1.25, 8);

    this.buildLights(shadowSize);
    this.sky = makeSky({ top: DAY.top.getHex(), horizon: DAY.horizon.getHex(), sunDir: new THREE.Vector3(0.42, 0.78, 0.36).normalize(), sunColor: '#fff6dc', sunPower: 1.2, radius: 400 });
    this.scene.add(this.sky);
    this.buildGround();
    this.buildPlaza();
    this.buildStreet();
    this.buildEstate();
    this.buildLake();
    this.buildFairy();
    this.buildMagic();
    this.buildTrial();
    this.buildRooms();
    this.buildActors();
    this.applyDayNight(); // 按存档时间初始化天色，别等第一帧才跳变
  }

  buildLights(shadowSize) {
    this.shadowSize = shadowSize;
    this.sun = new THREE.DirectionalLight(0xfff3df, 3.0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    const sc = this.sun.shadow.camera;
    sc.left = -20;
    sc.right = 20;
    sc.top = 20;
    sc.bottom = -20;
    sc.near = 1;
    sc.far = 100;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.035;
    this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xcfe6ff, 0xe8dcc4, 1.5);
    this.scene.add(this.hemi);
  }

  /**
   * 24 小时天色：在关键帧之间插值天空 / 雾 / 太阳方位 / 环境光 / 街灯，
   * 最后再叠一层魔界的紫黑夜色（CCF 的地盘永远没有白天）。
   */
  applyDayNight() {
    const hour = this.clock.hour;
    let i = 0;
    while (i < TIME_KEYS.length - 2 && hour >= TIME_KEYS[i + 1].h) i++;
    const a = TIME_KEYS[i];
    const b = TIME_KEYS[i + 1];
    const t = clamp((hour - a.h) / (b.h - a.h), 0, 1);
    _skyTop.copy(a.top).lerp(b.top, t);
    _skyHorizon.copy(a.horizon).lerp(b.horizon, t);
    _skyFog.copy(a.fog).lerp(b.fog, t);
    _skySun.copy(a.sun).lerp(b.sun, t);
    let sunlight = lerp(a.sunlight, b.sunlight, t);
    let ambient = lerp(a.ambient, b.ambient, t);
    let night = lerp(a.night, b.night, t);
    let power = lerp(a.power, b.power, t);

    // 太阳 6 点东升、12 点当顶、18 点西落；夜里把天球上的光盘换成月亮。
    const ang = ((hour - 6) / 24) * TAU;
    const sd = _v.set(-Math.cos(ang), Math.sin(ang), 0.35).normalize();
    this.sunOffset.copy(sd).multiplyScalar(46);
    this.sunOffset.y = Math.max(14, this.sunOffset.y);
    const isMoon = sd.y < 0;
    _t.copy(sd);
    if (isMoon) _t.negate();

    const m = this.magicMix;
    _skyTop.lerp(NIGHT.top, m);
    _skyHorizon.lerp(NIGHT.horizon, m);
    _skyFog.lerp(NIGHT.fog, m);
    _skySun.lerp(MAGIC_SUN, m);
    sunlight = lerp(sunlight, 0.85, m);
    ambient = lerp(ambient, 0.85, m);
    night = lerp(night, 1, m);
    power = lerp(power, 0.12, m);

    const u = this.sky.material.uniforms;
    u.top.value.copy(_skyTop);
    u.horizon.value.copy(_skyHorizon);
    u.bottom.value.copy(_skyHorizon);
    u.sunDir.value.copy(_t);
    u.sunColor.value.copy(isMoon ? MOON_COLOR : _skySun);
    u.sunPower.value = isMoon ? lerp(0.42, 0.12, m) : power;
    if (u.uTime) u.uTime.value = this.time;
    if (u.uNight) u.uNight.value = night;

    this.scene.fog.color.copy(_skyFog);
    this.scene.fog.near = lerp(82, 50, night);
    this.scene.fog.far = lerp(360, 225, night);
    this.sun.intensity = sunlight;
    this.sun.color.copy(_skySun);
    this.hemi.intensity = ambient;
    this.hemi.color.copy(_skyHorizon);
    this.hemi.groundColor.copy(DAY_GROUND).lerp(NIGHT_GROUND, night);

    M.bulb.color.copy(BULB_DAY).lerp(BULB_NIGHT, night);
    M.glass.emissiveIntensity = 0.05 + night * 0.75;
    for (const l of this.nightLights) l.intensity = night * 7.5;
    for (const l of this.fairyLights) l.intensity = l.userData.baseIntensity * (0.18 + night * 0.82);
    for (const fm of this.fairyGlowMaterials) {
      fm.emissiveIntensity = lerp(fm.userData.dayGlow, fm.userData.nightGlow, night);
    }
    this.nightFactor = night;
  }

  /* ================= ground & zones ================= */

  buildGround() {
    const grassMat = new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 0.9, metalness: 0.01, envMapIntensity: 0.2 });
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), grassMat);
    grass.receiveShadow = true;
    this.scene.add(grass);

    const patch = (x, z, w, d, map, y = 0.02, alpha = false) => {
      const m = new THREE.MeshStandardMaterial({
        map,
        roughness: 0.84,
        metalness: 0.02,
        envMapIntensity: 0.22,
        transparent: alpha,
        depthWrite: !alpha,
      });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), m);
      p.position.set(x, y, z);
      p.receiveShadow = true;
      this.scene.add(p);
      return p;
    };
    const street = pavingTexture('#465266', '#364052');
    street.repeat.set(6, 15.3);
    patch(0, 44.4, 27, 61.2, street, 0.018);

    const estate = pavingTexture('#cfc2a8', '#bdb096');
    estate.repeat.set(8, 8);
    patch(0, -36, 54, 40, estate, 0.02); // 居民小区沉稳暖石砖

    // 生态区改用自然羽化径向过渡贴图，彻底消灭生硬纯色矩形块
    patch(-49, 0, 74, 68, biomePatchTexture('fairy'), 0.016, true);
    patch(49, 0, 74, 68, biomePatchTexture('magic'), 0.016, true);
    patch(0, -61, 72, 24, biomePatchTexture('beach'), 0.017, true);
    this.buildGroundDetail();
  }

  /** 地面铺装细节与远景轮廓：纯装饰，不注册任何碰撞体。 */
  buildGroundDetail() {
    // 广场同心环 + 放射状接缝
    const mark = new THREE.MeshBasicMaterial({ color: 0xf1e6cd, transparent: true, opacity: 0.42, depthWrite: false });
    for (const r of [5.2, 10.6, 13.2]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.16, 64).rotateX(-Math.PI / 2), mark);
      ring.position.y = 0.075;
      this.scene.add(ring);
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 3.2).rotateX(-Math.PI / 2), mark);
      line.position.set(Math.cos(a) * 11.9, 0.075, Math.sin(a) * 11.9);
      line.rotation.y = -a;
      this.scene.add(line);
    }
    // 步行街引导虚线与双侧路缘
    const road = new THREE.MeshBasicMaterial({ color: 0xe9e2cd, transparent: true, opacity: 0.38, depthWrite: false });
    for (let i = 0; i < 10; i++) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 2.4).rotateX(-Math.PI / 2), road);
      dash.position.set(0, 0.035, 24.8 + i * 5.2);
      this.scene.add(dash);
    }
    for (const sx of [-12.9, 12.9]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 61.2), paint(0x8b95a4));
      curb.position.set(sx, 0.07, 44.4);
      curb.receiveShadow = true;
      this.scene.add(curb);
    }
    // 远景林线：边界之外的低多边形轮廓，只用来填地平线，不参与碰撞
    const rnd = rng(909);
    const N = 96;
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.7, 1.0, 5, 5), paint(0x6f7d68), N);
    const canopies = new THREE.InstancedMesh(new THREE.ConeGeometry(3.4, 8, 6), paint(0x7fa87c), N);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      const rr = 125 + rnd() * 40;
      const x = Math.cos(a) * rr;
      const z = Math.sin(a) * rr;
      const s = 0.8 + rnd() * 1.3;
      dummy.rotation.set(0, rnd() * TAU, 0);
      dummy.scale.set(s, s, s);
      dummy.position.set(x, 2.5 * s, z);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, 9 * s, z);
      dummy.updateMatrix();
      canopies.setMatrixAt(i, dummy.matrix);
    }
    trunks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    this.scene.add(trunks, canopies);
  }

  /** 带铸铁椅腿、扶手与分段木条的长椅（替代原先悬空的单块木板）。 */
  makeOutdoorBench(x, z, ry = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    for (const i of [-0.14, 0, 0.14]) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.055, 0.12), M.wood);
      slat.position.set(0, 0.45, i);
      g.add(slat);
    }
    for (const y of [0.66, 0.82]) {
      const backSlat = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.12, 0.05), M.wood);
      backSlat.position.set(0, y, -0.23);
      backSlat.rotation.x = -0.1;
      g.add(backSlat);
    }
    for (const sx of [-0.72, 0.72]) {
      const legF = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.44, 0.07), M.iron);
      legF.position.set(sx, 0.22, 0.16);
      const legB = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.86, 0.07), M.iron);
      legB.position.set(sx, 0.43, -0.21);
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.44), M.iron);
      tie.position.set(sx, 0.41, -0.03);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.44), M.iron);
      arm.position.set(sx, 0.62, -0.03);
      const armPost = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.05), M.iron);
      armPost.position.set(sx, 0.52, 0.16);
      g.add(legF, legB, tie, arm, armPost);
    }
    shadows(g);
    this.scene.add(g);
    this.benches.push({ x, z, cos: Math.cos(ry), sin: Math.sin(ry), halfW: 0.9, halfD: 0.23, seatH: 0.48 });
    return g;
  }

  buildPlaza() {
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(14, 48).rotateX(-Math.PI / 2), paint(0xd9d3c7));
    plaza.position.y = 0.06;
    plaza.receiveShadow = true;
    this.scene.add(plaza);
    const plazaRim = new THREE.Mesh(new THREE.RingGeometry(13.85, 14.25, 64).rotateX(-Math.PI / 2), paint(0xbcb5a6));
    plazaRim.position.y = 0.065;
    plazaRim.receiveShadow = true;
    this.scene.add(plazaRim);

    // 广场北口的牌坊 + 游戏标题：立柱内收至 ±11.0，与两侧店铺留出 2.4m 宽敞通道，消除夹缝卡位
    const archGroup = new THREE.Group();
    const archMat = paint(0x2a3046);
    const trimMat = paint(0xd9b25f);
    const plinthMat = paint(0x9ea5b4);
    for (const px of [-11.0, 11.0]) {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.46, 1.08), plinthMat);
      plinth.position.set(px, 0.23, 23);
      const plinthCap = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.92), trimMat);
      plinthCap.position.set(px, 0.53, 23);
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.72, 5.3, 0.72), archMat);
      pillar.position.set(px, 3.15, 23);
      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.16, 0.84), trimMat);
      collar.position.set(px, 5.2, 23);
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.26, 0.54), archMat);
      bracket.position.set(px - Math.sign(px) * 0.35, 5.42, 23);
      archGroup.add(plinth, plinthCap, pillar, collar, bracket);
      for (const gz of [22.61, 23.39]) {
        const glow = new THREE.Mesh(new THREE.BoxGeometry(0.08, 4.35, 0.04), new THREE.MeshBasicMaterial({ color: 0x48dbfb, toneMapped: false }));
        glow.position.set(px, 2.85, gz);
        archGroup.add(glow);
      }
      this.circles.push({ x: px, z: 23, r: 0.34, h: 5.5, pad: 0.24 });
      this.circles.push({ x: px, z: 23, r: 0.56, h: 0.38, pad: 0.22, standH: 0.58, standR: 0.88 });
    }
    const lowerBeam = new THREE.Mesh(new THREE.BoxGeometry(23.4, 0.36, 0.58), archMat);
    lowerBeam.position.set(0, 5.55, 23);
    const mainBeam = new THREE.Mesh(new THREE.BoxGeometry(24.4, 0.62, 0.74), archMat);
    mainBeam.position.set(0, 6.02, 23);
    const goldTrim = new THREE.Mesh(new THREE.BoxGeometry(24.6, 0.1, 0.8), trimMat);
    goldTrim.position.set(0, 6.36, 23);
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.28, 0.92), paint(0x353d58));
    topCap.position.set(0, 6.54, 23);
    archGroup.add(lowerBeam, mainBeam, goldTrim, topCap);

    const titleTex = canvasTexture(1024, 224, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.font = '900 132px "STXingkai", "KaiTi", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = '#feca57';
      ctx.shadowBlur = 26;
      ctx.fillStyle = '#ffe9a8';
      ctx.fillText('冲奖王朝：2024', w / 2, h / 2 + 6);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fffbe6';
      ctx.fillText('冲奖王朝：2024', w / 2, h / 2 + 6);
    });
    const titleMat = new THREE.MeshBasicMaterial({ map: titleTex, transparent: true, toneMapped: false });
    const titleFront = new THREE.Mesh(new THREE.PlaneGeometry(10.8, 2.3), titleMat);
    titleFront.position.set(0, 5.95, 22.58);
    titleFront.rotation.y = Math.PI;
    const titleBack = new THREE.Mesh(new THREE.PlaneGeometry(10.8, 2.3), titleMat);
    titleBack.position.set(0, 5.95, 23.42);
    shadows(archGroup);
    this.scene.add(archGroup, titleFront, titleBack);

    // 喷泉（带宽池沿压顶石、双层水盘与水柱细节）
    const f = new THREE.Group();
    f.position.set(0, 0, 0);
    const stepBase = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.12, 0.14, 32), paint(0xcbc4b4));
    stepBase.position.y = 0.07;
    const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(2.62, 2.78, 0.48, 32), paint(0xbfb8a8));
    tier1.position.y = 0.34;
    const rim1 = new THREE.Mesh(new THREE.TorusGeometry(2.62, 0.11, 10, 32).rotateX(Math.PI / 2), paint(0xd5cebf));
    rim1.position.y = 0.58;
    const water = new THREE.Mesh(new THREE.CircleGeometry(2.5, 32).rotateX(-Math.PI / 2), M.water);
    water.position.y = 0.53;
    const ped1 = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.78, 0.55, 16), paint(0xb2ab9c));
    ped1.position.y = 0.75;
    const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.15, 0.32, 24), paint(0xc4bdb0));
    tier2.position.y = 1.16;
    const water2 = new THREE.Mesh(new THREE.CircleGeometry(1.32, 24).rotateX(-Math.PI / 2), M.water);
    water2.position.y = 1.33;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 1.1, 14), paint(0xb2ab9c));
    pillar.position.y = 1.82;
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.22, 12), trimMat);
    nozzle.position.y = 2.42;
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.44, 16, 12), M.water);
    top.scale.set(0.85, 1.25, 0.85);
    top.position.y = 2.75;
    this.fountainTop = top;
    const foamMat = new THREE.MeshBasicMaterial({ color: 0xe6f8ff, transparent: true, opacity: 0.55, depthWrite: false });
    const foam1 = new THREE.Mesh(new THREE.RingGeometry(2.22, 2.48, 36).rotateX(-Math.PI / 2), foamMat);
    foam1.position.y = 0.545;
    const foam2 = new THREE.Mesh(new THREE.RingGeometry(1.06, 1.3, 28).rotateX(-Math.PI / 2), foamMat);
    foam2.position.y = 1.345;
    f.add(stepBase, tier1, rim1, water, foam1, ped1, tier2, water2, foam2, pillar, nozzle, top);
    const dropGeo = new THREE.SphereGeometry(0.065, 8, 6);
    const dropMat = new THREE.MeshBasicMaterial({ color: 0xd8f5ff, transparent: true, opacity: 0.82 });
    for (let i = 0; i < 16; i++) {
      const dm = new THREE.Mesh(dropGeo, dropMat);
      f.add(dm);
      this.fountainJets.push({ mesh: dm, a: (i / 8) * TAU, phase: (i / 16) });
    }
    shadows(f);
    this.scene.add(f);
    // 三层喷泉分层侧碰与顶面站立平台（一级池沿 0.58m -> 二级水盘 1.38m -> 顶端喷口 2.45m，触发「雷电法王·碎片②」）
    this.circles.push({ x: 0, z: 0, r: 2.62, h: 0.38, pad: 0.24, standH: 0.58, standR: 2.98 });
    this.circles.push({ x: 0, z: 0, r: 1.22, minY: 0.48, h: 1.18, pad: 0.22, standH: 1.38, standR: 1.56 });
    this.circles.push({ x: 0, z: 0, r: 0.28, minY: 1.28, h: 2.24, pad: 0.22, standH: 2.45, standR: 0.72 });

    // 王朝纪事碑（中央广场每日剧情签到与「下一天」推进交互台）
    const mon = new THREE.Group();
    const mx = 4.6;
    const mz = 4.4;
    const mBase = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.88, 0.24, 8), paint(0xd6cfc2));
    mBase.position.set(mx, 0.16, mz);
    const mCol = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 1.15, 8), paint(0x2c3552));
    mCol.position.set(mx, 0.84, mz);
    const mCap = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.12, 0.72), trimMat);
    mCap.position.set(mx, 1.46, mz);
    const book = new THREE.Group();
    book.position.set(mx, 1.78, mz);
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.46), paint(0xfffbeb));
      wing.position.set(s * 0.16, 0, 0);
      wing.rotation.z = -s * 0.24;
      const cover = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.035, 0.49), trimMat);
      cover.position.set(s * 0.17, -0.03, 0);
      cover.rotation.z = -s * 0.24;
      book.add(wing, cover);
    }
    this.chronicleBook = book;
    const mRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.08, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }),
    );
    mRing.position.set(mx, 0.085, mz);
    this.chronicleRing = mRing;
    const mTag = labelSprite('王朝纪事碑 · 今日剧情', { accent: '#fbbf24', width: 2.6 });
    mTag.position.set(mx, 2.52, mz);
    mon.add(mBase, mCol, mCap, book);
    shadows(mon);
    this.scene.add(mon, mRing, mTag);
    this.circles.push({ x: mx, z: mz, r: 0.64, h: 0.24, pad: 0.2, standH: 0.42, standR: 0.94 });
    this.circles.push({ x: mx, z: mz, r: 0.42, minY: 0.32, h: 1.28, pad: 0.2, standH: 1.48, standR: 0.72 });
    this.interactables.push({
      x: mx,
      z: mz,
      r: 2.1,
      area: 'world',
      label: () => {
        const st = systems.currentStory();
        return st.allDone ? `Day ${systems.day} 剧情已完成 · 点击进入下一天` : `翻阅王朝纪事碑（Day ${systems.day} · 剧情 ${st.doneCount}/${st.totalCount}）`;
      },
      sub: '完成当日全部剧情后即可手动进入下一天',
      action: () => {
        const newly = systems.completeStoryStep('plaza_chronicle');
        if (newly) this.ui.toast(`📖 已签到 Day ${systems.day} 纪事卷宗！`);
        this.ui.syncStats?.();
        this.ui.openDayPanel();
      },
    });

    // OI-Coding 讨论区（正面） + Issues 反馈栏（背面：可选 BUG/FEATURE，报 BUG 全屏大红自动改 FEATURE）
    const dk = new THREE.Group();
    const dx = -4.6;
    const dz = 4.4;
    const dRot = 0.42;
    const fnx = Math.sin(dRot);
    const fnz = Math.cos(dRot);
    dk.position.set(dx, 0, dz);
    dk.rotation.y = dRot;
    const dPed = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.9, 0.22, 8), paint(0xd6cfc2));
    dPed.position.y = 0.14;
    for (const sx of [-0.66, 0.66]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 1.86, 10), M.iron);
      leg.position.set(sx, 1.05, 0);
      const stripF = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.16, 0.035), new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false }));
      stripF.position.set(sx, 1.38, 0.065);
      const stripB = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.16, 0.035), new THREE.MeshBasicMaterial({ color: 0xf43f5e, toneMapped: false }));
      stripB.position.set(sx, 1.38, -0.065);
      dk.add(leg, stripF, stripB);
    }
    const dCabinet = new THREE.Mesh(new THREE.BoxGeometry(1.48, 1.12, 0.14), paint(0x1b263b));
    dCabinet.position.y = 1.44;
    const dAwningF = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.11, 0.18), paint(0x0284c7));
    dAwningF.position.set(0, 2.04, 0.08);
    const dAwningB = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.11, 0.18), paint(0xbe123c));
    dAwningB.position.set(0, 2.04, -0.08);
    const dTex = canvasTexture(512, 360, (ctx, w, h) => {
      ctx.fillStyle = '#0c1526';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(0, 0, w, 58);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 23px "Microsoft YaHei", sans-serif';
      ctx.fillText('HYDRO · OI-CODING / DISCUSS', 18, 37);
      const rows = [
        ['#38bdf8', '[置顶] Chinhol：严重警告！ / C++难吗？(29)'],
        ['#fde047', '[114,515👁] DeepSeek-v4-pro：自我介绍'],
        ['#fda4af', '[热帖] 唐诗晴：cj2024真有人玩么 / 雷霆大作'],
        ['#6ee7b7', '[控诉] 陈赫赫：ccf 坚持用脚造数据🦶'],
        ['#c4b5fd', '[背面▶] 绕到电子屏背面提交 BUG / FEATURE'],
      ];
      ctx.font = '700 18.5px "Microsoft YaHei", sans-serif';
      rows.forEach(([col, txt], idx) => {
        const ry = 84 + idx * 52;
        ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
        roundRect(ctx, 14, ry - 24, w - 28, 42, 8);
        ctx.fill();
        ctx.fillStyle = col;
        ctx.fillText(txt, 24, ry + 3);
      });
    });
    this.discussFrontTex = dTex;
    const issuesTex = canvasTexture(512, 360, (ctx, w, h) => {
      ctx.fillStyle = '#140c16';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#be123c';
      ctx.fillRect(0, 0, w, 58);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 22px "Microsoft YaHei", sans-serif';
      ctx.fillText('🐛 ISSUES 反馈栏 · BUG & FEATURE', 16, 37);
      const rows = [
        ['#4ade80', '待修 BUG：0 个  |  认证 FEATURE：100%'],
        ['#fde047', '[✨ FEATURE] 掀门帘 45 只鸡鸭鹅飞到脸上'],
        ['#7dd3fc', '[✨ FEATURE] 自习室地板插线板把人绊倒'],
        ['#c4b5fd', '[✨ FEATURE] 超管可赠送无下限负数 RP'],
        ['#fda4af', '[🚨 点击按 E] 提交 BUG 或 FEATURE 工单'],
      ];
      ctx.font = '700 18.5px "Microsoft YaHei", sans-serif';
      rows.forEach(([col, txt], idx) => {
        const ry = 84 + idx * 52;
        ctx.fillStyle = idx === 0 ? 'rgba(6, 78, 59, 0.55)' : 'rgba(45, 22, 38, 0.88)';
        roundRect(ctx, 14, ry - 24, w - 28, 42, 8);
        ctx.fill();
        ctx.fillStyle = col;
        ctx.fillText(txt, 24, ry + 3);
      });
    });
    const dScreenF = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.96), new THREE.MeshBasicMaterial({ map: dTex, toneMapped: false }));
    dScreenF.position.set(0, 1.44, 0.076);
    const dScreenB = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.96), new THREE.MeshBasicMaterial({ map: issuesTex, toneMapped: false }));
    dScreenB.position.set(0, 1.44, -0.076);
    dScreenB.rotation.y = Math.PI;
    dk.add(dPed, dCabinet, dAwningF, dAwningB, dScreenF, dScreenB);
    shadows(dk);
    const dRing = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.05, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.52, side: THREE.DoubleSide, depthWrite: false }),
    );
    dRing.position.set(dx, 0.085, dz);
    this.discussRing = dRing;
    const dTag = labelSprite('正面：讨论区 · 背面：Issues 栏', { accent: '#38bdf8', width: 2.95 });
    dTag.position.set(dx + fnx * 0.16, 2.56, dz + fnz * 0.16);
    const iTag = labelSprite('🐛 Issues 反馈栏 · BUG / FEATURE', { accent: '#fb7185', width: 2.85 });
    iTag.position.set(dx - fnx * 0.28, 2.22, dz - fnz * 0.28);
    this.scene.add(dk, dRing, dTag, iTag);
    this.circles.push({ x: dx, z: dz, r: 0.68, h: 2.0 });
    // 正面交互点（法线正方向 +0.95m）：打开 OI-Coding & MTOJ 讨论区
    this.interactables.push({
      x: dx + fnx * 0.95,
      z: dz + fnz * 0.95,
      r: 1.85,
      area: 'world',
      label: '浏览 OI-Coding 讨论区神帖（背面为 Issues 栏）',
      sub: '围观 114,515 浏览奇观与 MTOJ 赛域彩蛋（快捷键 G）',
      action: () => {
        sfx.uiTick();
        this.onArchive?.('oic_114515');
        this.ui.openDiscussBoard?.({ source: 'plaza' });
      },
    });
    // 背面交互点（法线反方向 -0.95m）：打开中央广场讨论栏背面的 Issues 反馈栏
    this.interactables.push({
      x: dx - fnx * 0.95,
      z: dz - fnz * 0.95,
      r: 1.85,
      area: 'world',
      label: '打开 Issues 反馈栏（可选 BUG / FEATURE）',
      sub: '中央广场讨论栏背面 · 当前全服待修 BUG：0（快捷键 I）',
      action: () => {
        sfx.uiTick();
        this.ui.openIssuesBoard?.({ source: 'plaza-back' });
      },
    });

    for (const [i, [x, z]] of [[-6, 5], [6, 5], [-6, -5], [6, -5]].entries()) {
      const lamp = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.24, 10), M.iron);
      base.position.set(x, 0.12, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.075, 3.3, 10), M.metal);
      pole.position.set(x, 1.82, z);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.1, 10), M.iron);
      collar.position.set(x, 3.45, z);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), M.bulb);
      bulb.position.set(x, 3.6, z);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.14, 10), M.iron);
      cap.position.set(x, 3.76, z);
      lamp.add(base, pole, collar, bulb, cap);
      shadows(lamp);
      this.scene.add(lamp);
      if (i < 2) {
        const glow = new THREE.PointLight(0xffd28a, 0, 9, 2);
        glow.position.set(x, 3.55, z);
        this.scene.add(glow);
        this.nightLights.push(glow);
      }
      this.circles.push({ x, z, r: 0.22, h: 3.4 });
    }
    for (const [x, z, ry] of [[-9, 8, 0.6], [9, 8, -0.6], [-9, -8, -0.6], [9, -8, 0.6]]) {
      this.makeOutdoorBench(x, z, ry);
    }
    // 花坛（带石砌底座边圈与错落花丛）
    for (const [x, z] of [[-11, 0], [11, 0]]) {
      const planter = new THREE.Group();
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(1.26, 1.42, 0.44, 18), paint(0xc9b8a0));
      pot.position.set(x, 0.22, z);
      const potRim = new THREE.Mesh(new THREE.TorusGeometry(1.26, 0.08, 8, 20).rotateX(Math.PI / 2), paint(0xd8cbb6));
      potRim.position.set(x, 0.44, z);
      const bush = new THREE.Mesh(new THREE.SphereGeometry(1.06, 16, 12), paint(0x6fb36b));
      bush.scale.set(1.05, 0.68, 1.05);
      bush.position.set(x, 0.58, z);
      planter.add(pot, potRim, bush);
      for (const [dx, dz, col] of [[-0.4, 0.3, 0xe56b7c], [0.42, -0.25, 0xffbe55], [0.05, 0.45, 0xf2849e], [-0.28, -0.38, 0xffe07d], [0.35, 0.32, 0xe56b7c]]) {
        const bl = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), paint(col));
        bl.position.set(x + dx, 0.92, z + dz);
        planter.add(bl);
      }
      shadows(planter);
      this.scene.add(planter);
      this.circles.push({ x, z, r: 1.22, h: 0.28, pad: 0.22, standH: 0.48, standR: 1.54 });
      this.circles.push({ x, z, r: 0.82, minY: 0.38, h: 0.7, pad: 0.2, standH: 0.9, standR: 1.14 });
    }
  }

  /* ================= 步行街（北） ================= */

  /**
   * 空心店铺：四面墙 + 门洞 + 玻璃橱窗 + 店内地台 + 实体商品货架。
   * 走近货架按 E 直接买，不再弹商店窗口。
   */
  makeShop(side, z, name, color, accent, w = 8, h = 6, d = 7, opts = {}) {
    const { backDoor = false } = opts;
    const fx = side * 13.5;            // 朝街的门面 x
    const bx = fx + side * d;           // 背墙 x
    const cx = (fx + bx) / 2;
    const ac = new THREE.Color(accent);
    const goods = SHOP_GOODS[name] || [];

    // 地台（步行街铺装只到 |x| = 13.5，店内需要自己的地板）+ 门口迎宾垫
    const floor = new THREE.Mesh(new THREE.BoxGeometry(d - 0.24, 0.12, w - 0.24), paint(0xe9dfc9));
    floor.position.set(cx, 0.06, z);
    floor.receiveShadow = true;
    this.scene.add(floor);
    const mat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.03, 1.75), paint(ac.clone().multiplyScalar(0.65).getHex()));
    mat.position.set(fx - side * 0.22, 0.125, z);
    mat.receiveShadow = true;
    this.scene.add(mat);

    const trimColor = new THREE.Color(color).multiplyScalar(0.76).getHex();
    const addWall = (x, zz, sx, sz, low, full, glassAbove, viewShopId = name, viewH = null) => {
      const base = new THREE.Mesh(new THREE.BoxGeometry(sx, low, sz), paint(color));
      base.position.set(x, low / 2, zz);
      this.scene.add(base);
      shadows(base);
      if (glassAbove && full > low + 0.15) {
        const sill = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.05, 0.07, sz + 0.05), M.metal);
        sill.position.set(x, low + 0.02, zz);
        this.scene.add(sill);
        const gh = full - low - 0.08;
        const gx = sx > 0.5 ? sx * 0.96 : 0.1;
        const gz = sz > 0.5 ? sz * 0.96 : 0.1;
        const glass = new THREE.Mesh(new THREE.BoxGeometry(gx, gh, gz), M.glass);
        glass.position.set(x, low + 0.04 + gh / 2, zz);
        this.scene.add(glass);
      }
      const bb = { minX: x - sx / 2, maxX: x + sx / 2, minZ: zz - sz / 2, maxZ: zz + sz / 2 };
      this.walls.push(bb);
      this.viewBoxes.push({ ...bb, h: viewH ?? Math.max(low + 1.0, 3.8), shopId: viewShopId });
    };

    const halfDoor = 1.1;
    // 背墙：普通店铺整面实心；带后院围栏的店铺（鸡鸭鹅）在背墙正中留出通往后院围栏的不透明布帘后门
    if (!backDoor) {
      addWall(bx - side * 0.12, z, 0.24, w, h, h, false);
    } else {
      // 鸡鸭鹅店背墙：矮踢脚墙 + 全通透大玻璃窗 + 透明软门帘门洞，从店里看后院围栏一清二楚
      const bxWall = bx - side * 0.12;
      for (const [z0, z1] of [[z - w / 2, z - halfDoor], [z + halfDoor, z + w / 2]]) {
        addWall(bxWall, (z0 + z1) / 2, 0.24, z1 - z0, 0.95, h, true, '鸡鸭鹅围栏', 3.8);
      }
      for (const dz of [-halfDoor, halfDoor]) {
        const bPost = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.85, 0.12), M.iron);
        bPost.position.set(bxWall, 1.425, z + dz);
        this.scene.add(bPost);
      }
      const bLintel = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, halfDoor * 2 + 0.14), M.iron);
      bLintel.position.set(bxWall, 2.85, z);
      const bHeader = new THREE.Mesh(new THREE.BoxGeometry(0.08, h - 2.95, halfDoor * 2 - 0.08), M.glass);
      bHeader.position.set(bxWall, 2.95 + (h - 2.95) / 2, z);
      const bSign = new THREE.Mesh(
        new THREE.PlaneGeometry(2.6, 0.56),
        new THREE.MeshBasicMaterial({ map: signTexture('后院围栏 · 观赏区 ▶', '#f7dc6f'), toneMapped: false }),
      );
      bSign.position.set(bxWall - side * 0.16, 3.45, z);
      bSign.rotation.y = -side * (Math.PI / 2);
      this.scene.add(bLintel, bHeader, bSign);
    }

    // 顶部女儿墙压边
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(d + 0.16, 0.24, w + 0.16), paint(trimColor));
    parapet.position.set(cx, h + 0.12, z);
    shadows(parapet);
    this.scene.add(parapet);
    // 两侧墙：下半截矮墙 + 上半截玻璃，从步行街看鸡鸭鹅店本体完全是正常通透的小店
    for (const sz of [z - w / 2 + 0.12, z + w / 2 - 0.12]) {
      addWall(cx, sz, d, 0.24, 1.5, h, true);
    }
    // 门面：中间留 2.2 宽的门洞，两侧同样是矮墙 + 玻璃
    for (const [z0, z1] of [[z - w / 2, z - halfDoor], [z + halfDoor, z + w / 2]]) {
      if (z1 - z0 < 0.2) continue;
      addWall(fx - side * 0.12, (z0 + z1) / 2, 0.24, z1 - z0, 1.3, h, true);
    }
    // 门框与拉手细节（不挡路）
    for (const dz of [-halfDoor, halfDoor]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.85, 0.14), M.iron);
      post.position.set(fx - side * 0.12, 1.425, z + dz);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.46, 8), M.metal);
      handle.position.set(fx - side * 0.24, 1.18, z + dz * 0.82);
      this.scene.add(post, handle);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, halfDoor * 2 + 0.14), M.iron);
    lintel.position.set(fx - side * 0.12, 2.85, z);
    const transom = new THREE.Mesh(new THREE.BoxGeometry(0.08, h - 2.95, halfDoor * 2 - 0.12), M.glass);
    transom.position.set(fx - side * 0.12, 2.95 + (h - 2.95) / 2, z);
    this.scene.add(lintel, transom);

    // 雨棚 + 斜拉杆 + 招牌
    const awning = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.15, w + 0.45), paint(ac.getHex()));
    awning.position.set(fx - side * 0.48, h - 0.05, z);
    const awningLip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, w + 0.47), paint(0xffffff));
    awningLip.position.set(fx - side * 1.04, h - 0.12, z);
    this.scene.add(awning, awningLip);
    shadows(awning);
    for (const dz of [-w * 0.34, w * 0.34]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.08, 6), M.iron);
      rod.position.set(fx - side * 0.52, h + 0.25, z + dz);
      rod.rotation.z = side * 0.98;
      this.scene.add(rod);
    }
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.28, w * 0.72), M.dark);
    board.position.set(fx - side * 0.16, h - 0.86, z);
    this.scene.add(board);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.64, 1.06), new THREE.MeshBasicMaterial({ map: signTexture(name, accent), toneMapped: false }));
    sign.position.set(fx - side * 0.26, h - 0.86, z);
    sign.rotation.y = -side * Math.PI / 2;
    this.scene.add(sign);
    // 门面灯：夜里和街灯一起亮
    const shopLamp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, w * 0.52), M.bulb);
    shopLamp.position.set(fx - side * 0.32, h - 0.22, z);
    this.scene.add(shopLamp);

    this.shopInteriors.push({ name, minX: Math.min(fx, bx) + 0.35, maxX: Math.max(fx, bx) - 0.35, minZ: z - w / 2 + 0.3, maxZ: z + w / 2 - 0.3 });

    // 实体货架：沿 z 最多 3 列，超过就往后墙方向再排一行
    const cols = Math.min(3, goods.length);
    const colGap = backDoor && cols === 2 ? 3.2 : 2.35;
    goods.forEach((g, idx) => {
      const row = Math.floor(idx / 3);
      const col = idx % 3;
      const x = bx - side * ((backDoor ? 1.8 : 1.35) + row * 1.85);
      const zz = cols <= 1 ? z : z - ((cols - 1) * colGap) / 2 + col * colGap;
      const stand = new THREE.Group();
      stand.position.set(x, 0, zz);

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.1, 1.04), M.iron);
      plinth.position.y = 0.05;
      const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.62, 0.92), M.wood);
      pedestal.position.y = 0.41;
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.09, 1.08), paint(ac.getHex()));
      top.position.y = 0.765;
      stand.add(plinth, pedestal, top);
      const product = buildProductModel(g);
      product.position.y = 1.18;
      stand.add(product);
      shadows(stand);
      this.scene.add(stand);

      const ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.82, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: ac, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }));
      ring.position.set(x, 0.13, zz);
      this.scene.add(ring);
      const tag = labelSprite(g.cost ? `${g.name} · ${g.cost} RP` : g.name, { accent, width: 2.55 });
      tag.position.set(x, 2.12, zz);
      this.scene.add(tag);

      const display = { goods: g, product, ring, tag, pulse: 0, baseY: 1.18 };
      this.shopDisplays.push(display);
      this.circles.push({ x, z: zz, r: 0.52, h: 0.62, pad: 0.22, standH: 0.82, standR: 0.84 });
      this.interactables.push({
        x, z: zz, r: 1.85, area: 'world',
        label: () => (g.cost ? `购买 ${g.name} · ${g.cost} RP` : `查看 ${g.name}`),
        sub: g.desc,
        action: () => this.buyDisplay(display),
      });
    });
    return { fx, bx, cx, z, w, h, d, name };
  }

  /** 在货架旁按 E：使用 RP 消费，同步触发每日剧情、3D 货架飘字、音效与老滚木碎片彩蛋 */
  buyDisplay(display) {
    const g = display.goods;
    display.pulse = 1;
    const sx = display.product.position.x;
    const sz = display.product.position.z;
    if (g.effect === 'info') {
      sfx.uiTick();
      systems.completeStoryStep('street_shop');
      this.ui.syncStats?.();
      this.ui.toast(g.desc);
      return;
    }
    if (g.effect === 'oyster') {
      this.startOyster();
      return;
    }
    if (g.effect === 'seed') {
      const r = this.ui.onBuySeed();
      if (r.ok) {
        sfx.buy();
        this.floatText(r.pet ? '🌱 种出灵宠！' : '💨 空壳种子', sx, 2.35, sz, r.pet ? '#6ee7b7' : '#cbd5e1');
      }
      this.ui.toast(r.msg);
      this.ui.syncStats?.();
      return;
    }
    const msg = this.ui.onEat({ id: g.id, cost: g.cost, name: g.name });
    const ok = !String(msg).includes('不够') && !String(msg).includes('不足');
    if (ok) {
      sfx.buy();
      if (g.cost > 0 && !systems.isInfinite) {
        this.floatText(`-${g.cost} RP`, sx, 2.35, sz, '#fde047');
      }
    }
    if (g.id === 'corn' && ok) {
      this.poultryFrenzyT = 6.5;
      this.poultryShockT = Math.max(this.poultryShockT, 0.9);
      sfx.squawk();
      this.ui.banner('🌽 玉米撒出！！鸡鸭鹅彻底狂暴糊脸！！');
    }
    this.ui.toast(msg);
    this.ui.syncStats?.();
  }

  buildStreet() {
    // 路灯（内收至 ±11.5，带灯座、悬挑灯臂与灯罩，让店门口通道更宽敞）
    for (let z = 16; z <= 64; z += 12) {
      for (const side of [-1, 1]) {
        const lx = side * 11.5;
        const lamp = new THREE.Group();
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, 0.26, 10), M.iron);
        base.position.set(lx, 0.13, z);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.088, 4.1, 10), M.metal);
        pole.position.set(lx, 2.15, z);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.07, 0.07), M.iron);
        arm.position.set(lx - side * 0.25, 4.22, z);
        const hood = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.28), M.iron);
        hood.position.set(lx - side * 0.44, 4.26, z);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.09, 0.22), M.bulb);
        head.position.set(lx - side * 0.44, 4.18, z);
        lamp.add(base, pole, arm, hood, head);
        shadows(lamp);
        this.scene.add(lamp);
        // 只给一部分路灯配真实点光源，避免夜里几十盏灯一起拖慢渲染
        if (z === 16 || z === 40 || z === 64) {
          const glow = new THREE.PointLight(0xffd28a, 0, 10, 2);
          glow.position.set(lx - side * 0.44, 4.1, z);
          this.scene.add(glow);
          this.nightLights.push(glow);
        }
        this.circles.push({ x: lx, z, r: 0.2, h: 3.4 });
      }
    }

    this.makeShop(-1, 18, '宠物店', 0x5a6cd8, '#8fe06a', 8, 5.6, 7);
    this.makeShop(-1, 30, '电脑刺身', 0x3a4a6a, '#48dbfb', 8, 6.5, 7);
    this.makeShop(-1, 42, '鸡鸭鹅', 0x6a5a48, '#f7dc6f', 8, 5, 7, { backDoor: true });
    this.makeShop(-1, 54, '便利店', 0x4a6a5a, '#7fd6a0');
    this.makeShop(1, 18, '鬼包子', 0x7a3a4a, '#ff9ff3', 8, 6.5, 7);
    this.makeShop(1, 30, '码力特色小吃', 0x8a5a2a, '#feca57', 10, 5.5, 8);
    this.makeShop(1, 44, '潮玩数码', 0x4a5a6a, '#48dbfb');
    this.makeShop(1, 56, '便利店', 0x3a4a5a, '#7fd6a0');

    // 鬼包子旁边的外挂楼梯与二楼自习室门厅：带钢梁支撑、防滑踏板、转角平台及二楼门厅体块
    const stairGroup = new THREE.Group();
    const stairZ = 23.85; // 23.25 .. 24.45，把二楼走廊平台拓宽到 1.25m（z: 22.00 .. 23.25）
    for (let i = 0; i < 12; i++) {
      const hStep = 0.3 * (i + 1);
      const sx = 14.4 + (i + 0.5) * 0.46;
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.46, hStep, 1.16), M.metal);
      step.position.set(sx, hStep / 2, stairZ);
      const tread = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.05, 1.22), M.iron);
      tread.position.set(sx, hStep - 0.02, stairZ);
      stairGroup.add(step, tread);
    }
    // 楼梯两侧斜向钢梁
    const slopeAng = Math.atan2(3.6, 5.52);
    for (const sz of [stairZ - 0.6, stairZ + 0.6]) {
      const stringer = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.14, 0.08), M.iron);
      stringer.position.set(17.16, 1.82, sz);
      stringer.rotation.z = slopeAng;
      stairGroup.add(stringer);
    }
    // 二楼门前走廊平台 + 楼梯顶转角平台（总顶面高度 y = 3.60）
    const landing = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.24, 1.25), M.metal);
    landing.position.set(18.65, 3.48, 22.625);
    const turnDeck = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.24, 1.2), M.metal);
    turnDeck.position.set(20.36, 3.48, stairZ);
    stairGroup.add(landing, turnDeck);
    // 紧贴墙根的钢立柱与三角斜撑（不占通道空间，同时消除平台“悬空感”）
    for (const px of [16.65, 20.65]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.4, 0.16), M.iron);
      col.position.set(px, 1.7, 22.1);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.15, 0.08), M.iron);
      brace.position.set(px, 2.98, 22.52);
      brace.rotation.x = 0.72;
      stairGroup.add(col, brace);
    }
    const railMat = M.iron;
    for (const [rx0, ry0] of [[14.55, 0.65], [16.35, 1.82], [18.15, 3.0], [19.95, 4.05]]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.96, 0.06), railMat);
      post.position.set(rx0, ry0, stairZ + 0.6);
      stairGroup.add(post);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.06, 0.06), railMat);
    rail.position.set(17.25, 2.86, stairZ + 0.6);
    rail.rotation.z = slopeAng;
    const railMid = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.04, 0.04), railMat);
    railMid.position.set(17.25, 2.46, stairZ + 0.6);
    railMid.rotation.z = slopeAng;
    stairGroup.add(rail, railMid);
    // 二楼平台边缘护栏（东侧、北转角与西端）
    for (const [bx, bz, bw, bd] of [
      [20.76, 23.22, 0.06, 2.44],
      [20.36, stairZ + 0.6, 0.86, 0.06],
      [16.54, 22.62, 0.06, 1.22],
      [17.7, 23.22, 2.35, 0.06],
    ]) {
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.06, bd), railMat);
      topBar.position.set(bx, 4.48, bz);
      const midBar = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.04, bd), railMat);
      midBar.position.set(bx, 4.06, bz);
      stairGroup.add(topBar, midBar);
    }
    for (const [px, pz] of [[16.54, 22.08], [16.54, 23.22], [18.85, 23.22], [20.76, 22.08], [20.76, 23.22], [20.76, stairZ + 0.6]]) {
      const rp = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.92, 0.06), railMat);
      rp.position.set(px, 4.04, pz);
      stairGroup.add(rp);
    }

    // 二楼自习室门厅外立面体块（落在鬼包子店后半部二层，带门框、侧窗、挑檐雨搭与门灯）
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(4.1, 3.15, 2.3), paint(0x374763));
    cabin.position.set(18.5, 5.18, 20.9);
    const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(4.36, 0.22, 2.56), paint(0x263147));
    cabinRoof.position.set(18.5, 6.84, 20.9);
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.56, 2.42, 0.14), paint(0xd9e4f5));
    doorFrame.position.set(18.3, 4.81, 22.06);
    const door2 = new THREE.Mesh(new THREE.BoxGeometry(1.34, 2.26, 0.16), M.dark);
    door2.position.set(18.3, 4.74, 22.08);
    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.86, 0.18), M.glass);
    doorGlass.position.set(18.3, 5.15, 22.08);
    const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.08), paint(0xfeca57));
    doorHandle.position.set(18.78, 4.7, 22.18);
    const sideWinFrame = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.92, 0.12), paint(0xd9e4f5));
    sideWinFrame.position.set(19.75, 5.15, 22.06);
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.74, 0.14), M.glass);
    sideWin.position.set(19.75, 5.15, 22.07);
    const canopy2 = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.65), paint(0x48dbfb));
    canopy2.position.set(18.3, 6.04, 22.34);
    const porchBulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), M.bulb);
    porchBulb.position.set(17.32, 5.5, 22.16);
    stairGroup.add(cabin, cabinRoof, doorFrame, door2, doorGlass, doorHandle, sideWinFrame, sideWin, canopy2, porchBulb);
    shadows(stairGroup);
    this.scene.add(stairGroup);
    this.viewBoxes.push({ minX: 16.45, maxX: 20.55, minZ: 19.75, maxZ: 22.1, minY: 3.6, h: 6.85, shopId: 'studyCabin' });

    const sign2 = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 0.92), new THREE.MeshBasicMaterial({ map: signTexture('二楼 · 码力王国自习室', '#48dbfb'), toneMapped: false }));
    sign2.position.set(18.5, 6.46, 22.22);
    this.scene.add(sign2);
    this.interactables.push({
      x: 18.3,
      y: 3.6,
      z: 22.55,
      r: 1.35,
      area: 'world',
      label: '进入 码力王国自习室',
      action: () => this.enterRoom('study'),
    });

    // ================= 鸡鸭鹅店后面的全透明玻璃围栏 + 透明 PVC 软门帘（x: -20.5 .. -29.0, z: 37.6 .. 46.4） =================
    // 墙体与软门帘全部透明：人在围栏外隔着玻璃看，鸡鸭鹅全都老老实实在地上慢慢散步啄米，看起来岁月静好毫无问题；
    // 一旦掀开透明软门帘踏进围栏，所有鸡鸭鹅瞬间暴起飞到你脸上！
    const penMinX = -29.0;
    const penMaxX = -20.38;
    const penMinZ = 37.6;
    const penMaxZ = 46.4;
    const penCx = (penMinX + penMaxX) / 2;
    const penCz = 42.0;
    const penW = penMaxX - penMinX;
    const penD = penMaxZ - penMinZ;
    const penH = 4.9;
    const fenceMat = paint(0x8c6745);
    const postMat = paint(0x5b422c);

    const penFloor = new THREE.Mesh(new THREE.BoxGeometry(penW - 0.2, 0.1, penD - 0.2), paint(0xdcc89e));
    penFloor.position.set(penCx, 0.05, penCz);
    penFloor.receiveShadow = true;
    this.scene.add(penFloor);

    const addPenWall = (wx, wz, sx, sz) => {
      const lowH = 0.72;
      const base = new THREE.Mesh(new THREE.BoxGeometry(sx, lowH, sz), fenceMat);
      base.position.set(wx, lowH / 2, wz);
      shadows(base);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(sx + 0.04, 0.06, sz + 0.04), M.metal);
      sill.position.set(wx, lowH + 0.02, wz);
      const gh = penH - lowH - 0.08;
      const gx = sx > 0.5 ? sx * 0.98 : 0.09;
      const gz = sz > 0.5 ? sz * 0.98 : 0.09;
      const glass = new THREE.Mesh(new THREE.BoxGeometry(gx, gh, gz), M.glass);
      glass.position.set(wx, lowH + 0.04 + gh / 2, wz);
      this.scene.add(base, sill, glass);
      const bb = { minX: wx - sx / 2, maxX: wx + sx / 2, minZ: wz - sz / 2, maxZ: wz + sz / 2 };
      this.walls.push(bb);
      this.viewBoxes.push({ ...bb, h: 3.8, shopId: '鸡鸭鹅围栏' });
    };

    // 南北两侧透明玻璃围栏墙 + 东侧封角 + 西侧带透明软门帘入口的透明围栏墙
    addPenWall(penCx, penMinZ + 0.14, penW, 0.24);
    addPenWall(penCx, penMaxZ - 0.14, penW, 0.24);
    addPenWall(penMaxX, 37.85, 0.24, 0.52);
    addPenWall(penMaxX, 46.15, 0.24, 0.52);
    addPenWall(penMinX + 0.14, 39.25, 0.24, 3.3);
    addPenWall(penMinX + 0.14, 44.75, 0.24, 3.3);

    // 西门上方透明玻璃楣窗 + 门框 + 无害提示牌
    const westDoorX = penMinX + 0.14;
    const wHeader = new THREE.Mesh(new THREE.BoxGeometry(0.08, penH - 2.92, 2.16), M.glass);
    wHeader.position.set(westDoorX, 2.92 + (penH - 2.92) / 2, penCz);
    const wLintel = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.15, 2.36), M.iron);
    wLintel.position.set(westDoorX, 2.83, penCz);
    const wSign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.0, 0.64),
      new THREE.MeshBasicMaterial({ map: signTexture('生态家禽围栏 · 温顺亲人', '#f7dc6f'), toneMapped: false }),
    );
    wSign.position.set(westDoorX - 0.16, 3.55, penCz);
    wSign.rotation.y = -Math.PI / 2;
    this.scene.add(wHeader, wLintel, wSign);

    // 纤细立柱与顶部压条框架（保持开阔通透视野）
    for (let px = penMinX + 0.18; px <= penMaxX - 0.1; px += 2.8) {
      for (const pz of [penMinZ + 0.14, penMaxZ - 0.14]) {
        const pMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, penH, 0.28), M.iron);
        pMesh.position.set(px, penH / 2, pz);
        this.scene.add(pMesh);
      }
    }
    for (const pz of [37.75, 40.88, 43.12, 46.25]) {
      const pMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, penH, 0.14), M.iron);
      pMesh.position.set(westDoorX, penH / 2, pz);
      this.scene.add(pMesh);
    }
    for (const pz of [penMinZ + 0.14, penMaxZ - 0.14]) {
      const topBeam = new THREE.Mesh(new THREE.BoxGeometry(penW + 0.08, 0.14, 0.28), postMat);
      topBeam.position.set(penCx, penH - 0.06, pz);
      this.scene.add(topBeam);
    }

    // 顶部透明玻璃阳光顶棚
    const penRoof = new THREE.Mesh(new THREE.BoxGeometry(penW, 0.06, penD), M.glass);
    penRoof.position.set(penCx, penH - 0.05, penCz);
    this.scene.add(penRoof);

    // 东门（店后门 x=-20.38）与西门（后院外门 x=-28.86）各挂 5 片透明 PVC 软门帘
    const clearCurtainMat = new THREE.MeshStandardMaterial({
      color: 0xd4f1ff,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    });
    const clearHemMat = new THREE.MeshStandardMaterial({
      color: 0x8fd3f4,
      roughness: 0.15,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    const addCurtainDoor = (doorX) => {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 2.3, 8), M.metal);
      rod.rotation.x = Math.PI / 2;
      rod.position.set(doorX, 2.76, penCz);
      this.scene.add(rod);
      const stripCount = 5;
      const stripW = 2.2 / stripCount;
      for (let i = 0; i < stripCount; i++) {
        const sz0 = penCz - 1.1 + (i + 0.5) * stripW;
        const pivot = new THREE.Group();
        pivot.position.set(doorX, 2.75, sz0);
        const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.035, 2.62, stripW + 0.05), clearCurtainMat);
        cloth.position.y = -1.31;
        const hem = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.06, stripW + 0.04), clearHemMat);
        hem.position.y = -2.59;
        pivot.add(cloth, hem);
        this.scene.add(pivot);
        this.poultryCurtains.push({ pivot, x: doorX, z: sz0, angle: 0 });
      }
    };
    addCurtainDoor(penMaxX);
    addCurtainDoor(westDoorX);

    // 注册围栏内部区域
    this.shopInteriors.unshift({
      name: '鸡鸭鹅围栏',
      minX: -28.62,
      maxX: -20.66,
      minZ: 37.95,
      maxZ: 46.05,
    });

    // 围栏内鸡鸭鹅大军：平时在透明玻璃围栏里乖乖散步啄米（外面看起来岁月静好），一进门全员暴起飞脸上！
    const poultryGroup = new THREE.Group();
    poultryGroup.visible = true;
    const pRnd = rng(20240888);
    const kinds = ['chicken', 'duck', 'goose'];
    for (let i = 0; i < 45; i++) {
      const kind = kinds[i % 3];
      const mesh = birdMesh(kind);
      const isBoss = kind === 'goose' && i < 9;
      if (isBoss) mesh.scale.multiplyScalar(1.4);
      const homeX = -28.0 + pRnd() * 6.8;
      const homeZ = 38.4 + pRnd() * 7.2;
      mesh.position.set(homeX, 0.06, homeZ);
      mesh.rotation.y = pRnd() * TAU;
      poultryGroup.add(mesh);
      this.birds.push({
        mesh,
        kind,
        role: i < 20 ? 'face' : 'storm',
        homeX,
        homeZ,
        wanderR: 0.35 + pRnd() * 0.85,
        wanderSpd: 0.35 + pRnd() * 0.45,
        phase: pRnd() * TAU,
        phase2: pRnd() * TAU,
        speed: 5.0 + pRnd() * 4.6,
        flapSpeed: 28 + pRnd() * 14,
        orbitR: 0.48 + pRnd() * 0.88,
        orbitY: (pRnd() - 0.46) * 0.8,
        faceDist: 0.56 + (i % 6) * 0.16 + pRnd() * 0.14,
        swoopFreq: 2.2 + pRnd() * 2.4,
      });
    }
    // 漫天飞羽（仅在玩家踏入围栏暴走时炸开）
    const featherGroup = new THREE.Group();
    featherGroup.visible = false;
    const fGeo = new THREE.PlaneGeometry(0.16, 0.065);
    const fMatW = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    const fMatY = new THREE.MeshBasicMaterial({ color: 0xffe27a, side: THREE.DoubleSide });
    for (let i = 0; i < 80; i++) {
      const fm = new THREE.Mesh(fGeo, i % 3 === 0 ? fMatY : fMatW);
      fm.position.set(-28.4 + pRnd() * 7.5, 0.3 + pRnd() * 4.1, 38.2 + pRnd() * 7.6);
      featherGroup.add(fm);
      this.poultryFeathers.push({
        mesh: fm,
        phase: pRnd() * TAU,
        spin: (pRnd() - 0.5) * 14,
        speed: 1.9 + pRnd() * 3.2,
        radius: 0.4 + pRnd() * 2.8,
      });
    }
    this.poultryFeatherGroup = featherGroup;
    poultryGroup.add(featherGroup);
    this.poultryGroup = poultryGroup;
    this.scene.add(poultryGroup);

    // 废墟（尽头）——中央留出通往试炼场的开口，别把路堵死
    const rnd = rng(7);
    for (let i = 0; i < 26; i++) {
      const rx = (rnd() - 0.5) * 24;
      if (Math.abs(rx) < 3.6) continue; // 让出试炼场入口
      const w = 1 + rnd() * 3;
      const h2 = 0.5 + rnd() * 2.2;
      const rubble = new THREE.Mesh(new THREE.BoxGeometry(w, h2, 1 + rnd() * 2), paint(rnd() < 0.5 ? 0x8a8a86 : 0x6e6a66));
      rubble.position.set(rx, h2 / 2, 64 + rnd() * 8);
      rubble.rotation.y = (rnd() - 0.5) * 1.2;
      rubble.rotation.z = (rnd() - 0.5) * 0.3;
      this.scene.add(rubble);
      shadows(rubble);
    }
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.0), new THREE.MeshBasicMaterial({ map: signTexture('前方废墟 · 禁止深入', '#ff6b6b'), toneMapped: false }));
    sign.position.set(0, 1.8, 65.5);
    this.scene.add(sign);
    this.streetWall = { minX: -13.5, maxX: 13.5, z: 66 };
  }

  /* ================= 居民小区（南） ================= */

  makeHome(h) {
    const { x, z, side, color, name } = h;
    const g = new THREE.Group();
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(5.88, 0.34, 5.88), paint(0xb5aea0));
    plinth.position.set(x, 0.17, z);
    const base = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.1, 5.6), paint(color));
    base.position.set(x, 1.82, z);
    const eave = new THREE.Mesh(new THREE.BoxGeometry(6.16, 0.18, 6.16), paint(0xe6dfd0));
    eave.position.set(x, 3.36, z);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.55, 2.25, 4), paint(0xd8d0c0));
    roof.position.set(x, 4.55, z);
    roof.rotation.y = Math.PI / 4;
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.25, 0.58), paint(0x8e5d4d));
    chimney.position.set(x - side * 1.35, 4.85, z - 1.15);
    const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.7), paint(0xcfc8b8));
    chimneyCap.position.set(x - side * 1.35, 5.5, z - 1.15);

    const doorX = x + side * 2.82;
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.1, 1.22), paint(0xf0e9da));
    doorFrame.position.set(doorX, 1.12, z);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.94, 1.02), M.wood);
    door.position.set(doorX + side * 0.02, 1.06, z);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), paint(0xfeca57));
    knob.position.set(doorX + side * 0.13, 1.02, z + 0.34);
    const doorHood = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 1.55), paint(0xe6dfd0));
    doorHood.position.set(doorX + side * 0.28, 2.24, z);
    const porchLamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), M.bulb);
    porchLamp.position.set(doorX + side * 0.15, 2.02, z - 0.76);

    // 侧窗 + 十字窗框 + 窗台花箱
    for (const wz of [z - 1.55, z + 1.55]) {
      const wFrame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.02, 1.06), paint(0xf0e9da));
      wFrame.position.set(doorX, 2.1, wz);
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.84, 0.88), M.glass);
      win.position.set(doorX + side * 0.02, 2.1, wz);
      const fBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 1.04), M.wood);
      fBox.position.set(doorX + side * 0.16, 1.5, wz);
      const fGreen = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.92), paint(0x74b86e));
      fGreen.position.set(doorX + side * 0.17, 1.64, wz);
      g.add(wFrame, win, fBox, fGreen);
    }

    const step = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.18, 1.68), paint(0xcfc8b8));
    step.position.set(doorX + side * 0.45, 0.09, z);
    g.add(plinth, base, eave, roof, chimney, chimneyCap, doorFrame, door, knob, doorHood, porchLamp, step);
    shadows(g);
    this.scene.add(g);

    const label = labelSprite(`${name}家`, { accent: h.accent, width: 2.6 });
    label.position.set(x, 6.05, z);
    this.scene.add(label);

    this.viewBoxes.push({ minX: Math.min(x - 2.85, x + 2.85), maxX: Math.max(x - 2.85, x + 2.85), minZ: z - 2.85, maxZ: z + 2.85, h: 4.5 });
    this.circles.push({ x, z, r: 2.95, h: 3.4 });
    const isOwn = () => this.equippedId === h.id;
    this.interactables.push({
      x: doorX + side * 1.1,
      z,
      r: 1.8,
      area: 'world',
      label: () => (isOwn() ? `回家（${name}的家）` : `串门（${name}家）`),
      action: () => this.ui.homeDoor(h.id, name, isOwn()),
    });
    h.doorX = doorX;
    h.doorZ = z;
  }

  buildEstate() {
    // 围墙 + 铁门
    const wallMat = paint(0xd8d0c0);
    const addWall = (x0, z0, x1, z1, h2 = 1.3) => {
      const w = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.4, Math.abs(x1 - x0)), h2, Math.max(0.4, Math.abs(z1 - z0))), wallMat);
      w.position.set((x0 + x1) / 2, h2 / 2, (z0 + z1) / 2);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.52, Math.abs(x1 - x0) + 0.1), 0.1, Math.max(0.52, Math.abs(z1 - z0) + 0.1)), paint(0xc5bcab));
      cap.position.set((x0 + x1) / 2, h2 + 0.05, (z0 + z1) / 2);
      this.scene.add(w, cap);
      const bb = { minX: Math.min(x0, x1) - 0.25, maxX: Math.max(x0, x1) + 0.25, minZ: Math.min(z0, z1) - 0.25, maxZ: Math.max(z0, z1) + 0.25 };
      this.walls.push({ ...bb, h: h2 - 0.14, standH: h2 + 0.08, pad: 0.28 });
      this.viewBoxes.push({ ...bb, h: h2 + 1.2 }); // 小区围墙也挡镜头
    };
    addWall(-26, -18, -3, -18);
    addWall(3, -18, 26, -18);
    addWall(-26, -18, -26, -54);
    addWall(26, -18, 26, -54);
    // 南墙留一道通往湖畔的小门，否则小区被封死、湖边和码头都走不到
    addWall(-26, -54, -6, -54);
    addWall(6, -54, 26, -54);
    for (const px of [-6.6, 6.6]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.4, 1.1), paint(0xc9c0ad));
      post.position.set(px, 1.2, -54);
      this.scene.add(post);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), paint(0xd8d0c0));
      cap.position.set(px, 2.5, -54);
      this.scene.add(cap);
      shadows(post);
      this.circles.push({ x: px, z: -54, r: 0.65, h: 2.4 });
    }
    const lakeGate = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.9), new THREE.MeshBasicMaterial({ map: signTexture('湖畔 · 可游泳', '#7fd6ff'), toneMapped: false }));
    lakeGate.position.set(0, 2.4, -54.7);
    lakeGate.rotation.y = Math.PI;
    this.scene.add(lakeGate);
    for (const px of [-3.6, 3.6]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.76, 2.6, 0.76), paint(0xc0b8a8));
      pillar.position.set(px, 1.3, -18);
      const pCap = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.92), paint(0xd8d0c0));
      pCap.position.set(px, 2.65, -18);
      this.scene.add(pillar, pCap);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), M.bulb);
      lamp.position.set(px, 2.86, -18);
      this.scene.add(lamp);
      this.circles.push({ x: px, z: -18, r: 0.44, h: 2.8 });
    }
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 0.9), new THREE.MeshBasicMaterial({ map: signTexture('居民小区', '#feca57'), toneMapped: false }));
    bar.position.set(0, 2.8, -18);
    this.scene.add(bar);

    for (const h of HOMES) this.makeHome(h);
    // 小区里的小树和长椅（带完整椅腿与靠背）
    const rnd = rng(31);
    for (let i = 0; i < 10; i++) {
      const x = -22 + rnd() * 44;
      const z = -22 - rnd() * 28;
      if (Math.abs(x) < 6 || HOMES.some((h) => Math.hypot(h.x - x, h.z - z) < 6)) continue;
      this.makeTree(x, z, 0.8 + rnd() * 0.4, 0x8ecf88);
    }
    for (const [x, z, ry] of [[-6, -26, 0], [6, -26, 0], [-6, -50, Math.PI], [6, -50, Math.PI]]) {
      this.makeOutdoorBench(x, z, ry);
    }
    // 小区南门外就是湖；码头上的钓台另有一个「抓生蚝」入口（见 buildLake）
    this.interactables.push({
      x: 0,
      z: -55.2,
      r: 2.2,
      area: 'world',
      label: '跳进湖里游泳',
      action: () => this.ui.toast('往湖中心走就会游泳，别游过浮标'),
    });
  }

  /* ================= 湖（小区后面） ================= */

  buildLake() {
    const water = new THREE.Mesh(new THREE.CircleGeometry(1, 56).scale(26, 13, 1).rotateX(-Math.PI / 2), M.water);
    water.position.set(0, 0.05, -70);
    this.scene.add(water);
    const foam = new THREE.Mesh(
      new THREE.RingGeometry(0.955, 0.995, 56).scale(26, 13, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xe6f8ff, transparent: true, opacity: 0.62, depthWrite: false }),
    );
    foam.position.set(0, 0.056, -70);
    this.scene.add(foam);
    const sand = new THREE.Mesh(new THREE.RingGeometry(0.94, 1.18, 56).scale(27, 14, 1).rotateX(-Math.PI / 2), paint(0xf0dc9c));
    sand.position.set(0, 0.038, -70);
    this.scene.add(sand);

    // 升级版 T 字形木栈桥码头 + 纵梁 + 系缆桩 + 暖光码头灯笼 + 救生圈 + 鱼桶鱼竿
    const pier = new THREE.Group();
    for (const sx of [-0.62, 0.62]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 7.2), M.wood);
      beam.position.set(sx, 0.4, -61.0);
      pier.add(beam);
    }
    for (let i = 0; i < 7; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.11, 0.82), M.wood);
      plank.position.set(0, 0.5, -58 - i * 0.95);
      pier.add(plank);
      if (i % 2 === 0) {
        for (const sx of [-0.68, 0.68]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 1.2, 8), M.wood);
          leg.position.set(sx, 0.05, -58 - i * 0.95);
          pier.add(leg);
        }
      }
    }
    // 栈桥尽头 T 型观景垂钓台（z = -64.6）
    const tHead = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 1.65), M.wood);
    tHead.position.set(0, 0.5, -64.6);
    pier.add(tHead);
    for (const [px, pz] of [[-1.5, -63.9], [1.5, -63.9], [-1.5, -65.3], [1.5, -65.3]]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.1, 1.45, 8), M.wood);
      post.position.set(px, 0.25, pz);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.06, 8), M.iron);
      cap.position.set(px, 0.99, pz);
      pier.add(post, cap);
    }
    // 码头提灯立柱
    const lPole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 2.2, 8), M.iron);
    lPole.position.set(-1.45, 1.6, -64.6);
    const lArm = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.05), M.iron);
    lArm.position.set(-1.26, 2.66, -64.6);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.22, 8), M.bulb);
    lantern.position.set(-1.08, 2.52, -64.6);
    pier.add(lPole, lArm, lantern);
    const dockLight = new THREE.PointLight(0xffcf86, 0, 11, 2);
    dockLight.position.set(-1.08, 2.45, -64.6);
    this.scene.add(dockLight);
    this.nightLights.push(dockLight);
    // 红白救生圈 + 木鱼桶与斜靠鱼竿
    const buoyRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.065, 10, 20), paint(0xef4444));
    buoyRing.position.set(1.5, 0.72, -64.58);
    buoyRing.rotation.y = Math.PI / 2;
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.14, 0.28, 12), paint(0x8d5b34));
    bucket.position.set(1.15, 0.7, -65.0);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.024, 1.65, 6), paint(0x475569));
    rod.position.set(1.22, 1.25, -65.35);
    rod.rotation.x = -0.58;
    pier.add(buoyRing, bucket, rod);
    shadows(pier);
    this.scene.add(pier);

    // 岸边礁石与随风摇曳的香蒲芦苇丛
    const rLake = rng(6060);
    for (const [bx, bz, bs] of [[-14, -58.5, 0.9], [-9.5, -57.8, 0.65], [10.5, -58.2, 0.8], [15.8, -59.4, 1.05]]) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 * bs, 0), paint(0x8b939c));
      rock.scale.y = 0.62;
      rock.position.set(bx, 0.22 * bs, bz);
      shadows(rock);
      this.scene.add(rock);
      const rockTop = Number((0.46 * bs).toFixed(2));
      this.circles.push({ x: bx, z: bz, r: 0.36 * bs, h: Math.max(0.14, rockTop - 0.2), pad: 0.18, standH: rockTop, standR: 0.36 * bs + 0.28 });
      for (let k = 0; k < 4; k++) {
        const reed = new THREE.Group();
        reed.position.set(bx + (rLake() - 0.5) * 1.4, 0.04, bz - 0.3 + (rLake() - 0.5) * 0.8);
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, 1.15, 6), paint(0x4d9c46));
        stalk.position.y = 0.57;
        const head = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.24, 8), paint(0x6b4423));
        head.position.y = 1.02;
        reed.add(stalk, head);
        this.scene.add(reed);
        this.lakeReeds.push({ g: reed, phase: rLake() * TAU });
      }
    }

    this.interactables.push({
      x: 0,
      z: -64.5,
      r: 1.9,
      area: 'world',
      label: () => `抓生蚝（${OYSTER_COST} RP / 场 · 赢取更多 RP）`,
      sub: '连出三竿不空钩听说会引来投机者的青睐',
      action: () => this.startOyster(),
    });

    // 红白双色航标浮筒（其中正前方 z=-67.5 的近岸浮标可从码头助跑起跳精准踩上，解锁「窃取者·碎片②」！）
    const buoySpots = [
      [0, -67.55],
      [-10.5, -62.5],
      [10.5, -62.5],
      [-19.5, -66.5],
      [19.5, -66.5],
    ];
    for (const [i, [bx, bz]] of buoySpots.entries()) {
      const bg = new THREE.Group();
      bg.position.set(bx, 0.14, bz);
      const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.34, 14), paint(0xef4444));
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.12, 14), paint(0xf8fafc));
      band.position.y = 0.16;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.36, 8), M.iron);
      mast.position.y = 0.36;
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfde047, toneMapped: false }));
      beacon.position.y = 0.56;
      bg.add(lower, band, mast, beacon);
      shadows(bg);
      this.scene.add(bg);
      this.lakeBuoys.push({ g: bg, x: bx, z: bz, phase: i * 1.4 });
    }

    // T 字栈桥东侧上岸木爬梯（落水后游到栈桥边按空格即可翻身上岸）
    const ladder = new THREE.Group();
    ladder.position.set(1.78, 0.1, -64.55);
    for (const lz of [-0.26, 0.26]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.05, 8), M.wood);
      rail.position.set(0, 0.15, lz);
      ladder.add(rail);
    }
    for (let r = 0; r < 4; r++) {
      const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.52, 8).rotateX(Math.PI / 2), M.wood);
      rung.position.set(0, -0.22 + r * 0.24, 0);
      ladder.add(rung);
    }
    shadows(ladder);
    this.scene.add(ladder);

    // 世界西南尽头「后室夹层异象」彩蛋地标（对应「后室者·碎片①」线索）
    const br = new THREE.Group();
    br.position.set(-81.6, 0, -81.6);
    br.rotation.y = Math.PI / 4;
    const brWallMat = paint(0xc6b46e);
    const brWallL = new THREE.Mesh(new THREE.BoxGeometry(1.45, 3.1, 0.28), brWallMat);
    brWallL.position.set(-1.32, 1.55, 0);
    const brWallR = new THREE.Mesh(new THREE.BoxGeometry(1.45, 3.1, 0.28), brWallMat);
    brWallR.position.set(1.32, 1.55, 0);
    const brLintel = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.66, 0.3), brWallMat);
    brLintel.position.set(0, 2.82, 0);
    const brVoid = new THREE.Mesh(
      new THREE.PlaneGeometry(1.22, 2.5),
      new THREE.MeshBasicMaterial({ color: 0x090a0f, side: THREE.DoubleSide }),
    );
    brVoid.position.set(0, 1.25, 0.02);
    const brSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.25, 0.38),
      new THREE.MeshBasicMaterial({ map: signTexture('LEVEL 67', '#e5d48a'), toneMapped: false }),
    );
    brSign.position.set(0, 2.82, 0.17);
    this.backroomsLamp = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.08, 0.12),
      new THREE.MeshBasicMaterial({ color: 0xfff3b8, toneMapped: false }),
    );
    this.backroomsLamp.position.set(0, 2.44, 0.16);
    br.add(brWallL, brWallR, brLintel, brVoid, brSign, this.backroomsLamp);
    br.rotation.z = -0.045;
    shadows(br);
    this.scene.add(br);
  }

  /* ================= 仙境与树木升级 ================= */

  makeTree(x, z, s = 1, leaf = 0x5ab855) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const trunkMat = paint(0x7c583a);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13 * s, 0.23 * s, 2.05 * s, 10), trunkMat);
    trunk.position.y = 1.02 * s;
    const rootFlare = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * s, 0.34 * s, 0.28 * s, 10), trunkMat);
    rootFlare.position.y = 0.14 * s;
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * s, 0.08 * s, 0.72 * s, 7), trunkMat);
    branch.position.set(0.24 * s, 1.55 * s, 0.08 * s);
    branch.rotation.z = -0.68;
    g.add(rootFlare, trunk, branch);

    const baseCol = new THREE.Color(leaf);
    const crowns = [
      [0, 2.48 * s, 0, 1.08 * s, baseCol.getHex()],
      [-0.48 * s, 2.18 * s, 0.3 * s, 0.76 * s, baseCol.clone().multiplyScalar(0.9).getHex()],
      [0.52 * s, 2.22 * s, -0.22 * s, 0.74 * s, baseCol.clone().lerp(new THREE.Color(0xbef264), 0.22).getHex()],
    ];
    for (const [cx, cy, cz, cr, col] of crowns) {
      const cMesh = new THREE.Mesh(new THREE.SphereGeometry(cr, 18, 14), paint(col));
      cMesh.scale.y = 0.88;
      cMesh.position.set(cx, cy, cz);
      g.add(cMesh);
    }
    shadows(g);
    this.scene.add(g);
    this.circles.push({ x, z, r: 0.32 * s, h: 2.6 * s });
    return g;
  }

  buildFairy() {
    const rnd = rng(55);
    const dummy = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);
    const glowMat = (color, emissive, dayGlow, nightGlow, opts = {}) => {
      const m = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: dayGlow, roughness: 0.5, ...opts });
      m.userData.dayGlow = dayGlow;
      m.userData.nightGlow = nightGlow;
      this.fairyGlowMaterials.push(m);
      return m;
    };
    const branch = (a, b, r, material) => {
      const dir = b.clone().sub(a);
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r, dir.length(), 8), material);
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(up, dir.normalize());
      return mesh;
    };

    // 一条真正的游径贯穿入口、相思树和瀑布，不再让玩家在随机球树之间找路。
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-25, 0, 0), new THREE.Vector3(-34, 0, -1.5),
      new THREE.Vector3(-43, 0, 4.6), new THREE.Vector3(-52, 0, 5.8),
      new THREE.Vector3(-60, 0, 5.2), new THREE.Vector3(-66, 0, 7.8),
    ]);
    const pathPoints = path.getPoints(44);
    const stoneGeo = new THREE.CylinderGeometry(1, 1.06, 0.1, 9);
    const stones = new THREE.InstancedMesh(stoneGeo, paint(0xe5e0d5), pathPoints.length);
    for (let i = 0; i < pathPoints.length; i++) {
      const p = pathPoints[i];
      dummy.position.set(p.x, 0.09, p.z);
      dummy.rotation.set(0, rnd() * TAU, 0);
      dummy.scale.set(0.55 + rnd() * 0.34, 1, 0.42 + rnd() * 0.24);
      dummy.updateMatrix();
      stones.setMatrixAt(i, dummy.matrix);
      stones.setColorAt(i, new THREE.Color(i % 3 === 0 ? 0xd9cde5 : i % 3 === 1 ? 0xe8e2d4 : 0xcfe2d7));
    }
    stones.instanceColor.needsUpdate = true;
    stones.receiveShadow = true;
    this.scene.add(stones);
    const nearPath = (x, z, d = 2.5) => pathPoints.some((p) => Math.hypot(p.x - x, p.z - z) < d);

    // 入口：白石藤蔓月门，作为从广场进入仙境的视觉过渡。
    const gate = new THREE.Group();
    const gateCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-27.5, 0.25, -3.4), new THREE.Vector3(-27.5, 3.8, -2.7),
      new THREE.Vector3(-27.5, 5.4, 0), new THREE.Vector3(-27.5, 3.8, 2.7),
      new THREE.Vector3(-27.5, 0.25, 3.4),
    ]);
    const arch = new THREE.Mesh(new THREE.TubeGeometry(gateCurve, 56, 0.18, 9, false), paint(0xd8d2e4));
    gate.add(arch);
    for (const z of [-3.4, 3.4]) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.62, 0.55, 10), paint(0xb8b2c5));
      base.position.set(-27.5, 0.28, z);
      gate.add(base);
      this.circles.push({ x: -27.5, z, r: 0.52, h: 0.36, pad: 0.22, standH: 0.56, standR: 0.84 });
    }
    const blossomGeo = new THREE.SphereGeometry(0.15, 9, 7);
    for (let i = 0; i < 18; i++) {
      const p = gateCurve.getPoint((i + 0.5) / 18);
      const blossom = new THREE.Mesh(blossomGeo, paint(i % 3 === 0 ? 0xffc3dd : i % 3 === 1 ? 0xcab6f2 : 0xa7dfd2));
      blossom.position.copy(p);
      blossom.position.x += (rnd() - 0.5) * 0.35;
      blossom.scale.setScalar(0.8 + rnd() * 0.7);
      gate.add(blossom);
    }
    shadows(gate);
    this.scene.add(gate);
    const gateLabel = labelSprite('仙境 · 云栖谷', { accent: '#d9b8ff', width: 3.5 });
    gateLabel.position.set(-27.5, 6.15, 0);
    this.scene.add(gateLabel);

    // 多层次树林：每棵树由独立树干和三团不同高度的树冠组成，实例化控制 draw call。
    const clearForTree = (x, z) => Math.hypot(x + 52, z) > 7 && Math.hypot(x + 66, z - 2) > 7.5 && !nearPath(x, z, 2.8);
    const groves = [];
    for (const [x, z] of [[-36, -15], [-44, -19], [-55, -18], [-65, -15], [-68, 15], [-58, 19], [-45, 18], [-35, 14], [-67, -8], [-63, 20], [-38, -10], [-60, -10]]) {
      if (clearForTree(x, z)) groves.push({ x, z, s: 0.9 + rnd() * 0.45 });
    }
    for (let tries = 0; groves.length < 22 && tries < 120; tries++) {
      const x = -70 + rnd() * 41;
      const z = -22 + rnd() * 44;
      if (clearForTree(x, z) && groves.every((g) => Math.hypot(g.x - x, g.z - z) > 3.8)) groves.push({ x, z, s: 0.75 + rnd() * 0.65 });
    }
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.23, 2.2, 7), paint(0x806a63), groves.length);
    const crowns = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), paint(0xffffff), groves.length * 3);
    const groveColors = [0x82c9a0, 0x9ed6b0, 0xe9a9c7, 0xc3afe1, 0x87c8bd];
    for (let i = 0; i < groves.length; i++) {
      const g = groves[i];
      dummy.position.set(g.x, 1.1 * g.s, g.z);
      dummy.rotation.set(0, rnd() * TAU, 0);
      dummy.scale.setScalar(g.s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      const base = new THREE.Color(groveColors[Math.floor(rnd() * groveColors.length)]);
      for (let j = 0; j < 3; j++) {
        const a = j * TAU / 3 + rnd() * 0.35;
        dummy.position.set(g.x + Math.cos(a) * 0.55 * g.s, (2.45 + (j === 2 ? 0.6 : 0)) * g.s, g.z + Math.sin(a) * 0.55 * g.s);
        dummy.rotation.set(0, rnd() * TAU, 0);
        dummy.scale.set((1.0 + rnd() * 0.25) * g.s, (0.78 + rnd() * 0.18) * g.s, (0.95 + rnd() * 0.25) * g.s);
        dummy.updateMatrix();
        const k = i * 3 + j;
        crowns.setMatrixAt(k, dummy.matrix);
        crowns.setColorAt(k, base.clone().multiplyScalar(0.9 + rnd() * 0.18));
      }
      this.circles.push({ x: g.x, z: g.z, r: 0.27 * g.s, h: 2.5 * g.s });
    }
    crowns.instanceColor.needsUpdate = true;
    shadows(trunks);
    shadows(crowns);
    this.scene.add(trunks, crowns);

    // 相思树：裸露根系、分枝、重叠树冠和垂挂灵灯，主干与许愿点保持原位。
    const tree = new THREE.Group();
    tree.position.set(-52, 0, 0);
    const bark = paint(0x806394);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 1.25, 7.2, 13), bark);
    trunk.position.y = 3.6;
    tree.add(trunk);
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8;
      tree.add(branch(new THREE.Vector3(Math.cos(a) * 0.35, 0.55, Math.sin(a) * 0.35), new THREE.Vector3(Math.cos(a) * 2.35, 0.12, Math.sin(a) * 2.35), 0.28, bark));
    }
    const glowColors = [0xf4a8cb, 0xf6c79f, 0xbca8e8, 0x91d7cf, 0xf0d78a, 0xd49fd9];
    const canopyMats = glowColors.map((c) => glowMat(c, c, 0.18, 0.68, { roughness: 0.72 }));
    const canopyGeo = new THREE.SphereGeometry(1, 18, 12);
    this.acaiBlobs = [];
    for (let i = 0; i < 18; i++) {
      const a = i * TAU / 18;
      const r = 2.0 + (i % 3) * 0.72;
      const y = 7.1 + (i % 4) * 0.48;
      const end = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      if (i % 2 === 0) tree.add(branch(new THREE.Vector3(Math.cos(a) * 0.3, 4.7, Math.sin(a) * 0.3), end, 0.25, bark));
      const blob = new THREE.Mesh(canopyGeo, canopyMats[i % canopyMats.length]);
      blob.position.copy(end);
      blob.scale.set(1.45 + rnd() * 0.55, 1.05 + rnd() * 0.42, 1.4 + rnd() * 0.55);
      blob.userData.baseY = y;
      blob.userData.phase = i * 0.73;
      tree.add(blob);
      this.acaiBlobs.push(blob);
    }
    const vineMat = paint(0x568f78);
    const lanternMat = glowMat(0xffe3a4, 0xffbf62, 0.7, 2.0, { roughness: 0.25 });
    for (let i = 0; i < 9; i++) {
      const a = i * TAU / 9 + 0.2;
      const vine = new THREE.Group();
      vine.position.set(Math.cos(a) * 2.8, 7.15 + (i % 2) * 0.45, Math.sin(a) * 2.8);
      const len = 1.15 + rnd() * 1.25;
      const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, len, 5), vineMat);
      thread.position.y = -len / 2;
      const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), lanternMat);
      lamp.position.y = -len;
      vine.add(thread, lamp);
      tree.add(vine);
      this.fairyLanterns.push({ g: vine, phase: i * 0.8 });
    }
    shadows(tree);
    this.scene.add(tree);
    this.circles.push({ x: -52, z: 0, r: 1.5, h: 7 });
    const dais = new THREE.Mesh(new THREE.RingGeometry(1.65, 4.35, 52).rotateX(-Math.PI / 2), paint(0xcfc4d9));
    dais.position.set(-52, 0.045, 0);
    this.scene.add(dais);
    for (const x of [-54, -50]) {
      const light = new THREE.PointLight(0xffc6dd, 0, 13, 2);
      light.position.set(x, 5.2, 0);
      light.userData.baseIntensity = 16;
      this.scene.add(light);
      this.fairyLights.push(light);
    }
    const label = labelSprite('相思树 · Miss Tree (MTOI 起源)', { accent: '#ffb4dc', width: 3.9 });
    label.position.set(-52, 11.25, 0);
    this.scene.add(label);

    // 相思树下 MTOJ / MTOI《P0001 · 在相思树下》粉金纪念诗碑（system_MT_ 域起源彩蛋）
    const stele = new THREE.Group();
    stele.position.set(-50.65, 0, 1.85);
    stele.rotation.y = 0.48;
    const sPed = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 0.2, 8), paint(0xe5dce8));
    sPed.position.y = 0.12;
    const sBody = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.08, 0.12), paint(0x3a2846));
    sBody.position.y = 0.74;
    const sTex = canvasTexture(384, 512, (ctx, w, h) => {
      ctx.fillStyle = '#241730';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 8;
      ctx.strokeRect(14, 14, w - 28, h - 28);
      ctx.fillStyle = '#fbcfe8';
      ctx.font = '900 26px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('MTOJ · P0001', w / 2, 62);
      ctx.fillStyle = '#fde047';
      ctx.font = '800 22px "Microsoft YaHei", sans-serif';
      ctx.fillText('《在相思树下》', w / 2, 102);
      const lines = [
        '年年桃树下，常看一个变成俩',
        '小小心愿常比划，快快实现吧',
        '却没看到他也在树下',
        '相逢二字纵使隔天涯',
        '转角总会遇上他，缘分缘分啊',
      ];
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 18px "Microsoft YaHei", sans-serif';
      lines.forEach((ln, idx) => ctx.fillText(ln, w / 2, 164 + idx * 46));
      ctx.fillStyle = '#f472b6';
      ctx.font = '700 15.5px "Microsoft YaHei", sans-serif';
      ctx.fillText('Acacia = 相思树 · Miss Tree = 树小姐', w / 2, 424);
      ctx.fillStyle = '#c4b5fd';
      ctx.fillText('（水箱 1L：常看一个砸成俩）', w / 2, 462);
    });
    const sFace = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.94), new THREE.MeshBasicMaterial({ map: sTex, toneMapped: false }));
    sFace.position.set(0, 0.74, 0.066);
    stele.add(sPed, sBody, sFace);
    shadows(stele);
    this.scene.add(stele);
    this.circles.push({ x: -50.65, z: 1.85, r: 0.34, h: 1.08, pad: 0.18, standH: 1.28, standR: 0.62 });

    let treePressCount = 0;
    this.interactables.push({
      x: -51.4,
      z: 2.1,
      r: 2.4,
      area: 'world',
      label: '在相思树下许愿 · 翻阅 MTOJ《在相思树下》诗碑',
      sub: 'Acacia = 相思树 · Miss Tree = 树小姐（再按可打开 MT赛域水箱）',
      action: () => {
        this.speedBuff = Math.max(this.speedBuff, 8);
        this.onArchive?.('mtoi_misstree');
        treePressCount++;
        if (!systems.flags.mtoiTree) {
          systems.flags.mtoiTree = true;
          if (!systems.isInfinite) systems.rp += 8;
          systems.addBenqi(15);
          systems.save();
          sfx.fanfare();
          this.floatText('+8 RP · 树小姐的祝福', -51.4, 2.4, 2.1, '#fbcfe8');
          this.ui.syncStats?.();
          this.ui.toast('🌸 触发 MTOJ P0001《在相思树下》（Miss Tree = 树小姐）！首次许愿 +8 RP · +15 犇气 · 疾跑 8s');
          return;
        }
        if (treePressCount % 2 === 0) {
          sfx.uiTick();
          this.ui.toast('🌸 已接入相思树下的 MTOJ（system_MT_）隐藏赛域档案！');
          this.ui.openDiscussBoard?.({ source: 'tree', defaultCat: 'mt' });
        } else {
          sfx.uiTick();
          this.ui.toast('📜《水箱》1L 魔改诗碑：「年年桃树下，常看一个砸成俩！」（再按一次 E 打开 MT赛域水箱）');
        }
      },
    });

    // 花境、草丛与发光蘑菇全部实例化，密度提升但不给显卡办加班派对。
    const flowerSpots = [];
    for (let tries = 0; flowerSpots.length < 170 && tries < 700; tries++) {
      const x = -70 + rnd() * 42;
      const z = -23 + rnd() * 46;
      if (Math.hypot(x + 52, z) < 4.5 || Math.hypot(x + 66, z - 2) < 6.4 || nearPath(x, z, 1.15)) continue;
      flowerSpots.push({ x, z, s: 0.7 + rnd() * 0.8 });
    }
    const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.025, 0.3, 5), paint(0x5b9c71), flowerSpots.length);
    const heads = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.11, 0), paint(0xffffff), flowerSpots.length);
    const flowerColors = [0xffb4d1, 0xd0b4f0, 0xffdc8f, 0x99dfcf, 0xf6f0ff];
    for (let i = 0; i < flowerSpots.length; i++) {
      const f = flowerSpots[i];
      dummy.position.set(f.x, 0.15 * f.s, f.z);
      dummy.rotation.set(0, rnd() * TAU, 0);
      dummy.scale.setScalar(f.s);
      dummy.updateMatrix();
      stems.setMatrixAt(i, dummy.matrix);
      dummy.position.y = 0.36 * f.s;
      dummy.rotation.set(rnd() * 0.25, rnd() * TAU, rnd() * 0.25);
      dummy.updateMatrix();
      heads.setMatrixAt(i, dummy.matrix);
      heads.setColorAt(i, new THREE.Color(flowerColors[i % flowerColors.length]));
    }
    heads.instanceColor.needsUpdate = true;
    this.scene.add(stems, heads);
    const grassSpots = [];
    for (let tries = 0; grassSpots.length < 110 && tries < 500; tries++) {
      const x = -70 + rnd() * 42;
      const z = -23 + rnd() * 46;
      if (Math.hypot(x + 52, z) < 4.4 || Math.hypot(x + 66, z - 2) < 6.4 || nearPath(x, z, 0.9)) continue;
      grassSpots.push({ x, z });
    }
    const grass = new THREE.InstancedMesh(new THREE.ConeGeometry(0.13, 0.48, 3), paint(0x70ae83), grassSpots.length);
    for (let i = 0; i < grassSpots.length; i++) {
      const { x, z } = grassSpots[i];
      dummy.position.set(x, 0.22, z);
      dummy.rotation.set((rnd() - 0.5) * 0.2, rnd() * TAU, (rnd() - 0.5) * 0.2);
      dummy.scale.set(0.7 + rnd(), 0.7 + rnd() * 0.8, 0.7 + rnd());
      dummy.updateMatrix();
      grass.setMatrixAt(i, dummy.matrix);
    }
    this.scene.add(grass);
    const mushroomCount = 24;
    const mushroomStems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.04, 0.065, 0.3, 7), paint(0xe7dded), mushroomCount);
    const mushroomCaps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 10, 7), glowMat(0xc6a4ef, 0x8756c5, 0.35, 1.3), mushroomCount);
    for (let i = 0; i < mushroomCount; i++) {
      const a = rnd() * TAU;
      const r = 4.8 + rnd() * 4.2;
      const x = -52 + Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const s = 0.65 + rnd() * 0.8;
      dummy.position.set(x, 0.15 * s, z);
      dummy.rotation.set(0, rnd() * TAU, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      mushroomStems.setMatrixAt(i, dummy.matrix);
      dummy.position.y = 0.33 * s;
      dummy.scale.set(s, s * 0.48, s);
      dummy.updateMatrix();
      mushroomCaps.setMatrixAt(i, dummy.matrix);
    }
    this.scene.add(mushroomStems, mushroomCaps);

    // 岩壁改成不规则多面岩；瀑布朝向谷内，并带流动纹理、浅潭、涟漪与水雾。
    const cliff = new THREE.Group();
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    for (let i = 0; i < 13; i++) {
      const h = 4.1 + rnd() * 2.4;
      const rock = new THREE.Mesh(rockGeo, paint(i % 3 === 0 ? 0x7f8796 : i % 3 === 1 ? 0x9396a7 : 0x777f8c));
      rock.position.set(-74 + (rnd() - 0.5) * 0.8, h * 0.65, -23 + i * 3.8);
      rock.scale.set(2.3 + rnd() * 0.8, h, 2.3 + rnd() * 0.8);
      rock.rotation.set(rnd() * 0.2, rnd() * TAU, (rnd() - 0.5) * 0.22);
      cliff.add(rock);
      if (i % 2 === 0) {
        const moss = new THREE.Mesh(rockGeo, paint(0x759b87));
        moss.position.set(rock.position.x + 0.3, h * 1.35, rock.position.z);
        moss.scale.set(1.7, 0.55, 1.8);
        cliff.add(moss);
      }
    }
    shadows(cliff);
    this.scene.add(cliff);
    this.walls.push({ minX: -75, maxX: -71.5, minZ: -23, maxZ: 23 });
    this.viewBoxes.push({ minX: -75, maxX: -71.5, minZ: -23, maxZ: 23, h: 9 }); // 仙境岩壁挡镜头
    const waterTex = canvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#75c9d3';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(230,255,255,0.34)';
      ctx.lineWidth = 3;
      for (let y = 12; y < h; y += 24) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 8) ctx.lineTo(x, y + Math.sin(x * 0.08 + y) * 5);
        ctx.stroke();
      }
    });
    waterTex.wrapS = waterTex.wrapT = THREE.RepeatWrapping;
    waterTex.repeat.set(2, 2);
    const pondMat = new THREE.MeshStandardMaterial({ color: 0x9de7e2, map: waterTex, roughness: 0.2, metalness: 0.15, transparent: true, opacity: 0.84, emissive: 0x246b80, emissiveIntensity: 0.16 });
    const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 64).scale(6.1, 4.6, 1).rotateX(-Math.PI / 2), pondMat);
    pond.position.set(-66, 0.08, 2);
    this.scene.add(pond);
    this.fairyPond = pond;
    const shore = new THREE.Mesh(new THREE.RingGeometry(0.98, 1.1, 64).scale(6.1, 4.6, 1).rotateX(-Math.PI / 2), paint(0xb9c9b1));
    shore.position.set(-66, 0.055, 2);
    this.scene.add(shore);
    const fallTex = canvasTexture(128, 512, (ctx, w, h) => {
      ctx.fillStyle = '#a4dfea';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 34; i++) {
        const x = rnd() * w;
        ctx.strokeStyle = `rgba(255,255,255,${0.18 + rnd() * 0.5})`;
        ctx.lineWidth = 1 + rnd() * 5;
        ctx.beginPath();
        ctx.moveTo(x, -20);
        ctx.bezierCurveTo(x + 10, h * 0.3, x - 8, h * 0.7, x + 4, h + 20);
        ctx.stroke();
      }
    });
    fallTex.wrapS = fallTex.wrapT = THREE.RepeatWrapping;
    const fallMat = new THREE.MeshBasicMaterial({ color: 0xd8f7ff, map: fallTex, transparent: true, opacity: 0.82, depthWrite: false, side: THREE.DoubleSide });
    const falls = new THREE.Mesh(new THREE.PlaneGeometry(7, 9), fallMat);
    falls.rotation.y = Math.PI / 2;
    falls.position.set(-71.05, 4.45, 2);
    const fallsBack = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 9.3), fallMat.clone());
    fallsBack.material.opacity = 0.36;
    fallsBack.rotation.y = Math.PI / 2;
    fallsBack.position.set(-71.18, 4.55, 2);
    this.scene.add(fallsBack, falls);
    this.waterfall = falls;
    this.waterfallLayers = [falls, fallsBack];
    this.fairyRipples = [];
    for (let i = 0; i < 3; i++) {
      const ripple = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xe5ffff, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }));
      ripple.position.set(-68.9, 0.13 + i * 0.003, 2);
      ripple.userData.phase = i / 3;
      this.scene.add(ripple);
      this.fairyRipples.push(ripple);
    }
    const crystalMat = glowMat(0xa7eff0, 0x48cfe0, 0.45, 1.8, { roughness: 0.2, metalness: 0.2 });
    this.fairyCrystals = [];
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8;
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), crystalMat);
      crystal.position.set(-66 + Math.cos(a) * 6.3, 0.55, 2 + Math.sin(a) * 4.8);
      crystal.scale.set(0.65, 1.3 + rnd(), 0.65);
      crystal.userData.baseY = crystal.position.y;
      crystal.userData.phase = i;
      this.scene.add(crystal);
      this.fairyCrystals.push(crystal);
    }

    // 远处浮岛补出纵向空间，近处云雾与萤光提供动态层次。
    for (const [i, [x, y, z, r]] of [[-65, 12, -19, 2.3], [-57, 15, 21, 2.8], [-75, 17, -8, 2.0]].entries()) {
      const island = new THREE.Group();
      const rock = new THREE.Mesh(new THREE.ConeGeometry(r, 3.6, 7), paint(0x7e8293));
      rock.rotation.z = Math.PI;
      rock.position.y = -1.5;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.95, r, 0.35, 7), paint(0x8fc5a2));
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), crystalMat);
      gem.position.y = 1.05;
      island.add(rock, top, gem);
      island.position.set(x, y, z);
      shadows(island);
      this.scene.add(island);
      this.fairyFloaters.push({ g: island, baseY: y, phase: i * 1.7 });
    }
    this.clouds = [];
    const mistMat = new THREE.SpriteMaterial({ map: dotTexture(), color: 0xe7f4ff, transparent: true, opacity: 0.14, depthWrite: false });
    for (let i = 0; i < 20; i++) {
      const cloud = new THREE.Sprite(mistMat);
      const high = i < 8;
      cloud.position.set(-72 + rnd() * 44, high ? 8 + rnd() * 6 : 0.55 + rnd() * 0.65, high ? -23 + rnd() * 46 : (i % 2 ? -1 : 1) * (15 + rnd() * 8));
      cloud.scale.set(high ? 9 + rnd() * 5 : 6 + rnd() * 4, high ? 3 + rnd() * 2 : 1.3 + rnd(), 1);
      cloud.userData.baseX = cloud.position.x;
      cloud.userData.baseY = cloud.position.y;
      cloud.userData.phase = rnd() * TAU;
      this.scene.add(cloud);
      this.clouds.push(cloud);
    }
    const N = 180;
    const pos = new Float32Array(N * 3);
    const colors = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = -70 + rnd() * 40;
      pos[i * 3 + 1] = 0.4 + rnd() * 9;
      pos[i * 3 + 2] = -21 + rnd() * 42;
      const c = new THREE.Color(i % 3 === 0 ? 0xffd2ec : i % 3 === 1 ? 0xffedac : 0xb6fff1);
      colors.set([c.r, c.g, c.b], i * 3);
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    pg.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.fairyPtBase = pos.slice();
    this.fairyPts = new THREE.Points(pg, new THREE.PointsMaterial({ map: dotTexture(), color: 0xffffff, vertexColors: true, size: 0.2, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.scene.add(this.fairyPts);

    // 随机刷新的瓜球/生蚝
    const spawnCritter = () => {
      const kind = Math.random() < 0.7 ? 'melon' : 'oyster';
      const tier = Math.random() < 0.55 ? 0 : Math.random() < 0.75 ? 1 : 2;
      const x = -68 + Math.random() * 40;
      const z = -16 + Math.random() * 32;
      const c = new Critter(kind, tier, x, z, (Math.random() * 1e9) | 0);
      this.scene.add(c.mesh);
      this.critters.push(c);
    };
    for (let i = 0; i < 4; i++) spawnCritter();
    this.spawnCritter = spawnCritter;
    this.fairyBounds = { x0: -70, x1: -30, z0: -18, z1: 18, r: 9 };
  }

  /* ================= 魔界（东） ================= */

  buildMagic() {
    const rnd = rng(77);
    // 岩浆边界
    const lavaStrip = (x, z, w, d) => {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), M.lava);
      l.position.set(x, 0.06, z);
      this.scene.add(l);
      const light = new THREE.PointLight(0xff5a1f, 60, 26, 2);
      light.position.set(x, 1.6, z);
      this.scene.add(light);
    };
    lavaStrip(48, 27.5, 60, 5);
    lavaStrip(48, -27.5, 60, 5);
    lavaStrip(78.5, 0, 5, 60);
    // 起点避开步行街店铺的后墙（店铺最深的背墙在 x=21.5），否则店内会被这堵墙推出去
    this.walls.push({ minX: 21.6, maxX: 76, minZ: 24.6, maxZ: 30.4 });
    this.walls.push({ minX: 21.6, maxX: 76, minZ: -30.4, maxZ: -24.6 });
    this.walls.push({ minX: 75.6, maxX: 81.4, minZ: -30, maxZ: 30 });
    // 魔界边界墙也挡第三视角镜头
    this.viewBoxes.push({ minX: 21.6, maxX: 76, minZ: 24.6, maxZ: 30.4, h: 6 });
    this.viewBoxes.push({ minX: 21.6, maxX: 76, minZ: -30.4, maxZ: -24.6, h: 6 });
    this.viewBoxes.push({ minX: 75.6, maxX: 81.4, minZ: -30, maxZ: 30, h: 6 });

    // 能量水晶 + 双层黑曜石符文祭坛 + 双反向旋转奥术光环 + 可汲取交互
    const altar = new THREE.Group();
    const alt1 = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.85, 0.36, 8), paint(0x1f1c2c));
    alt1.position.set(58, 0.18, 0);
    const alt2 = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.75, 0.42, 8), paint(0x2a243d));
    alt2.position.set(58, 0.56, 0);
    const runeGlow = new THREE.Mesh(
      new THREE.RingGeometry(2.45, 2.68, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x5eead4, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false }),
    );
    runeGlow.position.set(58, 0.38, 0);
    altar.add(alt1, alt2, runeGlow);
    shadows(altar);
    this.scene.add(altar);

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(2.45),
      new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x38bdf8, emissiveIntensity: 1.25, roughness: 0.1, metalness: 0.38, transparent: true, opacity: 0.93 }),
    );
    crystal.position.set(58, 3.55, 0);
    this.scene.add(crystal);
    this.crystal = crystal;
    for (const [rad, tilt, col, spd] of [[3.25, 0.42, 0x38bdf8, 0.85], [2.7, -0.52, 0xa855f7, -1.2]]) {
      const rg = new THREE.Mesh(
        new THREE.TorusGeometry(rad, 0.045, 10, 64),
        new THREE.MeshBasicMaterial({ color: col, toneMapped: false }),
      );
      rg.position.set(58, 3.55, 0);
      rg.rotation.x = Math.PI / 2 + tilt;
      this.scene.add(rg);
      this.crystalRings.push({ mesh: rg, spd });
    }
    const cLight = new THREE.PointLight(0x38bdf8, 135, 32, 2);
    cLight.position.set(58, 3.8, 0);
    this.scene.add(cLight);
    const cLabel = labelSprite('能量水晶 · 按 E 汲取', { accent: '#7dd3fc', width: 2.65 });
    cLabel.position.set(58, 7.3, 0);
    this.scene.add(cLabel);
    this.circles.push({ x: 58, z: 0, r: 2.85, h: 6 });
    this.interactables.push({
      x: 58,
      z: 0,
      r: 4.3,
      area: 'world',
      label: () => (this.crystalCd > 0 ? `能量水晶充能中（${Math.ceil(this.crystalCd)}s）` : '汲取能量水晶（+8 RP · +35 犇气）'),
      sub: '若赶在魔界税吏扣钱前触碰晶核，将触发隐藏试炼',
      action: () => {
        if (!systems.magicTaxedThisVisit) {
          systems.triggerShardEvent('magic_untaxed_crystal');
        }
        this.onArchive?.('magic_crystal');
        if (this.crystalCd > 0) {
          this.ui.toast(`晶核尚在回涌中，请等待 ${Math.ceil(this.crystalCd)} 秒`);
          return;
        }
        this.crystalCd = 30;
        if (!systems.isInfinite) systems.rp += 8;
        systems.addBenqi(35);
        systems.save();
        this.speedBuff = Math.max(this.speedBuff, 12);
        this.floatText('+8 RP · +35 犇气', 58, 5.5, 0, '#7dd3fc');
        this.ui.syncStats?.();
        this.ui.toast('💎 汲取魔界晶核：+8 RP、+35 大厅犇气，移速提升 12 秒！');
      },
    });

    // CCF 研发基地（升级装甲大门、赤红机柜发光视窗、散热风道与旋转雷达锅）
    const base = new THREE.Group();
    const bBody = new THREE.Mesh(new THREE.BoxGeometry(10, 6, 8), paint(0x282c3a));
    bBody.position.set(44, 3, -16);
    const bRoofTrim = new THREE.Mesh(new THREE.BoxGeometry(10.3, 0.32, 8.3), paint(0x3b4254));
    bRoofTrim.position.set(44, 6.1, -16);
    const bDoor = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.9, 0.25), M.iron);
    bDoor.position.set(44, 1.45, -11.95);
    base.add(bBody, bRoofTrim, bDoor);
    for (const wx of [40.8, 42.2, 45.8, 47.2]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.8), new THREE.MeshBasicMaterial({ color: 0xff4d5e, toneMapped: false }));
      win.position.set(wx, 3.2, -11.98);
      base.add(win);
    }
    const bAnt = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 3.2, 8), M.metal);
    bAnt.position.set(47, 7.6, -18);
    const radar = new THREE.Group();
    radar.position.set(47, 9.1, -18);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.85, 16, 10, 0, TAU, 0, Math.PI * 0.42), M.metal);
    dish.rotation.x = 0.85;
    const feed = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4d5e, toneMapped: false }));
    feed.position.set(0, 0.45, 0.45);
    radar.add(dish, feed);
    this.ccfRadar = radar;
    base.add(bAnt, radar);
    const bSign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.1), new THREE.MeshBasicMaterial({ map: signTexture('CCF 研发基地', '#ff5a5a'), toneMapped: false }));
    bSign.position.set(44, 4.75, -11.92);
    base.add(bSign);
    shadows(base);
    this.scene.add(base);
    this.viewBoxes.push({ minX: 39, maxX: 49, minZ: -20, maxZ: -12, h: 6.3 });
    this.circles.push({ x: 44, z: -16, r: 5.4, h: 6.3 });

    // CCF 城堡（升级垛口城墙、铁闸门栅栏、发光箭窗与双火焰铜盆）
    const castle = new THREE.Group();
    const keep = new THREE.Mesh(new THREE.BoxGeometry(9, 11, 9), paint(0x252630));
    keep.position.set(44, 5.5, 16);
    castle.add(keep);
    for (let bx = 40; bx <= 48; bx += 1.6) {
      for (const bz of [11.7, 20.3]) {
        const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.7, 0.45), paint(0x323442));
        merlon.position.set(bx, 11.35, bz);
        castle.add(merlon);
      }
    }
    for (const [tx, tz] of [[39.5, 11.5], [48.5, 11.5], [39.5, 20.5], [48.5, 20.5]]) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 13, 12), paint(0x2e303c));
      tower.position.set(tx, 6.5, tz);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.68, 1.62, 0.4, 12), paint(0x3d3f4f));
      collar.position.set(tx, 12.9, tz);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2.05, 3.2, 12), paint(0x9e1c2b));
      cone.position.set(tx, 14.7, tz);
      castle.add(tower, collar, cone);
    }
    const gate = new THREE.Mesh(new THREE.BoxGeometry(2.5, 4.1, 0.55), paint(0x14151c));
    gate.position.set(44, 2.05, 11.4);
    castle.add(gate);
    for (let gx = 43.05; gx <= 44.96; gx += 0.38) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 3.9, 6), M.iron);
      bar.position.set(gx, 2.0, 11.12);
      castle.add(bar);
    }
    for (const fx of [41.8, 46.2]) {
      const brazier = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.2, 0.9, 8), M.iron);
      brazier.position.set(fx, 0.45, 10.6);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.55, 7), new THREE.MeshBasicMaterial({ color: 0xff6b2b, toneMapped: false }));
      flame.position.set(fx, 1.12, 10.6);
      castle.add(brazier, flame);
    }
    const cSign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.2), new THREE.MeshBasicMaterial({ map: signTexture('CCF 城堡 · 禁止闯入', '#ff5a5a'), toneMapped: false }));
    cSign.position.set(44, 5.5, 11.02);
    castle.add(cSign);
    shadows(castle);
    this.scene.add(castle);
    this.viewBoxes.push({ minX: 39, maxX: 49, minZ: 11.5, maxZ: 20.5, h: 11.5 });
    this.circles.push({ x: 44, z: 16, r: 6.2, h: 11.5 });

    // 小怪升级：GESP 恶魔小角 + CSP 精英皇冠与脚下光环
    const addMob = (kind, level, x, z) => {
      const elite = kind === 'csp';
      const r = elite ? (level === 2 ? 0.56 : 0.68) : 0.26 + level * 0.022;
      const color = elite ? (level === 2 ? 0xe11d48 : 0xf59e0b) : 0x3730a3;
      const body = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.3, roughness: 0.42 }));
      body.scale.y = 1.14;
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfff1f2, toneMapped: false });
      for (const s of [-1, 1]) {
        const e = new THREE.Mesh(new THREE.SphereGeometry(r * 0.18, 8, 6), eyeMat);
        e.position.set(s * r * 0.38, r * 0.15, r * 0.82);
        body.add(e);
        const horn = new THREE.Mesh(new THREE.ConeGeometry(r * 0.16, r * 0.52, 6), paint(elite ? 0xfacc15 : 0xf43f5e));
        horn.position.set(s * r * 0.48, r * 0.92, 0);
        horn.rotation.z = -s * 0.36;
        body.add(horn);
      }
      if (elite) {
        const aura = new THREE.Mesh(
          new THREE.RingGeometry(r * 1.15, r * 1.38, 24).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }),
        );
        aura.position.y = -r * 0.95;
        body.add(aura);
      }
      body.position.set(x, r * 1.2 + 0.2, z);
      this.scene.add(body);
      const tag = canvasTexture(128, 64, (ctx, w, h) => {
        ctx.font = '900 40px "Arial Black", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 8;
        ctx.strokeStyle = 'rgba(0,0,0,0.65)';
        ctx.strokeText(kind === 'csp' ? `CSP-${level === 1 ? 'J' : 'S'}` : `${level}`, w / 2, h / 2);
        ctx.fillStyle = kind === 'csp' ? (level === 2 ? '#fda4af' : '#fde047') : '#c7d2fe';
        ctx.fillText(kind === 'csp' ? `CSP-${level === 1 ? 'J' : 'S'}` : `${level}`, w / 2, h / 2);
      });
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tag, transparent: true, depthWrite: false }));
      sprite.scale.set(0.75, 0.38, 1);
      sprite.position.y = r * 2 + 0.46;
      body.add(sprite);
      shadows(body);
      this.mobs.push({ body, kind, level, home: { x, z }, t: rnd() * 10, dir: rnd() * TAU, cd: 0, r });
    };
    for (let lv = 1; lv <= 8; lv++) addMob('gesp', lv, 24 + rnd() * 46, -20 + rnd() * 40);
    addMob('csp', 1, 32, 8);
    addMob('csp', 2, 54, -19);
  }

  /* ================= 试炼场（步行街后方） ================= */

  /**
   * 在步行街废墟后面新开一块试炼场：入口在 z=66 中央，场地纵深到 z=100。
   * 里面摆了一排排稻草人，按 F 挥砍、Q 震地可以打它们试用技能。
   */
  buildTrial() {
    // 场地地板
    const dirt = pavingTexture('#9a8a6e', '#847458');
    dirt.repeat.set(7, 9);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(34, 40).rotateX(-Math.PI / 2), toonMat(0xffffff, { map: dirt }));
    floor.position.set(0, 0.02, 83);
    floor.receiveShadow = true;
    this.scene.add(floor);

    // 招牌拱门
    const archMat = paint(0x4a3f30);
    for (const px of [-3.4, 3.4]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4.2, 0.5), archMat);
      pillar.position.set(px, 2.1, 66);
      this.scene.add(pillar);
      this.circles.push({ x: px, z: 66, r: 0.4, h: 4 });
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(7.3, 0.5, 0.5), archMat);
    beam.position.set(0, 4.1, 66);
    this.scene.add(beam);
    shadows(beam);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(6.4, 1.2),
      new THREE.MeshBasicMaterial({ map: signTexture('试炼场 · 稻草人陪练', '#ffd24a'), toneMapped: false }),
    );
    sign.position.set(0, 4.1, 65.66);
    this.scene.add(sign);

    // 边界墙（做厚一点，既挡人又挡第三视角镜头）
    const wallMat = paint(0x6a5a48);
    const addTrialWall = (x, z, sx, sz, h = 4) => {
      const w = new THREE.Mesh(new THREE.BoxGeometry(sx, h, sz), wallMat);
      w.position.set(x, h / 2, z);
      this.scene.add(w);
      shadows(w);
      const bb = { minX: x - sx / 2, maxX: x + sx / 2, minZ: z - sz / 2, maxZ: z + sz / 2 };
      this.walls.push(bb);
      this.viewBoxes.push({ ...bb, h: h + 1.2 });
    };
    addTrialWall(-15.4, 83, 0.6, 36); // 左墙
    addTrialWall(15.4, 83, 0.6, 36); // 右墙
    addTrialWall(0, 101, 32, 0.6); // 后墙
    addTrialWall(-9, 66, 12, 0.6); // 入口左半墙（x -15..-3）
    addTrialWall(9, 66, 12, 0.6); // 入口右半墙（x 3..15）

    // 稻草人：三排 × 三列
    // 演武场石板圆环、四角火把与双侧木制兵器架
    const ringMark = new THREE.Mesh(
      new THREE.RingGeometry(10.8, 11.2, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfef3c7, transparent: true, opacity: 0.38, depthWrite: false }),
    );
    ringMark.position.set(0, 0.032, 83);
    this.scene.add(ringMark);
    for (const sx of [-13.6, 13.6]) {
      const rack = new THREE.Group();
      rack.position.set(sx, 0, 78);
      for (const rz2 of [-0.9, 0.9]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.45, 0.14), M.wood);
        leg.position.set(0, 0.72, rz2);
        rack.add(leg);
      }
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 2.1), M.wood);
      bar.position.y = 1.2;
      rack.add(bar);
      for (const wz of [-0.55, 0, 0.55]) {
        const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.85, 7), M.wood);
        spear.position.set(-Math.sign(sx) * 0.1, 0.95, wz);
        spear.rotation.z = Math.sign(sx) * 0.18;
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 6), M.metal);
        tip.position.set(-Math.sign(sx) * 0.26, 1.88, wz);
        rack.add(spear, tip);
      }
      shadows(rack);
      this.scene.add(rack);
      this.circles.push({ x: sx, z: 78, r: 0.56, h: 1.08, pad: 0.22, standH: 1.28, standR: 0.88 });
    }

    const spots = [
      [-8, 74], [0, 74], [8, 74],
      [-8, 83], [0, 83], [8, 83],
      [-8, 92], [0, 92], [8, 92],
    ];
    for (const [x, z] of spots) this.makeScarecrow(x, z);

    for (const [x, z] of [[-12, 72], [12, 72], [-12, 96], [12, 96]]) {
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 0.8, 10), M.wood);
      stump.position.set(x, 0.4, z);
      const torch = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.1, 7), M.iron);
      torch.position.set(x, 1.25, z);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 7), new THREE.MeshBasicMaterial({ color: 0xff9f43, toneMapped: false }));
      flame.position.set(x, 1.92, z);
      this.scene.add(stump, torch, flame);
      this.circles.push({ x, z, r: 0.44, h: 0.6, pad: 0.22, standH: 0.82, standR: 0.76 });
    }
  }

  makeScarecrow(x, z) {
    const g = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 2.4, 8), paint(0x8a6a4a));
    post.position.y = 1.2;
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xdec488, roughness: 0.78 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.62, 1.4, 14), bodyMat);
    body.position.y = 1.55;
    const bullOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.04, 16), paint(0xf8fafc));
    bullOuter.rotation.x = Math.PI / 2;
    bullOuter.position.set(0, 1.62, 0.54);
    const bullInner = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 14), paint(0xef4444));
    bullInner.rotation.x = Math.PI / 2;
    bullInner.position.set(0, 1.62, 0.55);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), new THREE.MeshStandardMaterial({ color: 0xebd8a4, roughness: 0.75 }));
    head.position.y = 2.45;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.68, 0.05, 16), paint(0x8c6d3f));
    brim.position.y = 2.68;
    const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.41, 0.08, 14), paint(0xdc2626));
    hatBand.position.y = 2.74;
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.52, 14), paint(0x70552f));
    hat.position.y = 3.0;
    const arms = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.11, 0.11), paint(0x8a6a4a));
    arms.position.y = 1.85;
    for (const s of [-0.12, 0.12]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0x1e293b, toneMapped: false }));
      eye.position.set(s, 2.5, 0.3);
      g.add(eye);
    }
    // 头顶迷你 3D 血条（受击未倒时自动浮现，方便精准控血达成四草人同倒）
    const hpGroup = new THREE.Group();
    hpGroup.position.set(0, 3.42, 0);
    const hpBg = new THREE.Mesh(
      new THREE.PlaneGeometry(0.96, 0.13),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false }),
    );
    const hpFillMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
    const hpFill = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.085), hpFillMat);
    hpFill.position.z = 0.005;
    hpGroup.add(hpBg, hpFill);
    hpGroup.visible = false;
    g.add(post, body, bullOuter, bullInner, head, brim, hatBand, hat, arms, hpGroup);
    shadows(g);
    g.position.set(x, 0, z);
    this.scene.add(g);
    this.circles.push({ x, z, r: 0.5, h: 2.6 });
    this.dummies.push({ mesh: g, bodyMat, hpGroup, hpFill, hpFillMat, x, z, hp: 100, max: 100, dead: false, respawn: 0, flash: 0, recoil: 0, phase: x * 0.7 + z });
  }

  /** 试用技能：F 挥砍（8 犇气），Q 震地（18 犇气）。 */
  trySkill(skill) {
    const cd = this.skillCd[skill.id] || 0;
    if (cd > 0) {
      this.ui.toast(`${skill.name} 冷却中（${cd.toFixed(1)} 秒）`);
      return;
    }
    if (!systems.spendBenqi(skill.benqi || 0)) {
      this.ui.toast(`大厅犇气不足（释放${skill.name}需要 ${skill.benqi} 犇气）！吃点小吃或歇口气吧`);
      return;
    }
    this.ui.syncStats?.();
    this.skillCd[skill.id] = skill.cd;
    this.atkT = 0.32;
    if (skill.aoe) {
      sfx.quake();
      this.skillShakeT = 0.18;
    } else {
      sfx.slash();
    }
    const p = this.player;
    this.spawnSkillFx(skill, p.x, p.y, p.z, p.yaw);
    this.onSkill?.(skill.id);

    // 自习室算法白板前释放 Q 震地：触发「撕裂者 · 碎片②」
    if (this.area === 'study' && skill.id === 'quake') {
      const studyRoom = this.rooms.study;
      if (studyRoom && p.z < studyRoom.z - 2.1 && Math.abs(p.x - studyRoom.x) < 3.4) {
        systems.triggerShardEvent('study_whiteboard_quake');
      }
    }

    if (this.area !== 'world') return;

    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    let hitAny = false;
    for (const d of this.dummies) {
      if (d.dead) continue;
      const dx = d.x - p.x;
      const dz = d.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > skill.range) continue;
      if (skill.aoe) {
        this.hitDummy(d, skill.dmg);
        hitAny = true;
      } else {
        const dot = (fx * dx + fz * dz) / (dist || 1);
        if (dot > Math.cos(skill.angle)) {
          this.hitDummy(d, skill.dmg);
          hitAny = true;
        }
      }
    }
    if (hitAny) {
      systems.completeStoryStep('trial_hit');
      this.ui.syncStats?.();
      if (skill.id === 'slash' && !p.grounded && p.y - this.groundY >= 0.72) {
        systems.triggerShardEvent('trial_air_slash');
      }
    } else if (this.zone === '试炼场') {
      this.ui.toast('没砍到，靠近稻草人再试试');
    }
  }

  hitDummy(d, dmg) {
    sfx.hit();
    d.hp -= dmg;
    d.flash = 0.3;
    d.recoil = 0.36;
    this.floatText(`-${dmg}`, d.x, 1.85, d.z, '#ffdc8a');
    if (d.hp <= 0 && !d.dead) {
      d.dead = true;
      d.respawn = 12.0;
      if (d.hpGroup) d.hpGroup.visible = false;
      this.onArchive?.('trial_warrior');
      const downCount = this.dummies.filter((x) => x.dead).length;
      if (downCount >= 4) {
        systems.triggerShardEvent('trial_quad_down');
      }
      this.ui.toast(`击倒稻草人！（当前同时倒地 ${downCount} 具）`);
    }
  }

  spawnRingPulse(x, y, z, { color = 0xe2e8f0, r0 = 0.16, r1 = 0.28, range = 0.95, dur = 0.36, opacity = 0.55 } = {}) {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    const fx = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 24), mat);
    fx.rotation.x = -Math.PI / 2;
    fx.position.set(x, y, z);
    this.scene.add(fx);
    this.skillFx.push({ mesh: fx, t: 0, dur, range, baseOp: opacity });
  }

  spawnSkillFx(skill, x, y, z, yaw) {
    const isQuake = skill.aoe;
    const mat = new THREE.MeshBasicMaterial({
      color: isQuake ? 0x67e8f9 : 0xffd24a,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    const ang = skill.angle || 1.1;
    const geo = isQuake
      ? new THREE.RingGeometry(0.24, 0.52, 44)
      : new THREE.RingGeometry(0.26, 0.56, 26, 1, -ang, ang * 2);
    const fx = new THREE.Mesh(geo, mat);
    fx.rotation.x = -Math.PI / 2;
    if (!isQuake) fx.rotation.z = -yaw;
    fx.position.set(x, y + 0.15, z);
    this.scene.add(fx);
    this.skillFx.push({ mesh: fx, t: 0, dur: isQuake ? 0.46 : 0.28, range: skill.range, baseOp: 0.88 });

    // 内层高亮刀光 / 震地符文副环，强化打击层次感
    const innerMat = new THREE.MeshBasicMaterial({
      color: isQuake ? 0xe0f2fe : 0xfffbeb,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    const innerGeo = isQuake
      ? new THREE.RingGeometry(0.12, 0.24, 32)
      : new THREE.RingGeometry(0.36, 0.48, 22, 1, -ang * 0.82, ang * 1.64);
    const inner = new THREE.Mesh(innerGeo, innerMat);
    inner.rotation.x = -Math.PI / 2;
    if (!isQuake) inner.rotation.z = -yaw;
    inner.position.set(x, y + 0.22, z);
    this.scene.add(inner);
    this.skillFx.push({ mesh: inner, t: 0, dur: isQuake ? 0.32 : 0.2, range: skill.range * 0.72, baseOp: 0.72 });
  }

  /** 自适应宽度高清描边 3D 飘字（彻底解决长句/大负数飘字左右被裁切的问题） */
  floatText(text, x, y, z, color = '#ffffff') {
    const str = String(text ?? '');
    let units = 0;
    for (const ch of str) units += ch.charCodeAt(0) > 255 ? 1.05 : 0.62;
    const cw = Math.min(960, Math.max(192, Math.ceil((units * 42 + 76) / 64) * 64));
    const ch = 84;
    const tex = canvasTexture(cw, ch, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.font = '900 40px "Arial Black", "Microsoft YaHei", "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 8;
      ctx.strokeStyle = 'rgba(10, 15, 28, 0.78)';
      ctx.strokeText(str, w / 2, h / 2 + 1);
      ctx.fillStyle = color;
      ctx.fillText(str, w / 2, h / 2 + 1);
    });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    sp.position.set(x, y, z);
    const baseW = (cw / 192) * 1.28;
    const baseH = 0.72;
    sp.scale.set(baseW, baseH, 1);
    this.scene.add(sp);
    this.floaters.push({ sp, t: 0, dur: str.length > 7 ? 1.25 : 0.92, y0: y, baseW, baseH });
  }

  updateTrial(dt) {
    const camPos = this.camera.position;
    for (const d of this.dummies) {
      if (d.dead) {
        d.respawn -= dt;
        if (d.hpGroup) d.hpGroup.visible = false;
        d.mesh.rotation.z = damp(d.mesh.rotation.z, -1.38, 12, dt);
        d.mesh.rotation.x = 0;
        if (d.respawn <= 0) {
          d.dead = false;
          d.hp = d.max;
          d.mesh.rotation.z = 0;
          d.flash = 0.35;
        }
        continue;
      }
      d.flash = Math.max(0, d.flash - dt);
      d.recoil = Math.max(0, (d.recoil || 0) - dt * 2.2);
      d.bodyMat.emissive.setHex(d.flash > 0 ? 0xff5a5a : 0x000000);
      d.bodyMat.emissiveIntensity = d.flash > 0 ? 0.9 : 0;
      d.mesh.rotation.z = Math.sin(this.time * 1.6 + d.phase) * 0.05;
      d.mesh.rotation.x = -d.recoil * 0.55;
      if (d.hpGroup) {
        const showHp = d.hp < d.max;
        d.hpGroup.visible = showHp;
        if (showHp) {
          const ratio = clamp(d.hp / d.max, 0, 1);
          d.hpFill.scale.x = Math.max(0.02, ratio);
          d.hpFill.position.x = -0.45 * (1 - ratio);
          d.hpFillMat.color.setHex(ratio > 0.5 ? 0x22c55e : ratio > 0.25 ? 0xf59e0b : 0xef4444);
          d.hpGroup.lookAt(camPos.x, d.hpGroup.getWorldPosition(_t).y, camPos.z);
        }
      }
    }
    // 技能与环境环特效：扩散并淡出
    for (let i = this.skillFx.length - 1; i >= 0; i--) {
      const f = this.skillFx[i];
      f.t += dt;
      const k = clamp(f.t / f.dur, 0, 1);
      const s = 0.4 + k * f.range;
      f.mesh.scale.set(s, s, 1);
      f.mesh.material.opacity = (f.baseOp ?? 0.85) * (1 - k);
      if (k >= 1) {
        this.scene.remove(f.mesh);
        f.mesh.geometry.dispose();
        f.mesh.material.dispose();
        this.skillFx.splice(i, 1);
      }
    }
    // 飘字：弹性弹出 + 平滑上浮淡出
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const fl = this.floaters[i];
      fl.t += dt;
      const k = clamp(fl.t / fl.dur, 0, 1);
      const pop = k < 0.14 ? 0.72 + (k / 0.14) * 0.36 : 1.08 - Math.min(0.12, (k - 0.14) * 0.15);
      fl.sp.scale.set((fl.baseW || 1.3) * pop, (fl.baseH || 0.73) * pop, 1);
      fl.sp.position.y = fl.y0 + (1 - Math.pow(1 - k, 2)) * 1.55;
      fl.sp.material.opacity = k < 0.72 ? 1 : (1 - k) / 0.28;
      if (k >= 1) {
        this.scene.remove(fl.sp);
        fl.sp.material.map?.dispose();
        fl.sp.material.dispose();
        this.floaters.splice(i, 1);
      }
    }
    // 技能冷却
    for (const id of Object.keys(this.skillCd)) {
      this.skillCd[id] = Math.max(0, this.skillCd[id] - dt);
    }
    // 攻击动作残留
    this.atkT = Math.max(0, this.atkT - dt);
  }

  /**
   * 全图传送的落点执行者。界面只负责选点，坐标与朝向统一取自 travel-data.js，
   * 避免地图节点与真实落点各说各话。室内落点走 enterRoom，其余回到开放世界。
   */
  teleportTo(id) {
    const spot = getTravelSpot(id);
    if (!spot) return false;
    if (spot.area === 'study') {
      this.enterRoom('study');
      this.ui.banner(`已传送：${spot.label}`);
      return true;
    }
    const p = this.player;
    this.area = 'world';
    this.groundY = 0;
    this.swimming = false;
    p.x = spot.x;
    p.z = spot.z;
    p.y = 0;
    p.vx = 0;
    p.vz = 0;
    p.vy = 0;
    p.yaw = spot.yaw;
    this.yaw = spot.yaw;
    this.pitch = 0.62;
    this.distTarget = 5.6;
    this.dist = 5.6;
    this.camDist = 5.6;
    this._insideShopName = null;
    this.camT.set(spot.x, 1.25, spot.z);
    this.ui.banner(`已传送：${spot.label}`);
    return true;
  }

  /* ================= 家（室内） & 自习室 ================= */

  buildRoom(id, rx, rz, theme) {
    const Y = ROOM_Y;
    const isStudy = id === 'study';
    const g = new THREE.Group();
    const boxes = [];
    const addBox = (minX, maxX, minZ, maxZ, blockH = 4.2, standH = null, pad = 0.28, extra = null) =>
      boxes.push({ minX, maxX, minZ, maxZ, blockH, standH, pad, ...extra });

    // 实心木地板层（错缝木纹贴图，带厚度避免边缘漏底）
    const wood = new THREE.Mesh(
      new THREE.BoxGeometry(12.8, 0.24, 10.8),
      new THREE.MeshStandardMaterial({ map: woodFloorTexture(), roughness: 0.72, metalness: 0.04 }),
    );
    wood.position.set(rx, Y - 0.12, rz);
    wood.receiveShadow = true;
    g.add(wood);

    // 墙体：加厚至 0.6m、层高升至 4.2m 且转角完全咬合（内壁严格落在 rx ± 5.8, rz ± 4.8），彻底杜绝墙缝漏天
    const wallMat = toonMat(isStudy ? 0xe6ecf5 : 0xece1ce);
    const trimMat = toonMat(isStudy ? 0x51627d : 0x8d6b4a);
    const H2 = 4.2;
    const mkWall = (w, d, x, z) => {
      const wl = new THREE.Mesh(new THREE.BoxGeometry(w, H2, d), wallMat);
      wl.position.set(x, Y + H2 / 2, z);
      g.add(wl);
    };
    mkWall(12.8, 0.6, rx, rz - 5.1); // 北墙（内表面 rz - 4.8）
    mkWall(0.6, 10.8, rx - 6.1, rz); // 西墙（内表面 rx - 5.8）
    mkWall(0.6, 10.8, rx + 6.1, rz); // 东墙（内表面 rx + 5.8）
    mkWall(4.6, 0.6, rx - 4.1, rz + 5.1); // 南墙左段（门洞 rx - 1.8 .. rx + 1.8）
    mkWall(4.6, 0.6, rx + 4.1, rz + 5.1); // 南墙右段
    // 南墙门洞上方过梁墙（封住门洞顶部到天花板）
    const southLintel = new THREE.Mesh(new THREE.BoxGeometry(3.7, 1.42, 0.6), wallMat);
    southLintel.position.set(rx, Y + 3.49, rz + 5.1);
    g.add(southLintel);

    // 室内踢脚线 + 南门框包边
    for (const [bw, bd, bx, bz] of [
      [11.6, 0.06, rx, rz - 4.77],
      [0.06, 9.6, rx - 5.77, rz],
      [0.06, 9.6, rx + 5.77, rz],
      [3.95, 0.06, rx - 3.82, rz + 4.77],
      [3.95, 0.06, rx + 3.82, rz + 4.77],
    ]) {
      const sk = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.14, bd), trimMat);
      sk.position.set(bx, Y + 0.07, bz);
      g.add(sk);
    }
    for (const s of [-1, 1]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.82, 0.66), trimMat);
      jamb.position.set(rx + s * 1.8, Y + 1.41, rz + 5.1);
      g.add(jamb);
    }
    const doorHead = new THREE.Mesh(new THREE.BoxGeometry(3.76, 0.14, 0.66), trimMat);
    doorHead.position.set(rx, Y + 2.82, rz + 5.1);
    g.add(doorHead);

    let petsGroup = null;

    if (isStudy) {
      // ================= OJ 自习室专属内饰（无床、无鱼缸/生态管、无餐桌） =================
      const rug = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.025, 5.2), toonMat(0x4b5f82));
      rug.position.set(rx, Y + 0.014, rz - 0.55);
      const rugBorder = new THREE.Mesh(new THREE.BoxGeometry(7.65, 0.018, 5.45), toonMat(0x364663));
      rugBorder.position.set(rx, Y + 0.009, rz - 0.55);
      g.add(rugBorder, rug);

      // 北墙：大型算法专题白板 + 笔槽马克笔 + 挂钟 + 西侧百叶窗
      const wbGroup = new THREE.Group();
      const wbFrame = new THREE.Mesh(new THREE.BoxGeometry(4.56, 2.14, 0.08), M.metal);
      wbFrame.position.set(rx + 0.45, Y + 2.15, rz - 4.75);
      const wbFace = new THREE.Mesh(
        new THREE.PlaneGeometry(4.36, 1.94),
        new THREE.MeshBasicMaterial({ map: whiteboardTexture(), toneMapped: false }),
      );
      wbFace.position.set(rx + 0.45, Y + 2.15, rz - 4.7);
      const wbTray = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.06, 0.16), M.metal);
      wbTray.position.set(rx + 0.45, Y + 1.09, rz - 4.68);
      wbGroup.add(wbFrame, wbFace, wbTray);
      for (const [mx, mc] of [[-0.9, 0xdc2626], [-0.55, 0x2563eb], [-0.2, 0x059669]]) {
        const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.18, 8), toonMat(mc));
        pen.rotation.z = Math.PI / 2;
        pen.position.set(rx + 0.45 + mx, Y + 1.135, rz - 4.64);
        wbGroup.add(pen);
      }
      const eraser = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.09), toonMat(0x334155));
      eraser.position.set(rx + 1.45, Y + 1.14, rz - 4.64);
      wbGroup.add(eraser);

      // 墙面静音挂钟
      const clkRim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.06, 20), M.iron);
      clkRim.rotation.x = Math.PI / 2;
      clkRim.position.set(rx + 3.65, Y + 2.55, rz - 4.76);
      const clkFace = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.07, 20), toonMat(0xf8fafc));
      clkFace.rotation.x = Math.PI / 2;
      clkFace.position.set(rx + 3.65, Y + 2.55, rz - 4.755);
      const handH = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.15, 0.02), M.dark);
      handH.position.set(rx + 3.65, Y + 2.61, rz - 4.71);
      const handM = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.025, 0.02), toonMat(0xdc2626));
      handM.position.set(rx + 3.73, Y + 2.55, rz - 4.71);
      wbGroup.add(clkRim, clkFace, handH, handM);

      // 北墙西侧采光窗（带立体窗框与窗台）
      const stWinFrame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.5, 0.1), trimMat);
      stWinFrame.position.set(rx - 3.65, Y + 2.18, rz - 4.75);
      const stWinGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.86, 1.26), new THREE.MeshBasicMaterial({ color: 0xcbe6ff }));
      stWinGlass.position.set(rx - 3.65, Y + 2.18, rz - 4.69);
      const stWinMullion = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.28, 0.12), trimMat);
      stWinMullion.position.set(rx - 3.65, Y + 2.18, rz - 4.74);
      const stWinSill = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.08, 0.22), trimMat);
      stWinSill.position.set(rx - 3.65, Y + 1.41, rz - 4.69);
      wbGroup.add(stWinFrame, stWinGlass, stWinMullion, stWinSill);
      g.add(wbGroup);

      // 中央 4 组四腿 OJ 刷题工位（含代码显示器、机械键盘、鼠标垫、算法书堆、笔筒与人体工学转椅）
      const deskWood = toonMat(0xb78958);
      const bookPalette = [0x3b82f6, 0xef4444, 0x10b981, 0xf59e0b, 0x8b5cf6];
      let deskIdx = 0;
      for (const dz of [-1.85, 0.65]) {
        for (const dx of [-2.35, 2.35]) {
          const wx = rx + dx;
          const wz = rz + dz;
          const wg = new THREE.Group();

          const top = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.07, 0.82), deskWood);
          top.position.set(wx, Y + 0.74, wz);
          const baffle = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.34, 0.03), toonMat(0x3a4659));
          baffle.position.set(wx, Y + 0.52, wz - 0.36);
          wg.add(top, baffle);
          for (const lx of [-0.78, 0.78]) {
            for (const lz of [-0.35, 0.35]) {
              const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.71, 0.06), M.iron);
              leg.position.set(wx + lx, Y + 0.355, wz + lz);
              wg.add(leg);
            }
          }

          // 液晶显示器（面向座位 +Z）
          const monBase = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.02, 0.18), M.iron);
          monBase.position.set(wx, Y + 0.785, wz - 0.22);
          const monNeck = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.05), M.iron);
          monNeck.position.set(wx, Y + 0.89, wz - 0.24);
          const monBezel = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.47, 0.045), M.dark);
          monBezel.position.set(wx, Y + 1.13, wz - 0.21);
          const monScr = new THREE.Mesh(
            new THREE.PlaneGeometry(0.7, 0.41),
            new THREE.MeshBasicMaterial({ map: ojScreenTexture(), toneMapped: false }),
          );
          monScr.position.set(wx, Y + 1.13, wz - 0.185);
          wg.add(monBase, monNeck, monBezel, monScr);

          // 机械键盘 + 鼠标垫 + 鼠标
          const pad = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.01, 0.28), toonMat(0x1e293b));
          pad.position.set(wx + 0.04, Y + 0.78, wz + 0.12);
          const kb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.024, 0.15), toonMat(0x334155));
          kb.position.set(wx - 0.05, Y + 0.794, wz + 0.12);
          const caps = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.012, 0.115), toonMat(0xe2e8f0));
          caps.position.set(wx - 0.05, Y + 0.81, wz + 0.12);
          const mouse = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.026, 0.115), toonMat(0x475569));
          mouse.position.set(wx + 0.27, Y + 0.794, wz + 0.12);
          wg.add(pad, kb, caps, mouse);

          // 桌角算法参考书与笔筒
          const bk1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.32), toonMat(bookPalette[deskIdx % bookPalette.length]));
          bk1.position.set(wx - 0.62, Y + 0.798, wz - 0.14);
          const bk2 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.3), toonMat(bookPalette[(deskIdx + 2) % bookPalette.length]));
          bk2.position.set(wx - 0.61, Y + 0.84, wz - 0.14);
          bk2.rotation.y = 0.08;
          const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.11, 10), toonMat(0x475569));
          cup.position.set(wx + 0.64, Y + 0.83, wz - 0.2);
          wg.add(bk1, bk2, cup);

          // 人体工学五星转椅
          const cz = wz + 0.56;
          const cStem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.38, 8), M.iron);
          cStem.position.set(wx, Y + 0.23, cz);
          for (let a = 0; a < 5; a++) {
            const ang = (a * TAU) / 5;
            const leg5 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.035, 0.28), M.iron);
            leg5.position.set(wx + Math.sin(ang) * 0.13, Y + 0.05, cz + Math.cos(ang) * 0.13);
            leg5.rotation.y = ang;
            wg.add(leg5);
          }
          const cSeat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.48), toonMat(0x2b364a));
          cSeat.position.set(wx, Y + 0.45, cz);
          const cBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.54, 0.07), toonMat(0x36455e));
          cBack.position.set(wx, Y + 0.76, cz + 0.22);
          for (const s of [-1, 1]) {
            const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.3), M.iron);
            arm.position.set(wx + s * 0.26, Y + 0.57, cz + 0.02);
            wg.add(arm);
          }
          wg.add(cStem, cSeat, cBack);

          g.add(wg);
          addBox(wx - 0.86, wx + 0.86, wz - 0.42, wz + 0.22, 0.72, 0.78, 0.18);
          addBox(wx - 0.26, wx + 0.26, cz - 0.26, cz + 0.26, 0.3, 0.48, 0.14, { chair: true, cx: wx, cz });
          deskIdx++;
        }
      }

      // 东墙（原床位已彻底移除）：双联算法竞赛书架 + 金色奖杯 + 饮水机
      const shelf = new THREE.Group();
      const sx0 = rx + 5.42;
      const sz0 = rz - 1.55;
      const shBack = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.38, 2.76), toonMat(0x6e4f35));
      shBack.position.set(sx0 + 0.28, Y + 1.19, sz0);
      shelf.add(shBack);
      for (const s of [-1.36, 0, 1.36]) {
        const sidePlank = new THREE.Mesh(new THREE.BoxGeometry(0.56, 2.38, 0.06), toonMat(0x8a6443));
        sidePlank.position.set(sx0 + 0.03, Y + 1.19, sz0 + s);
        shelf.add(sidePlank);
      }
      for (let lv = 0; lv < 5; lv++) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 2.78), toonMat(0x8a6443));
        plank.position.set(sx0 + 0.03, Y + 0.08 + lv * 0.57, sz0);
        shelf.add(plank);
      }
      const rBook = rng(20241024);
      for (let lv = 0; lv < 4; lv++) {
        const by = Y + 0.11 + lv * 0.57;
        for (const seg of [-0.68, 0.68]) {
          let curZ = sz0 + seg - 0.56;
          while (curZ < sz0 + seg + 0.5) {
            const thick = 0.055 + rBook() * 0.045;
            const bh = 0.34 + rBook() * 0.13;
            const col = bookPalette[(Math.floor(rBook() * 17)) % bookPalette.length];
            const bk = new THREE.Mesh(new THREE.BoxGeometry(0.36, bh, thick), toonMat(col));
            bk.position.set(sx0 + 0.02, by + bh / 2, curZ + thick / 2);
            shelf.add(bk);
            curZ += thick + 0.015;
          }
        }
      }
      // 书架顶层金色 AC 奖杯
      const trBase = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.22), M.dark);
      trBase.position.set(sx0 + 0.02, Y + 2.43, sz0 - 0.55);
      const trStem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, 0.16, 10), toonMat(0xfbbf24));
      trStem.position.set(sx0 + 0.02, Y + 2.54, sz0 - 0.55);
      const trCup = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.07, 0.22, 12), toonMat(0xf59e0b));
      trCup.position.set(sx0 + 0.02, Y + 2.71, sz0 - 0.55);
      shelf.add(trBase, trStem, trCup);
      g.add(shelf);
      addBox(rx + 5.08, rx + 5.8, sz0 - 1.42, sz0 + 1.42);

      // 东墙南侧立式饮水机
      const disp = new THREE.Group();
      const dx0 = rx + 5.42;
      const dz0 = rz + 1.65;
      const dBody = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.02, 0.48), toonMat(0xe2e8f0));
      dBody.position.set(dx0, Y + 0.51, dz0);
      const dRecess = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.3), toonMat(0x334155));
      dRecess.position.set(dx0 - 0.21, Y + 0.78, dz0);
      const dBottle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.19, 0.19, 0.46, 14),
        new THREE.MeshStandardMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.58, roughness: 0.12 }),
      );
      dBottle.position.set(dx0, Y + 1.26, dz0);
      disp.add(dBody, dRecess, dBottle);
      g.add(disp);
      addBox(rx + 5.12, rx + 5.8, dz0 - 0.28, dz0 + 0.28, 1.3, 1.5, 0.18);

      // 西墙：休息双人沙发 + 角落绿植盆栽 + 阅读落地灯
      const sofa = new THREE.Group();
      const sBase = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.22, 2.24), toonMat(0x3d4f6e));
      sBase.position.set(rx - 5.2, Y + 0.21, rz - 1.35);
      for (const cz2 of [-0.52, 0.52]) {
        const cush = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.16, 1.0), toonMat(0x526a91));
        cush.position.set(rx - 5.16, Y + 0.39, rz - 1.35 + cz2);
        sofa.add(cush);
      }
      const sBack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.76, 2.24), toonMat(0x3d4f6e));
      sBack.position.set(rx - 5.57, Y + 0.68, rz - 1.35);
      for (const s of [-1.06, 1.06]) {
        const sArm = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.46, 0.16), toonMat(0x34445e));
        sArm.position.set(rx - 5.2, Y + 0.52, rz - 1.35 + s);
        sofa.add(sArm);
      }
      g.add(sofa);
      addBox(rx - 5.72, rx - 4.7, rz - 2.48, rz - 0.22, 0.32, 0.48, 0.2);

      // 西墙沙发上方：机房偷偷挂着的 OI-Coding 讨论区实时摸鱼副屏（彩蛋）
      const moyuBezel = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.04, 1.72), paint(0x1e293b));
      moyuBezel.position.set(rx - 5.72, Y + 2.12, rz - 1.35);
      const moyuTex = canvasTexture(512, 300, (ctx, w, h) => {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#0369a1';
        ctx.fillRect(0, 0, w, 52);
        ctx.fillStyle = '#e0f2fe';
        ctx.font = '900 21px "Microsoft YaHei", sans-serif';
        ctx.fillText('机房摸鱼屏 · oi-coding.cn/discuss', 18, 34);
        ctx.fillStyle = '#fde047';
        ctx.font = '800 19px "Microsoft YaHei", sans-serif';
        ctx.fillText('🍉 WA = Watermelon Achieved（西瓜达成）', 18, 96);
        ctx.fillStyle = '#fda4af';
        ctx.fillText('🍣 UID 264：抄袭一次生吞电脑，两次生吞脑袋！', 18, 144);
        ctx.fillStyle = '#7dd3fc';
        ctx.font = '700 17.5px "Microsoft YaHei", sans-serif';
        ctx.fillText('• 热帖：八级考一年了都 / 真假su / 碗啦 / ???', 18, 194);
        ctx.fillStyle = '#a7f3d0';
        ctx.fillText('• 奇观：DeepSeek-v4-pro《自我介绍》 114,515 浏览', 18, 240);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '700 15px "Microsoft YaHei", sans-serif';
        ctx.fillText('提示：靠近按 E 偷偷切屏刷灌水区（小心脚下电线）', 18, 278);
      });
      this.moyuScreenTex = moyuTex;
      const moyuScreen = new THREE.Mesh(new THREE.PlaneGeometry(1.58, 0.92), new THREE.MeshBasicMaterial({ map: moyuTex, toneMapped: false }));
      moyuScreen.position.set(rx - 5.67, Y + 2.12, rz - 1.35);
      moyuScreen.rotation.y = Math.PI / 2;
      g.add(moyuBezel, moyuScreen);

      // 西北角绿植盆栽
      const plant = new THREE.Group();
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.2, 0.42, 12), toonMat(0xd6cfc2));
      pot.position.set(rx - 5.22, Y + 0.21, rz - 3.75);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.75, 8), M.wood);
      stem.position.set(rx - 5.22, Y + 0.72, rz - 3.75);
      for (const [ox, oy, oz, rr] of [[0, 1.15, 0, 0.34], [0.16, 0.98, 0.14, 0.25], [-0.14, 1.02, -0.14, 0.26]]) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(rr, 10, 8), toonMat(0x4ea865));
        leaf.position.set(rx - 5.22 + ox, Y + oy, rz - 3.75 + oz);
        plant.add(leaf);
      }
      plant.add(pot, stem);
      g.add(plant);
      addBox(rx - 5.56, rx - 4.88, rz - 4.08, rz - 3.42, 0.84, 1.04, 0.16);

      // 老滚木名场面彩蛋：自习室过道地板上乱拉的插线板与绊脚延长电线（第一次踩上去被绊倒必得「雷电法王·碎片①」）
      const wireGroup = new THREE.Group();
      const stripBody = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.055, 0.14), paint(0xf8fafc));
      stripBody.position.set(rx - 0.55, Y + 0.028, rz + 1.56);
      stripBody.rotation.y = 0.24;
      const switchLed = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.062, 0.03), new THREE.MeshBasicMaterial({ color: 0xff3b30, toneMapped: false }));
      switchLed.position.set(rx - 0.7, Y + 0.032, rz + 1.52);
      const adapter = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.07), M.dark);
      adapter.position.set(rx - 0.44, Y + 0.075, rz + 1.58);
      const cordPts = [
        new THREE.Vector3(rx + 5.2, Y + 0.03, rz + 1.48),
        new THREE.Vector3(rx + 2.6, Y + 0.035, rz + 1.72),
        new THREE.Vector3(rx + 0.7, Y + 0.085, rz + 1.46),
        new THREE.Vector3(rx - 0.36, Y + 0.035, rz + 1.56),
        new THREE.Vector3(rx - 2.05, Y + 0.03, rz + 1.38),
      ];
      const cordGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cordPts), 36, 0.022, 8, false);
      const cordMesh = new THREE.Mesh(cordGeo, M.dark);
      wireGroup.add(stripBody, switchLed, adapter, cordMesh);
      g.add(wireGroup);

      // 南门内侧门楣招牌（朝室内，进门回头即可看见）
      const sSign = new THREE.Mesh(
        new THREE.PlaneGeometry(4.2, 0.88),
        new THREE.MeshBasicMaterial({ map: signTexture('码力王国自习室', '#48dbfb'), toneMapped: false }),
      );
      sSign.position.set(rx, Y + 3.4, rz + 4.76);
      sSign.rotation.y = Math.PI;
      g.add(sSign);
    } else {
      // ================= 居民住宅室内（升级精细家具建模） =================
      const rug = new THREE.Mesh(new THREE.CircleGeometry(2.65, 28).rotateX(-Math.PI / 2), toonMat(theme));
      rug.position.set(rx, Y + 0.016, rz + 0.55);
      const rugInner = new THREE.Mesh(new THREE.CircleGeometry(2.1, 28).rotateX(-Math.PI / 2), toonMat(0xf3ead8));
      rugInner.position.set(rx, Y + 0.02, rz + 0.55);
      g.add(rug, rugInner);

      // 北墙西侧带框窗户（错开北墙正中的生态管）
      const winGroup = new THREE.Group();
      const wFrame = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.48, 0.1), trimMat);
      wFrame.position.set(rx - 3.55, Y + 2.15, rz - 4.75);
      const win = new THREE.Mesh(new THREE.PlaneGeometry(1.96, 1.24), new THREE.MeshBasicMaterial({ color: 0xc4e3ff }));
      win.position.set(rx - 3.55, Y + 2.15, rz - 4.69);
      const mullV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.26, 0.12), trimMat);
      mullV.position.set(rx - 3.55, Y + 2.15, rz - 4.74);
      const mullH = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.06, 0.12), trimMat);
      mullH.position.set(rx - 3.55, Y + 2.15, rz - 4.74);
      const wSill = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.08, 0.22), trimMat);
      wSill.position.set(rx - 3.55, Y + 1.39, rz - 4.68);
      winGroup.add(wFrame, win, mullV, mullH, wSill);
      g.add(winGroup);

      // 沙发 + 小茶几（西墙）
      const sofa = new THREE.Group();
      const sBase = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.24, 2.28), toonMat(theme));
      sBase.position.set(rx - 5.15, Y + 0.22, rz - 1.8);
      for (const cz2 of [-0.52, 0.52]) {
        const cush = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 1.02), toonMat(theme));
        cush.position.set(rx - 5.1, Y + 0.41, rz - 1.8 + cz2);
        sofa.add(cush);
      }
      const sBack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.82, 2.28), toonMat(theme));
      sBack.position.set(rx - 5.58, Y + 0.72, rz - 1.8);
      for (const s of [-1.08, 1.08]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.48, 0.16), trimMat);
        arm.position.set(rx - 5.15, Y + 0.52, rz - 1.8 + s);
        sofa.add(arm);
      }
      const cTable = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 1.15), toonMat(0xb68655));
      cTable.position.set(rx - 3.92, Y + 0.44, rz - 1.8);
      for (const [lx, lz] of [[-0.24, -0.48], [0.24, -0.48], [-0.24, 0.48], [0.24, 0.48]]) {
        const cl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.05), trimMat);
        cl.position.set(rx - 3.92 + lx, Y + 0.21, rz - 1.8 + lz);
        sofa.add(cl);
      }
      sofa.add(sBase, sBack, cTable);
      g.add(sofa);
      addBox(rx - 5.72, rx - 4.62, rz - 2.94, rz - 0.66, 0.33, 0.49, 0.2);
      addBox(rx - 4.24, rx - 3.6, rz - 2.38, rz - 1.22, 0.32, 0.47, 0.18);

      // 床 + 床头柜台灯（东墙）
      const bed = new THREE.Group();
      const bx0 = rx + 4.7;
      const bz0 = rz - 2.2;
      const bFrame = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.28, 2.84), toonMat(0xc49a6c));
      bFrame.position.set(bx0, Y + 0.24, bz0);
      const headBoard = new THREE.Mesh(new THREE.BoxGeometry(1.98, 1.05, 0.12), trimMat);
      headBoard.position.set(bx0, Y + 0.64, bz0 - 1.38);
      const footBoard = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.52, 0.1), trimMat);
      footBoard.position.set(bx0, Y + 0.36, bz0 + 1.39);
      const bMatt = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.22, 2.68), toonMat(0xf5f0e4));
      bMatt.position.set(bx0, Y + 0.49, bz0);
      for (const px of [-0.44, 0.44]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.15, 0.44), toonMat(0xffffff));
        pil.position.set(bx0 + px, Y + 0.66, bz0 - 1.02);
        bed.add(pil);
      }
      const bBlanket = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.13, 1.72), toonMat(theme));
      bBlanket.position.set(bx0, Y + 0.61, bz0 + 0.38);
      const sheetFold = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.14, 0.24), toonMat(0xffffff));
      sheetFold.position.set(bx0, Y + 0.615, bz0 - 0.42);
      // 床头柜与小夜灯
      const nStand = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.54, 0.52), trimMat);
      nStand.position.set(rx + 5.32, Y + 0.27, bz0 - 1.82);
      const nShade = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.22, 10), toonMat(0xffe4b5));
      nShade.position.set(rx + 5.32, Y + 0.72, bz0 - 1.82);
      bed.add(bFrame, headBoard, footBoard, bMatt, bBlanket, sheetFold, nStand, nShade);
      g.add(bed);
      addBox(bx0 - 0.94, bx0 + 0.96, bz0 - 1.42, bz0 + 1.42, 0.46, 0.64, 0.22);

      // 餐桌 + 双餐椅 + 果盘茶杯
      const table = new THREE.Group();
      const tx0 = rx + 2.25;
      const tz0 = rz + 2.25;
      const tTop = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.08, 22), toonMat(0xb07e4c));
      tTop.position.set(tx0, Y + 0.76, tz0);
      const tLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.72, 12), trimMat);
      tLeg.position.set(tx0, Y + 0.38, tz0);
      const tBase = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.05, 16), trimMat);
      tBase.position.set(tx0, Y + 0.025, tz0);
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), toonMat(0xe5534b));
      bowl.scale.y = 0.48;
      bowl.position.set(tx0, Y + 0.84, tz0);
      const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.12, 10), toonMat(0xf8fafc));
      mug.position.set(tx0 + 0.38, Y + 0.86, tz0 - 0.2);
      table.add(tTop, tLeg, tBase, bowl, mug);
      for (const s of [-1, 1]) {
        const cx2 = tx0 + s * 1.05;
        const cSeat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.46), toonMat(0xc49a6c));
        cSeat.position.set(cx2, Y + 0.44, tz0);
        const cBack = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.48, 0.44), trimMat);
        cBack.position.set(cx2 + s * 0.2, Y + 0.7, tz0);
        for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
          const cl = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.42, 0.045), trimMat);
          cl.position.set(cx2 + lx, Y + 0.21, tz0 + lz);
          table.add(cl);
        }
        table.add(cSeat, cBack);
      }
      g.add(table);
      addBox(tx0 - 0.74, tx0 + 0.74, tz0 - 0.74, tz0 + 0.74, 0.68, 0.8, 0.18);
      addBox(tx0 - 1.05 - 0.26, tx0 - 1.05 + 0.26, tz0 - 0.26, tz0 + 0.26, 0.3, 0.47, 0.14, { chair: true, cx: tx0 - 1.05, cz: tz0 });
      addBox(tx0 + 1.05 - 0.26, tx0 + 1.05 + 0.26, tz0 - 0.26, tz0 + 0.26, 0.3, 0.47, 0.14, { chair: true, cx: tx0 + 1.05, cz: tz0 });

      // 生态管（北墙正中，仅住宅保留，带双门底柜、金属包框、底砂水草与顶置灯条）
      const tank = new THREE.Group();
      const stand = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.82, 0.92), trimMat);
      stand.position.set(rx, Y + 0.41, rz - 4.26);
      for (const s of [-0.58, 0.58]) {
        const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.66, 0.04), toonMat(0xa37c56));
        doorPanel.position.set(rx + s, Y + 0.41, rz - 3.79);
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), M.metal);
        knob.position.set(rx + s * 0.2, Y + 0.43, rz - 3.75);
        tank.add(doorPanel, knob);
      }
      const sandBed = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.1, 0.66), toonMat(0xdcc394));
      sandBed.position.set(rx, Y + 0.88, rz - 4.26);
      for (const wx of [-0.72, -0.25, 0.36, 0.78]) {
        const weed = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.34, 7), toonMat(0x3ca365));
        weed.position.set(rx + wx, Y + 1.08, rz - 4.32);
        tank.add(weed);
      }
      const glassBox = new THREE.Mesh(
        new THREE.BoxGeometry(2.24, 1.04, 0.76),
        new THREE.MeshStandardMaterial({ color: 0x9cd8f0, transparent: true, opacity: 0.28, roughness: 0.06, metalness: 0.2 }),
      );
      glassBox.position.set(rx, Y + 1.35, rz - 4.26);
      const waterBox = new THREE.Mesh(
        new THREE.BoxGeometry(2.1, 0.86, 0.62),
        new THREE.MeshStandardMaterial({ color: 0x3f8fd4, transparent: true, opacity: 0.44, roughness: 0.18 }),
      );
      waterBox.position.set(rx, Y + 1.29, rz - 4.26);
      const topHood = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.09, 0.82), M.iron);
      topHood.position.set(rx, Y + 1.9, rz - 4.26);
      const ledBar = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.03, 0.18), M.bulb);
      ledBar.position.set(rx, Y + 1.85, rz - 4.26);
      petsGroup = new THREE.Group();
      petsGroup.position.set(rx, Y + 1.3, rz - 4.26);
      tank.add(stand, sandBed, glassBox, waterBox, topHood, ledBar, petsGroup);
      g.add(tank);
      addBox(rx - 1.26, rx + 1.26, rz - 4.8, rz - 3.76, 1.74, 1.94, 0.2);
    }

    // 角落落地灯（带底座与暖光）
    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.05, 12), M.iron);
    lampBase.position.set(rx - 5.05, Y + 0.025, rz + 3.55);
    const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 1.65, 8), M.metal);
    lampPole.position.set(rx - 5.05, Y + 0.86, rz + 3.55);
    const lampTop = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.42, 12), toonMat(0xf5deb3));
    lampTop.position.set(rx - 5.05, Y + 1.8, rz + 3.55);
    const lampLight = new THREE.PointLight(0xffdca8, 22, 12, 1.8);
    lampLight.position.set(rx - 5.05, Y + 1.75, rz + 3.55);
    // 室内吸顶主灯 + 柔光补光（让加盖实心天花板后的室内依然明亮通透）
    const ceilLampRim = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.08, 20), M.metal);
    ceilLampRim.position.set(rx, Y + 4.16, rz - 0.3);
    const ceilLampPanel = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.09, 20), M.bulb);
    ceilLampPanel.position.set(rx, Y + 4.15, rz - 0.3);
    const ceilLight = new THREE.PointLight(isStudy ? 0xebf4ff : 0xfff0d4, 24, 18, 1.5);
    ceilLight.position.set(rx, Y + 3.85, rz - 0.3);
    g.add(lampBase, lampPole, lampTop, lampLight, ceilLampRim, ceilLampPanel, ceilLight);

    shadows(g);

    // 实心天花板 + 封闭式出门门廊（不投射太阳阴影，既保证室内日照，又从任何仰角彻底封死看到天空的可能）
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(13.0, 0.36, 11.0), toonMat(0xf4efe6));
    ceiling.position.set(rx, Y + H2 + 0.18, rz);
    ceiling.castShadow = false;
    ceiling.receiveShadow = false;
    const porch = new THREE.Mesh(
      new THREE.BoxGeometry(4.0, 3.05, 2.35),
      new THREE.MeshStandardMaterial({ color: 0x141722, side: THREE.BackSide, roughness: 0.95 }),
    );
    porch.position.set(rx, Y + 1.48, rz + 5.95);
    porch.castShadow = false;
    porch.receiveShadow = false;
    const porchSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 0.52),
      new THREE.MeshBasicMaterial({ map: signTexture('出 门 ▶', '#7fd6a0'), toneMapped: false }),
    );
    porchSign.position.set(rx, Y + 1.9, rz + 6.95);
    porchSign.rotation.y = Math.PI;
    g.add(ceiling, porch, porchSign);

    this.scene.add(g);

    this.rooms[id] = { x: rx, z: rz, spawn: { x: rx, z: rz + 3.45 }, theme, tankGroup: petsGroup, tankPets: [], boxes };
    const at = (dx, dz, r = 1.85) => ({ x: rx + dx, y: Y, z: rz + dz, r, area: id });
    this.interactables.push({ ...at(0, 4.45, 1.65), label: '出门', action: () => this.exitRoom() });
    if (!isStudy) {
      this.interactables.push({ ...at(-4.5, -1.8, 1.9), label: '沙发', action: () => this.ui.sofa() });
      this.interactables.push({ ...at(4.5, -2.2, 1.95), label: '床', action: () => this.ui.bed() });
      this.interactables.push({ ...at(2.25, 2.25, 1.9), label: '餐桌', action: () => this.ui.table() });
      this.interactables.push({
        ...at(0, -3.7, 1.9),
        label: () => `生态管（${systems.pets.length} 只宠物 · ${systems.rate} RP/分）`,
        action: () => this.ui.tank(id === this.equippedId),
      });
    } else {
      this.interactables.push({
        ...at(0, -0.6, 3.3),
        label: 'OJ 自习工位（站在这儿刷题涨 RP）',
        action: () => this.ui.toast('专心刷题中！在自习室每 10 秒自动 +1 RP'),
      });
      this.interactables.push({
        ...at(0.45, -3.95, 1.85),
        label: '查看今日算法白板',
        action: () => {
          const notes = [
            '今日专题：DP 状态转移 · Dijkstra 最短路 · 线段树，祝你把把 AC！',
            '板书角落摸鱼涂鸦：「WA = Watermelon Achieved🍉（代码跑出了西瓜，题目要求苹果🍎）」',
            'MTR 比赛神仙题单：A.114514 / B.请不要运行！ / D.山竹VS桦加沙 / E.YOU HAVE NO EGG！ / F.CCF作文',
            '讨论区红笔批注：「@秦梓霖：卧槽，题面错了，已修正」——「可是那样的话不应该是 128 吗？」',
          ];
          const msg = notes[this._wbIdx % notes.length];
          this._wbIdx++;
          sfx.uiTick();
          this.ui.toast(msg);
        },
      });
      this.interactables.push({
        ...at(-4.35, -1.35, 1.95),
        label: '偷看机房讨论区摸鱼屏（oi-coding.cn/discuss）',
        sub: '趁教练不在刷灌水热帖与 UID 264 防作弊祖训',
        action: () => {
          sfx.uiTick();
          this.onArchive?.('oic_sashimi_wa');
          this.ui.toast('🤫 趁教练没进自习室，你偷偷切到了 oi-coding.cn/discuss 灌水区…');
          this.ui.openDiscussBoard?.({ source: 'study' });
        },
      });
    }
    return this.rooms[id];
  }

  buildRooms() {
    HOMES.forEach((h, i) => {
      this.buildRoom(h.id, (i - 1.5) * 30, -60 - i * 4, h.color);
    });
    // 码力王国自习室（专属四工位 OJ 机房内饰，已在 buildRoom 内完整构建）
    this.buildRoom('study', 70, -70, 0x4a5a78);
  }

  buildActors() {
    this.actors = new Map();
    for (const def of SKINS) {
      const s = new Stickman(def);
      s.addTo(this.scene);
      s.setVisible(false);
      this.actors.set(def.id, s);
    }
  }

  setEquipped(id) {
    this.equippedId = id;
    for (const [k, s] of this.actors) s.setVisible(k === id);
  }

  /* ================= 实时联机远程玩家 & 3D 气泡 ================= */

  _makeSpeechSprite(text) {
    const msg = String(text || '').slice(0, 42);
    const tex = canvasTexture(512, 120, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.font = '650 30px "Microsoft YaHei", "PingFang SC", sans-serif';
      const tw = Math.min(w - 56, Math.max(120, ctx.measureText(msg).width + 48));
      const x0 = (w - tw) / 2;
      ctx.fillStyle = 'rgba(250, 252, 255, 0.96)';
      roundRect(ctx, x0, 14, tw, 72, 22);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(73, 105, 232, 0.45)';
      ctx.stroke();
      // 气泡小尖角
      ctx.beginPath();
      ctx.moveTo(w / 2 - 11, 86);
      ctx.lineTo(w / 2, 102);
      ctx.lineTo(w / 2 + 11, 86);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#17263d';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(msg, w / 2, 50);
    });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    sp.scale.set(2.9, 0.68, 1);
    return sp;
  }

  showChatBubble(uid, text, isSelf = false) {
    if (isSelf) {
      if (this.selfBubble) {
        this.scene.remove(this.selfBubble);
        this.selfBubble.material.map?.dispose();
        this.selfBubble.material.dispose();
      }
      this.selfBubble = this._makeSpeechSprite(text);
      this.selfBubbleT = 5.5;
      this.scene.add(this.selfBubble);
      return;
    }
    const rp = this.remotePlayers.get(Number(uid));
    if (!rp) return;
    if (rp.bubble) {
      this.scene.remove(rp.bubble);
      rp.bubble.material.map?.dispose();
      rp.bubble.material.dispose();
    }
    rp.bubble = this._makeSpeechSprite(text);
    rp.bubbleT = 5.5;
    this.scene.add(rp.bubble);
  }

  _disposeRemoteActor(rp) {
    rp.stickman.removeFrom(this.scene);
    if (rp.tag) {
      this.scene.remove(rp.tag);
      rp.tag.material.map?.dispose();
      rp.tag.material.dispose();
    }
    if (rp.bubble) {
      this.scene.remove(rp.bubble);
      rp.bubble.material.map?.dispose();
      rp.bubble.material.dispose();
    }
  }

  clearRemotePeers() {
    for (const rp of this.remotePlayers.values()) this._disposeRemoteActor(rp);
    this.remotePlayers.clear();
  }

  removeRemotePeer(uid) {
    const id = Number(uid);
    const rp = this.remotePlayers.get(id);
    if (!rp) return;
    this._disposeRemoteActor(rp);
    this.remotePlayers.delete(id);
  }

  syncRemotePeers(list, selfUid) {
    const keep = new Set();
    for (const st of list || []) {
      if (st.uid === selfUid) continue;
      keep.add(Number(st.uid));
      this.upsertRemotePeer(st, selfUid);
    }
    for (const uid of Array.from(this.remotePlayers.keys())) {
      if (!keep.has(uid)) this.removeRemotePeer(uid);
    }
  }

  upsertRemotePeer(st, selfUid) {
    if (!st || st.uid == null || Number(st.uid) === Number(selfUid)) return;
    const uid = Number(st.uid);
    const skinDef = SKINS.find((s) => s.id === st.skin) || SKINS[0];
    let rp = this.remotePlayers.get(uid);

    const rolePrefix = uid === 0 ? '[ROOT] ' : (st.su || uid === 3 || uid === 4) ? '[SU] ' : '';
    if (!rp) {
      const stickman = new Stickman(skinDef);
      stickman.addTo(this.scene);
      const tag = labelSprite(`${rolePrefix}${st.nickname || '玩家'} · UID ${uid}`, { accent: uid === 0 ? '#fde047' : (skinDef.accent || '#48dbfb'), width: 2.65 });
      this.scene.add(tag);
      rp = {
        uid,
        nickname: st.nickname || `玩家${uid}`,
        su: Boolean(st.su || uid === 0 || uid === 3 || uid === 4),
        skinId: skinDef.id,
        _tagSkin: skinDef.id,
        labelY: skinDef.labelY || 2.35,
        stickman,
        tag,
        bubble: null,
        bubbleT: 0,
        x: Number(st.x) || 0,
        y: Number(st.y) || 0,
        z: Number(st.z) || 8,
        tx: Number(st.x) || 0,
        ty: Number(st.y) || 0,
        tz: Number(st.z) || 8,
        yaw: Number(st.yaw) || 0,
        tyaw: Number(st.yaw) || 0,
        vx: Number(st.vx) || 0,
        vy: Number(st.vy) || 0,
        vz: Number(st.vz) || 0,
        speed: Number(st.speed) || 0,
        grounded: st.grounded !== false,
        swimming: Boolean(st.swimming),
        area: st.area || 'world',
        zone: st.zone || '中央广场',
        atkT: 0,
        velVec: new THREE.Vector3(),
      };
      this.remotePlayers.set(uid, rp);
    } else {
      if (skinDef.id !== rp.skinId) {
        rp.stickman.removeFrom(this.scene);
        rp.stickman = new Stickman(skinDef);
        rp.stickman.addTo(this.scene);
        rp.skinId = skinDef.id;
        rp.labelY = skinDef.labelY || 2.35;
      }
      if ((st.nickname && st.nickname !== rp.nickname) || skinDef.id !== rp._tagSkin) {
        rp.nickname = st.nickname || rp.nickname;
        rp._tagSkin = skinDef.id;
        this.scene.remove(rp.tag);
        rp.tag.material.map?.dispose();
        rp.tag.material.dispose();
        rp.tag = labelSprite(`${rolePrefix}${rp.nickname} · UID ${uid}`, { accent: uid === 0 ? '#fde047' : (skinDef.accent || '#48dbfb'), width: 2.65 });
        this.scene.add(rp.tag);
      }
      const prevArea = rp.area;
      if (st.area !== undefined) rp.area = st.area;
      if (st.zone !== undefined) rp.zone = st.zone;
      if (st.x !== undefined) {
        rp.tx = Number(st.x);
        rp.ty = Number(st.y) || 0;
        rp.tz = Number(st.z);
        // 切换房间或长距离传送时直接对齐，避免横穿地图插值
        if (prevArea !== rp.area || Math.hypot(rp.tx - rp.x, rp.tz - rp.z) > 16) {
          rp.x = rp.tx;
          rp.y = rp.ty;
          rp.z = rp.tz;
        }
      }
      if (st.yaw !== undefined) rp.tyaw = Number(st.yaw);
      if (st.vx !== undefined) rp.vx = Number(st.vx);
      if (st.vy !== undefined) rp.vy = Number(st.vy);
      if (st.vz !== undefined) rp.vz = Number(st.vz);
      if (st.speed !== undefined) rp.speed = Number(st.speed);
      if (st.grounded !== undefined) rp.grounded = Boolean(st.grounded);
      if (st.swimming !== undefined) rp.swimming = Boolean(st.swimming);
    }
  }

  triggerRemoteSkill(uid, skillId) {
    const rp = this.remotePlayers.get(Number(uid));
    if (!rp || rp.area !== this.area) return;
    const sk = skillId === 'quake' ? SKILLS.quake : SKILLS.slash;
    rp.atkT = 0.32;
    this.spawnSkillFx(sk, rp.x, rp.y, rp.z, rp.yaw);
  }

  teleportToPeer(peer) {
    if (!peer) return false;
    if (peer.area && peer.area !== 'world' && this.rooms[peer.area]) {
      this.enterRoom(peer.area);
      this.ui.banner(`已传送至 ${peer.nickname} 所在房间`);
      return true;
    }
    const p = this.player;
    this.area = 'world';
    this.swimming = false;
    p.x = clamp((Number(peer.x) || 0) + 1.1, -BOUND.x + 2, BOUND.x - 2);
    p.z = clamp((Number(peer.z) || 8) + 1.1, -BOUND.z + 2, BOUND.z - 2);
    p.y = Math.max(0, Number(peer.y) || 0);
    this.groundY = this.groundHeight();
    p.vx = 0;
    p.vz = 0;
    p.vy = 0;
    this.distTarget = 5.6;
    this.dist = 5.6;
    this.camDist = 5.6;
    this._insideShopName = null;
    this.camT.set(p.x, p.y + 1.25, p.z);
    this.ui.banner(`已传送到 ${peer.nickname} 身边`);
    return true;
  }

  updateRemotePlayers(dt) {
    for (const rp of this.remotePlayers.values()) {
      const visible = rp.area === this.area;
      rp.stickman.setVisible(visible);
      rp.tag.visible = visible;
      if (rp.bubble) {
        rp.bubbleT -= dt;
        if (rp.bubbleT <= 0) {
          this.scene.remove(rp.bubble);
          rp.bubble.material.map?.dispose();
          rp.bubble.material.dispose();
          rp.bubble = null;
        } else {
          rp.bubble.visible = visible;
        }
      }
      if (!visible) continue;

      // 速度外推 + 指数平滑插值，让 15Hz 同步在 60/120Hz 屏幕下丝滑无抖动
      rp.tx += rp.vx * dt * 0.45;
      rp.tz += rp.vz * dt * 0.45;
      rp.x = damp(rp.x, rp.tx, 14, dt);
      rp.y = damp(rp.y, rp.ty, 16, dt);
      rp.z = damp(rp.z, rp.tz, 14, dt);
      rp.yaw += wrapAngle(rp.tyaw - rp.yaw) * (1 - Math.exp(-14 * dt));

      rp.stickman.object.position.set(rp.x, rp.y, rp.z);
      rp.stickman.object.rotation.y = rp.yaw;
      const rpFloorY = rp.area === 'world' ? 0 : (this.rooms[rp.area]?.y ?? 0);
      rp.velVec.set(rp.vx, rp.vy, rp.vz);
      rp.stickman.update(dt, {
        speed: rp.swimming ? rp.speed * 0.6 : rp.speed,
        grounded: rp.swimming ? true : rp.grounded,
        velocity: rp.velVec,
        airHeight: rp.grounded ? 0 : Math.min(2.6, Math.max(0, rp.y - rpFloorY)),
        hideShadow: rp.swimming,
      });
      if (rp.atkT > 0) {
        rp.atkT = Math.max(0, rp.atkT - dt);
        rp.stickman.rig.shoulderR.rotation.set(-2.2, 0, -0.2);
        rp.stickman.rig.elbowR.rotation.set(-0.5, 0, 0);
      }
      rp.tag.position.set(rp.x, rp.y + rp.labelY, rp.z);
      if (rp.bubble) {
        rp.bubble.position.set(rp.x, rp.y + rp.labelY + 0.56, rp.z);
      }
    }
  }

  /* ================= 面积 / 移动 ================= */

  updateInsideShop(x, z) {
    // 若玩家已踏入店后的鸡鸭鹅封闭围栏（布帘在 x=-20.38 与 x=-28.86），优先判定为围栏内，避免被前店 0.45m 迟滞框拖住
    const pen = this.shopInteriors.find((s) => s.name === '鸡鸭鹅围栏');
    if (pen) {
      const pad = this._insideShopName === '鸡鸭鹅围栏' ? 0.16 : 0;
      if (x > pen.minX - pad && x < pen.maxX + pad && z > pen.minZ - pad && z < pen.maxZ + pad) {
        this._insideShopName = '鸡鸭鹅围栏';
        return pen;
      }
      if (this._insideShopName === '鸡鸭鹅围栏') this._insideShopName = null;
    }

    let inside = null;
    if (this._insideShopName) {
      const prev = this.shopInteriors.find((s) => s.name === this._insideShopName);
      // 0.45m 迟滞缓冲带：杜绝站在店门框/宠物店与大门框交界处时店内外状态逐帧来回跳变
      if (prev && x > prev.minX - 0.45 && x < prev.maxX + 0.45 && z > prev.minZ - 0.45 && z < prev.maxZ + 0.45) {
        inside = prev;
      }
    }
    if (!inside) {
      inside = this.shopInteriors.find((s) => x > s.minX && x < s.maxX && z > s.minZ && z < s.maxZ) || null;
    }
    this._insideShopName = inside ? inside.name : null;
    return inside;
  }

  zoneName() {
    if (this.area !== 'world') {
      if (this.area === 'study') return '码力王国自习室';
      const h = HOMES.find((h) => h.id === this.area);
      return h ? `${h.name}的家` : '家';
    }
    const { x, z } = this.player;
    const shop = this.updateInsideShop(x, z);
    if (shop) return shop.name === '鸡鸭鹅围栏' ? '鸡鸭鹅 · 后院围栏' : `${shop.name} · 店内`;
    if (z < -56 && Math.abs(x) < 32) return '湖畔';
    if (z < -16 && Math.abs(x) < 28) return '居民小区';
    if (z > 66 && Math.abs(x) < 16) return '试炼场';
    if (z > 12 && Math.abs(x) < 32) return z > 64 ? '废墟' : '步行街 · 人间';
    if (x < -20 && Math.abs(z) < 28) return '仙境';
    if (x > 20 && Math.abs(z) < 28) return '魔界 · CCF领地';
    return '中央广场';
  }

  inWater(x, z) {
    return z < -57.4 && Math.abs(x) < 26 && (x / 26) ** 2 + ((z + 70) / 13) ** 2 < 0.96;
  }

  collide(p) {
    if (this.area === 'world') {
      // 两轮松弛迭代 + 平滑圆盒最近点推出，彻底消除在门框与拱门柱夹角处来回瞬移闪动
      const firstBlockedStep = clamp(Math.floor((p.y + 0.5) / 0.3), 0, 12);
      for (let pass = 0; pass < 2; pass++) {
        for (const c of this.circles) {
          if (c.minY != null && p.y < c.minY) continue;
          if (p.y >= c.h) continue;
          const dx = p.x - c.x;
          const dz = p.z - c.z;
          const rr = c.r + (c.pad ?? 0.3);
          const d2 = dx * dx + dz * dz;
          if (d2 < rr * rr && d2 > 1e-8) {
            const d = Math.sqrt(d2);
            p.x = c.x + (dx / d) * rr;
            p.z = c.z + (dz / d) * rr;
          }
        }
        for (const b of this.benches) {
          const dx = p.x - b.x;
          const dz = p.z - b.z;
          const lp = { x: dx * b.cos - dz * b.sin, z: dx * b.sin + dz * b.cos };
          let moved = false;
          if (p.y < b.seatH - 0.18) {
            moved = pushOutBox(lp, -0.88, 0.88, -0.21, 0.21, 0.16) || moved;
          }
          const backCap = lp.z >= -0.22 ? ((p.jumpOriginY ?? 0) > 0.2 ? 0.82 : 1.15) : 0.72;
          if (p.y < backCap) {
            moved = pushOutBox(lp, -0.88, 0.88, -0.3, -0.2, 0.14) || moved;
          }
          if (moved) {
            p.x = b.x + lp.x * b.cos + lp.z * b.sin;
            p.z = b.z - lp.x * b.sin + lp.z * b.cos;
          }
        }
        for (const w of this.walls) {
          if (w.h != null && p.y >= w.h) continue;
          pushOutBox(p, w.minX, w.maxX, w.minZ, w.maxZ, w.pad ?? 0.36);
        }
        // 外挂楼梯侧壁实体阻挡：一楼只能从西侧第一级台阶拾级而上，不能从侧面穿进高台阶体块
        if (firstBlockedStep < 12) {
          pushOutBox(p, 14.4 + firstBlockedStep * 0.46, 19.92, 23.25, 24.45, 0.3);
        }
        // 二楼平台护栏防跌落碰撞（走下楼梯的开口 x: 18.88..19.92 保持畅通，跳起时可越过护栏）
        if (p.y >= 3.05 && p.y < 4.45) {
          pushOutBox(p, 20.73, 20.82, 22.0, 24.48, 0.22);
          pushOutBox(p, 19.93, 20.8, 24.42, 24.5, 0.22);
          pushOutBox(p, 16.5, 16.58, 22.0, 23.25, 0.22);
          pushOutBox(p, 16.52, 18.88, 23.19, 23.26, 0.2);
        }
      }
      // 步行街尽头中央开口通往试炼场，只挡试炼场后墙
      if (Math.abs(p.x) < 14 && p.z > 100) p.z = 100;
      if (this.swimming) {
        const ex = (p.x / 24) ** 2 + ((p.z + 70) / 12) ** 2;
        if (ex > 1) {
          const k = Math.sqrt(1 / ex);
          p.x *= k;
          p.z = (p.z + 70) * k - 70;
        }
      }
    } else {
      const room = this.rooms[this.area];
      if (room) {
        if (room.boxes) {
          for (let pass = 0; pass < 2; pass++) {
            for (const b of room.boxes) {
              if (p.y >= ROOM_Y + (b.blockH ?? 4.2)) continue;
              pushOutBox(p, b.minX, b.maxX, b.minZ, b.maxZ, b.pad ?? 0.32);
            }
          }
        }
        // 内壁在 ±5.8 / ±4.8，玩家钳在 ±5.05 / ±4.05，为墙角第三视角镜头留出充足安全余量
        p.x = clamp(p.x, room.x - 5.05, room.x + 5.05);
        p.z = clamp(p.z, room.z - 4.05, room.z + 4.05);
      }
    }
    p.x = clamp(p.x, -BOUND.x, BOUND.x);
    p.z = clamp(p.z, -BOUND.z, BOUND.z);
  }

  tryInteract() {
    const it = this.nearestInteractable();
    if (it) it.action();
  }

  nearestInteractable() {
    const p = this.player;
    let best = null;
    let bd = 1e9;
    for (const it of this.interactables) {
      if (it.area !== this.area) continue;
      const label = typeof it.label === 'function' ? it.label() : it.label;
      if (!label) continue;
      // 垂直高度差超过 1.35m 不允许跨楼层触发（防止在一楼平台底下跳起误触二楼自习室门）
      const dy = Math.abs((it.y ?? 0) - p.y);
      if (dy > 1.35) continue;
      const d = Math.hypot(it.x - p.x, it.z - p.z) + dy * 0.5;
      if (d < it.r && d < bd) {
        bd = d;
        best = it;
      }
    }
    // 仙境小动物捕捉
    if (this.area === 'world' && this.zone === '仙境') {
      for (const c of this.critters) {
        const d = Math.hypot(c.mesh.position.x - p.x, c.mesh.position.z - p.z);
        if (d < 1.6 && d < bd) {
          bd = d;
          best = {
            label: `捕捉 ${c.kind === 'melon' ? '瓜球' : '生蚝'}！`,
            action: () => this.catchCritter(c),
          };
        }
      }
    }
    return best;
  }

  catchCritter(c) {
    systems.addPet(c.kind, c.tier);
    systems.completeStoryStep('fairy_visit');
    this.onArchive?.('fairy_valley');
    const name = { melon: '瓜球', oyster: '生蚝' }[c.kind];
    this.ui.syncStats?.();
    this.ui.toast(`抓到了一只${name}！已放进生态管（持续产出冲榜 RP）`);
    this.scene.remove(c.mesh);
    this.critters.splice(this.critters.indexOf(c), 1);
    this.critterRespawn.push(this.time + 45 + Math.random() * 60);
  }

  startOyster() {
    if (!systems.spendRp(OYSTER_COST)) {
      this.ui.toast(`RP 不够，抓生蚝一场要 ${OYSTER_COST} RP`);
      return;
    }
    this.onArchive?.('oyster_hunter');
    this.ui.syncStats?.();
    this.oyster?.open(8);
  }

  enterRoom(id) {
    const room = this.rooms[id];
    if (!room) return;
    this.area = id;
    this.groundY = ROOM_Y;
    this._insideShopName = null;
    this.player.x = room.spawn.x;
    this.player.z = room.spawn.z;
    this.player.y = ROOM_Y;
    this.player.vx = 0;
    this.player.vz = 0;
    this.player.vy = 0;
    this.player.yaw = Math.PI;
    this.yaw = 0;
    this.pitch = 0.48;
    this.distTarget = 4.0;
    this.dist = 4.0;
    this.camDist = 4.0;
    this.camT.set(room.spawn.x, ROOM_Y + 1.25, room.spawn.z);
    this.zone = this.zoneName();
    this.ui.banner(this.zone);
    this.refreshTank(id);

    if (id === 'study') {
      systems.completeStoryStep('visit_study');
      this.onArchive?.('oj_study_room');
    } else {
      systems.completeStoryStep('home_visit');
      this.onArchive?.('estate_homes');
      const hr = this.clock.hour;
      if (hr >= 22 || hr < 4) {
        this.nightHomesVisited.add(id);
        if (this.nightHomesVisited.size >= 3) {
          systems.triggerShardEvent('night_visit_3_homes');
        }
      }
    }
    this.ui.syncStats?.();
  }

  exitRoom() {
    const prev = this.area;
    this.area = 'world';
    this.groundY = 0;
    this._insideShopName = null;
    this.distTarget = 5.6;
    this.dist = 5.6;
    this.camDist = 5.6;
    this.player.vx = 0;
    this.player.vz = 0;
    this.player.vy = 0;
    if (prev === 'study') {
      this.player.x = 19.6;
      this.player.y = 3.6;
      this.player.z = 22.68;
      this.groundY = 3.6;
      this.camT.set(19.6, 3.6 + 1.25, 22.68);
      this.yaw = Math.PI / 2;
      this.player.yaw = -Math.PI / 2;
    } else {
      const h = HOMES.find((h) => h.id === prev);
      if (h) {
        this.player.x = h.doorX + h.side * 1.4;
        this.player.z = h.doorZ;
      }
      this.player.y = 0;
      this.camT.set(this.player.x, 1.25, this.player.z);
    }
    this.zone = this.zoneName();
    this.ui.banner(this.zone);
  }

  refreshTank(id) {
    const room = this.rooms[id];
    if (!room || !room.tankGroup) return;
    room.tankGroup.clear();
    room.tankPets = [];
    if (id === 'study' || id !== this.equippedId) return;
    const list = systems.pets.slice(0, 12);
    list.forEach((pet, i) => {
      const t = PET_INFO[pet.kind].tiers[pet.tier];
      const m = pet.kind === 'melon' ? melonMesh({ color: t.color, size: 0.3 }) : oysterMesh({ color: t.color, size: 0.3 });
      const col = i % 6;
      const row = (i / 6) | 0;
      const y = 0.08 + ((i * 7) % 5) * 0.07 + row * 0.05;
      m.position.set(-0.85 + col * 0.34, y, row ? 0.14 : -0.12);
      room.tankGroup.add(m);
      room.tankPets.push({ m, y, p: i * 1.3 });
    });
  }

  /** 脚下高度：含二楼高度门控、喷泉逐级连跳台与湖面栈桥/浮筒踏点 */
  groundHeight() {
    const p = this.player;
    const { x, z, y } = p;
    const yTol = p.vy > 0.25 ? 0.04 : 0.24;
    if (this.area !== 'world') {
      const room = this.rooms[this.area];
      let best = ROOM_Y;
      if (room?.boxes) {
        for (const b of room.boxes) {
          if (b.standH == null) continue;
          if (p.catchingChair && b !== p.catchingChair && b.standH > p.catchingChair.standH) continue;
          const topY = ROOM_Y + b.standH;
          const margin = b.chair ? 0.2 : b.standH >= 0.7 ? 0.14 : 0.2;
          if (
            x >= b.minX - margin &&
            x <= b.maxX + margin &&
            z >= b.minZ - margin &&
            z <= b.maxZ + margin &&
            y >= topY - yTol
          ) {
            if (topY > best) best = topY;
          }
        }
      }
      return best;
    }
    let best = 0;
    if (
      ((x > 16.45 && x < 20.85 && z > 21.95 && z <= 23.28) ||
        (x >= 19.92 && x < 20.85 && z > 23.25 && z < 24.48)) &&
      y >= 3.05
    ) {
      best = Math.max(best, 3.6);
    }
    if (z > 23.25 && z < 24.45 && x > 14.4 && x < 19.92) {
      const stepH = clamp(Math.floor((x - 14.4) / 0.46) + 1, 1, 12) * 0.3;
      if (y + 0.52 >= stepH) best = Math.max(best, stepH);
    }
    if ((Math.abs(x) < 0.95 && z <= -57.45 && z >= -64.0) || (Math.abs(x) < 1.8 && z < -63.7 && z >= -65.5)) {
      if (y >= 0.15) best = Math.max(best, 0.56);
    }
    for (const c of this.circles) {
      if (c.standH == null) continue;
      const sr = c.standR ?? c.r + (c.pad ?? 0.3) + 0.08;
      if (Math.hypot(x - c.x, z - c.z) <= sr && y >= c.standH - yTol) {
        if (c.standH > best) best = c.standH;
      }
    }
    for (const w of this.walls) {
      if (w.standH == null) continue;
      const m = (w.pad ?? 0.28) + 0.06;
      if (x >= w.minX - m && x <= w.maxX + m && z >= w.minZ - m && z <= w.maxZ + m && y >= w.standH - yTol) {
        if (w.standH > best) best = w.standH;
      }
    }
    for (const b of this.benches) {
      const dx = x - b.x;
      const dz = z - b.z;
      const lx = dx * b.cos - dz * b.sin;
      const lz = dx * b.sin + dz * b.cos;
      if (Math.abs(lx) <= b.halfW + 0.18 && Math.abs(lz) <= b.halfD + 0.2 && y >= b.seatH - yTol) {
        if (b.seatH > best) best = b.seatH;
      }
    }
    for (const b of this.lakeBuoys) {
      if (Math.hypot(x - b.x, z - b.z) < 0.65 && y >= 0.12) {
        if (0.46 > best) best = 0.46;
      }
    }
    return best;
  }

  /* ================= 主循环 ================= */

  setBaseFov(deg) {
    const f = clamp(Number(deg) || 55, 40, 110);
    this.baseFov = f;
    this.camera.fov = f;
    this.camera.updateProjectionMatrix();
  }

  resize(w, h) {
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  followSun(x, z) {
    const texel = 40 / this.shadowSize;
    const snap = (v) => Math.round(v / texel) * texel;
    _t.set(snap(x), 0, snap(z));
    this.sun.target.position.set(_t.x, this.groundY, _t.z);
    this.sun.position.set(_t.x + this.sunOffset.x, this.groundY + this.sunOffset.y, _t.z + this.sunOffset.z);
  }

  update(dt, input, { active = true } = {}) {
    this.time += dt;
    this.crystalCd = Math.max(0, this.crystalCd - dt);
    this.wireTripCd = Math.max(0, this.wireTripCd - dt);
    const p = this.player;

    const z2 = this.zoneName();
    if (z2 !== this.zone) {
      const prevZone = this.zone;
      this.zone = z2;
      this.ui.banner(z2);
      if (z2 === '中央广场') this.onArchive?.('plaza_fountain');
      else if (z2.startsWith('步行街') || z2.includes('店内')) {
        this.onArchive?.('human_street');
        if (z2.includes('· 店内')) {
          this.shopVisitTimes.set(z2, this.time);
          for (const [k, ts] of this.shopVisitTimes) {
            if (this.time - ts > 18) this.shopVisitTimes.delete(k);
          }
          if (this.shopVisitTimes.size >= 4) {
            systems.triggerShardEvent('street_sprint_4');
          }
        }
      } else if (z2 === '鸡鸭鹅 · 后院围栏') {
        systems.completeStoryStep('poultry_peek');
        this.onArchive?.('poultry_ambush');
        if (p.x > -22.6) {
          this.poultryEnterAt = this.time;
          this.poultryEnterSide = 'east';
        } else if (p.x < -26.8) {
          this.poultryEnterAt = this.time;
          this.poultryEnterSide = 'west';
        }
      } else if (z2 === '湖畔') {
        systems.completeStoryStep('lake_visit');
        this.onArchive?.('lakeside_pier');
      } else if (z2 === '仙境') {
        systems.completeStoryStep('fairy_visit');
        this.onArchive?.('fairy_valley');
      } else if (z2 === '魔界 · CCF领地') {
        systems.completeStoryStep('magic_scout');
        this.onArchive?.('ccf_tax');
      } else if (z2 === '居民小区') {
        this.onArchive?.('estate_homes');
      }
      if (prevZone === '鸡鸭鹅 · 后院围栏' && z2 !== '鸡鸭鹅 · 后院围栏') {
        const crossed =
          (this.poultryEnterSide === 'east' && p.x < -28.2) ||
          (this.poultryEnterSide === 'west' && p.x > -21.0);
        if (crossed && this.poultryEnterAt > 0 && this.time - this.poultryEnterAt <= 3.8) {
          systems.triggerShardEvent('poultry_dash_through');
        }
        this.poultryEnterAt = 0;
        this.poultryEnterSide = null;
      }
      this.ui.syncStats?.();
    }

    this.clock.update(dt, active);
    const inMagic = this.area === 'world' && this.zone === '魔界 · CCF领地';
    this.magicMix = damp(this.magicMix, inMagic ? 1 : 0, 2.2, dt);
    this.applyDayNight();

    // 视角：蛋仔派对式——PC 按住鼠标拖 canvas 转 yaw/pitch，触屏右半屏拖动。
    // 不锁定指针，松开即停。
    const look = input.consumeLook();
    if (active) {
      this.yaw -= look.x * SENS;
      this.pitch = clamp(this.pitch + look.y * SENS, this.area === 'world' ? 0.15 : 0.2, this.area === 'world' ? 1.0 : 1.05);
    }

    // 移动
    const wasSwim = this.swimming;
    this.swimming = this.area === 'world' && this.inWater(p.x, p.z) && p.y <= 0.05;
    if (this.swimming && !wasSwim) this.ui.banner('游泳中 · 别游太远');
    let mx = active ? input.moveX : 0;
    let my = active ? input.moveY : 0;
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    let top = input.running && !this.swimming ? RUN : WALK;
    if (this.swimming) top = 2.2;
    if (this.speedBuff > 0) {
      top *= 1.25;
      this.speedBuff -= dt;
    }
    if (this.slowBuff > 0) {
      top *= 0.7;
      this.slowBuff -= dt;
    }
    if (p.chairSettleT > 0) {
      p.chairSettleT = Math.max(0, p.chairSettleT - dt);
      if (p.grounded) top *= 0.22;
    }
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    const accel = this.swimming ? 4 : p.grounded ? 11 : len < 0.08 ? 16 : 8.5;
    p.vx = damp(p.vx, (fx * my + rx * mx) * top, accel, dt);
    p.vz = damp(p.vz, (fz * my + rz * mx) * top, accel, dt);

    // 跳跃 / 游泳（落水后游到栈桥边缘按空格可直接爬梯翻身上栈桥）
    const wasGrounded = p.grounded;
    const preVy = p.vy;
    const jumped = input.consumeJump();
    if (active && jumped && this.swimming && Math.abs(p.x) < 2.25 && p.z >= -65.85 && p.z <= -57.2) {
      this.swimming = false;
      p.x = clamp(p.x, -1.55, 1.55);
      p.y = 0.58;
      p.vy = 2.8;
      p.grounded = false;
      this.groundY = 0.56;
      sfx.jump();
    }
    p.buffer = active && jumped && !this.swimming ? 0.12 : p.buffer - dt;
    p.coyote = p.grounded ? 0.1 : p.coyote - dt;
    if (p.buffer > 0 && p.coyote > 0 && !this.swimming) {
      p.jumpOriginY = this.groundY;
      p.catchingChair = null;
      p.catchingBench = null;
      p.chairSettleT = 0;
      p.vy = JUMP_V;
      p.grounded = false;
      p.buffer = 0;
      p.coyote = 0;
      sfx.jump();
      this.spawnRingPulse(p.x, this.groundY + 0.04, p.z, { color: 0xf8fafc, range: 0.72, dur: 0.24, opacity: 0.42 });
    }
    // 地面起跳吸附上椅：在水平积分前平滑收敛速度到座面中央，随后先执行水平移动与碰撞、再执行竖直落体承接（杜绝落地帧因 y 先跌破顶面而被侧面碰撞弹出）
    if (!this.swimming && !p.grounded) {
      if (this.area === 'world' && (p.jumpOriginY ?? 0) <= 0.12 && p.y >= 0.16) {
        if (!p.catchingBench) {
          for (const b of this.benches) {
            const dx = p.x - b.x;
            const dz = p.z - b.z;
            const lx = dx * b.cos - dz * b.sin;
            const lz = dx * b.sin + dz * b.cos;
            if (Math.abs(lx) <= b.halfW + 0.16 && Math.abs(lz) <= b.halfD + 0.2) {
              p.catchingBench = b;
              break;
            }
          }
        }
        const cb = p.catchingBench;
        if (cb) {
          const dx = p.x - cb.x;
          const dz = p.z - cb.z;
          const lx = clamp(dx * cb.cos - dz * cb.sin, -cb.halfW + 0.06, cb.halfW - 0.06);
          const targetLz = clamp(dx * cb.sin + dz * cb.cos, -0.08, 0.08);
          const tx = cb.x + lx * cb.cos + targetLz * cb.sin;
          const tz = cb.z - lx * cb.sin + targetLz * cb.cos;
          p.vx = damp(p.vx, (tx - p.x) * 8.5, 18, dt);
          p.vz = damp(p.vz, (tz - p.z) * 8.5, 18, dt);
        }
      } else if (this.area !== 'world' && (p.jumpOriginY ?? ROOM_Y) <= ROOM_Y + 0.12 && p.y >= ROOM_Y + 0.16) {
        const room = this.rooms[this.area];
        if (!p.catchingChair && room?.boxes) {
          for (const b of room.boxes) {
            if (!b.chair) continue;
            if (Math.abs(p.x - b.cx) <= 0.46 && Math.abs(p.z - b.cz) <= 0.46) {
              p.catchingChair = b;
              break;
            }
          }
        }
        const cc = p.catchingChair;
        if (cc) {
          p.vx = damp(p.vx, (cc.cx - p.x) * 9, 18, dt);
          p.vz = damp(p.vz, (cc.cz - p.z) * 9, 18, dt);
        }
      }
    }
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    this.collide(p);

    if (!this.swimming) {
      p.vy = Math.max(-22, p.vy - GRAVITY * dt);
      p.y += p.vy * dt;
      if (this.area !== 'world' && p.y > ROOM_Y + 2.35) {
        p.y = ROOM_Y + 2.35;
        if (p.vy > 0) p.vy = 0;
      }
    }

    // 地面高度按移动后的位置算（喷泉三级平台、草丛花坛、展台、礁石、木桩、楼梯与室内外全家具实时稳稳承接）
    const gh = this.groundHeight();
    this.groundY = gh;
    if (this.swimming) {
      p.vy = 0;
      p.y = -0.3;
      p.grounded = true;
      p.catchingChair = null;
      p.catchingBench = null;
    } else if (p.y <= gh) {
      if (p.vy > 0) {
        p.y = gh;
        p.grounded = false;
      } else {
        if (!wasGrounded && preVy < -2.2 && active) {
          const hard = preVy < -5.8;
          sfx.land(hard);
          this.spawnRingPulse(p.x, gh + 0.04, p.z, {
            color: hard ? 0xfde68a : 0xe2e8f0,
            range: hard ? 1.15 : 0.78,
            dur: hard ? 0.34 : 0.25,
            opacity: hard ? 0.55 : 0.36,
          });
        }
        if (p.catchingChair || p.catchingBench) {
          p.chairSettleT = 0.16;
          p.vx *= 0.2;
          p.vz *= 0.2;
        }
        p.y = gh;
        p.vy = 0;
        p.grounded = true;
        p.catchingChair = null;
        p.catchingBench = null;
      }
    } else if (p.grounded && p.y - gh < 0.45) {
      p.y = gh;
      p.vy = 0;
    } else {
      p.grounded = false;
    }

    // 面向
    const speed = Math.hypot(p.vx, p.vz);
    if (speed > 0.35) {
      const want = Math.atan2(p.vx, p.vz);
      p.yaw += wrapAngle(want - p.yaw) * (1 - Math.exp(-14 * dt));
    }

    // 脚步/游水涟漪细节与轻音效反馈
    this.dustCd = Math.max(0, this.dustCd - dt);
    if (active && speed > 1.25 && (p.grounded || this.swimming)) {
      sfx.step(this.swimming, speed > 4.6);
      if (this.swimming && this.dustCd <= 0) {
        this.dustCd = 0.28;
        this.spawnRingPulse(p.x, 0.04, p.z, { color: 0xbae6fd, range: 0.92, dur: 0.48, opacity: 0.45 });
      } else if (!this.swimming && speed > 4.7 && this.dustCd <= 0) {
        this.dustCd = 0.22;
        this.spawnRingPulse(p.x, gh + 0.035, p.z, { color: 0xe2e8f0, r0: 0.08, r1: 0.18, range: 0.52, dur: 0.26, opacity: 0.32 });
      }
    }

    // 老滚木彩蛋：码力王国自习室地板电线绊倒判定（第一次被绊倒必得「雷电法王·碎片①」）
    if (this.area === 'study' && active && this.wireTripCd <= 0 && speed > 0.75) {
      const sr = this.rooms.study;
      if (sr && Math.abs(p.x - sr.x) < 1.95 && Math.abs(p.z - (sr.z + 1.56)) < 0.36) {
        this.wireTripT = 0.68;
        this.wireTripCd = 4.5;
        p.vx *= 0.25;
        p.vz *= 0.25;
        sfx.zap();
        this.spawnSkillFx({ aoe: true, range: 2.2 }, p.x, p.y, p.z, p.yaw);
        this.floatText('⚡ 啪滋！被电线绊倒！', p.x, p.y + 1.9, p.z, '#67e8f9');
        const got = systems.triggerShardEvent('study_wire_trip');
        if (!got) this.ui.toast('⚡ 哎哟！又被自习室地板上的老滚木插线板绊了一下');
      }
    }
    if (active && p.grounded) {
      const onOutdoorBench = this.area === 'world' && Math.abs(gh - 0.48) < 0.03;
      const onIndoorChair = this.area !== 'world' && gh >= ROOM_Y + 0.44 && gh <= ROOM_Y + 0.56;
      if (onOutdoorBench || onIndoorChair) {
        systems.triggerShardEvent('sit_on_chair');
      }
    }
    if (this.area === 'world' && active) {
      if (Math.hypot(p.x, p.z) < 0.7 && p.y >= 2.42 && p.grounded) {
        systems.triggerShardEvent('fountain_peak');
      }
      if (Math.hypot(p.x + 52, p.z) < 5.8) {
        systems.triggerShardEvent('fairy_visit_tree');
      }
      for (const b of this.lakeBuoys) {
        if (Math.hypot(p.x - b.x, p.z - b.z) < 0.62 && p.y >= 0.42 && p.grounded) {
          systems.triggerShardEvent('lake_buoy_hop');
        }
      }
      if (this.backroomsLamp) {
        const flick = Math.sin(this.time * 19.3) * Math.sin(this.time * 7.1) > -0.45;
        this.backroomsLamp.visible = flick;
      }
      if (p.x < -78.5 && p.z < -78.5) {
        if (systems.triggerShardEvent('world_sw_corner')) {
          this.floatText('👁️ 夹层深处传来 67 层电流嗡鸣…', p.x, p.y + 2.0, p.z, '#fde047');
        }
      }
    } else if (this.area === 'study' && this.clock.hour >= 0 && this.clock.hour < 1) {
      systems.triggerShardEvent('midnight_study');
    }

    // 玩家模型（传入离地高度驱动柔和接触阴影动态缩放）
    const me = this.actors.get(this.equippedId);
    me.object.position.set(p.x, p.y, p.z);
    me.object.rotation.y = p.yaw;
    _v.set(p.vx, p.vy, p.vz);
    me.update(dt, {
      speed: this.swimming ? speed * 0.6 : speed,
      grounded: this.swimming ? true : p.grounded,
      velocity: _v,
      airHeight: Math.max(0, p.y - gh),
      hideShadow: this.swimming,
    });
    if (this.wireTripT > 0) {
      this.wireTripT = Math.max(0, this.wireTripT - dt);
      const k = Math.sin((this.wireTripT / 0.68) * Math.PI);
      me.rig.spine.rotation.x += 0.95 * k;
      me.rig.hips.position.y -= 0.24 * k;
      me.rig.shoulderL.rotation.set(-1.5 * k, 0, 0.9 * k);
      me.rig.shoulderR.rotation.set(-1.5 * k, 0, -0.9 * k);
    } else if (this.atkT > 0) {
      const r = me.rig;
      r.shoulderR.rotation.set(-2.2, 0, -0.2);
      r.elbowR.rotation.set(-0.5, 0, 0);
    }
    if (this.selfBubble) {
      this.selfBubbleT -= dt;
      if (this.selfBubbleT <= 0) {
        this.scene.remove(this.selfBubble);
        this.selfBubble.material.map?.dispose();
        this.selfBubble.material.dispose();
        this.selfBubble = null;
      } else {
        const def = SKINS.find((s) => s.id === this.equippedId) || SKINS[0];
        this.selfBubble.position.set(p.x, p.y + (def.labelY || 2.35) + 0.35, p.z);
      }
    }
    this.updateRemotePlayers(dt);

    // 小怪 / 小动物 / 鸟
    this.updateMobs(dt, active);
    for (const c of this.critters) c.update(dt, this.fairyBounds);
    // 门帘物理摆动：玩家穿过鸡鸭鹅店门帘时把对应布条顶开，离开后自然垂落闭合
    for (const c of this.poultryCurtains) {
      const dx = p.x - c.x;
      const dz = Math.abs(p.z - c.z);
      let targetAng = 0;
      if (this.area === 'world' && Math.abs(dx) < 0.88 && dz < 0.46 && p.y < 2.6) {
        const push = (1 - Math.abs(dx) / 0.88) * (1 - dz / 0.46);
        const dir = Math.abs(p.vx) > 0.15 ? Math.sign(p.vx) : dx >= 0 ? -1 : 1;
        targetAng = clamp(-dir * push * 1.18, -1.2, 1.2);
      }
      c.angle = damp(c.angle, targetAng, 14, dt);
      c.pivot.rotation.z = c.angle;
    }
    // 生态管里的宠物慢慢漂
    const roomNow = this.rooms[this.area];
    if (roomNow && roomNow.tankPets) {
      for (const tp of roomNow.tankPets) {
        tp.m.position.y = tp.y + Math.sin(this.time * 2 + tp.p) * 0.03;
        tp.m.rotation.y += dt * 0.7;
      }
    }
    // 仙境刷新
    while (this.critterRespawn.length && this.critterRespawn[0] < this.time) {
      this.critterRespawn.shift();
      this.spawnCritter();
    }
    // 货架商品：平时轻轻转，购买后弹一下作为实体反馈
    for (const d of this.shopDisplays) {
      d.product.rotation.y += dt * 0.55;
      d.pulse = Math.max(0, d.pulse - dt * 1.7);
      d.product.position.y = d.baseY + Math.sin(this.time * 2.2 + d.baseY * 8) * 0.045 + d.pulse * 0.16;
      d.product.scale.setScalar(1 + d.pulse * 0.18);
      d.ring.material.opacity = 0.28 + d.pulse * 0.5 + this.nightFactor * 0.14;
    }
    // 仙境动态：树冠呼吸、灵灯摇摆、浮岛漂移、浅水涟漪和流动瀑布。
    if (this.acaiBlobs) {
      for (const blob of this.acaiBlobs) {
        blob.position.y = blob.userData.baseY + Math.sin(this.time * 1.1 + blob.userData.phase) * 0.075;
        blob.rotation.y += dt * 0.025;
      }
    }
    for (const l of this.fairyLanterns) {
      l.g.rotation.z = Math.sin(this.time * 0.85 + l.phase) * 0.055;
      l.g.rotation.x = Math.cos(this.time * 0.67 + l.phase) * 0.035;
    }
    for (const f of this.fairyFloaters) {
      f.g.position.y = f.baseY + Math.sin(this.time * 0.55 + f.phase) * 0.32;
      f.g.rotation.y = Math.sin(this.time * 0.18 + f.phase) * 0.08;
    }
    for (const c of this.clouds) {
      c.position.x = c.userData.baseX + Math.sin(this.time * 0.08 + c.userData.phase) * 2.2;
      c.position.y = c.userData.baseY + Math.sin(this.time * 0.23 + c.userData.phase) * 0.12;
    }
    if (this.fairyCrystals) {
      for (const c of this.fairyCrystals) {
        c.rotation.y += dt * 0.35;
        c.position.y = c.userData.baseY + Math.sin(this.time * 1.25 + c.userData.phase) * 0.055;
      }
    }
    if (this.fairyPts) {
      const arr = this.fairyPts.geometry.attributes.position.array;
      const base = this.fairyPtBase;
      for (let i = 0; i < arr.length; i += 3) {
        const n = i / 3;
        arr[i] = base[i] + Math.sin(this.time * 0.45 + n * 1.71) * 0.28;
        arr[i + 1] = base[i + 1] + Math.sin(this.time * 0.7 + n * 0.83) * 0.32;
        arr[i + 2] = base[i + 2] + Math.cos(this.time * 0.38 + n * 1.13) * 0.24;
      }
      this.fairyPts.geometry.attributes.position.needsUpdate = true;
      this.fairyPts.material.opacity = 0.5 + this.nightFactor * 0.4;
    }
    if (this.waterfall) {
      this.waterfall.material.map.offset.y = -this.time * 0.72;
      this.waterfall.material.opacity = 0.78 + Math.sin(this.time * 5) * 0.05;
      this.waterfallLayers[1].material.opacity = 0.3 + Math.sin(this.time * 3.7) * 0.05;
    }
    if (this.fairyPond) {
      this.fairyPond.material.map.offset.x = this.time * 0.018;
      this.fairyPond.material.map.offset.y = Math.sin(this.time * 0.2) * 0.08;
    }
    if (this.fairyRipples) {
      for (const r of this.fairyRipples) {
        const u = (this.time * 0.24 + r.userData.phase) % 1;
        r.scale.setScalar(0.65 + u * 3.0);
        r.material.opacity = (1 - u) * 0.42;
      }
    }
    // 动态水面波纹、喷泉水珠、纪事碑悬浮书卷、芦苇、航标浮筒与魔界雷达/法环
    if (M.water.map) {
      M.water.map.offset.x = (this.time * 0.035) % 1;
      M.water.map.offset.y = (Math.sin(this.time * 0.4) * 0.04) % 1;
    }
    if (this.fountainTop) {
      this.fountainTop.position.y = 2.74 + Math.sin(this.time * 6.5) * 0.06;
      this.fountainTop.scale.set(0.82 + Math.sin(this.time * 8) * 0.05, 1.25, 0.82 + Math.cos(this.time * 8) * 0.05);
    }
    for (const j of this.fountainJets) {
      const u = (this.time * 1.15 + j.phase) % 1;
      const rad = 0.16 + u * 2.1;
      const hy = 2.52 + u * 0.65 - u * u * 2.65;
      j.mesh.position.set(Math.cos(j.a) * rad, hy, Math.sin(j.a) * rad);
    }
    if (this.chronicleBook) {
      const allDone = systems.isStoryComplete();
      this.chronicleBook.position.y = 1.8 + Math.sin(this.time * (allDone ? 3.2 : 2.1)) * (allDone ? 0.1 : 0.07);
      this.chronicleBook.rotation.y += dt * (allDone ? 1.15 : 0.6);
      if (this.chronicleRing) {
        this.chronicleRing.material.color.setHex(allDone ? 0x34d399 : 0xfbbf24);
        this.chronicleRing.material.opacity = allDone ? 0.55 + Math.sin(this.time * 4.2) * 0.22 : 0.52;
      }
    }
    if (this.discussRing) {
      this.discussRing.material.opacity = 0.46 + Math.sin(this.time * 3.1) * 0.18;
    }
    for (const r of this.lakeReeds) {
      r.g.rotation.z = Math.sin(this.time * 1.6 + r.phase) * 0.09;
    }
    for (const b of this.lakeBuoys) {
      b.g.position.y = 0.14 + Math.sin(this.time * 1.9 + b.phase) * 0.05;
      b.g.rotation.z = Math.sin(this.time * 1.4 + b.phase) * 0.08;
    }
    if (this.crystal) {
      this.crystal.rotation.y += dt * 0.65;
      this.crystal.position.y = 3.55 + Math.sin(this.time * 1.35) * 0.16;
    }
    for (const cr of this.crystalRings) {
      cr.mesh.rotation.z += dt * cr.spd;
    }
    if (this.ccfRadar) {
      this.ccfRadar.rotation.y += dt * 0.9;
    }

    this.updateTrial(dt);
    if (input.consumePress('KeyF')) { if (active) this.trySkill(SKILLS.slash); }
    if (input.consumePress('KeyQ')) { if (active) this.trySkill(SKILLS.quake); }

    if (this.area === 'study' && active) {
      this.studyT += dt;
      if (this.studyT >= 10) {
        this.studyT -= 10;
        if (!systems.isInfinite) systems.rp += 1;
        systems.addBenqi(5);
        systems.save();
        this.onArchive?.('ac_legend');
        this.ui.toast('自习 +1 RP · +5 犇气（码力王国鼓励你好好刷题）');
      }
    } else {
      this.studyT = 0;
    }

    const inMagicNow = this.zone === '魔界 · CCF领地';
    systems.update(dt, { inMagic: inMagicNow });
    const magicSprintLeft =
      inMagicNow && !systems.magicTaxedThisVisit && !systems.getSkinShards('hyz')[0]
        ? Math.max(0, 5.6 - systems.magicT)
        : 0;
    this.ui.updateBuffs?.({
      speedBuff: this.speedBuff,
      slowBuff: this.slowBuff,
      slashCd: this.skillCd.slash || 0,
      quakeCd: this.skillCd.quake || 0,
      magicSprintLeft,
    });

    const it = this.nearestInteractable();
    this.ui.setPrompt(it ? (typeof it.label === 'function' ? it.label() : it.label) : null, it?.sub || '');
    if (active && input.consumePress('KeyE')) this.tryInteract();

    this.dist = damp(this.dist, this.distTarget, 8, dt);
    _t.set(p.x, p.y + 1.25, p.z);
    this.camT.x = damp(this.camT.x, _t.x, 16, dt);
    this.camT.y = damp(this.camT.y, _t.y, 16, dt);
    this.camT.z = damp(this.camT.z, _t.z, 16, dt);
    const cp = Math.cos(this.pitch);
    _v.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    const cam = this.camera;

    let inPoultry = false;
    if (this.area === 'world') {
      const inside = this.updateInsideShop(p.x, p.z);
      inPoultry = Boolean(inside && inside.name === '鸡鸭鹅围栏');
      let targetD = inPoultry ? Math.min(this.dist, 3.6) : this.dist;
      for (const b of this.viewBoxes) {
        if (inside && b.shopId === inside.name) continue;
        const hit = rayBox(
          this.camT,
          _v,
          {
            minX: b.minX - CAM_PAD,
            maxX: b.maxX + CAM_PAD,
            minZ: b.minZ - CAM_PAD,
            maxZ: b.maxZ + CAM_PAD,
            minY: b.minY ?? 0,
            h: b.h,
          },
          b,
        );
        if (hit !== null && hit < targetD) targetD = Math.max(0.9, hit - 0.3);
      }
      this.camDist = damp(this.camDist, targetD, targetD < this.camDist ? 14 : 9, dt);
      const d = this.camDist;
      cam.position.set(this.camT.x + _v.x * d, Math.max(this.groundY + 0.45, this.camT.y + _v.y * d), this.camT.z + _v.z * d);
    } else {
      const room = this.rooms[this.area];
      let d = this.dist;
      if (room) {
        this.camT.x = clamp(this.camT.x, room.x - 5.08, room.x + 5.08);
        this.camT.z = clamp(this.camT.z, room.z - 4.08, room.z + 4.08);
        this.camT.y = clamp(this.camT.y, ROOM_Y + 0.9, ROOM_Y + 2.95);
        const minX = room.x - 5.38;
        const maxX = room.x + 5.38;
        const minZ = room.z - 4.38;
        const maxZ = room.z + 4.38;
        const minY = ROOM_Y + 0.48;
        const maxY = ROOM_Y + 3.76;
        if (_v.x > 1e-5) d = Math.min(d, (maxX - this.camT.x) / _v.x);
        else if (_v.x < -1e-5) d = Math.min(d, (minX - this.camT.x) / _v.x);
        if (_v.z > 1e-5) d = Math.min(d, (maxZ - this.camT.z) / _v.z);
        else if (_v.z < -1e-5) d = Math.min(d, (minZ - this.camT.z) / _v.z);
        if (_v.y > 1e-5) d = Math.min(d, (maxY - this.camT.y) / _v.y);
        else if (_v.y < -1e-5) d = Math.min(d, (minY - this.camT.y) / _v.y);
        d = Math.max(0.32, d);
      }
      this.camDist = d;
      cam.position.set(this.camT.x + _v.x * d, this.camT.y + _v.y * d, this.camT.z + _v.z * d);
    }

    this.updatePoultryChaos(dt, inPoultry);
    let shakeY = 0;
    if (this.skillShakeT > 0) {
      this.skillShakeT = Math.max(0, this.skillShakeT - dt);
      shakeY = Math.sin(this.time * 58) * (this.skillShakeT / 0.18) * 0.09;
    }
    cam.lookAt(this.camT.x, this.camT.y + 0.05 + shakeY, this.camT.z);
    this.sky.position.set(cam.position.x, 0, cam.position.z);
    this.followSun(p.x, p.z);

    this.ui.syncStats?.();
  }

  /** 鸡鸭鹅店“外面岁月静好、进门雷霆糊脸”核心演出：42 只飞禽扑脸冲刺 + 羽毛风暴 + 震屏尖叫 */ 
  updatePoultryChaos(dt, inPoultry) {
    const cam = this.camera;
    if (!this.poultryGroup) return;
    const t = this.time;

    if (!inPoultry) {
      if (this._wasInPoultry) {
        this._wasInPoultry = false;
        this.poultryShockT = 0;
        this.poultryFrenzyT = 0;
      }
      if (this.poultryFeatherGroup) this.poultryFeatherGroup.visible = false;
      // 玩家在围栏外隔着透明玻璃墙与透明门帘观看时：全体鸡鸭鹅收拢翅膀、乖巧在地面慢悠悠散步啄米，伪装得毫无破绽！
      for (let i = 0; i < this.birds.length; i++) {
        const b = this.birds[i];
        const m = b.mesh;
        const a = t * b.wanderSpd + b.phase;
        const gx = clamp(b.homeX + Math.cos(a) * b.wanderR, -28.3, -20.95);
        const gz = clamp(b.homeZ + Math.sin(a * 0.85 + b.phase2) * b.wanderR, 38.25, 45.75);
        const gy = 0.06 + Math.abs(Math.sin(t * 2.6 + b.phase)) * 0.045;
        const dx = gx - m.position.x;
        const dz = gz - m.position.z;
        m.position.x = damp(m.position.x, gx, 4.5, dt);
        m.position.y = damp(m.position.y, gy, 8, dt);
        m.position.z = damp(m.position.z, gz, 4.5, dt);
        if (dx * dx + dz * dz > 1e-5) {
          const wantY = Math.atan2(dx, dz);
          m.rotation.y += wrapAngle(wantY - m.rotation.y) * (1 - Math.exp(-6 * dt));
        }
        const peck = Math.max(0, Math.sin(t * 2.1 + b.phase2 * 2) - 0.72) * 1.4;
        m.rotation.x = damp(m.rotation.x, peck, 10, dt);
        m.rotation.z = damp(m.rotation.z, 0, 10, dt);
        const wings = m.userData.wings;
        if (wings) {
          for (const w of wings) w.pivot.rotation.z = damp(w.pivot.rotation.z, 0, 12, dt);
        }
      }
      const baseFov = this.baseFov || 55;
      if (Math.abs(cam.fov - baseFov) > 0.05) {
        cam.fov = damp(cam.fov, baseFov, 14, dt);
        cam.updateProjectionMatrix();
      }
      return;
    }

    const p = this.player;
    if (this.poultryFeatherGroup) this.poultryFeatherGroup.visible = true;

    // 刚掀开透明门帘踏进围栏瞬间：全体结束伪装，雷霆暴起扑脸！！
    if (!this._wasInPoultry) {
      this._wasInPoultry = true;
      this.poultryShockT = 0.95;
      this.poultryCallCd = 0.05;
      this.ui.banner('⚠️ 雷霆暴击：鸡鸭鹅糊脸！！');
      this.ui.toast('咯咯哒——嘎嘎——昂！！！');
    }

    this.poultryShockT = Math.max(0, this.poultryShockT - dt);
    this.poultryFrenzyT = Math.max(0, this.poultryFrenzyT - dt);
    const mult = (this.poultryFrenzyT > 0 ? 1.85 : 1.0) + this.poultryShockT * 0.65;

    // 镜头广角呼吸冲击 + 贴脸扑腾微震屏（基于玩家设定的 baseFov 动态叠加）
    const baseFov = this.baseFov || 55;
    const wantFov = clamp(baseFov + this.poultryShockT * 7.5 + Math.sin(this.time * 19) * 1.1, 40, 122);
    cam.fov = damp(cam.fov, wantFov, 18, dt);
    cam.updateProjectionMatrix();
    const shake = 0.022 + this.poultryShockT * 0.095 + (this.poultryFrenzyT > 0 ? 0.035 : 0);
    cam.position.x += Math.sin(this.time * 67) * shake;
    cam.position.y = Math.max(0.45, cam.position.y + Math.cos(this.time * 79) * shake * 0.85);
    cam.position.z += Math.sin(this.time * 73 + 1.4) * shake;

    // 计算镜头前方基向量（让扑脸组精准飞到镜头正前方 0.55m~1.3m 处糊满屏幕！）
    const fx = this.camT.x - cam.position.x;
    const fy = this.camT.y - cam.position.y;
    const fz = this.camT.z - cam.position.z;
    const fl = Math.hypot(fx, fy, fz) || 1;
    const fwdX = fx / fl;
    const fwdY = fy / fl;
    const fwdZ = fz / fl;
    const rl = Math.hypot(fwdZ, fwdX) || 1;
    const rightX = -fwdZ / rl;
    const rightZ = fwdX / rl;
    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i];
      const m = b.mesh;
      const wings = m.userData.wings;
      if (wings) {
        const flap = Math.sin(t * b.flapSpeed * mult + b.phase) * 1.05;
        for (const w of wings) w.pivot.rotation.z = w.side * (0.18 + flap);
      }

      if (b.role === 'face') {
        const wave = Math.sin(t * b.swoopFreq * mult + b.phase);
        const dist = b.faceDist + (wave * 0.5 + 0.5) * 0.85;
        const lat = Math.cos(t * (b.swoopFreq * 1.35) * mult + b.phase2) * b.orbitR;
        const vert = Math.sin(t * (b.swoopFreq * 1.7) * mult + b.phase) * 0.48 + b.orbitY * 0.35;
        const tx = clamp(cam.position.x + fwdX * dist + rightX * lat, -28.45, -20.85);
        const ty = clamp(cam.position.y + fwdY * dist + vert - 0.16, 0.25, 4.35);
        const tz = clamp(cam.position.z + fwdZ * dist + rightZ * lat, 38.15, 45.85);
        m.position.x = damp(m.position.x, tx, 9.5 * mult, dt);
        m.position.y = damp(m.position.y, ty, 9.5 * mult, dt);
        m.position.z = damp(m.position.z, tz, 9.5 * mult, dt);
        m.lookAt(cam.position.x, cam.position.y - 0.08, cam.position.z);
        m.rotation.z += Math.sin(t * 14 + b.phase) * 0.38;
      } else {
        const swirlA = t * (2.6 + (i % 5) * 0.45) * mult + b.phase;
        const rad = 0.75 + ((i % 6) * 0.48) + Math.sin(t * 3.5 + b.phase2) * 0.45;
        const goalX = clamp(p.x + Math.cos(swirlA) * rad, -28.45, -20.85);
        const goalZ = clamp(p.z + Math.sin(swirlA) * rad, 38.15, 45.85);
        const goalY = clamp(0.35 + ((Math.sin(t * 3.8 * mult + b.phase2) * 0.5 + 0.5) * 3.8), 0.22, 4.35);
        const prevX = m.position.x;
        const prevY = m.position.y;
        const prevZ = m.position.z;
        m.position.x = damp(prevX, goalX, 6.5 * mult, dt);
        m.position.y = damp(prevY, goalY, 6.5 * mult, dt);
        m.position.z = damp(prevZ, goalZ, 6.5 * mult, dt);
        const dx = m.position.x - prevX;
        const dz = m.position.z - prevZ;
        if (dx * dx + dz * dz > 1e-6) m.rotation.y = Math.atan2(dx, dz);
        m.rotation.x = clamp(-(m.position.y - prevY) * 6, -0.7, 0.7);
        m.rotation.z = Math.sin(t * 16 + b.phase) * 0.45;
      }
    }

    for (let i = 0; i < this.poultryFeathers.length; i++) {
      const f = this.poultryFeathers[i];
      const a = t * f.speed * mult + f.phase;
      const cx = i % 2 === 0 ? cam.position.x + fwdX * 1.1 : p.x;
      const cz = i % 2 === 0 ? cam.position.z + fwdZ * 1.1 : p.z;
      f.mesh.position.x = clamp(cx + Math.cos(a) * f.radius, -28.5, -20.82);
      f.mesh.position.z = clamp(cz + Math.sin(a) * f.radius, 38.1, 45.9);
      f.mesh.position.y = 0.25 + ((f.phase * 0.7 + t * (1.2 + (i % 4) * 0.35) * mult) % 4.1);
      f.mesh.rotation.x = t * f.spin;
      f.mesh.rotation.y = t * f.spin * 0.7 + f.phase;
    }

    this.poultryCallCd -= dt * mult;
    if (this.poultryCallCd <= 0) {
      this.poultryCallCd = 0.34;
      sfx.squawk();
      const cries = [
        ['昂——！！', '#ffd24a'],
        ['咯咯哒！！', '#ff7675'],
        ['嘎嘎嘎！！', '#ffeaa7'],
        ['啄你！！', '#ff9f43'],
        ['昂昂昂！！', '#ffffff'],
      ];
      const [txt, col] = cries[Math.floor(Math.random() * cries.length)];
      const b = this.birds[Math.floor(Math.random() * this.birds.length)];
      if (b) {
        this.floatText(
          txt,
          clamp(b.mesh.position.x, -28.2, -21.0),
          clamp(b.mesh.position.y + 0.55, 0.9, 4.1),
          clamp(b.mesh.position.z, 38.3, 45.7),
          col,
        );
      }
    }
  }

  updateMobs(dt, active) {
    const p = this.player;
    this.mobCd -= dt;
    const inMagic = this.area === 'world' && p.x > 20 && Math.abs(p.z) < 28 && p.z > -54 + 0;
    for (const m of this.mobs) {
      m.t += dt;
      const b = m.body;
      const px = b.position.x;
      const pz = b.position.z;
      const dx = p.x - px;
      const dz = p.z - pz;
      const dist = Math.hypot(dx, dz);
      let chase = false;
      if (active && inMagic && dist < 7.5 && this.mobCd <= 0) chase = true;
      if (chase) {
        const sp = (m.kind === 'csp' ? 3.6 : 2.2 + m.level * 0.18);
        b.position.x += (dx / dist) * sp * dt;
        b.position.z += (dz / dist) * sp * dt;
        b.rotation.y = Math.atan2(dx, dz);
        if (dist < 1.2 + m.r) {
          const cost = m.kind === 'csp' ? 6 + m.level * 4 : 2 + m.level;
          this.mobCd = 2.5;
          const kb = 3.2;
          p.vx = (dx / dist) * -kb;
          p.vz = (dz / dist) * -kb;
          if (systems.isInfinite) {
            this.floatText('∞ 免疫袭击', p.x, p.y + 1.9, p.z, '#fde047');
            this.ui.toast(`${m.kind === 'csp' ? 'CSP 精英怪' : `GESP ${m.level} 级`}撞上了 UID 0 的无限护盾！`);
          } else {
            systems.rp = systems._cleanRp ? systems._cleanRp(systems.rp - cost) : systems.rp - cost;
            systems.save();
            this.ui.syncStats?.();
            this.floatText(`-${cost} RP`, p.x, p.y + 1.9, p.z, '#ff5a66');
            this.ui.toast(`${m.kind === 'csp' ? 'CSP 精英怪' : `GESP ${m.level} 级`}袭击了你！-${cost} RP`);
          }
        }
      } else {
        if (m.t > 2.5) {
          m.t = 0;
          m.dir = Math.random() * TAU;
          m.moving = Math.random() < 0.6;
        }
        if (m.moving) {
          b.position.x += Math.sin(m.dir) * 0.8 * dt;
          b.position.z += Math.cos(m.dir) * 0.8 * dt;
          b.rotation.y = m.dir;
          // 别离开魔界
          b.position.x = clamp(b.position.x, 21, 74);
          b.position.z = clamp(b.position.z, -24, 24);
        }
      }
      b.position.y = m.r * 1.2 + 0.2 + Math.abs(Math.sin(this.time * 3 + m.home.x)) * 0.12;
    }
  }

  /** 实时重绘中央广场 3D 正面讨论电子屏与二楼自习室机房摸鱼副屏纹理（Scrapling 实时流驱动） */
  updateLiveDiscussScreens(list = [], meta = {}) {
    if (!Array.isArray(list) || !list.length) return false;
    const trunc = (s, n) => {
      const str = String(s || '').trim();
      return str.length > n ? str.slice(0, n - 1) + '…' : str;
    };
    const top = list.slice(0, 4);
    const palette = ['#38bdf8', '#fde047', '#f472b6', '#6ee7b7'];

    if (this.discussFrontTex && this.discussFrontTex.image && typeof this.discussFrontTex.image.getContext === 'function') {
      const c = this.discussFrontTex.image;
      const ctx = c.getContext('2d');
      if (ctx) {
        const w = c.width;
        const h = c.height;
        ctx.fillStyle = '#0c1526';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#0284c7';
        ctx.fillRect(0, 0, w, 58);
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 20px "Microsoft YaHei", sans-serif';
        ctx.fillText('🕷️ SCRAPLING 实时讨论 · OI-CODING', 16, 36);
        ctx.fillStyle = '#4ade80';
        ctx.beginPath();
        ctx.arc(w - 24, 29, 6, 0, Math.PI * 2);
        ctx.fill();

        const rows = top.map((t, i) => {
          const tag = t.isMt ? '[MTOJ]' : t.pin ? '[置顶]' : '[实时]';
          const title = trunc(t.title, 15);
          const who = trunc(t.author || '居民', 6);
          return [palette[i % palette.length], `${tag} ${who}：${title} (${t.replies ?? 0})`];
        });
        rows.push(['#c4b5fd', `[背面▶] Issues 反馈栏  |  共实时同步 ${meta?.total || list.length} 帖`]);

        ctx.font = '700 17.5px "Microsoft YaHei", sans-serif';
        rows.forEach(([col, txt], idx) => {
          const ry = 84 + idx * 52;
          ctx.fillStyle = 'rgba(30, 41, 59, 0.88)';
          roundRect(ctx, 14, ry - 24, w - 28, 42, 8);
          ctx.fill();
          ctx.fillStyle = col;
          ctx.fillText(txt, 22, ry + 3);
        });
        this.discussFrontTex.needsUpdate = true;
      }
    }

    if (this.moyuScreenTex && this.moyuScreenTex.image && typeof this.moyuScreenTex.image.getContext === 'function') {
      const c = this.moyuScreenTex.image;
      const ctx = c.getContext('2d');
      if (ctx) {
        const w = c.width;
        const h = c.height;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#0369a1';
        ctx.fillRect(0, 0, w, 52);
        ctx.fillStyle = '#e0f2fe';
        ctx.font = '900 19.5px "Microsoft YaHei", sans-serif';
        ctx.fillText('🕷️ Scrapling 机房实时摸鱼屏 · oi-coding', 16, 33);
        ctx.font = '700 17px "Microsoft YaHei", sans-serif';
        top.forEach((t, idx) => {
          const ry = 92 + idx * 45;
          ctx.fillStyle = palette[idx % palette.length];
          const badge = t.isMt ? '🌸MTOJ' : '🌐主站';
          ctx.fillText(`${badge} ${trunc(t.author, 6)}：${trunc(t.title, 16)}`, 18, ry);
        });
        ctx.fillStyle = '#94a3b8';
        ctx.font = '700 14.5px "Microsoft YaHei", sans-serif';
        ctx.fillText('靠近按 E 打开 Scrapling 实时讨论流（小心脚下电线）', 18, 278);
        this.moyuScreenTex.needsUpdate = true;
      }
    }
    return true;
  }
}
