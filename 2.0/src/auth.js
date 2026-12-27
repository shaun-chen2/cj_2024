// 账号与特权认证系统（云端优先 + 本地离线兜底）：
//  - 支持全服唯一 UID 分配、犇气/RP（无上下限）/Day/皮肤碎片云存档同步
//  - 支持 UID 0 无限总库账号切换、超管（SU：UID 0 / UID 3 / UID 4）向任意玩家赠送/扣除 RP（可正可负，无上限无下限）及皮肤专属折扣（含 0 折）

import { systems } from './systems.js';

const ACCOUNTS_KEY = 'cj2024.accounts';
const SESSION_KEY = 'cj2024.session';
const TOKEN_KEY = 'cj2024.token';
const CLOUD_PROFILE_KEY = 'cj2024.cloudProfile';
const SU_RETURN_KEY = 'cj2024.suReturn';

const PHONE_RE = /^1[3-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UID_RE = /^\d+$/;
const DEFAULT_SU_UIDS = new Set([0, 3, 4]);

export const METHODS = {
  uid: { label: 'UID', local: true, accountName: 'UID（数字）' },
  phone: { label: '手机号', local: true, accountName: '手机号' },
  email: { label: '邮箱', local: true, accountName: '邮箱' },
};

export const GENDERS = {
  male: '男',
  female: '女',
  other: '其他',
  hidden: '不显示',
};

export function apiBase() {
  const cfg = (typeof window !== 'undefined' && window.GAME_CONFIG) || {};
  return String(cfg.serverUrl || '').replace(/\/+$/, '');
}

async function hash(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('cj2024::' + text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function normalizeProfileFlags(p) {
  if (!p) return null;
  const uid = Number(p.uid);
  const su = Boolean(p.su || p.admin || DEFAULT_SU_UIDS.has(uid));
  p.uid = uid;
  p.su = su;
  p.admin = Boolean(p.admin || su);
  p.infinite = uid === 0;
  if (uid === 0) p.discount = 0;
  else if (!Number.isFinite(Number(p.discount))) p.discount = su ? 0 : 10;
  return p;
}

class Auth {
  constructor() {
    this.data = this._loadLocal();
    this.session = null;
    this.token = null;
    this.cloudProfile = null;
    this.isCloud = false;
    this.onProfileChanged = null;
    this.onSessionSwitched = null;
    this.onLiveDiscuss = null;
    this.liveDiscussCache = null;

    try {
      const tok = localStorage.getItem(TOKEN_KEY);
      const cp = JSON.parse(localStorage.getItem(CLOUD_PROFILE_KEY) || 'null');
      if (tok && cp && cp.uid != null) {
        this.token = tok;
        this.cloudProfile = normalizeProfileFlags(cp);
        this.isCloud = true;
      }
    } catch {
      /* ignore */
    }

    if (!this.isCloud) {
      try {
        const s = JSON.parse(localStorage.getItem(SESSION_KEY));
        if (s && this.data.accounts.some((a) => a.uid === s.uid)) this.session = s;
      } catch {
        /* no session */
      }
    }

    systems.setIdentity(this.profile);
    systems.onCloudSave = (payload, opts) => {
      this.syncSave(payload, opts);
    };
  }

  _loadLocal() {
    try {
      const d = JSON.parse(localStorage.getItem(ACCOUNTS_KEY));
      if (d && Array.isArray(d.accounts)) {
        for (const a of d.accounts) normalizeProfileFlags(a);
        return d;
      }
    } catch {
      /* start fresh */
    }
    return {
      nextUid: 1,
      accounts: [
        { uid: 0, nickname: '至高无限·UID0', method: 'system', admin: true, su: true, infinite: true, discount: 0 },
      ],
    };
  }

  _saveLocal() {
    try {
      localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(this.data));
    } catch {
      /* ignore */
    }
  }

  _saveCloudSession(token, profile) {
    const clean = normalizeProfileFlags({ ...profile });
    this.token = token;
    this.cloudProfile = clean;
    this.isCloud = true;
    this.session = null;
    systems.setIdentity(clean);
    try {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(CLOUD_PROFILE_KEY, JSON.stringify(clean));
      if (clean.skin) localStorage.setItem('stickman.equippedSkin', clean.skin);
    } catch {
      /* session only */
    }
  }

  get profile() {
    if (this.isCloud && this.cloudProfile) return this.cloudProfile;
    if (!this.session) return null;
    const found = this.data.accounts.find((a) => a.uid === this.session.uid) || null;
    return normalizeProfileFlags(found);
  }

  get isSu() {
    const p = this.profile;
    return Boolean(p && (p.su || p.admin || DEFAULT_SU_UIDS.has(Number(p.uid))));
  }

  get hasSuReturn() {
    try {
      const saved = JSON.parse(localStorage.getItem(SU_RETURN_KEY) || 'null');
      return Boolean(saved && (saved.token || saved.localUid != null));
    } catch {
      return false;
    }
  }

  async _api(path, { method = 'GET', body = null, keepalive = false } = {}) {
    const headers = { Accept: 'application/json' };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (body !== null) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${apiBase()}${path}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
      keepalive,
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  }

  async restoreSession() {
    try {
      const url = new URL(window.location.href);
      const urlToken = url.searchParams.get('authToken');
      if (urlToken) {
        this.token = urlToken;
        url.searchParams.delete('authToken');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    } catch {
      /* ignore */
    }

    if (!this.token) {
      systems.setIdentity(this.profile);
      return { ok: Boolean(this.profile), profile: this.profile };
    }

    try {
      const { status, json } = await this._api('/api/auth/me');
      if (status === 200 && json.ok && json.profile) {
        this._saveCloudSession(this.token, json.profile);
        if (json.save) systems.applyCloudSave(json.save);
        return { ok: true, profile: this.cloudProfile, save: json.save, cloud: true };
      }
      if (status === 401) {
        this._clearCloud();
        systems.resetForLogout();
        return { ok: false, expired: true };
      }
    } catch {
      // 保留本地缓存资料先行进入
    }
    systems.setIdentity(this.profile);
    return { ok: Boolean(this.profile), profile: this.profile };
  }

  static validateLocal({ method, account, password, nickname }) {
    if (method === 'uid') {
      if (!UID_RE.test(account)) return 'UID 只能是数字';
    } else if (method === 'phone') {
      if (!PHONE_RE.test(account)) return '手机号格式不对（需要 11 位大陆手机号）';
    } else if (method === 'email') {
      if (!EMAIL_RE.test(account)) return '邮箱格式不对';
    }
    if (typeof password !== 'string' || password.length < 6) return '密码至少 6 位';
    if (nickname !== undefined && (nickname.trim().length < 1 || nickname.trim().length > 12)) return '昵称需要 1~12 个字';
    return null;
  }

  async register({ method, account, password, nickname }) {
    account = account.trim();
    const info = METHODS[method];
    if (!info || !info.local) return { ok: false, msg: '注册方式不对' };
    if (method === 'uid') return { ok: false, msg: 'UID 不能用来注册：请用手机号或邮箱注册，注册后会自动分配 UID' };
    const cleanNick = (nickname || `玩家${Math.floor(Math.random() * 9000 + 1000)}`).trim();
    const err = Auth.validateLocal({ method, account, password, nickname: cleanNick });
    if (err) return { ok: false, msg: err };
    const clientHash = await hash(password);

    let equippedSkin = 'qzl';
    try {
      equippedSkin = localStorage.getItem('stickman.equippedSkin') || 'qzl';
    } catch {
      /* ignore */
    }

    try {
      const { json } = await this._api('/api/auth/register', {
        method: 'POST',
        body: {
          method,
          account,
          hash: clientHash,
          nickname: cleanNick,
          ...systems.serialize(),
          skin: equippedSkin,
        },
      });
      if (!json.ok) return { ok: false, msg: json.msg || '注册失败' };
      this._saveCloudSession(json.token, json.profile);
      if (json.save) systems.applyCloudSave(json.save);
      return { ok: true, profile: this.cloudProfile, save: json.save, msg: json.msg };
    } catch {
      // 退回离线本地模式
    }

    if (this.data.accounts.some((a) => a.account === account)) return { ok: false, msg: '这个账号已经注册过了，直接登录吧' };
    const uid = this.data.nextUid++;
    const isSu = DEFAULT_SU_UIDS.has(uid);
    const user = normalizeProfileFlags({
      uid,
      account,
      method,
      hash: clientHash,
      nickname: cleanNick,
      gender: 'hidden',
      bio: '',
      bioType: 'text',
      su: isSu,
      admin: isSu,
      discount: isSu ? 0 : 10,
      created: Date.now(),
    });
    this.data.accounts.push(user);
    this._saveLocal();
    this._loginLocalAs(user);
    return { ok: true, profile: this.profile, msg: `本地注册成功！UID ${user.uid}${isSu ? '（SU · 0 折特权）' : ''}` };
  }

  async login({ method, account, password }) {
    account = account.trim();
    const info = METHODS[method];
    if (!info || !info.local) return { ok: false, msg: '登录方式不对' };
    if (!account) return { ok: false, msg: `请输入${info.accountName}` };
    if (typeof password !== 'string' || password.length < 6) return { ok: false, msg: '密码至少 6 位' };
    const clientHash = await hash(password);

    try {
      const { json } = await this._api('/api/auth/login', {
        method: 'POST',
        body: { method, account, hash: clientHash },
      });
      if (!json.ok) return { ok: false, msg: json.msg || '账号或密码不对' };
      this._saveCloudSession(json.token, json.profile);
      if (json.save) systems.applyCloudSave(json.save);
      return { ok: true, profile: this.cloudProfile, save: json.save, msg: json.msg };
    } catch {
      // 退回离线本地登录
    }

    let user;
    if (method === 'uid') {
      user = this.data.accounts.find((a) => a.uid === Number(account));
    } else {
      user = this.data.accounts.find((a) => a.account === account && a.method === method);
    }
    const ref = user ? user.hash : await hash('no-such-account');
    if (!user || !user.hash || clientHash !== ref) return { ok: false, msg: '账号或密码不对' };
    this._loginLocalAs(user);
    return { ok: true, profile: this.profile, msg: `欢迎回来，${user.nickname}（UID ${user.uid} · 离线模式）` };
  }

  _loginLocalAs(user) {
    this.isCloud = false;
    this.token = null;
    this.cloudProfile = null;
    this.session = { uid: user.uid, at: Date.now() };
    systems.setIdentity(user);
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(this.session));
    } catch {
      /* ignore */
    }
  }

  async loginWithGitHub() {
    const base = apiBase();
    try {
      const h = await fetch(`${base}/api/health`);
      const j = await h.json();
      if (!j.github) return { ok: false, msg: 'GitHub 登录需在服务端配置 GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET' };
    } catch {
      return { ok: false, msg: '当前无法连接联机服务器' };
    }
    location.href = `${base}/api/auth/github/start`;
    return { ok: true, pending: true };
  }

  applyPrivilegeUpdate(nextProfile) {
    if (!nextProfile) return;
    const clean = normalizeProfileFlags({ ...(this.profile || {}), ...nextProfile });
    if (this.isCloud) {
      this.cloudProfile = clean;
      try { localStorage.setItem(CLOUD_PROFILE_KEY, JSON.stringify(clean)); } catch { /* ignore */ }
    }
    systems.setIdentity(clean);
    this.onProfileChanged?.(clean);
  }

  _pushProfilePatch(patch) {
    if (!this.isCloud || !this.token) return;
    this._api('/api/profile/update', { method: 'POST', body: patch })
      .then(({ json }) => {
        if (json?.ok && json.profile) {
          this.cloudProfile = normalizeProfileFlags(json.profile);
          systems.setIdentity(this.cloudProfile);
          try {
            localStorage.setItem(CLOUD_PROFILE_KEY, JSON.stringify(this.cloudProfile));
          } catch {
            /* ignore */
          }
          this.onProfileChanged?.(this.cloudProfile);
        }
      })
      .catch(() => {});
  }

  setNickname(name) {
    const p = this.profile;
    if (!p) return { ok: false, msg: '还没有登录' };
    const n = name.trim();
    if (n.length < 1 || n.length > 12) return { ok: false, msg: '昵称需要 1~12 个字' };
    p.nickname = n;
    if (this.isCloud) {
      try { localStorage.setItem(CLOUD_PROFILE_KEY, JSON.stringify(p)); } catch { /* ignore */ }
      this._pushProfilePatch({ nickname: n });
    } else {
      this._saveLocal();
    }
    this.onProfileChanged?.(p);
    return { ok: true, profile: p };
  }

  setGender(gender) {
    const p = this.profile;
    if (!p) return { ok: false, msg: '还没有登录' };
    if (!GENDERS[gender]) return { ok: false, msg: '性别选项不对' };
    p.gender = gender;
    if (this.isCloud) {
      try { localStorage.setItem(CLOUD_PROFILE_KEY, JSON.stringify(p)); } catch { /* ignore */ }
      this._pushProfilePatch({ gender });
    } else {
      this._saveLocal();
    }
    return { ok: true, profile: p };
  }

  setBio(bio, type = 'text') {
    const p = this.profile;
    if (!p) return { ok: false, msg: '还没有登录' };
    p.bio = String(bio || '').slice(0, 500);
    p.bioType = type === 'md' ? 'md' : 'text';
    if (this.isCloud) {
      try { localStorage.setItem(CLOUD_PROFILE_KEY, JSON.stringify(p)); } catch { /* ignore */ }
      this._pushProfilePatch({ bio: p.bio, bioType: p.bioType });
    } else {
      this._saveLocal();
    }
    return { ok: true, profile: p };
  }

  setSkin(skin) {
    const p = this.profile;
    if (!p) return;
    p.skin = skin;
    if (this.isCloud) {
      try { localStorage.setItem(CLOUD_PROFILE_KEY, JSON.stringify(p)); } catch { /* ignore */ }
      this._pushProfilePatch({ skin });
    }
  }

  syncSave(partial = {}, { keepalive = false } = {}) {
    if (!this.isCloud || !this.token) return;
    const payload = {
      ...systems.serialize(),
      ...partial,
    };
    this._api('/api/save/sync', { method: 'POST', body: payload, keepalive })
      .then(({ json }) => {
        if (json?.staleRp && Number.isFinite(Number(json.rp))) {
          systems.applyServerRp(json.rp, json.rpRev);
        }
      })
      .catch(() => {});
  }

  async fetchUserProfile(uid) {
    try {
      const { json } = await this._api(`/api/users/${encodeURIComponent(uid)}`);
      if (json?.ok && json.profile) return normalizeProfileFlags(json.profile);
    } catch {
      /* ignore */
    }
    return null;
  }

  async fetchLeaderboard() {
    if (this.isCloud) {
      try {
        const { json } = await this._api('/api/leaderboard');
        if (json?.ok) return json;
      } catch {
        /* fallback */
      }
    }
    const p = this.profile;
    return {
      ok: true,
      root: { uid: 0, nickname: '至高无限·UID0', skin: 'god_gunmu', infinite: true, su: true, online: p?.uid === 0 },
      list: p && p.uid > 0
        ? [{ rank: 1, uid: p.uid, nickname: p.nickname, skin: p.skin || 'qzl', rp: Math.trunc(systems.rp), day: systems.day, su: this.isSu, online: true }]
        : [],
    };
  }

  _loadLocalIssues() {
    const KEY = 'cj2024.issues.v1';
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (Array.isArray(raw) && raw.length) return raw;
    } catch {
      /* ignore */
    }
    const now0 = Date.now();
    return [
      { id: 4, uid: 3, nickname: 'tsq', skin: 'tsq', origType: 'bug', type: 'feature', wasBug: true, title: '掀开透明门帘进去瞬间 45 只鸡鸭鹅飞到脸上', detail: '外面看着风平浪静，一进去漫天飞羽糊脸——系统裁决：雷霆体验核心特性！', created: now0 - 60000 },
      { id: 3, uid: 264, nickname: '电脑刺身', skin: 'dl', origType: 'bug', type: 'feature', wasBug: true, title: '在二楼自习室走路被地板上的插线板电线绊倒了', detail: '不仅摔了个趔趄还冒电火花——系统裁决：老滚木物理引擎特性！', created: now0 - 120000 },
      { id: 2, uid: 4, nickname: 'chen', skin: 'chh', origType: 'bug', type: 'feature', wasBug: true, title: '超管送了 -114514 RP 之后我的排名变成负数了', detail: '没有下限还能扣成负分——系统裁决：正负无界天梯核心特性！', created: now0 - 240000 },
      { id: 1, uid: 255, nickname: '千年生蚝精', skin: 'zah', origType: 'feature', type: 'feature', wasBug: false, title: '东侧魔界每 2 秒自动扣 1 RP 算法税', detail: '你交的不只是钱——MTR8 官方认证特性。', created: now0 - 360000 },
    ];
  }

  applyLiveDiscussPush(payload) {
    if (!payload || !Array.isArray(payload.list)) return;
    this.liveDiscussCache = {
      ok: true,
      meta: payload.meta || { engine: 'D4Vinci/Scrapling', lastSyncAt: Date.now(), total: payload.list.length },
      list: payload.list,
    };
    this.onLiveDiscuss?.(this.liveDiscussCache);
  }

  async fetchLiveDiscuss({ refresh = false } = {}) {
    try {
      const path = refresh ? '/api/discuss/refresh' : '/api/discuss/live';
      const { json } = await this._api(path, { method: refresh ? 'POST' : 'GET' });
      if (json?.ok && Array.isArray(json.list)) {
        this.applyLiveDiscussPush(json);
        return this.liveDiscussCache;
      }
    } catch {
      /* keep cached or fallback */
    }
    return this.liveDiscussCache || { ok: false, meta: { engine: 'D4Vinci/Scrapling', lastSyncAt: 0, total: 0 }, list: [] };
  }

  async fetchIssues() {
    if (this.isCloud) {
      try {
        const { json } = await this._api('/api/issues');
        if (json?.ok && Array.isArray(json.list)) return json;
      } catch {
        /* fallback */
      }
    }
    return { ok: true, openBugs: 0, list: this._loadLocalIssues() };
  }

  async submitIssue({ type = 'bug', title = '', detail = '' } = {}) {
    const cleanTitle = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 64);
    const cleanDetail = String(detail || '').trim().slice(0, 240);
    if (!cleanTitle) return { ok: false, msg: '请先填写 Issue 标题' };
    const wasBug = String(type || '').toLowerCase() === 'bug';
    const p = this.profile;

    if (this.isCloud) {
      try {
        const { json } = await this._api('/api/issues', {
          method: 'POST',
          body: {
            type: wasBug ? 'bug' : 'feature',
            title: cleanTitle,
            detail: cleanDetail,
            nickname: p?.nickname || '热心冒险者',
            skin: p?.skin || 'qzl',
          },
        });
        if (json?.ok) return json;
      } catch {
        /* offline fallback */
      }
    }

    const list = this._loadLocalIssues();
    const nextId = (list.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0) || 0) + 1;
    const item = {
      id: nextId,
      uid: p?.uid ?? 1,
      nickname: p?.nickname || '我',
      skin: p?.skin || 'qzl',
      origType: wasBug ? 'bug' : 'feature',
      type: 'feature',
      wasBug,
      title: cleanTitle,
      detail: cleanDetail,
      created: Date.now(),
    };
    list.unshift(item);
    try {
      localStorage.setItem('cj2024.issues.v1', JSON.stringify(list.slice(0, 60)));
    } catch {
      /* ignore */
    }
    return { ok: true, convertedFromBug: wasBug, openBugs: 0, issue: item };
  }

  /** 超管赠送/扣除任意玩家 RP（可为负数，无上限、无下限） */
  async giftRp({ toUid, amount, note = '' }) {
    if (!this.isSu) return { ok: false, msg: '需要超管（SU / UID 0）权限才能赠送 RP' };
    const targetUid = Number(toUid);
    const amt = Number(amount);
    if (!Number.isInteger(targetUid) || targetUid < 0) return { ok: false, msg: '请输入有效的目标 UID' };
    if (!Number.isFinite(amt) || amt === 0) return { ok: false, msg: '请输入非 0 的 RP 数值（支持正数或负数）' };

    if (this.isCloud && this.token) {
      try {
        const { json } = await this._api('/api/su/gift-rp', {
          method: 'POST',
          body: { toUid: targetUid, amount: amt, note },
        });
        if (json?.ok && targetUid === this.profile?.uid && !systems.isInfinite) {
          systems.applyServerRp(json.rp, json.rpRev);
        }
        return json || { ok: false, msg: '赠送请求失败' };
      } catch {
        return { ok: false, msg: '联机服务器暂不可达' };
      }
    }
    if (targetUid === this.profile?.uid) {
      if (!systems.isInfinite) systems.rp += amt;
      systems.save({ immediate: true });
      const sign = amt >= 0 ? `+${amt}` : `${amt}`;
      return { ok: true, rp: systems.rp, msg: `（离线模式）已对自己发放 ${sign} RP（当前 ${Math.trunc(systems.rp)} RP）` };
    }
    return { ok: false, msg: '离线模式下只能向当前本地玩家发放 RP' };
  }

  async setPrivilege({ toUid, discount, su }) {
    if (!this.isSu) return { ok: false, msg: '需要 SU 权限' };
    if (this.isCloud && this.token) {
      try {
        const { json } = await this._api('/api/su/set-privilege', {
          method: 'POST',
          body: { toUid: Number(toUid), discount: Number(discount), su },
        });
        if (json?.ok && Number(toUid) === this.profile?.uid && json.profile) {
          this.applyPrivilegeUpdate(json.profile);
        }
        return json || { ok: false, msg: '操作失败' };
      } catch {
        return { ok: false, msg: '联机服务器暂不可达' };
      }
    }
    if (Number(toUid) === this.profile?.uid) {
      const p = this.profile;
      p.discount = Number(discount);
      systems.setIdentity(p);
      this._saveLocal();
      return { ok: true, msg: `已将本地折扣设为 ${discount <= 0 ? '0 折' : `${discount} 折`}` };
    }
    return { ok: false, msg: '离线模式下无法修改其他远程玩家' };
  }

  async switchToUid0() {
    if (!this.isSu) return { ok: false, msg: '仅 SU 账号可切入 UID 0' };
    if (this.profile?.uid === 0) return { ok: false, msg: '当前已经是 UID 0（无限账号）啦' };

    systems.save({ immediate: true });
    try {
      localStorage.setItem(
        SU_RETURN_KEY,
        JSON.stringify({
          isCloud: this.isCloud,
          token: this.token,
          profile: this.profile,
          localUid: this.session?.uid ?? null,
          localSave: systems.serialize(),
        }),
      );
    } catch {
      /* ignore */
    }

    if (this.isCloud && this.token) {
      try {
        const { json } = await this._api('/api/su/assume-uid0', { method: 'POST' });
        if (!json?.ok) return { ok: false, msg: json?.msg || '切入 UID 0 失败' };
        this._saveCloudSession(json.token, json.profile);
        if (json.save) systems.applyCloudSave(json.save);
        this.onProfileChanged?.(this.profile);
        this.onSessionSwitched?.(this.profile);
        return json;
      } catch {
        return { ok: false, msg: '连接联机服务器失败' };
      }
    }

    const root = this.data.accounts.find((a) => a.uid === 0) || { uid: 0, nickname: '至高无限·UID0', method: 'system', admin: true, su: true, infinite: true, discount: 0 };
    this._loginLocalAs(root);
    this.onProfileChanged?.(this.profile);
    this.onSessionSwitched?.(this.profile);
    return { ok: true, profile: this.profile, msg: '⚡ 已切入 UID 0（全无限总库账号）！' };
  }

  async switchBackFromUid0() {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(SU_RETURN_KEY) || 'null');
    } catch {
      saved = null;
    }
    if (!saved) return { ok: false, msg: '没有找到可切回的原 SU 会话，请退出后重新登录' };
    try { localStorage.removeItem(SU_RETURN_KEY); } catch { /* ignore */ }

    if (saved.isCloud && saved.token && saved.profile) {
      this._saveCloudSession(saved.token, saved.profile);
      await this.restoreSession();
      this.onProfileChanged?.(this.profile);
      this.onSessionSwitched?.(this.profile);
      return { ok: true, profile: this.profile, msg: `已切回 ${this.profile.nickname}（UID ${this.profile.uid} · SU）` };
    }

    const user = this.data.accounts.find((a) => a.uid === saved.localUid);
    if (user) {
      this._loginLocalAs(user);
      if (saved.localSave) systems.applyCloudSave(saved.localSave);
      this.onProfileChanged?.(this.profile);
      this.onSessionSwitched?.(this.profile);
      return { ok: true, profile: this.profile, msg: `已切回 ${user.nickname}（UID ${user.uid}）` };
    }
    return { ok: false, msg: '原本地账号不存在' };
  }

  _clearCloud() {
    this.token = null;
    this.cloudProfile = null;
    this.isCloud = false;
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(CLOUD_PROFILE_KEY);
    } catch {
      /* ignore */
    }
  }

  logout() {
    if (this.isCloud && this.token) {
      this._api('/api/auth/logout', { method: 'POST', keepalive: true }).catch(() => {});
    }
    this._clearCloud();
    this.session = null;
    systems.resetForLogout();
    try {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(SU_RETURN_KEY);
    } catch {
      /* ignore */
    }
  }
}

export const auth = new Auth();
