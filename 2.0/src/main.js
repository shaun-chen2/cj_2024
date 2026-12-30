import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Input } from './input.js';
import { World } from './world.js';
import { Showcase } from './showcase.js';
import { SkinUI } from './skinui.js';
import { OysterGame } from './oyster.js';
import { UI } from './ui.js';
import { systems } from './systems.js';
import { SKINS, getSkin } from './characters/skins.js';
import { auth } from './auth.js';
import { AuthUI } from './authui.js';
import { FastTravelUI } from './fasttravel.js';
import { CollectionUI } from './collection.js';
import { NetClient } from './net.js';
import { sfx } from './sfx.js';
import { setLiveDiscussSnapshot } from './discuss.js';

const $ = (id) => document.getElementById(id);
const canvas = $('gl');
const isTouch = window.matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 1);
const OYSTER_W = 960;
const OYSTER_H = 634;

/* ---------- app state ---------- */
const app = {
  screen: 'lobby', // 'lobby' | 'skin'
  equippedId: SKINS[0].id,
  selectedId: SKINS[0].id,
  paused: !isTouch,
  freeLook: false,
  authed: false,
};
try {
  const saved = localStorage.getItem('stickman.equippedSkin');
  if (saved && getSkin(saved) && systems.isSkinUnlocked(saved)) app.equippedId = saved;
} catch {
  /* keep default */
}
app.selectedId = app.equippedId;

/* ---------- renderer ---------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  $('loading').querySelector('.load-text').textContent = '无法启动 WebGL：请换一个浏览器，或开启硬件加速后重试';
  document.querySelector('.spinner').style.display = 'none';
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouch ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 0.78;

const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
pmrem.dispose();

/** 后处理管线收尾：支持帕尼尼圆柱体视投影（消除大 FOV 广角边缘拉伸并保持垂直线条笔直）+ 伽马压暗与对比调色 */
const AtmosphereShader = {
  uniforms: {
    tDiffuse: { value: null },
    uGamma: { value: 1.34 },
    uVignette: { value: 0.22 },
    uSaturation: { value: 1.05 },
    uContrast: { value: 1.055 },
    uWarm: { value: 0.005 },
    uPanini: { value: 0.0 },
    uTanHalfFov: { value: Math.tan(THREE.MathUtils.degToRad(27.5)) },
    uAspect: { value: 16 / 9 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uGamma;
    uniform float uVignette;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uWarm;
    uniform float uPanini;
    uniform float uTanHalfFov;
    uniform float uAspect;
    varying vec2 vUv;

    vec2 applyPaniniUv(vec2 uv) {
      if (uPanini <= 0.001) return uv;
      float d = uPanini;
      float dp1 = d + 1.0;
      float tanHalfY = max(0.15, uTanHalfFov);
      float aspect = max(0.25, uAspect);
      float tanHalfX = aspect * tanHalfY;

      float invHyp = 1.0 / sqrt(1.0 + tanHalfX * tanHalfX);
      float sinEdge = tanHalfX * invHyp;
      float cosEdge = invHyp;
      float xpEdge = (dp1 * sinEdge) / (d + cosEdge);

      vec2 ndc = uv * 2.0 - 1.0;
      float xp = ndc.x * xpEdge;
      float yp = ndc.y * (xpEdge / aspect);

      float k = xp / dp1;
      float k2 = k * k;
      float disc = max(0.0, 1.0 - k2 * (d * d - 1.0));
      float cosT = (-k2 * d + sqrt(disc)) / (1.0 + k2);
      float cosSafe = max(0.02, cosT);
      float sinT = k * (d + cosT);

      float xr = sinT / cosSafe;
      float yr = (yp * (d + cosT)) / (dp1 * cosSafe);

      vec2 outNdc = vec2(xr / tanHalfX, yr / tanHalfY);
      return clamp(outNdc * 0.5 + 0.5, 0.0005, 0.9995);
    }

    void main() {
      vec2 sampleUv = applyPaniniUv(vUv);
      vec4 c = texture2D(tDiffuse, sampleUv);
      vec3 col = pow(max(c.rgb, vec3(0.0)), vec3(uGamma));
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(lum), col, uSaturation);
      col = (col - 0.5) * uContrast + 0.5;
      col.r += uWarm;
      col.b -= uWarm * 0.45;
      float v = 1.0 - smoothstep(0.28, 0.82, length(vUv - 0.5));
      col *= mix(1.0 - uVignette, 1.0, v);
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
    }`,
};

/* ---------- world + ui + collection ---------- */
const input = new Input(canvas, { joyBase: $('joyBase'), joyKnob: $('joyKnob'), jumpBtn: $('btnJump'), actBtn: $('btnAct'), slashBtn: $('btnSlash'), quakeBtn: $('btnQuake') });

let ui;
const collection = new CollectionUI({
  onToast: (m) => ui?.toast(m),
});

function unlockSkinArchive(skinId, silent = false) {
  const map = {
    qzl: 'char_qzl',
    qzl_lim: 'char_qzl',
    god_qzl: 'char_qzl',
    hyz: 'char_hyz',
    hyz_lim: 'char_hyz',
    god_hyz: 'char_hyz',
    tsq: 'char_tsq',
    tsq_lim: 'char_tsq',
    god_tsq: 'char_tsq',
    czy: 'char_czy',
    czy_lim: 'char_czy',
    dl: 'char_dl_chh',
    boss_eater: 'char_dl_chh',
    chh: 'char_dl_chh',
    chh_lim: 'char_dl_chh',
    god_chh: 'char_dl_chh',
    zah: 'char_zah',
    boss_ccf: 'ccf_tax',
  };
  if (map[skinId]) collection.unlock(map[skinId], { silent });
}

const oyster = new OysterGame($('oysterCanvas'), {
  onCatch: (r) => {
    if (r.bonus > 0) sfx.buy();
    collection.unlock('oyster_hunter');
    ui.toast(r.msg);
    ui.syncStats();
  },
  onEnd: () => input.clearPresses(),
});

const world = new World({ envTex, shadowSize: isTouch ? 1024 : 2048 });
world.setEquipped(app.equippedId);
world.oyster = oyster;
world.onArchive = (id) => collection.unlock(id);

let worldComposer = null;
try {
  const rt = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
    type: THREE.HalfFloatType,
    samples: isTouch ? 0 : 4,
  });
  worldComposer = new EffectComposer(renderer, rt);
  worldComposer.setPixelRatio(renderer.getPixelRatio());
  worldComposer.setSize(window.innerWidth, window.innerHeight);
  worldComposer.addPass(new RenderPass(world.scene, world.camera));
  worldComposer.addPass(
    new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      isTouch ? 0.08 : 0.12,
      0.42,
      0.96,
    ),
  );
  worldComposer.addPass(new OutputPass());
  const atmospherePass = new ShaderPass(AtmosphereShader);
  worldComposer.addPass(atmospherePass);
  window.__atmospherePass = atmospherePass;
} catch {
  worldComposer = null;
}

const fade = $('fade');
const startOverlay = $('startOverlay');

function handleAdvanceDay(opts = {}) {
  const res = systems.advanceDay(opts);
  if (!res.ok) {
    ui.toast(res.msg);
    return;
  }
  sfx.fanfare();
  fade.classList.add('show');
  setTimeout(() => {
    world.clock.setHour(8.5);
    ui.syncStats();
    skinui?.refresh();
    fade.classList.remove('show');
    ui.banner(`🌅 Day ${res.day} · 新的一天开始了`);
    ui.toast(res.msg);
  }, 420);
}

ui = new UI({
  onBuySeed: () => {
    const r = systems.buySeed();
    if (r.ok) collection.unlock('first_seed');
    return r;
  },
  onEat: eat,
  onSleep: sleep,
  onGoHome: (id) => world.enterRoom(id),
  onVisit: (id) => world.enterRoom(id),
  onAdvanceDay: (opts) => handleAdvanceDay(opts),
});
world.ui = ui;

const fastTravel = new FastTravelUI({ onTravel: travelTo, getCurrent: () => world.zoneName() });
const applyLiveDiscussEverywhere = (payload) => {
  if (!payload || !Array.isArray(payload.list) || !payload.list.length) return;
  setLiveDiscussSnapshot(payload);
  world.updateLiveDiscussScreens(payload.list, payload.meta);
};
auth.onLiveDiscuss = applyLiveDiscussEverywhere;

const net = new NetClient({
  world,
  ui,
  onTeleportDone: () => {
    startOverlay.classList.add('hidden');
    app.paused = false;
    input.clearPresses();
  },
  onOnline: () => collection.unlock('online_passport'),
  onRemoteGift: () => skinui?.refresh(),
  onLiveDiscuss: applyLiveDiscussEverywhere,
});
ui.onInspectPlayer = (uid) => net.inspectPlayer(uid);
ui.onStatsChanged = () => skinui?.refresh();
ui.onDiscussArchive = (id) => collection.unlock(id);
ui.onDiscussReward = (label, color = '#fde047') => {
  sfx.fanfare();
  const p = world.player;
  world.floatText(label, p.x, p.y + 2.05, p.z, color);
};
ui.onDiscussPost = (memeText) => {
  net.sendChat(memeText);
};

ui.onTankChange = () => {
  if (world.area !== 'world') world.refreshTank(world.area);
};
ui.syncStats();
ui.getEquippedColor = () => (getSkin(app.equippedId) || SKINS[0]).body;
ui.getEquippedName = () => (getSkin(app.equippedId) || SKINS[0]).name;

systems.onChange = () => {
  ui.syncStats();
};
systems.onStoryProgress = ({ step, state, justCompletedAll }) => {
  ui.syncStats();
  if (justCompletedAll) {
    sfx.fanfare();
    ui.banner(`✨ Day ${systems.day} 今日剧情全部完成！可点击「下一天」推进天数`);
  } else {
    sfx.buy();
    ui.toast(`📜 剧情推进：${step.text}（${state.doneCount}/${state.totalCount}）`);
  }
};
systems.onShardUnlocked = ({ skin, shardIndex, unlockedSkin }) => {
  sfx.fanfare();
  skinui?.refresh();
  if (unlockedSkin) {
    ui.banner(`🎉 集齐碎片！免费解锁普通皮肤「${skin.name}」！`);
    ui.toast(`角色图鉴（K）已可穿戴「${skin.name}」`);
  } else {
    const owned = systems.getSkinShards(skin.id).filter(Boolean).length;
    ui.banner(`🧩 获得隐藏角色碎片！「${skin.name} · 碎片 ${shardIndex + 1}」(${owned}/3)`);
  }
};

systems.onExternalSync = (s) => {
  ui.syncStats();
  if (s?.skin && getSkin(s.skin) && systems.isSkinUnlocked(s.skin) && s.skin !== app.equippedId) {
    app.equippedId = s.skin;
    app.selectedId = s.skin;
    world.setEquipped(s.skin);
    updateHud();
  }
  skinui?.refresh();
};

auth.onProfileChanged = () => {
  updateProfileHud();
  ui.syncStats();
  skinui?.refresh();
};

auth.onSessionSwitched = (profile) => {
  updateProfileHud();
  if (profile?.skin && getSkin(profile.skin) && systems.isSkinUnlocked(profile.skin)) {
    app.equippedId = profile.skin;
    app.selectedId = profile.skin;
    world.setEquipped(profile.skin);
    updateHud();
  }
  ui.syncStats();
  skinui?.refresh();
  net.restart();
};

/* ---------- 登录 / 注册 ---------- */
function updateProfileHud() {
  const p = auth.profile;
  const tag = !p ? '' : p.uid === 0 ? ' · ∞' : auth.isSu ? ' · SU' : '';
  $('hudUid').textContent = p ? `UID ${p.uid}${tag}` : '未登录';
  $('hudNick').textContent = p ? p.nickname : '';
  $('hudAvatar').textContent = p ? (p.nickname || '?').slice(0, 1) : '?';
}
ui.onProfile = updateProfileHud;
ui.onLogout = () => {
  app.authed = false;
  net.stop();
  fastTravel.close();
  collection.close();
  app.equippedId = SKINS[0].id;
  app.selectedId = SKINS[0].id;
  world.setEquipped(app.equippedId);
  updateHud();
  updateProfileHud();
  ui.syncStats();
  skinui?.refresh();
  startOverlay.classList.add('hidden');
  $('mobile').classList.add('hidden');
  authui.show('login');
};

const authui = new AuthUI({
  onSuccess: (profile, msg) => {
    app.authed = true;
    if (profile?.skin && getSkin(profile.skin) && systems.isSkinUnlocked(profile.skin)) {
      app.equippedId = profile.skin;
      app.selectedId = profile.skin;
      world.setEquipped(profile.skin);
      updateHud();
    }
    updateProfileHud();
    ui.syncStats();
    skinui?.refresh();
    net.start();
    ui.toast(msg || (profile ? `欢迎，${profile.nickname}！你的 UID 是 ${profile.uid}` : '欢迎回来'));
    if (isTouch) {
      $('mobile').classList.remove('hidden');
      app.paused = false;
    } else {
      showStart(false);
    }
  },
});
$('btnProfile').addEventListener('click', () => { setTimePanel(false); ui.profile(); });

// CCF 收税提示（联动 MTOI Round 8《算法税：消失的GPA》）
systems.onTax = () => {
  if (app.screen === 'lobby') {
    ui.syncStats();
    ui.toast(systems.isInfinite ? 'CCF 试图征收算法税，但 UID 0 拥有无限豁免权！' : 'CCF 征收「MTR8 算法税」扣走了 1 RP！（你交的不只是钱 · 每 2 秒收税）');
  }
};

function eat(item) {
  if (!systems.spendRp(item.cost)) {
    return `RP 不够啦，还差 ${Math.ceil(item.cost - systems.rp)} RP`;
  }
  systems.completeStoryStep('street_shop');
  collection.unlock('street_gourmet');
  if (item.id === 'yj' || item.id === 'oj') {
    systems.triggerShardEvent('eat_street_drink');
  }
  if (item.id === 'yj') {
    collection.unlock('yinjian_drink');
    systems.flags.ateYj = true;
  }
  if (item.id === 'shi') {
    systems.flags.ateShi = true;
  }
  if (systems.flags.ateYj && systems.flags.ateShi) {
    systems.triggerShardEvent('eat_yinjian_combo');
  }
  if (item.id === 'pc' || item.id === 'pcPlatter') {
    systems.triggerShardEvent('eat_cyber_sashimi');
    collection.unlock('oic_sashimi_wa');
  }
  if (item.id === 'corn') {
    collection.unlock('corn_berserk');
  }
  systems.save();

  if (['kfc', 'ren', 'yao', 'pc', 'pcPlatter', 'baozi', 'ghostCombo'].includes(item.id)) {
    world.speedBuff = Math.max(world.speedBuff, 20);
    systems.addBenqi(35);
    if (item.id === 'pc' || item.id === 'pcPlatter') {
      return `${item.name} 真香！（UID 264 提醒：作弊一次生吞电脑！）大厅犇气 +35 · 速度 +25%（20 秒）`;
    }
    return `${item.name} 真香！大厅犇气 +35 · 速度 +25%（20 秒）`;
  }
  if (item.id === 'shi') {
    world.slowBuff = 10;
    return '你居然真的咽下去了？！速度 -30%（10 秒）……';
  }
  if (item.id === 'yj') {
    systems.addBenqi(20);
    return '你敢喝一口……感觉整个人都阴间了（+20 犇气）';
  }
  if (item.id === 'hao') {
    systems.addBenqi(28);
    return '蒜蓉生蚝，鲜掉眉毛（+28 犇气）';
  }
  if (item.id === 'oj') {
    systems.addBenqi(45);
    return 'OJ 橙汁下肚，码力与大厅犇气大涨（+45 犇气）！';
  }
  if (item.id === 'corn') return '鸡鸭鹅闻到玉米香，眼神瞬间变了！';
  systems.addBenqi(18);
  return `${item.name} 真不错（+18 犇气）！`;
}

function sleep(mode) {
  ui.closeModal();
  const collect = () => {
    systems.addBenqi(100);
    const gain = systems.rate;
    if (gain > 0) {
      if (!systems.isInfinite) systems.rp += gain;
      systems.save();
      ui.toast(`睡了个好觉！大厅犇气回满，宠物帮你赚了 +${gain} RP`);
    } else {
      systems.save();
      ui.toast('睡了个好觉，大厅犇气已回满！（生态管还是空的，去宠物店用 RP 买点种子吧）');
    }
    ui.syncStats();
  };
  if (mode === 'bed' || mode === 'deskNap') {
    fade.classList.add('show');
    setTimeout(() => {
      collect();
      fade.classList.remove('show');
    }, 850);
  } else if (mode === 'sofa') {
    systems.addBenqi(30);
    ui.syncStats();
    ui.toast('你在沙发上瘫了一会儿，大厅犇气 +30');
  } else if (mode === 'underSofa') {
    collection.unlock('mtoi_steal_chicken');
    if (!systems.flags.mtoiSofa) {
      systems.flags.mtoiSofa = true;
      if (!systems.isInfinite) systems.rp += 6;
      systems.addBenqi(12);
      systems.save();
      sfx.fanfare();
      const p = world.player;
      world.floatText('+6 RP · 年年沙发下', p.x, p.y + 2.0, p.z, '#fde047');
      ui.syncStats();
      ui.toast('🛋️ 触发 MTOI P0019《年年沙发下》！从吃灰的沙发底摸出 +6 RP · +12 犇气！');
    } else {
      sfx.uiTick();
      ui.toast('🛋️ 沙发底下刻着一行样例：「114514 1919810 → 输出：年年沙发下」（tsq 与 ql 抢沙发遗址）');
    }
  } else if (mode === 'desk') {
    systems.addBenqi(20);
    ui.syncStats();
    ui.toast('潜心学习了一会儿，大厅犇气 +20');
  } else if (mode === 'fruit') {
    systems.addBenqi(25);
    ui.syncStats();
    ui.toast('水果很清甜，大厅犇气 +25');
  }
}

/* ---------- 角色图鉴（三阶皮肤：普通碎片 / 限定 / 神明） ---------- */
let skinui;
const showcase = new Showcase({ renderer, envTex, getPortraits: () => skinui.getPortraits() });
skinui = new SkinUI({
  onSelect: (id) => selectSkin(id),
  onEquipOrBuy: (id) => handleEquipOrBuy(id),
  onBuyShard: (skinId, idx) => {
    const res = systems.buyShard(skinId, idx);
    skinui.toast(res.msg);
    ui.syncStats();
    skinui.refresh();
    if (res.unlocked) {
      showcase.flash();
      equipSkin(skinId);
    }
  },
  onBack: closeSkins,
});

function transition(swap) {
  fade.classList.add('show');
  setTimeout(() => {
    swap();
    requestAnimationFrame(() => fade.classList.remove('show'));
  }, 300);
}

function enterSkinScreen() {
  if (ui.profileOpen) ui.closeProfile();
  app.screen = 'skin';
  input.touchEnabled = false;
  input.exitLock();
  input.releaseAll();
  input.clearPresses();
  $('hud').classList.add('hidden');
  $('mobile').classList.add('hidden');
  startOverlay.classList.add('hidden');
  setTimePanel(false);
  skinui.setEquipped(app.equippedId);
  skinui.show();
  skinui.select(app.selectedId, false);
  showcase.open(app.selectedId);
  showcase.resize(window.innerWidth, window.innerHeight);
}

function enterLobby() {
  app.screen = 'lobby';
  input.touchEnabled = true;
  input.clearPresses();
  skinui.hide();
  $('hud').classList.remove('hidden');
  ui.syncStats();
  if (isTouch) {
    $('mobile').classList.remove('hidden');
    app.paused = false;
  } else {
    showStart(true);
  }
  world.resize(window.innerWidth, window.innerHeight);
}

function openSkins() {
  if (app.screen === 'skin' || overlaysBusy() || !app.authed) return;
  transition(enterSkinScreen);
}

function closeSkins() {
  if (app.screen === 'lobby') return;
  transition(enterLobby);
}

function selectSkin(id) {
  if (!getSkin(id)) return;
  app.selectedId = id;
  showcase.select(id);
  skinui.select(id);
}

function handleEquipOrBuy(id) {
  const def = getSkin(id);
  if (!def) return;
  if (systems.isSkinUnlocked(id)) {
    equipSkin(id);
    return;
  }
  if (def.tier === 'normal') {
    skinui.toast('普通皮肤必可免费集齐！按右侧线索完成操作/等待，或直接用 RP 购买单块碎片');
    return;
  }
  const res = systems.buyPremiumSkin(id);
  if (!res.ok) {
    skinui.toast(res.msg);
    return;
  }
  ui.syncStats();
  skinui.refresh();
  equipSkin(id, res.msg);
}

function equipSkin(targetId = app.selectedId, customMsg = null) {
  const id = targetId || app.selectedId;
  if (!systems.isSkinUnlocked(id)) {
    skinui.toast('尚未解锁该皮肤');
    return;
  }
  if (id === app.equippedId && !customMsg) {
    skinui.toast('这款皮肤已经在使用了');
    return;
  }
  app.equippedId = id;
  try {
    localStorage.setItem('stickman.equippedSkin', id);
  } catch {
    /* session only */
  }
  world.setEquipped(id);
  skinui.setEquipped(id);
  unlockSkinArchive(id);
  auth.setSkin(id);
  auth.syncSave({ skin: id });
  showcase.flash();
  updateHud();
  skinui.toast(customMsg || `已穿戴 · ${getSkin(id).name}`);
}

/* ---------- HUD + 输入 ---------- */

function updateHud() {
  const def = getSkin(app.equippedId) || SKINS[0];
  $('hudSkin').textContent = def.name;
  $('hudDot').style.background = def.body;
  $('hudAvatar').style.background = `radial-gradient(circle at 35% 30%, ${def.body}, rgba(8,13,24,0.92))`;
}

function showStart(again) {
  if (fastTravel.isOpen) fastTravel.close();
  if (collection.isOpen) collection.close();
  $('btnStartLabel').textContent = again ? '继续探索' : '进入世界';
  $('startTips').textContent = again ? '世界已暂停。调整好状态，随时继续你的故事。' : '调整视角，选择角色，然后继续你的故事。';
  startOverlay.classList.remove('hidden');
  app.paused = true;
}

/* ---------- 世界时间（昼夜光影） ---------- */
const timePanel = $('timePanel');
const timeSlider = $('timeSlider');
const btnTime = $('btnTime');
const timeAuto = $('timeAuto');

function setTimePanel(open) {
  timePanel.classList.toggle('hidden', !open);
  btnTime.setAttribute('aria-expanded', open ? 'true' : 'false');
}
function renderClock(s) {
  $('timeText').textContent = s.text;
  $('timePhase').textContent = s.period;
  $('timeBigText').textContent = s.text;
  $('timePeriodText').textContent = s.period;
  if (document.activeElement !== timeSlider) timeSlider.value = String(Math.round(s.hour * 60) % 1440);
  timeAuto.classList.toggle('on', s.auto);
  timeAuto.setAttribute('aria-pressed', s.auto ? 'true' : 'false');
}
world.clock.connect(renderClock);

btnTime.addEventListener('click', () => setTimePanel(timePanel.classList.contains('hidden')));
timeAuto.addEventListener('click', () => world.clock.toggleAuto());
timeSlider.addEventListener('input', () => {
  world.clock.setAuto(false);
  world.clock.setHour(Number(timeSlider.value) / 60);
  collection.unlock('time_traveler');
});
const gammaSlider = $('gammaSlider');
const gammaReadout = $('gammaReadout');
function applyDisplayGamma(val) {
  const g = Math.max(0.5, Math.min(1.25, Number(val) || 0.75));
  // 显示伽马值越低（往左拉）画面越沉稳压暗：映射为幂指数 1 / g（默认 g=0.75 => pow(col, 1.333)）
  const exp = 1 / g;
  if (window.__atmospherePass) window.__atmospherePass.uniforms.uGamma.value = exp;
  if (showcase?.gammaPass) showcase.gammaPass.uniforms.uGamma.value = exp;
  renderer.toneMappingExposure = 0.62 + g * 0.22; // 默认 g=0.75 => exposure 0.785
  if (gammaSlider && document.activeElement !== gammaSlider) gammaSlider.value = g.toFixed(2);
  if (gammaReadout) gammaReadout.textContent = g.toFixed(2);
}
try {
  const savedG = Number(localStorage.getItem('cj2024.gamma.v2'));
  applyDisplayGamma(Number.isFinite(savedG) && savedG >= 0.5 && savedG <= 1.25 ? savedG : 0.75);
} catch {
  applyDisplayGamma(0.75);
}
gammaSlider?.addEventListener('input', () => {
  const g = Number(gammaSlider.value) || 0.75;
  applyDisplayGamma(g);
  try { localStorage.setItem('cj2024.gamma.v2', g.toFixed(2)); } catch { /* ignore */ }
});

const fovSlider = $('fovSlider');
const fovReadout = $('fovReadout');
const paniniToggle = $('paniniToggle');
let paniniEnabled = false;
const PANINI_D = 0.85;

function syncPaniniUniforms() {
  const pass = window.__atmospherePass;
  if (!pass) return;
  pass.uniforms.uPanini.value = paniniEnabled ? PANINI_D : 0.0;
  pass.uniforms.uTanHalfFov.value = Math.tan(THREE.MathUtils.degToRad((world.camera.fov || 55) * 0.5));
  pass.uniforms.uAspect.value = world.camera.aspect || window.innerWidth / Math.max(1, window.innerHeight);
}

function applyFieldOfView(val) {
  const deg = Math.round(Math.max(40, Math.min(110, Number(val) || 55)));
  world.setBaseFov(deg);
  if (fovSlider && document.activeElement !== fovSlider) fovSlider.value = String(deg);
  if (fovReadout) fovReadout.textContent = `${deg}°`;
  syncPaniniUniforms();
}

function applyPaniniProjection(on) {
  paniniEnabled = Boolean(on);
  if (paniniToggle) {
    paniniToggle.classList.toggle('on', paniniEnabled);
    paniniToggle.setAttribute('aria-pressed', paniniEnabled ? 'true' : 'false');
    paniniToggle.innerHTML = `<span></span>帕尼尼投影（广角防拉伸）：${paniniEnabled ? '已开启' : '已关闭'}`;
  }
  syncPaniniUniforms();
}

try {
  const savedFov = Number(localStorage.getItem('cj2024.fov.v1'));
  applyFieldOfView(Number.isFinite(savedFov) && savedFov >= 40 && savedFov <= 110 ? savedFov : 55);
} catch {
  applyFieldOfView(55);
}
try {
  const savedPanini = localStorage.getItem('cj2024.panini.v1');
  applyPaniniProjection(savedPanini === '1');
} catch {
  applyPaniniProjection(false);
}

fovSlider?.addEventListener('input', () => {
  const deg = Math.round(Number(fovSlider.value) || 55);
  applyFieldOfView(deg);
  try { localStorage.setItem('cj2024.fov.v1', String(deg)); } catch { /* ignore */ }
});
fovReadout?.addEventListener('click', (e) => {
  e.preventDefault();
  sfx.uiTick();
  applyFieldOfView(55);
  try { localStorage.setItem('cj2024.fov.v1', '55'); } catch { /* ignore */ }
});
paniniToggle?.addEventListener('click', () => {
  sfx.uiTick();
  applyPaniniProjection(!paniniEnabled);
  try { localStorage.setItem('cj2024.panini.v1', paniniEnabled ? '1' : '0'); } catch { /* ignore */ }
});

const sfxToggle = $('sfxToggle');
function syncSfxUi() {
  if (!sfxToggle) return;
  sfxToggle.classList.toggle('on', sfx.enabled);
  sfxToggle.setAttribute('aria-pressed', sfx.enabled ? 'true' : 'false');
  sfxToggle.innerHTML = `<span></span>环境与互动音效：${sfx.enabled ? '已开启' : '已静音'}`;
}
syncSfxUi();
sfxToggle?.addEventListener('click', () => {
  sfx.toggle();
  syncSfxUi();
});
for (const b of document.querySelectorAll('.time-presets button')) {
  b.addEventListener('click', () => {
    world.clock.setAuto(false);
    world.clock.setHour(Number(b.dataset.hour));
    collection.unlock('time_traveler');
  });
}
document.addEventListener('pointerdown', (e) => {
  if (timePanel.classList.contains('hidden')) return;
  if (e.target && e.target.closest && e.target.closest('.time-control')) return;
  setTimePanel(false);
});

$('btnSkins').addEventListener('click', openSkins);
$('btnStartSkins').addEventListener('click', openSkins);

/* ---------- 全图传送 & 收藏集 ---------- */
function travelTo(id) {
  if (!world.teleportTo(id)) return;
  startOverlay.classList.add('hidden');
  app.paused = false;
  input.clearPresses();
}

function overlaysBusy() {
  return ui.modalOpen || ui.profileOpen || oyster.active || fastTravel.isOpen || collection.isOpen;
}

function openTravel() {
  if (app.screen !== 'lobby' || !app.authed || ui.modalOpen || ui.profileOpen || oyster.active) return;
  if (collection.isOpen) collection.close();
  setTimePanel(false);
  fastTravel.open();
}
function openCollection() {
  if (app.screen !== 'lobby' || !app.authed || ui.modalOpen || ui.profileOpen || oyster.active) return;
  if (fastTravel.isOpen) fastTravel.close();
  setTimePanel(false);
  collection.open();
}
$('btnTeleport').addEventListener('click', openTravel);
$('btnStartTeleport').addEventListener('click', openTravel);
$('btnCollection').addEventListener('click', openCollection);
$('btnStartCollection').addEventListener('click', openCollection);

$('btnStart').addEventListener('click', () => {
  startOverlay.classList.add('hidden');
  app.paused = false;
});

input.onLockChange = null;

input.onKeyDown = (e) => {
  if (!app.authed) return;
  if (e.code === 'Enter' && app.screen === 'lobby' && !app.paused && !overlaysBusy()) {
    e.preventDefault();
    net.focusChat();
    return;
  }
  if (e.code === 'KeyO' && app.screen === 'lobby' && !oyster.active && !ui.profileOpen && !fastTravel.isOpen && !collection.isOpen) {
    if (ui.modalOpen) ui.closeModal();
    else net.openRoster();
    return;
  }
  if (e.code === 'KeyL' && app.screen === 'lobby' && !oyster.active && !ui.profileOpen && !fastTravel.isOpen && !collection.isOpen) {
    if (ui.modalOpen) ui.closeModal();
    else ui.openLeaderboard();
    return;
  }
  if (e.code === 'KeyN' && app.screen === 'lobby' && !oyster.active && !ui.profileOpen && !fastTravel.isOpen && !collection.isOpen) {
    if (ui.modalOpen) ui.closeModal();
    else ui.openDayPanel();
    return;
  }
  if (e.code === 'KeyG' && app.screen === 'lobby' && !oyster.active && !ui.profileOpen && !fastTravel.isOpen && !collection.isOpen) {
    if (ui.modalOpen) ui.closeModal();
    else ui.openDiscussBoard({ source: 'hotkey' });
    return;
  }
  if (e.code === 'KeyI' && app.screen === 'lobby' && !oyster.active && !ui.profileOpen && !fastTravel.isOpen && !collection.isOpen) {
    if (ui.modalOpen) ui.closeModal();
    else ui.openIssuesBoard({ source: 'hotkey' });
    return;
  }
  if (e.code === 'Escape' && !timePanel.classList.contains('hidden')) {
    setTimePanel(false);
    return;
  }
  if (e.code === 'Escape' && ui.modalOpen) {
    ui.closeModal();
    return;
  }
  if (e.code === 'Escape' && (fastTravel.isOpen || collection.isOpen)) {
    fastTravel.close();
    collection.close();
    return;
  }
  if (e.code === 'KeyT') {
    if (app.screen === 'lobby' && !overlaysBusy()) {
      setTimePanel(timePanel.classList.contains('hidden'));
    }
    return;
  }
  if (e.code === 'KeyM') {
    if (app.screen === 'lobby' && app.authed && !oyster.active) {
      if (fastTravel.isOpen) fastTravel.close();
      else if (!ui.modalOpen && !ui.profileOpen) openTravel();
    }
    return;
  }
  if (e.code === 'KeyC') {
    if (app.screen === 'lobby' && app.authed && !oyster.active) {
      if (collection.isOpen) collection.close();
      else if (!ui.modalOpen && !ui.profileOpen) openCollection();
    }
    return;
  }
  if (e.code === 'KeyK' || e.code === 'Tab' || e.code === 'KeyB') {
    if (ui.modalOpen) return;
    if (app.screen === 'skin') closeSkins();
    else openSkins();
  } else if (e.code === 'Escape') {
    if (ui.profileOpen) {
      ui.closeProfile();
    } else if (oyster.active) {
      oyster.close();
      input.clearPresses();
      $('oysterWrap').classList.add('hidden');
    } else if (app.screen === 'skin') {
      closeSkins();
    } else if (app.screen === 'lobby') {
      if (app.paused) {
        startOverlay.classList.add('hidden');
        app.paused = false;
      } else {
        showStart(true);
      }
    }
  } else if (e.code === 'Space' && oyster.active) {
    oyster.press();
  }
};

$('oysterCanvas').addEventListener('pointerdown', () => {
  if (oyster.active) oyster.press();
});
$('oysterClose').addEventListener('click', () => {
  if (!oyster.active) return;
  oyster.close();
  input.clearPresses();
  $('oysterWrap').classList.add('hidden');
});

let dragId = null;
let dragX = 0;
canvas.addEventListener('pointerdown', (e) => {
  if (app.screen === 'skin' && !ui.modalOpen) {
    dragId = e.pointerId;
    dragX = e.clientX;
    showcase.dragging = true;
    canvas.classList.add('grabbing');
  } else if (app.screen === 'lobby' && !isTouch && app.authed && !overlaysBusy()) {
    input.dragLook = true;
    canvas.classList.add('grabbing');
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (app.screen === 'skin' && e.pointerId === dragId) {
    showcase.turnBy((e.clientX - dragX) * 0.012);
    dragX = e.clientX;
  }
});
const endDrag = (e) => {
  if (e.pointerId === dragId) {
    dragId = null;
    showcase.dragging = false;
  }
  input.dragLook = false;
  canvas.classList.remove('grabbing');
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
window.addEventListener('pointerup', () => { input.dragLook = false; canvas.classList.remove('grabbing'); });
canvas.addEventListener('wheel', (e) => {
  if (app.screen !== 'skin' || ui.modalOpen) return;
  e.preventDefault();
  showcase.zoomBy(e.deltaY * 0.0012);
}, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

document.addEventListener('click', (e) => {
  const b = e.target && e.target.closest && e.target.closest('button');
  if (b) b.blur();
});

/* ---------- resize + 主循环 ---------- */

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouch ? 1.5 : 2));
  renderer.setSize(w, h);
  if (worldComposer) {
    worldComposer.setPixelRatio(renderer.getPixelRatio());
    worldComposer.setSize(w, h);
  }
  world.resize(w, h);
  syncPaniniUniforms();
  showcase.resize(w, h);
  const oc = $('oysterCanvas');
  if (oc.width !== OYSTER_W || oc.height !== OYSTER_H) {
    oc.width = OYSTER_W;
    oc.height = OYSTER_H;
  }
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
let firstFrame = true;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;

  if (app.screen === 'lobby') {
    input.touchEnabled = true;
    if (!timePanel.classList.contains('hidden') && overlaysBusy()) setTimePanel(false);
    if (oyster.active) {
      input.consumeJump();
      input.consumeLook();
      input.consumePress('KeyE');
      oyster.update(dt);
      oyster.draw();
      $('oysterWrap').classList.remove('hidden');
    } else {
      $('oysterWrap').classList.add('hidden');
      const paused = app.paused || overlaysBusy() || !app.authed;
      world.update(dt, input, { active: !paused });
      if (app.authed) net.update(dt);
      if (worldComposer) {
        syncPaniniUniforms();
        worldComposer.render(dt);
      } else {
        renderer.render(world.scene, world.camera);
      }
    }
  } else {
    showcase.update(dt);
    showcase.render(dt);
  }

  if (firstFrame) {
    firstFrame = false;
    loading.classList.add('done');
  }
}

const loading = $('loading');

/* ---------- 初始化启动 ---------- */
unlockSkinArchive(app.equippedId, true);
updateHud();
app.authed = !!auth.profile;
updateProfileHud();
ui.syncStats();

if (!app.authed) {
  startOverlay.classList.add('hidden');
  app.paused = true;
  authui.show('login');
} else {
  if (auth.profile?.skin && getSkin(auth.profile.skin) && systems.isSkinUnlocked(auth.profile.skin)) {
    app.equippedId = auth.profile.skin;
    app.selectedId = auth.profile.skin;
    world.setEquipped(auth.profile.skin);
    updateHud();
  }
  net.start();
  if (isTouch) {
    $('mobile').classList.remove('hidden');
    startOverlay.classList.add('hidden');
  } else {
    showStart(false);
  }
}

auth.restoreSession().then((res) => {
  if (res.expired) {
    app.authed = false;
    net.stop();
    startOverlay.classList.add('hidden');
    $('mobile').classList.add('hidden');
    authui.show('login');
    return;
  }
  if (res.ok && res.profile) {
    const wasAuthed = app.authed;
    app.authed = true;
    if (res.profile.skin && getSkin(res.profile.skin) && systems.isSkinUnlocked(res.profile.skin)) {
      app.equippedId = res.profile.skin;
      app.selectedId = res.profile.skin;
      world.setEquipped(res.profile.skin);
      updateHud();
    }
    updateProfileHud();
    ui.syncStats();
    skinui.refresh();
    net.start();
    if (!wasAuthed) {
      authui.hide();
      if (isTouch) {
        $('mobile').classList.remove('hidden');
        app.paused = false;
      } else {
        showStart(false);
      }
    }
  }
});

const deep = /#skin(?:=([a-z_]+))?/.exec(window.location.hash);
if (deep) {
  if (deep[1] && getSkin(deep[1])) app.selectedId = deep[1];
  enterSkinScreen();
}

requestAnimationFrame(frame);
addEventListener('pagehide', () => systems.save({ immediate: true }));

// 启动即同步 Scrapling 实时讨论流（驱动中央广场 3D 正面大屏与二楼机房摸鱼屏实时显示），并每 45 秒后台保活刷新
auth.fetchLiveDiscuss({ refresh: false });
setInterval(() => {
  if (document.visibilityState === 'visible') {
    auth.fetchLiveDiscuss({ refresh: false });
  }
}, 45000);

const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
if (isLocal) {
  window.__zPump = (steps = 1, dt = 1 / 30) => {
    for (let i = 0; i < steps; i++) frame(last + (i + 1) * dt * 1000);
    return true;
  };
  window.__zShot = () => canvas.toDataURL('image/jpeg', 0.85);
  window.__zDebug = { world, systems, ui, oyster, auth, skinui };
}
