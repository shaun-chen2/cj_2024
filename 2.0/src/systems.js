// 核心数值与进度系统：
//  - 两大核心数值：犇气（大厅内能量，局内独立另算）、RP（全服排名与消费通用积分，支持负数且无上下限）
//  - Day 天数与每日剧情：不随自然日期或昼夜滑块跳变，必须完成当日全部剧情后手动点击「下一天」推进
//  - 皮肤三等级（普通 / 限定 / 神明）：普通皮肤碎片任务/等待 100% 确定性免费可得，亦可用 RP 购买碎片；限定与神明支持专属折扣（如 0 折）
//  - UID 0 全无限账号支持

import { SKINS, getSkin } from './characters/skins.js';

const SAVE_KEY = 'stickman.save2';

export const PET_INFO = {
  melon: {
    name: '瓜球',
    tiers: [
      { n: '小瓜球', rate: 1, color: 0x8fe06a, size: 0.16 },
      { n: '大瓜球', rate: 3, color: 0x5cc24e, size: 0.24 },
      { n: '千年大瓜球', rate: 10, color: 0x4aa3e0, size: 0.34 },
      { n: '万年大瓜球', rate: 25, color: 0xffd24a, size: 0.46 },
    ],
  },
  oyster: {
    name: '生蚝',
    tiers: [
      { n: '小蚝球', rate: 2, color: 0xb9a88f, size: 0.16 },
      { n: '生蚝精', rate: 6, color: 0x7fd6a0, size: 0.22 },
      { n: '千年生蚝精', rate: 16, color: 0x6fb8ff, size: 0.3 },
      { n: '万年生蚝精', rate: 40, color: 0xffc23a, size: 0.4 },
    ],
  },
};

export const SEED_COST = 10; // 盲盒种子（RP）
export const OYSTER_COST = 5; // 抓生蚝开场费（RP）
export const MELON_ODDS = [0.5, 0.25, 0.125, 0.105, 0.02];
export const OYSTER_ODDS = [0.55, 0.25, 0.13, 0.07];
export const OYSTER_BONUS = [2, 6, 15, 35]; // 抓上来立刻到手的 RP

/** 每日剧情章节定义：必须完成当日所有节点才允许手动点击「下一天」 */
export function getDayStory(day) {
  const d = Math.max(1, Math.floor(Number(day) || 1));
  if (d === 1) {
    return {
      day: 1,
      title: '初入码力王朝',
      summary: '熟悉中央广场、二楼自习室与人间步行街的第一天日常。',
      steps: [
        { id: 'plaza_chronicle', text: '在中央广场「王朝纪事碑」翻阅今日卷宗（按 E 互动）' },
        { id: 'visit_study', text: '登上步行街东侧楼梯，进入二楼「码力王国自习室」' },
        { id: 'street_shop', text: '在步行街任意店铺消费或体验一次商品互动' },
      ],
    };
  }
  if (d === 2) {
    return {
      day: 2,
      title: '白羽暗流与南湖微风',
      summary: '步行街店后似乎藏着透明围栏，南边的湖畔码头也正热闹。',
      steps: [
        { id: 'plaza_chronicle', text: '在中央广场「王朝纪事碑」签到开启第 2 日剧情' },
        { id: 'poultry_peek', text: '穿过「鸡鸭鹅」店后的透明软帘，踏入后院透明围栏一次' },
        { id: 'lake_visit', text: '前往南侧湖畔码头吹风或垂钓一次生蚝' },
      ],
    };
  }
  if (d === 3) {
    return {
      day: 3,
      title: '试炼锋芒与东境税影',
      summary: '去北端靶场活动筋骨，再去东边魔界边缘探探 CCF 的虚实。',
      steps: [
        { id: 'plaza_chronicle', text: '在中央广场「王朝纪事碑」查阅第 3 日檄文' },
        { id: 'trial_hit', text: '在北侧试炼场用技能（F / Q）命中一次稻草人靶子' },
        { id: 'magic_scout', text: '踏入东侧「魔界 · CCF领地」侦察一次' },
      ],
    };
  }
  if (d === 4) {
    return {
      day: 4,
      title: '仙谷灵韵与万家灯火',
      summary: '在西侧仙境与南侧居民小区之间度过惬意的一天。',
      steps: [
        { id: 'plaza_chronicle', text: '在中央广场「王朝纪事碑」开启第 4 日手记' },
        { id: 'fairy_visit', text: '前往西侧「仙境」漫步或捕捉一只野生灵宠' },
        { id: 'home_visit', text: '进入居民小区任意一栋小屋看看家具或生态管' },
      ],
    };
  }
  const cycle = (d - 5) % 3;
  if (cycle === 0) {
    return {
      day: d,
      title: `冲奖日常 · 第 ${d} 日备赛`,
      summary: '赛前冲刺阶段，保持手感与体能缺一不可。',
      steps: [
        { id: 'plaza_chronicle', text: `在中央广场「王朝纪事碑」确认第 ${d} 日日程` },
        { id: 'visit_study', text: '前往二楼「码力王国自习室」巡视机房' },
        { id: 'trial_hit', text: '前往北端试炼场击打一次稻草人活动筋骨' },
      ],
    };
  }
  if (cycle === 1) {
    return {
      day: d,
      title: `冲奖日常 · 第 ${d} 日巡礼`,
      summary: '逛街补给、湖边散心，劳逸结合才能走得更远。',
      steps: [
        { id: 'plaza_chronicle', text: `在中央广场「王朝纪事碑」确认第 ${d} 日日程` },
        { id: 'street_shop', text: '在步行街任意店铺互动或补给一次' },
        { id: 'lake_visit', text: '前往南侧湖畔区域巡游散心' },
      ],
    };
  }
  return {
    day: d,
    title: `冲奖日常 · 第 ${d} 日奇遇`,
    summary: '在仙境、魔界与人间之间留下新的足迹。',
    steps: [
      { id: 'plaza_chronicle', text: `在中央广场「王朝纪事碑」确认第 ${d} 日日程` },
      { id: 'fairy_visit', text: '探访西侧「仙境」呼吸灵气' },
      { id: 'home_visit', text: '回居民小区小屋歇脚片刻' },
    ],
  };
}

class Systems {
  constructor() {
    this.uid = null;
    this.su = false;
    this.discount = 10; // 10 = 原价，0 = 0折（免费）

    this.benqi = 100;
    this.maxBenqi = 100;
    this.rp = 20; // 无上限、无下限（可为负数）
    this.rpRev = 0; // 超管赠送版本号，防止在途旧存档覆盖超管最新发放的 RP

    this.day = 1;
    this.storyDone = [];

    this.pets = []; // { kind, tier }
    this.unlockedSkins = ['qzl'];
    this.shards = { qzl: [true, true, true] };
    this.flags = {};

    this.acc = 0;
    this.magicT = 0;
    this.magicFirstTax = true;
    this.magicTaxedThisVisit = false;
    this._dirty = false;
    this._saveT = 0;
    this._cloudTimer = null;

    this.onTax = null;
    this.onCloudSave = null;
    this.onExternalSync = null;
    this.onChange = null;
    this.onStoryProgress = null;
    this.onShardUnlocked = null;

    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (s) this._loadObject(s);
    } catch {
      /* fresh start */
    }
    this._checkWaitShards({ silent: true });
  }

  /** UID 0 拥有所有数值与物品无限量特权 */
  get isInfinite() {
    return this.uid === 0;
  }

  setIdentity(profile) {
    if (!profile) {
      this.uid = null;
      this.su = false;
      this.discount = 10;
    } else {
      this.uid = Number(profile.uid);
      this.su = Boolean(profile.su || profile.admin || this.uid === 0 || this.uid === 3 || this.uid === 4);
      if (Number.isFinite(Number(profile.discount))) {
        this.discount = Math.max(0, Math.min(10, Number(profile.discount)));
      } else {
        this.discount = this.su ? 0 : 10;
      }
      if (this.su && profile.discount === undefined) this.discount = 0;
    }
    this.onChange?.();
  }

  _loadObject(s) {
    if (!s || typeof s !== 'object') return;
    if (Number.isFinite(Number(s.benqi))) this.benqi = Math.max(0, Math.min(this.maxBenqi, Number(s.benqi)));
    // RP 无上限、无下限，完整保留正负数
    if (Number.isFinite(Number(s.rp))) this.rp = Number(s.rp);
    if (Number.isFinite(Number(s.rpRev))) this.rpRev = Math.max(0, Math.floor(Number(s.rpRev)));
    if (Number.isFinite(Number(s.day))) this.day = Math.max(1, Math.floor(Number(s.day)));
    if (Array.isArray(s.storyDone)) this.storyDone = s.storyDone.filter((x) => typeof x === 'string').slice(0, 16);
    if (Array.isArray(s.pets)) {
      this.pets = s.pets
        .filter((p) => p && PET_INFO[p.kind] && PET_INFO[p.kind].tiers[p.tier])
        .map((p) => ({ kind: p.kind, tier: Number(p.tier) }));
    }
    if (Array.isArray(s.unlockedSkins)) {
      const set = new Set(['qzl']);
      for (const id of s.unlockedSkins) if (getSkin(id)) set.add(id);
      this.unlockedSkins = Array.from(set);
    }
    if (s.shards && typeof s.shards === 'object') {
      const clean = { qzl: [true, true, true] };
      for (const [k, arr] of Object.entries(s.shards)) {
        if (Array.isArray(arr) && getSkin(k)) clean[k] = [Boolean(arr[0]), Boolean(arr[1]), Boolean(arr[2])];
      }
      this.shards = clean;
    }
    if (s.flags && typeof s.flags === 'object') {
      this.flags = { ...s.flags };
    }
  }

  /** 退出登录或会话失效时清空本地内存与缓存，避免前一个账号的数据串入新注册账号 */
  resetForLogout() {
    if (this._cloudTimer) {
      clearTimeout(this._cloudTimer);
      this._cloudTimer = null;
    }
    this.uid = null;
    this.su = false;
    this.discount = 10;
    this.benqi = 100;
    this.rp = 20;
    this.rpRev = 0;
    this.day = 1;
    this.storyDone = [];
    this.pets = [];
    this.unlockedSkins = ['qzl'];
    this.shards = { qzl: [true, true, true] };
    this.flags = {};
    this.acc = 0;
    this.magicT = 0;
    this.magicFirstTax = true;
    this.magicTaxedThisVisit = false;
    this._dirty = false;
    try {
      localStorage.removeItem(SAVE_KEY);
      localStorage.removeItem('stickman.equippedSkin');
    } catch {
      /* ignore */
    }
    this.onChange?.();
  }

  _cleanRp(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    return Math.abs(n) >= 1e11 ? n : Math.round(n * 100) / 100;
  }

  serialize() {
    return {
      benqi: this.isInfinite ? this.maxBenqi : Math.round(this.benqi * 10) / 10,
      rp: this.isInfinite ? 999999999 : this._cleanRp(this.rp),
      rpRev: this.rpRev,
      day: this.day,
      storyDone: this.storyDone,
      pets: this.pets,
      unlockedSkins: this.unlockedSkins,
      shards: this.shards,
      flags: this.flags,
    };
  }

  save({ immediate = false, skipCloud = false } = {}) {
    const data = this.serialize();
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      this._dirty = false;
    } catch {
      /* session only */
    }
    this.onChange?.();
    if (skipCloud) {
      if (this._cloudTimer) {
        clearTimeout(this._cloudTimer);
        this._cloudTimer = null;
      }
      return;
    }
    if (this.onCloudSave) {
      if (immediate) {
        if (this._cloudTimer) {
          clearTimeout(this._cloudTimer);
          this._cloudTimer = null;
        }
        this.onCloudSave(data, { keepalive: true });
      } else if (!this._cloudTimer) {
        this._cloudTimer = setTimeout(() => {
          this._cloudTimer = null;
          this.onCloudSave?.(this.serialize(), { keepalive: false });
        }, 1500);
      }
    }
  }

  applyCloudSave(s) {
    if (!s || typeof s !== 'object') return;
    if (this._cloudTimer) {
      clearTimeout(this._cloudTimer);
      this._cloudTimer = null;
    }
    this._loadObject(s);
    this._checkWaitShards({ silent: true });
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.serialize()));
      this._dirty = false;
    } catch {
      /* ignore */
    }
    this.onExternalSync?.(s);
    this.onChange?.();
  }

  /* ---------- RP / 犇气 操作 ---------- */

  canAffordRp(cost) {
    const c = Math.max(0, Number(cost) || 0);
    if (this.isInfinite || c <= 0) return true;
    return this.rp >= c;
  }

  spendRp(cost) {
    const c = Math.max(0, Number(cost) || 0);
    if (c <= 0 || this.isInfinite) return true;
    if (this.rp < c) return false;
    this.rp = this._cleanRp(this.rp - c);
    this.save();
    return true;
  }

  /** 接收超管赠送/扣除的 RP（可正可负，无上限、无下限，同步 rpRev 防止旧请求回写覆盖） */
  applyServerRp(nextRp, nextRpRev = undefined) {
    const n = Number(nextRp);
    if (!Number.isFinite(n)) return;
    if (Number.isFinite(Number(nextRpRev))) {
      this.rpRev = Math.max(this.rpRev, Math.floor(Number(nextRpRev)));
    }
    if (!this.isInfinite) this.rp = n;
    this.save({ skipCloud: true });
  }

  spendBenqi(cost) {
    const c = Math.max(0, Number(cost) || 0);
    if (c <= 0 || this.isInfinite) return true;
    if (this.benqi < c) return false;
    this.benqi = Math.max(0, this.benqi - c);
    this._dirty = true;
    this.onChange?.();
    return true;
  }

  addBenqi(amount) {
    if (this.isInfinite) {
      this.benqi = this.maxBenqi;
      return;
    }
    this.benqi = Math.max(0, Math.min(this.maxBenqi, this.benqi + (Number(amount) || 0)));
    this._dirty = true;
    this.onChange?.();
  }

  /** Total RP per minute across all pets. */
  get rate() {
    let r = 0;
    for (const p of this.pets) r += PET_INFO[p.kind].tiers[p.tier].rate;
    return r;
  }

  update(dt, ev = {}) {
    if (!this.isInfinite && this.benqi < this.maxBenqi) {
      const before = Math.floor(this.benqi);
      this.benqi = Math.min(this.maxBenqi, this.benqi + dt * 3.5);
      if (Math.floor(this.benqi) !== before) {
        this._dirty = true;
        this.onChange?.();
      }
    }

    if (!this.isInfinite) {
      this.acc += (this.rate * dt) / 60;
      if (this.acc >= 0.1) {
        this.rp += this.acc;
        this.acc = 0;
        this._dirty = true;
        this.onChange?.();
      }
    }

    if (this._dirty) {
      this._saveT += dt;
      if (this._saveT >= 4) {
        this._saveT = 0;
        this.save();
      }
    }

    // 魔界 · CCF领地：首次踏入有 5.6 秒边防巡检反应窗口（全程按住 Shift 走位躲怪疾跑或配合美食加速可在首笔税前触碰晶核拿「修正者·碎片①」），之后每 2 秒扣 1 RP
    if (ev.inMagic) {
      this.magicT += dt;
      let step = this.magicFirstTax ? 5.6 : 2.0;
      while (this.magicT >= step) {
        this.magicT -= step;
        this.magicFirstTax = false;
        step = 2.0;
        this.magicTaxedThisVisit = true;
        if (!this.isInfinite) this.rp = this._cleanRp(this.rp - 1);
        this.save();
        this.onTax?.();
      }
    } else {
      this.magicT = 0;
      this.magicFirstTax = true;
      this.magicTaxedThisVisit = false;
    }
  }

  /* ---------- Day 与每日剧情 ---------- */

  currentStory() {
    const ch = getDayStory(this.day);
    const steps = ch.steps.map((st) => ({
      ...st,
      done: this.storyDone.includes(st.id),
    }));
    const doneCount = steps.filter((s) => s.done).length;
    return {
      ...ch,
      steps,
      doneCount,
      totalCount: steps.length,
      allDone: doneCount >= steps.length,
    };
  }

  isStoryComplete() {
    return this.currentStory().allDone;
  }

  completeStoryStep(stepId) {
    const ch = getDayStory(this.day);
    const target = ch.steps.find((s) => s.id === stepId);
    if (!target || this.storyDone.includes(stepId)) return false;
    this.storyDone.push(stepId);
    const state = this.currentStory();
    this.save({ immediate: state.allDone });
    this.onStoryProgress?.({ step: target, state, justCompletedAll: state.allDone });
    return true;
  }

  advanceDay({ force = false } = {}) {
    const st = this.currentStory();
    if (!force && !st.allDone) {
      return {
        ok: false,
        msg: `今日剧情尚未结束（已完成 ${st.doneCount}/${st.totalCount}），完成全部剧情后才能进入下一天！`,
      };
    }
    this.day += 1;
    this.storyDone = [];
    this.benqi = this.maxBenqi;
    if (!this.isInfinite) {
      this.rp += 25;
    }
    const unlockedWait = this._checkWaitShards({ silent: false });
    this.save({ immediate: true });
    return {
      ok: true,
      day: this.day,
      unlockedWait,
      msg: `🌅 进入 Day ${this.day}！每日剧情结算：+25 RP，大厅犇气已回满`,
    };
  }

  /* ---------- 皮肤碎片、操作任务、等待与 RP 购买 ---------- */

  isSkinUnlocked(skinId) {
    const def = getSkin(skinId);
    if (!def) return false;
    if (this.isInfinite || def.unlockedByDefault) return true;
    return this.unlockedSkins.includes(skinId);
  }

  getSkinShards(skinId) {
    const def = getSkin(skinId);
    if (!def || !Array.isArray(def.shards)) return [];
    if (this.isSkinUnlocked(skinId)) return def.shards.map(() => true);
    const cur = this.shards[skinId] || [];
    return def.shards.map((_, i) => Boolean(cur[i]));
  }

  _grantShard(skin, idx, { silent = false } = {}) {
    if (!skin || !Array.isArray(skin.shards) || idx < 0 || idx >= skin.shards.length) return false;
    if (this.isSkinUnlocked(skin.id)) return false;
    if (!Array.isArray(this.shards[skin.id])) this.shards[skin.id] = skin.shards.map(() => false);
    if (this.shards[skin.id][idx]) return false;

    this.shards[skin.id][idx] = true;
    const allOwned = skin.shards.every((_, i) => Boolean(this.shards[skin.id][i]));
    let unlockedSkin = false;
    if (allOwned && !this.unlockedSkins.includes(skin.id)) {
      this.unlockedSkins.push(skin.id);
      unlockedSkin = true;
    }
    this.save({ immediate: true });
    if (!silent) {
      this.onShardUnlocked?.({
        skin,
        shardIndex: idx,
        shard: skin.shards[idx],
        unlockedSkin,
      });
    }
    return true;
  }

  _checkWaitShards({ silent = false } = {}) {
    const gained = [];
    for (const skin of SKINS) {
      if (skin.tier !== 'normal' || !Array.isArray(skin.shards) || this.isSkinUnlocked(skin.id)) continue;
      skin.shards.forEach((sh, idx) => {
        if (sh.kind === 'wait' && this.day >= (sh.waitDay || 1)) {
          if (this._grantShard(skin, idx, { silent })) {
            gained.push({ skin, shardIndex: idx, shard: sh });
          }
        }
      });
    }
    return gained;
  }

  triggerShardEvent(eventKey) {
    let any = false;
    for (const skin of SKINS) {
      if (skin.tier !== 'normal' || !Array.isArray(skin.shards) || this.isSkinUnlocked(skin.id)) continue;
      skin.shards.forEach((sh, idx) => {
        if (sh.event === eventKey) {
          if (this._grantShard(skin, idx, { silent: false })) any = true;
        }
      });
    }
    return any;
  }

  /** 花费 RP 直接买下某块普通皮肤碎片 */
  buyShard(skinId, idx) {
    const skin = getSkin(skinId);
    if (!skin || skin.tier !== 'normal' || !Array.isArray(skin.shards)) {
      return { ok: false, msg: '该皮肤不支持碎片合成' };
    }
    if (this.isSkinUnlocked(skinId)) return { ok: false, msg: '这款皮肤已经解锁啦' };
    const sh = skin.shards[idx];
    if (!sh) return { ok: false, msg: '碎片编号无效' };
    const cur = this.getSkinShards(skinId);
    if (cur[idx]) return { ok: false, msg: '这块碎片已经拥有了' };
    if (!this.spendRp(sh.cost)) {
      return { ok: false, msg: `RP 不足！购买该碎片需要 ${sh.cost} RP` };
    }
    this._grantShard(skin, idx, { silent: true });
    const unlocked = this.isSkinUnlocked(skinId);
    return {
      ok: true,
      unlocked,
      msg: unlocked
        ? `🎉 集齐全部碎片！已解锁普通皮肤「${skin.name}」`
        : `已花费 ${this.isInfinite ? 0 : sh.cost} RP 购入「${skin.name} · 碎片 ${idx + 1}」`,
    };
  }

  /** 计算限定 / 神明皮肤折后 RP 价格（discount=0 即 0折=0 RP） */
  getEffectiveSkinPrice(skinOrId) {
    const skin = typeof skinOrId === 'string' ? getSkin(skinOrId) : skinOrId;
    if (!skin || skin.tier === 'normal') return 0;
    if (this.isInfinite || this.discount <= 0) return 0;
    return Math.max(0, Math.round((skin.priceCoin || 0) * (this.discount / 10)));
  }

  buyPremiumSkin(skinId) {
    const skin = getSkin(skinId);
    if (!skin || skin.tier === 'normal') {
      return { ok: false, msg: '该皮肤不是限定、神明或终极 BOSS 皮肤' };
    }
    if (this.isSkinUnlocked(skinId)) return { ok: false, msg: '已经拥有该皮肤' };
    const price = this.getEffectiveSkinPrice(skin);
    if (!this.spendRp(price)) {
      return { ok: false, msg: `RP 不足！需要 ${price} RP` };
    }
    if (!this.unlockedSkins.includes(skinId)) this.unlockedSkins.push(skinId);
    this.save({ immediate: true });
    const discTag = this.discount <= 0 ? '（0 折特权免费领取！）' : this.discount < 10 ? `（${this.discount} 折优惠）` : '';
    return {
      ok: true,
      price,
      msg: `✨ 已解锁${skin.type}皮肤「${skin.name}」${discTag}`,
    };
  }

  /* ---------- 宠物抽取（RP 消费） ---------- */

  roll(weights) {
    let x = Math.random();
    for (let i = 0; i < weights.length; i++) {
      x -= weights[i];
      if (x < 0) return i;
    }
    return weights.length - 1;
  }

  buySeed() {
    if (!this.spendRp(SEED_COST)) {
      return { ok: false, msg: `RP 不够啦，买神秘种子需要 ${SEED_COST} RP` };
    }
    this.completeStoryStep('street_shop');
    const t = this.roll(MELON_ODDS);
    if (t >= 4) return { ok: true, pet: null, msg: `种子坏了……（-${this.isInfinite ? 0 : SEED_COST} RP）` };
    const pet = { kind: 'melon', tier: t };
    this.pets.push(pet);
    this.save();
    return { ok: true, pet, msg: `种出了 ${PET_INFO.melon.tiers[t].n}！已放进家里的生态管` };
  }

  addPet(kind, tier) {
    const pet = { kind, tier };
    this.pets.push(pet);
    this.save();
    return pet;
  }

  removePet(idx) {
    if (idx < 0 || idx >= this.pets.length) return null;
    return this.pets.splice(idx, 1)[0];
  }
}

export const systems = new Systems();
