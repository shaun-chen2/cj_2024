import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

/* ---------- math ---------- */
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInCubic = (t) => t * t * t;
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
/** 0 -> 1 -> 0 over t in [0, 1] */
export const pulse = (t) => Math.sin(clamp(t, 0, 1) * Math.PI);

/** Small seeded PRNG (mulberry32) so procedural layouts stay stable. */
export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- crisp 5-band stylized toon shading ---------- */
let _grad = null;
export function toonGradient() {
  if (!_grad) {
    const data = new Uint8Array([84, 132, 184, 228, 255]);
    _grad = new THREE.DataTexture(data, data.length, 1, THREE.RedFormat);
    _grad.minFilter = THREE.LinearFilter;
    _grad.magFilter = THREE.LinearFilter;
    _grad.generateMipmaps = false;
    _grad.needsUpdate = true;
  }
  return _grad;
}

export function toonMat(color, opts = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonGradient(), ...opts });
}

/* ---------- crisp anime ink outlines (BackSide normal extrusion) ---------- */
const _outlineMats = new Map();
function getOutlineMat(color, width) {
  const w = Math.round(clamp(width, 0.002, 0.014) * 0.76 * 10000) / 10000;
  const key = `${color}|${w}`;
  let m = _outlineMats.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({
      color,
      side: THREE.BackSide,
    });
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n\ttransformed += normalize( objectNormal ) * ${w.toFixed(4)};`,
      );
    };
    m.customProgramCacheKey = () => `ink_outline_${w}`;
    _outlineMats.set(key, m);
  }
  return m;
}

export function outline(mesh, color = 0x101322, width = 0.008) {
  if (!mesh || !mesh.isMesh || !mesh.geometry) {
    const o = new THREE.Object3D();
    o.userData.outline = true;
    return o;
  }
  const shell = new THREE.Mesh(mesh.geometry, getOutlineMat(color ?? 0x101322, width));
  shell.userData.outline = true;
  shell.castShadow = false;
  shell.receiveShadow = false;
  mesh.add(shell);
  return shell;
}

/* ---------- canvas textures ---------- */
export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

const _tex = {};
export function dotTexture() {
  if (!_tex.dot) {
    _tex.dot = canvasTexture(64, 64, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });
  }
  return _tex.dot;
}

export function starTexture() {
  if (!_tex.star) {
    _tex.star = canvasTexture(128, 128, (ctx, w, h) => {
      const c = w / 2;
      const g = ctx.createRadialGradient(c, c, 0, c, c, c);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.18, 'rgba(255,255,255,0.55)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      for (const [len, thick] of [[60, 5], [60, 5]]) {
        ctx.beginPath();
        ctx.moveTo(c, c - len);
        ctx.lineTo(c + thick, c);
        ctx.lineTo(c, c + len);
        ctx.lineTo(c - thick, c);
        ctx.closePath();
        ctx.fill();
        ctx.translate(c, c);
        ctx.rotate(Math.PI / 2);
        ctx.translate(-c, -c);
      }
    });
  }
  return _tex.star;
}

export function streakTexture() {
  if (!_tex.streak) {
    _tex.streak = canvasTexture(256, 64, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) {
        const fy = Math.sin((y / (h - 1)) * Math.PI);
        for (let x = 0; x < w; x++) {
          const fx = Math.pow(Math.sin((x / (w - 1)) * Math.PI), 1.6);
          const a = Math.round(255 * fy * fy * fx);
          const i = (y * w + x) * 4;
          img.data[i] = 255;
          img.data[i + 1] = 255;
          img.data[i + 2] = 255;
          img.data[i + 3] = a;
        }
      }
      ctx.putImageData(img, 0, 0);
    });
  }
  return _tex.streak;
}

export function glowTexture() {
  if (!_tex.glow) {
    _tex.glow = canvasTexture(128, 128, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.55, '#c9c9c9');
      g.addColorStop(1, '#6a6a6a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });
  }
  return _tex.glow;
}

/** A crisp frosted-dark pill name tag that always faces the camera. */
export function labelSprite(text, { accent = '#ffc53d', width = 2.4 } = {}) {
  const tex = canvasTexture(448, 108, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    roundRect(ctx, 28, 14, w - 56, h - 28, (h - 28) / 2);
    const bg = ctx.createLinearGradient(0, 14, 0, h - 14);
    bg.addColorStop(0, 'rgba(15, 23, 42, 0.84)');
    bg.addColorStop(1, 'rgba(8, 13, 28, 0.90)');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.font = '700 36px "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 6;
    ctx.fillText(text, w / 2, h / 2 + 2);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(width, width * (108 / 448), 1);
  return s;
}

/**
 * Stylized sky dome with drifting anime cumulus clouds, golden-hour horizon glow,
 * sun/moon disc, and twinkling night starfield.
 */
export function makeSky({
  top = '#2774e8',
  horizon = '#d8efff',
  bottom,
  sunDir,
  sunColor = '#fff4d6',
  sunPower = 1,
  radius = 320,
  clouds = sunPower > 0,
} = {}) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(top) },
      horizon: { value: new THREE.Color(horizon) },
      bottom: { value: new THREE.Color(bottom ?? horizon) },
      sunDir: { value: sunDir ? sunDir.clone().normalize() : new THREE.Vector3(0.4, 0.55, 0.3) },
      sunColor: { value: new THREE.Color(sunColor) },
      sunPower: { value: sunPower },
      uTime: { value: 0 },
      uNight: { value: 0 },
      uClouds: { value: clouds ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top;
      uniform vec3 horizon;
      uniform vec3 bottom;
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      uniform float sunPower;
      uniform float uTime;
      uniform float uNight;
      uniform float uClouds;
      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = rot * p * 2.04 + vec2(11.7, 5.3);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -1.0, 1.0);
        vec3 col = mix(horizon, top, pow(smoothstep(0.0, 0.92, h), 0.55));
        col = mix(bottom, col, smoothstep(-0.28, 0.02, h));

        float s = max(dot(d, sunDir), 0.0);
        // Atmospheric sun scatter + crisp disc
        col += sunColor * sunPower * (pow(s, 720.0) * 2.4 + pow(s, 42.0) * 0.28 + pow(s, 6.0) * 0.11);

        if (uClouds > 0.5 && h > 0.02) {
          // Project sky ray onto upper cloud plane for stylized anime cumulus bands
          vec2 uv = d.xz / (h + 0.18) * 1.15;
          vec2 drift = vec2(uTime * 0.012, uTime * 0.006);
          float n1 = fbm(uv + drift);
          float n2 = fbm(uv * 2.1 - drift * 1.4 + 4.2);
          float cloudShape = smoothstep(0.47, 0.72, n1 * 0.74 + n2 * 0.34);
          float horizonFade = smoothstep(0.03, 0.24, h) * (1.0 - smoothstep(0.75, 0.99, h) * 0.35);
          float cMask = cloudShape * horizonFade * mix(0.88, 0.26, uNight);

          // Cloud top highlight vs soft blue-violet underside shadow (linear space)
          float lit = smoothstep(0.48, 0.84, n1 + s * 0.25);
          vec3 cloudBright = mix(vec3(0.76, 0.77, 0.79), sunColor * 0.82, 0.32 * clamp(sunPower, 0.0, 1.1));
          vec3 cloudShadow = mix(horizon * 0.72 + top * 0.16, vec3(0.08, 0.11, 0.2), uNight);
          vec3 cloudCol = mix(cloudShadow, cloudBright, lit);
          col = mix(col, cloudCol, cMask);

          // Twinkling night starfield in clear sky gaps
          if (uNight > 0.15) {
            vec2 suv = floor(d.xz / (h + 0.35) * 115.0);
            float rnd = hash21(suv + floor(h * 60.0));
            if (rnd > 0.9935) {
              float tw = 0.55 + 0.45 * sin(uTime * 2.8 + rnd * 90.0);
              float starA = (1.0 - cloudShape) * smoothstep(0.08, 0.45, h) * smoothstep(0.15, 0.85, uNight);
              col += vec3(0.85, 0.9, 1.0) * tw * starA;
            }
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 40, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return mesh;
}
