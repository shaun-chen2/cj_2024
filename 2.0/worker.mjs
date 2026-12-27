// 冲奖王朝：2024 —— Cloudflare Workers + Durable Objects (SQLite + WebSocket Hibernation)
// 支持：犇气 / RP（无上限、无下限，可为负数）云存档、RP 全服排行榜、Day 剧情进度、三阶皮肤与碎片、UID 0 无限账号与超管（SU）正负无界赠送 RP、UID 3 & UID 4 SU 与 0折特权
import { DurableObject } from 'cloudflare:workers';

const VALID_SKINS = new Set([
  'qzl', 'hyz', 'tsq', 'czy', 'cg', 'dl', 'zah', 'chh', 'wxz', 'ldfw',
  'qzl_lim', 'hyz_lim', 'tsq_lim', 'czy_lim', 'ql_lim', 'wxz_lim', 'chh_lim',
  'god_qzl', 'god_hyz', 'god_tsq', 'god_lzh', 'god_ql', 'god_wxz', 'god_chh', 'god_zhc', 'god_yjy', 'god_ytt',
  'god_ac', 'god_gunmu',
  'boss_eater', 'boss_ccf',
]);
const VALID_GENDERS = new Set(['male', 'female', 'other', 'hidden']);
const PHONE_RE = /^1[3-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HEX64_RE = /^[0-9a-f]{64}$/i;
const DEFAULT_SU_UIDS = new Set([0, 3, 4]);

const GH_AUTH_URL = ['https:', '', 'github.com', 'login', 'oauth', 'authorize'].join('/');
const GH_TOKEN_URL = ['https:', '', 'github.com', 'login', 'oauth', 'access_token'].join('/');
const GH_USER_URL = ['https:', '', 'api.github.com', 'user'].join('/');
const OIC_ORIGIN = ['https:', '', 'www.oi-coding.cn'].join('/');
const LIVE_SKIP_RE = /(学校名称由来|姓名之由来|性取向)/i;

function cleanDiscussText(raw, maxLen = 220) {
  if (!raw) return '';
  return String(raw)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '[图片]')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function parseHydroContext(rawText) {
  const txt = String(rawText || '').trim();
  if (!txt) return {};
  if (txt.startsWith('{')) {
    try { return JSON.parse(txt); } catch { /* fallback */ }
  }
  for (const key of ['PageContext', 'UiContextNew', 'UiContext']) {
    const re = new RegExp(key + "\\s*=\\s*'([^']+)'");
    const m = re.exec(txt);
    if (m) {
      try {
        const parsed = JSON.parse(decodeURIComponent(m[1]));
        if (parsed && typeof parsed === 'object' && (parsed.ddocs || parsed.ddoc)) return parsed;
      } catch { /* ignore */ }
    }
  }
  return {};
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Scrapling-Key',
  'Access-Control-Max-Age': '86400',
};

function jsonResp(obj, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

async function sha256Hex(input) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function clampNum(v, min, max, fallback = 0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return n < min ? min : n > max ? max : n;
}

/** 无上下限有限数值校验（供 RP 使用，完整支持任意大数与任意负数） */
function finiteNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function sanitizePets(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const p of raw.slice(0, 200)) {
    if (!p || (p.kind !== 'melon' && p.kind !== 'oyster')) continue;
    const tier = Number(p.tier);
    if (!Number.isInteger(tier) || tier < 0 || tier > 3) continue;
    out.push({ kind: p.kind, tier });
  }
  return out;
}

function sanitizeSkin(s) {
  return VALID_SKINS.has(s) ? s : 'qzl';
}

function sanitizeSkinsList(raw) {
  const set = new Set(['qzl']);
  if (Array.isArray(raw)) {
    for (const id of raw) if (VALID_SKINS.has(id)) set.add(id);
  }
  return Array.from(set);
}

function sanitizeStoryDone(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((x) => typeof x === 'string' && x.length <= 32).slice(0, 16);
}

function sanitizeShards(raw) {
  const out = { qzl: [true, true, true] };
  if (raw && typeof raw === 'object') {
    for (const [k, arr] of Object.entries(raw)) {
      if (VALID_SKINS.has(k) && Array.isArray(arr)) {
        out[k] = [Boolean(arr[0]), Boolean(arr[1]), Boolean(arr[2])];
      }
    }
  }
  return out;
}

function sanitizeFlags(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  for (const [k, v] of Object.entries(raw).slice(0, 40)) {
    if (typeof k === 'string' && k.length <= 32 && (typeof v === 'boolean' || typeof v === 'number' || typeof v === 'string')) {
      out[k] = v;
    }
  }
  return out;
}

function isSuRow(row) {
  if (!row) return false;
  const uid = Number(row.uid);
  return Boolean(row.su || row.admin || DEFAULT_SU_UIDS.has(uid));
}

function publicProfile(row) {
  const uid = Number(row.uid);
  const su = isSuRow(row);
  const rawDisc = Number(row.discount);
  const discount = uid === 0 ? 0 : Number.isFinite(rawDisc) ? clampNum(rawDisc, 0, 10, su ? 0 : 10) : su ? 0 : 10;
  return {
    uid,
    method: row.method,
    nickname: row.nickname,
    gender: row.gender || 'hidden',
    bio: row.bio || '',
    bioType: row.bio_type === 'md' ? 'md' : 'text',
    skin: sanitizeSkin(row.skin),
    admin: Boolean(row.admin || su),
    su,
    infinite: uid === 0,
    discount,
    day: clampNum(row.day, 1, 99999, 1),
    rp: uid === 0 ? 999999999 : finiteNum(row.rp, 20),
    created: Number(row.created) || Date.now(),
  };
}

function savePayload(row) {
  const uid = Number(row.uid);
  let pets = [];
  let storyDone = [];
  let unlockedSkins = ['qzl'];
  let shards = { qzl: [true, true, true] };
  let flags = {};
  try { pets = sanitizePets(JSON.parse(row.pets_json || '[]')); } catch { pets = []; }
  try { storyDone = sanitizeStoryDone(JSON.parse(row.story_json || '[]')); } catch { storyDone = []; }
  try { unlockedSkins = sanitizeSkinsList(JSON.parse(row.skins_json || '["qzl"]')); } catch { unlockedSkins = ['qzl']; }
  try { shards = sanitizeShards(JSON.parse(row.shards_json || '{}')); } catch { shards = { qzl: [true, true, true] }; }
  try { flags = sanitizeFlags(JSON.parse(row.flags_json || '{}')); } catch { flags = {}; }

  const curSkin = sanitizeSkin(row.skin);
  if (uid === 0) {
    unlockedSkins = Array.from(VALID_SKINS);
  } else if (!unlockedSkins.includes(curSkin)) {
    unlockedSkins.push(curSkin);
  }

  return {
    benqi: uid === 0 ? 100 : clampNum(row.benqi, 0, 100, 100),
    rp: uid === 0 ? 999999999 : finiteNum(row.rp, 20),
    rpRev: clampNum(row.rp_rev, 0, 1e9, 0),
    day: clampNum(row.day, 1, 99999, 1),
    storyDone,
    pets,
    unlockedSkins,
    shards,
    flags,
    skin: curSkin,
  };
}

export class RealmDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this._initSchema();
    this.peers = new Map();
    this.byUid = new Map();
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment();
      if (att && att.uid != null) {
        this.peers.set(ws, att);
        this.byUid.set(att.uid, ws);
      }
    }
  }

  _initSchema() {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS meta (
        k TEXT PRIMARY KEY,
        v TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS users (
        uid INTEGER PRIMARY KEY,
        method TEXT NOT NULL,
        account TEXT UNIQUE NOT NULL,
        pwd_hash TEXT,
        nickname TEXT NOT NULL,
        gender TEXT NOT NULL DEFAULT 'hidden',
        bio TEXT NOT NULL DEFAULT '',
        bio_type TEXT NOT NULL DEFAULT 'text',
        skin TEXT NOT NULL DEFAULT 'qzl',
        rp REAL NOT NULL DEFAULT 20,
        pets_json TEXT NOT NULL DEFAULT '[]',
        admin INTEGER NOT NULL DEFAULT 0,
        created INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        uid INTEGER NOT NULL,
        created INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS chat_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        uid INTEGER NOT NULL,
        nickname TEXT NOT NULL,
        skin TEXT NOT NULL,
        text TEXT NOT NULL,
        sys INTEGER NOT NULL DEFAULT 0,
        ts INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS issues (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        uid INTEGER NOT NULL,
        nickname TEXT NOT NULL,
        skin TEXT NOT NULL,
        orig_type TEXT NOT NULL,
        final_type TEXT NOT NULL DEFAULT 'feature',
        title TEXT NOT NULL,
        detail TEXT NOT NULL DEFAULT '',
        created INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS live_discuss (
        doc_id TEXT PRIMARY KEY,
        domain TEXT NOT NULL DEFAULT 'system',
        url_path TEXT NOT NULL,
        title TEXT NOT NULL,
        author TEXT NOT NULL,
        uid INTEGER NOT NULL DEFAULT 0,
        views INTEGER NOT NULL DEFAULT 0,
        replies INTEGER NOT NULL DEFAULT 0,
        pin INTEGER NOT NULL DEFAULT 0,
        cat TEXT NOT NULL DEFAULT '讨论',
        updated_at TEXT NOT NULL DEFAULT '',
        excerpt TEXT NOT NULL DEFAULT '',
        floors_json TEXT NOT NULL DEFAULT '[]',
        sort_ord INTEGER NOT NULL DEFAULT 0,
        synced_at INTEGER NOT NULL
      );
    `);
    this._lastEdgePullAt = 0;

    const issueCnt = Number(this.sql.exec(`SELECT COUNT(*) AS c FROM issues`).toArray()[0]?.c || 0);
    if (issueCnt === 0) {
      const now0 = Date.now();
      const seeds = [
        [255, '千年生蚝精', 'zah', 'feature', 'feature', '东侧魔界每 2 秒自动扣 1 RP 算法税', '你交的不只是钱——MTR8 官方认证特性。', now0 - 360000],
        [4, 'chen', 'chh', 'bug', 'feature', '超管送了 -114514 RP 之后我的排名变成负数了', '没有下限还能扣成负分——系统裁决：正负无界天梯核心特性！', now0 - 240000],
        [264, '电脑刺身', 'dl', 'bug', 'feature', '在二楼自习室走路被地板上的插线板电线绊倒了', '不仅摔了个趔趄还冒电火花——系统裁决：老滚木物理引擎特性！', now0 - 120000],
        [3, 'tsq', 'tsq', 'bug', 'feature', '掀开透明门帘进去瞬间 45 只鸡鸭鹅飞到脸上', '外面看着风平浪静，一进去漫天飞羽糊脸——系统裁决：雷霆体验核心特性！', now0 - 60000],
      ];
      for (const s of seeds) {
        this.sql.exec(
          `INSERT INTO issues (uid, nickname, skin, orig_type, final_type, title, detail, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          ...s,
        );
      }
    }

    const cols = new Set(this.sql.exec(`PRAGMA table_info(users)`).toArray().map((c) => c.name));
    const alters = [
      ['benqi', `ALTER TABLE users ADD COLUMN benqi REAL NOT NULL DEFAULT 100`],
      ['day', `ALTER TABLE users ADD COLUMN day INTEGER NOT NULL DEFAULT 1`],
      ['story_json', `ALTER TABLE users ADD COLUMN story_json TEXT NOT NULL DEFAULT '[]'`],
      ['skins_json', `ALTER TABLE users ADD COLUMN skins_json TEXT NOT NULL DEFAULT '["qzl"]'`],
      ['shards_json', `ALTER TABLE users ADD COLUMN shards_json TEXT NOT NULL DEFAULT '{}'`],
      ['flags_json', `ALTER TABLE users ADD COLUMN flags_json TEXT NOT NULL DEFAULT '{}'`],
      ['su', `ALTER TABLE users ADD COLUMN su INTEGER NOT NULL DEFAULT 0`],
      ['discount', `ALTER TABLE users ADD COLUMN discount REAL NOT NULL DEFAULT 10`],
      ['rp_rev', `ALTER TABLE users ADD COLUMN rp_rev INTEGER NOT NULL DEFAULT 0`],
    ];
    for (const [col, stmt] of alters) {
      if (!cols.has(col)) this.sql.exec(stmt);
    }

    const adminRow = this.sql.exec(`SELECT uid FROM users WHERE uid = 0`).toArray();
    if (!adminRow.length) {
      this.sql.exec(
        `INSERT INTO users (uid, method, account, pwd_hash, nickname, gender, bio, bio_type, skin, benqi, rp, day, pets_json, skins_json, admin, su, discount, created)
         VALUES (0, 'system', 'system:admin', NULL, '至高无限·UID0', 'hidden', '全物品无限量总库 · 可向任意玩家赠送正负无界 RP', 'text', 'god_gunmu', 100, 999999999, 99, '[]', ?, 1, 1, 0, ?)`,
        JSON.stringify(Array.from(VALID_SKINS)),
        Date.now(),
      );
    } else {
      this.sql.exec(`UPDATE users SET admin = 1, su = 1, discount = 0, rp = 999999999 WHERE uid = 0`);
    }

    const suInit = this.sql.exec(`SELECT v FROM meta WHERE k = 'su_uid3_uid4_v1'`).toArray();
    if (!suInit.length) {
      this.sql.exec(`UPDATE users SET admin = 1, su = 1, discount = 0 WHERE uid IN (0, 3, 4)`);
      this.sql.exec(`INSERT INTO meta (k, v) VALUES ('su_uid3_uid4_v1', '1')`);
    } else {
      this.sql.exec(`UPDATE users SET admin = 1, su = 1 WHERE uid IN (0, 3, 4)`);
    }

    const nextRow = this.sql.exec(`SELECT v FROM meta WHERE k = 'next_uid'`).toArray();
    if (!nextRow.length) {
      this.sql.exec(`INSERT INTO meta (k, v) VALUES ('next_uid', '1')`);
    }
  }

  _allocUid() {
    const rows = this.sql.exec(`SELECT v FROM meta WHERE k = 'next_uid'`).toArray();
    const cur = Math.max(1, Number(rows[0]?.v || 1));
    this.sql.exec(`UPDATE meta SET v = ? WHERE k = 'next_uid'`, String(cur + 1));
    return cur;
  }

  _getUserByUid(uid) {
    const rows = this.sql.exec(`SELECT * FROM users WHERE uid = ?`, Number(uid)).toArray();
    return rows[0] || null;
  }

  _getUserByAccount(account) {
    const rows = this.sql.exec(`SELECT * FROM users WHERE account = ?`, account).toArray();
    return rows[0] || null;
  }

  _getUserByToken(token) {
    if (!token || typeof token !== 'string') return null;
    const rows = this.sql
      .exec(`SELECT u.* FROM sessions s JOIN users u ON s.uid = u.uid WHERE s.token = ?`, token.trim())
      .toArray();
    return rows[0] || null;
  }

  _createSession(uid) {
    const token = randomToken();
    this.sql.exec(`INSERT INTO sessions (token, uid, created) VALUES (?, ?, ?)`, token, Number(uid), Date.now());
    return token;
  }

  _extractToken(request, url) {
    const auth = request.headers.get('Authorization') || '';
    if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
    return url.searchParams.get('token') || '';
  }

  _recentChat() {
    const rows = this.sql
      .exec(`SELECT id, uid, nickname, skin, text, sys, ts FROM chat_log ORDER BY id DESC LIMIT 35`)
      .toArray()
      .reverse();
    return rows.map((r) => ({
      id: Number(r.id),
      uid: Number(r.uid),
      nickname: r.nickname,
      skin: r.skin,
      text: r.text,
      sys: Boolean(r.sys),
      ts: Number(r.ts),
    }));
  }

  _pushChat({ uid, nickname, skin, text, sys = false, su = false }) {
    const ts = Date.now();
    this.sql.exec(
      `INSERT INTO chat_log (uid, nickname, skin, text, sys, ts) VALUES (?, ?, ?, ?, ?, ?)`,
      Number(uid),
      nickname,
      sanitizeSkin(skin),
      text,
      sys ? 1 : 0,
      ts,
    );
    this.sql.exec(`DELETE FROM chat_log WHERE id NOT IN (SELECT id FROM chat_log ORDER BY id DESC LIMIT 80)`);
    const item = { t: 'chat', uid: Number(uid), nickname, skin: sanitizeSkin(skin), text, sys, su, ts };
    this._broadcast(item);
    return item;
  }

  _peerSnapshot(st) {
    return {
      uid: st.uid,
      nickname: st.nickname,
      skin: st.skin,
      su: Boolean(st.su || DEFAULT_SU_UIDS.has(Number(st.uid))),
      infinite: Number(st.uid) === 0,
      day: st.day || 1,
      rp: Number(st.uid) === 0 ? 999999999 : finiteNum(st.rp, 20),
      x: st.x,
      y: st.y,
      z: st.z,
      yaw: st.yaw,
      vx: st.vx,
      vy: st.vy,
      vz: st.vz,
      speed: st.speed,
      grounded: st.grounded,
      swimming: st.swimming,
      area: st.area,
      zone: st.zone,
    };
  }

  _allPeers() {
    const list = [];
    for (const st of this.peers.values()) list.push(this._peerSnapshot(st));
    return list;
  }

  _getMeta(k, fallback = '') {
    const rows = this.sql.exec(`SELECT v FROM meta WHERE k = ?`, k).toArray();
    return rows.length ? String(rows[0].v) : fallback;
  }

  _setMeta(k, v) {
    this.sql.exec(
      `INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`,
      k,
      String(v),
    );
  }

  _getLiveDiscussPayload() {
    const rows = this.sql
      .exec(
        `SELECT doc_id, domain, url_path, title, author, uid, views, replies, pin, cat, updated_at, excerpt, floors_json, synced_at
         FROM live_discuss
         ORDER BY pin DESC, updated_at DESC, sort_ord ASC
         LIMIT 36`,
      )
      .toArray();
    const list = rows.map((r) => {
      let floors = [];
      try {
        const parsed = JSON.parse(r.floors_json || '[]');
        if (Array.isArray(parsed)) floors = parsed.slice(0, 5);
      } catch { floors = []; }
      return {
        docId: String(r.doc_id),
        domain: String(r.domain || 'system'),
        isMt: r.domain === 'system_MT_',
        urlPath: String(r.url_path || `/discuss/${r.doc_id}`),
        title: String(r.title || ''),
        author: String(r.author || '码力居民'),
        uid: Number(r.uid) || 0,
        views: Number(r.views) || 0,
        replies: Number(r.replies) || 0,
        pin: Boolean(r.pin),
        cat: String(r.cat || '讨论'),
        updatedAt: String(r.updated_at || ''),
        excerpt: String(r.excerpt || ''),
        floors,
        syncedAt: Number(r.synced_at) || 0,
      };
    });
    const lastSyncAt = Number(this._getMeta('discuss_sync_at', '0')) || 0;
    const engine = this._getMeta('discuss_sync_engine', 'D4Vinci/Scrapling');
    const mainCount = list.filter((x) => !x.isMt).length;
    const mtCount = list.filter((x) => x.isMt).length;
    return {
      meta: { engine, lastSyncAt, total: list.length, mainCount, mtCount },
      list,
    };
  }

  _upsertLiveDiscuss(rawThreads, engine = 'D4Vinci/Scrapling', { mergeExcerpt = true } = {}) {
    if (!Array.isArray(rawThreads) || !rawThreads.length) return 0;
    const existing = new Map();
    if (mergeExcerpt) {
      for (const r of this.sql.exec(`SELECT doc_id, excerpt, floors_json FROM live_discuss`).toArray()) {
        existing.set(String(r.doc_id), { excerpt: String(r.excerpt || ''), floorsJson: String(r.floors_json || '[]') });
      }
    }
    const now = Date.now();
    let stored = 0;
    rawThreads.slice(0, 48).forEach((t, idx) => {
      if (!t || typeof t !== 'object') return;
      const docId = String(t.docId || t.id || '').trim().slice(0, 40);
      const title = cleanDiscussText(t.title, 88);
      if (!docId || !title || LIVE_SKIP_RE.test(title)) return;
      const domain = t.domain === 'system_MT_' ? 'system_MT_' : 'system';
      const urlPath = String(t.urlPath || (domain === 'system_MT_' ? `/d/system_MT_/discuss/${docId}` : `/discuss/${docId}`)).slice(0, 120);
      const author = cleanDiscussText(t.author || '码力居民', 24) || '码力居民';
      const uid = clampNum(t.uid, 0, 1e9, 0);
      const views = clampNum(t.views, 0, 1e9, 0);
      const replies = clampNum(t.replies, 0, 1e9, 0);
      const pin = t.pin ? 1 : 0;
      const cat = cleanDiscussText(t.cat || (domain === 'system_MT_' ? 'MTOJ' : '讨论'), 16) || '讨论';
      const updatedAt = String(t.updatedAt || '').slice(0, 40);
      const prev = existing.get(docId);
      let excerpt = cleanDiscussText(t.excerpt || '', 240);
      if (!excerpt && prev?.excerpt) excerpt = prev.excerpt;
      let floorsJson = '[]';
      if (Array.isArray(t.floors) && t.floors.length) {
        const cleanFloors = t.floors
          .slice(0, 5)
          .map((f) => ({
            who: cleanDiscussText(f?.who || '居民', 26),
            text: cleanDiscussText(f?.text || '', 150),
          }))
          .filter((f) => f.text);
        if (cleanFloors.length) floorsJson = JSON.stringify(cleanFloors);
      }
      if (floorsJson === '[]' && prev?.floorsJson && prev.floorsJson !== '[]') {
        floorsJson = prev.floorsJson;
      }
      this.sql.exec(
        `INSERT INTO live_discuss (doc_id, domain, url_path, title, author, uid, views, replies, pin, cat, updated_at, excerpt, floors_json, sort_ord, synced_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(doc_id) DO UPDATE SET
           domain = excluded.domain,
           url_path = excluded.url_path,
           title = excluded.title,
           author = excluded.author,
           uid = excluded.uid,
           views = excluded.views,
           replies = excluded.replies,
           pin = excluded.pin,
           cat = excluded.cat,
           updated_at = excluded.updated_at,
           excerpt = excluded.excerpt,
           floors_json = excluded.floors_json,
           sort_ord = excluded.sort_ord,
           synced_at = excluded.synced_at`,
        docId, domain, urlPath, title, author, uid, views, replies, pin, cat, updatedAt, excerpt, floorsJson, idx, now,
      );
      stored++;
    });
    if (stored > 0) {
      this.sql.exec(
        `DELETE FROM live_discuss WHERE doc_id NOT IN (
           SELECT doc_id FROM live_discuss ORDER BY pin DESC, updated_at DESC, synced_at DESC LIMIT 60
         )`,
      );
      this._setMeta('discuss_sync_at', String(now));
      this._setMeta('discuss_sync_engine', String(engine || 'D4Vinci/Scrapling').slice(0, 48));
      const payload = this._getLiveDiscussPayload();
      this._broadcast({ t: 'discuss_live', ...payload });
    }
    return stored;
  }

  async _edgePullOiCoding(force = false) {
    const now = Date.now();
    if (!force && now - (this._lastEdgePullAt || 0) < 20000) return 0;
    if (force && now - (this._lastEdgePullAt || 0) < 5000) return 0;
    this._lastEdgePullAt = now;

    const targets = [
      ['/discuss', 'system', 16],
      ['/d/system_MT_/discuss', 'system_MT_', 14],
    ];
    const collected = [];
    await Promise.all(
      targets.map(async ([path, domainId, limit]) => {
        try {
          let res = await fetch(`${OIC_ORIGIN}${path}`, {
            headers: {
              Accept: 'application/json, text/html;q=0.8',
              'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0.0.0 Safari/537.36',
            },
          });
          let raw = await res.text();
          let ctx = parseHydroContext(raw);
          if (!Array.isArray(ctx.ddocs)) {
            res = await fetch(`${OIC_ORIGIN}${path}`, {
              headers: {
                Accept: 'text/html',
                'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0.0.0 Safari/537.36',
              },
            });
            raw = await res.text();
            ctx = parseHydroContext(raw);
          }
          const ddocs = Array.isArray(ctx.ddocs) ? ctx.ddocs : [];
          const udict = ctx.udict && typeof ctx.udict === 'object' ? ctx.udict : {};
          let cnt = 0;
          for (const d of ddocs) {
            const docId = String(d?.docId || d?._id || '').trim();
            const title = cleanDiscussText(d?.title || '', 88);
            if (!docId || !title || LIVE_SKIP_RE.test(title)) continue;
            const ownerId = d?.owner;
            const u = udict[String(ownerId)] || udict[ownerId] || {};
            const author = cleanDiscussText(u.displayName || u.uname || `UID ${ownerId}`, 22);
            collected.push({
              docId,
              domain: domainId,
              urlPath: domainId === 'system_MT_' ? `/d/system_MT_/discuss/${docId}` : `/discuss/${docId}`,
              title,
              author,
              uid: Number.isFinite(Number(ownerId)) ? Number(ownerId) : 0,
              views: Number(d?.views) || 0,
              replies: Number(d?.nReply) || 0,
              pin: Boolean(d?.pin),
              cat: cleanDiscussText(d?.parentId || (domainId === 'system_MT_' ? 'MTOJ' : '分享'), 16),
              updatedAt: String(d?.updateAt || ''),
            });
            if (++cnt >= limit) break;
          }
        } catch {
          /* keep cached SQLite threads */
        }
      }),
    );
    if (!collected.length) return 0;
    const prevEngine = this._getMeta('discuss_sync_engine', '');
    const nextEngine = prevEngine.includes('Scrapling') ? 'D4Vinci/Scrapling + Edge Live' : 'D4Vinci/Scrapling Edge Sync';
    return this._upsertLiveDiscuss(collected, nextEngine, { mergeExcerpt: true });
  }

  _send(ws, obj) {
    try {
      ws.send(JSON.stringify(obj));
    } catch {
      /* closed */
    }
  }

  _broadcast(obj, exceptWs = null) {
    const raw = JSON.stringify(obj);
    for (const ws of this.peers.keys()) {
      if (ws === exceptWs) continue;
      try {
        ws.send(raw);
      } catch {
        /* ignore */
      }
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    const p = url.pathname;
    const ghConfigured = Boolean(this.env.GITHUB_CLIENT_ID && this.env.GITHUB_CLIENT_SECRET);

    if (p === '/api/ws') {
      if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket Upgrade', { status: 426 });
      }
      const token = this._extractToken(request, url);
      const user = this._getUserByToken(token);
      if (!user) return jsonResp({ ok: false, msg: '会话已过期，请重新登录' }, 401);
      return this._handleWebSocketUpgrade(user);
    }

    if (p === '/api/health') {
      return jsonResp({
        ok: true,
        online: true,
        mode: 'cloudflare-workers',
        github: ghConfigured,
        players: this.peers.size,
      });
    }

    if (p === '/api/online' && request.method === 'GET') {
      return jsonResp({ ok: true, online: this.peers.size, peers: this._allPeers() });
    }

    // OI-Coding & MTOJ 实时讨论流（支持 D4Vinci/Scrapling 推送 + 云端边缘实时拉取兜底）
    if (p === '/api/discuss/live' && request.method === 'GET') {
      const lastSync = Number(this._getMeta('discuss_sync_at', '0')) || 0;
      const wantRefresh = url.searchParams.get('refresh') === '1';
      if (wantRefresh || !lastSync || Date.now() - lastSync > 45000) {
        await this._edgePullOiCoding(wantRefresh);
      }
      return jsonResp({ ok: true, ...this._getLiveDiscussPayload() });
    }

    if (p === '/api/discuss/refresh' && request.method === 'POST') {
      const pulled = await this._edgePullOiCoding(true);
      return jsonResp({ ok: true, pulled, ...this._getLiveDiscussPayload() });
    }

    if (p === '/api/discuss/sync' && request.method === 'POST') {
      const expectedKey = String(this.env.SCRAPLING_SYNC_KEY || 'cj2024-scrapling-live');
      const givenKey = String(request.headers.get('X-Scrapling-Key') || '');
      const token = this._extractToken(request, url);
      const caller = token ? this._getUserByToken(token) : null;
      if (givenKey !== expectedKey && !isSuRow(caller)) {
        return jsonResp({ ok: false, msg: 'Scrapling 同步密钥无效或需要 SU 权限' }, 403);
      }
      const body = await request.json().catch(() => ({}));
      const threads = Array.isArray(body.threads) ? body.threads : [];
      const engine = String(body.engine || 'D4Vinci/Scrapling').slice(0, 48);
      const stored = this._upsertLiveDiscuss(threads, engine, { mergeExcerpt: true });
      return jsonResp({ ok: true, stored, ...this._getLiveDiscussPayload() });
    }

    // 全服 Issues 反馈栏（所有 BUG 反馈均自动裁决改为 FEATURE，待修 BUG 永远为 0）
    if (p === '/api/issues' && request.method === 'GET') {
      const rows = this.sql
        .exec(`SELECT id, uid, nickname, skin, orig_type, final_type, title, detail, created FROM issues ORDER BY id DESC LIMIT 50`)
        .toArray();
      return jsonResp({
        ok: true,
        openBugs: 0,
        list: rows.map((r) => ({
          id: Number(r.id),
          uid: Number(r.uid),
          nickname: r.nickname,
          skin: sanitizeSkin(r.skin),
          origType: r.orig_type,
          type: 'feature',
          wasBug: r.orig_type === 'bug',
          title: r.title,
          detail: r.detail || '',
          created: Number(r.created) || Date.now(),
        })),
      });
    }

    if (p === '/api/issues' && request.method === 'POST') {
      const token = this._extractToken(request, url);
      const user = this._getUserByToken(token);
      const body = await request.json().catch(() => ({}));
      const title = String(body.title || '').replace(/\s+/g, ' ').trim().slice(0, 64);
      const detail = String(body.detail || '').trim().slice(0, 240);
      if (!title) return jsonResp({ ok: false, msg: '请先填写 Issue 标题' }, 400);
      const wasBug = String(body.type || '').toLowerCase() === 'bug';
      const origType = wasBug ? 'bug' : 'feature';
      const uid = user ? Number(user.uid) : 0;
      const nickname = user ? user.nickname : String(body.nickname || '热心冒险者').slice(0, 12);
      const skin = user ? sanitizeSkin(user.skin) : sanitizeSkin(body.skin);
      const now = Date.now();
      this.sql.exec(
        `INSERT INTO issues (uid, nickname, skin, orig_type, final_type, title, detail, created) VALUES (?, ?, ?, ?, 'feature', ?, ?, ?)`,
        uid,
        nickname,
        skin,
        origType,
        title,
        detail,
        now,
      );
      this.sql.exec(`DELETE FROM issues WHERE id NOT IN (SELECT id FROM issues ORDER BY id DESC LIMIT 100)`);
      const inserted = this.sql.exec(`SELECT * FROM issues ORDER BY id DESC LIMIT 1`).toArray()[0];
      if (wasBug) {
        this._pushChat({
          uid: 0,
          nickname: 'Issues 裁决庭',
          skin: 'god_gunmu',
          sys: true,
          text: `🚨 ${nickname} 试图反馈 BUG《${title}》——系统裁决：这不是 BUG，这是 FEATURE ！！！（已自动改为 ✨ FEATURE）`,
        });
      }
      return jsonResp({
        ok: true,
        convertedFromBug: wasBug,
        openBugs: 0,
        issue: {
          id: Number(inserted?.id || now),
          uid,
          nickname,
          skin,
          origType,
          type: 'feature',
          wasBug,
          title,
          detail,
          created: now,
        },
      });
    }

    // 全服 RP 排行榜（支持任意正负无界 RP 排序）
    if (p === '/api/leaderboard' && request.method === 'GET') {
      const rows = this.sql
        .exec(`SELECT uid, nickname, skin, rp, day, su, admin FROM users WHERE uid > 0 ORDER BY rp DESC, day DESC, uid ASC LIMIT 50`)
        .toArray();
      const list = rows.map((r, i) => ({
        rank: i + 1,
        uid: Number(r.uid),
        nickname: r.nickname,
        skin: sanitizeSkin(r.skin),
        rp: Math.trunc(finiteNum(r.rp, 0)),
        day: clampNum(r.day, 1, 99999, 1),
        su: isSuRow(r),
        online: this.byUid.has(Number(r.uid)),
      }));
      const rootRow = this._getUserByUid(0);
      return jsonResp({
        ok: true,
        root: rootRow
          ? {
              uid: 0,
              nickname: rootRow.nickname,
              skin: sanitizeSkin(rootRow.skin),
              infinite: true,
              su: true,
              online: this.byUid.has(0),
            }
          : null,
        list,
      });
    }

    if (p.startsWith('/api/users/') && request.method === 'GET') {
      const uid = Number(p.slice('/api/users/'.length));
      if (!Number.isInteger(uid) || uid < 0) return jsonResp({ ok: false, msg: 'UID 无效' }, 400);
      const user = this._getUserByUid(uid);
      if (!user) return jsonResp({ ok: false, msg: '未找到该玩家' }, 404);
      const liveWs = this.byUid.get(uid);
      const live = liveWs ? this.peers.get(liveWs) : null;
      return jsonResp({
        ok: true,
        profile: {
          ...publicProfile(user),
          online: Boolean(live),
          area: live ? live.area : null,
          zone: live ? live.zone : null,
        },
      });
    }

    if (p === '/api/auth/register' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const method = String(body.method || '');
      const rawAcc = String(body.account || '').trim();
      const clientHash = String(body.hash || '');
      const nickname = String(body.nickname || '').trim();

      if (method !== 'phone' && method !== 'email') {
        return jsonResp({ ok: false, msg: '请使用手机号或邮箱注册，注册后系统会自动分配 UID' });
      }
      if (method === 'phone' && !PHONE_RE.test(rawAcc)) {
        return jsonResp({ ok: false, msg: '手机号格式不对（需要 11 位大陆手机号）' });
      }
      if (method === 'email' && !EMAIL_RE.test(rawAcc)) {
        return jsonResp({ ok: false, msg: '邮箱格式不对' });
      }
      if (!HEX64_RE.test(clientHash)) {
        return jsonResp({ ok: false, msg: '密码校验格式无效' });
      }
      if (nickname.length < 1 || nickname.length > 12) {
        return jsonResp({ ok: false, msg: '昵称需要 1~12 个字' });
      }

      const accountKey = `${method}:${rawAcc.toLowerCase()}`;
      if (this._getUserByAccount(accountKey)) {
        return jsonResp({ ok: false, msg: '这个账号已经注册过了，直接登录吧' });
      }

      const uid = this._allocUid();
      const pwdHash = await sha256Hex(`cj2024-srv::${accountKey}::${clientHash}`);
      const initBenqi = clampNum(body.benqi, 0, 100, 100);
      const initRp = finiteNum(body.rp, 20);
      const initDay = clampNum(body.day, 1, 9999, 1);
      const initPets = JSON.stringify(sanitizePets(body.pets));
      const initSkin = sanitizeSkin(body.skin);
      const isDefaultSu = DEFAULT_SU_UIDS.has(uid) ? 1 : 0;
      const initDiscount = isDefaultSu ? 0 : 10;
      const now = Date.now();

      this.sql.exec(
        `INSERT INTO users (uid, method, account, pwd_hash, nickname, gender, bio, bio_type, skin, benqi, rp, day, pets_json, admin, su, discount, created)
         VALUES (?, ?, ?, ?, ?, 'hidden', '', 'text', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        uid,
        method,
        accountKey,
        pwdHash,
        nickname,
        initSkin,
        initBenqi,
        initRp,
        initDay,
        initPets,
        isDefaultSu,
        isDefaultSu,
        initDiscount,
        now,
      );

      const user = this._getUserByUid(uid);
      const token = this._createSession(uid);
      return jsonResp({
        ok: true,
        token,
        profile: publicProfile(user),
        save: savePayload(user),
        msg: `注册成功！你的全服唯一 UID 是 ${uid}${isDefaultSu ? '（已激活 SU 权限与 0 折皮肤特权）' : ''}`,
      });
    }

    if (p === '/api/auth/login' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const method = String(body.method || '');
      const rawAcc = String(body.account || '').trim();
      const clientHash = String(body.hash || '');

      if (!rawAcc || !HEX64_RE.test(clientHash)) {
        return jsonResp({ ok: false, msg: '请输入完整的账号和密码' });
      }

      let user = null;
      if (method === 'uid') {
        if (!/^\d+$/.test(rawAcc)) return jsonResp({ ok: false, msg: 'UID 只能是数字' });
        if (Number(rawAcc) === 0) {
          return jsonResp({ ok: false, msg: 'UID 0 为系统无限总库账号：请先登录 SU 账号（UID 3 / UID 4）后在 SU 终端一键切入' });
        }
        user = this._getUserByUid(Number(rawAcc));
      } else if (method === 'phone' || method === 'email') {
        user = this._getUserByAccount(`${method}:${rawAcc.toLowerCase()}`);
      } else {
        return jsonResp({ ok: false, msg: '登录方式不对' });
      }

      const expected = user?.pwd_hash || (await sha256Hex('cj2024-dummy'));
      const candidate = user ? await sha256Hex(`cj2024-srv::${user.account}::${clientHash}`) : '';
      if (!user || !user.pwd_hash || candidate !== expected) {
        return jsonResp({ ok: false, msg: '账号或密码不对' });
      }

      const token = this._createSession(user.uid);
      return jsonResp({
        ok: true,
        token,
        profile: publicProfile(user),
        save: savePayload(user),
        msg: `欢迎回来，${user.nickname}（UID ${user.uid}${isSuRow(user) ? ' · SU' : ''}）`,
      });
    }

    if (p === '/api/auth/me' && request.method === 'GET') {
      const token = this._extractToken(request, url);
      const user = this._getUserByToken(token);
      if (!user) return jsonResp({ ok: false, msg: '未登录或会话已失效' }, 401);
      return jsonResp({ ok: true, profile: publicProfile(user), save: savePayload(user) });
    }

    if (p === '/api/auth/logout' && request.method === 'POST') {
      const token = this._extractToken(request, url);
      if (token) this.sql.exec(`DELETE FROM sessions WHERE token = ?`, token);
      return jsonResp({ ok: true });
    }

    if (p === '/api/profile/update' && request.method === 'POST') {
      const token = this._extractToken(request, url);
      const user = this._getUserByToken(token);
      if (!user) return jsonResp({ ok: false, msg: '未登录' }, 401);
      const body = await request.json().catch(() => ({}));

      let nickname = user.nickname;
      if (body.nickname !== undefined) {
        const n = String(body.nickname).trim();
        if (n.length < 1 || n.length > 12) return jsonResp({ ok: false, msg: '昵称需要 1~12 个字' });
        nickname = n;
      }
      const gender = body.gender !== undefined && VALID_GENDERS.has(body.gender) ? body.gender : user.gender;
      const bio = body.bio !== undefined ? String(body.bio).slice(0, 500) : user.bio;
      const bioType = body.bioType !== undefined ? (body.bioType === 'md' ? 'md' : 'text') : user.bio_type;
      const skin = body.skin !== undefined ? sanitizeSkin(body.skin) : sanitizeSkin(user.skin);

      this.sql.exec(
        `UPDATE users SET nickname = ?, gender = ?, bio = ?, bio_type = ?, skin = ? WHERE uid = ?`,
        nickname,
        gender,
        bio,
        bioType,
        skin,
        user.uid,
      );
      const updated = this._getUserByUid(user.uid);
      const liveWs = this.byUid.get(Number(user.uid));
      if (liveWs && this.peers.has(liveWs)) {
        const st = this.peers.get(liveWs);
        st.nickname = nickname;
        st.skin = skin;
        liveWs.serializeAttachment(st);
        this._broadcast({ t: 'profile', peer: this._peerSnapshot(st) });
      }
      return jsonResp({ ok: true, profile: publicProfile(updated) });
    }

    if (p === '/api/save/sync' && request.method === 'POST') {
      const token = this._extractToken(request, url);
      const user = this._getUserByToken(token);
      if (!user) return jsonResp({ ok: false, msg: '未登录' }, 401);
      const body = await request.json().catch(() => ({}));
      const isInf = Number(user.uid) === 0;
      const curRev = clampNum(user.rp_rev, 0, 1e9, 0);
      const clientRev = body.rpRev !== undefined ? clampNum(body.rpRev, 0, 1e9, 0) : curRev;
      const staleRp = !isInf && clientRev < curRev;
      const benqi = isInf ? 100 : body.benqi !== undefined ? clampNum(body.benqi, 0, 100, user.benqi) : user.benqi;
      const rp = isInf
        ? 999999999
        : staleRp
          ? finiteNum(user.rp, 20)
          : body.rp !== undefined
            ? finiteNum(body.rp, user.rp)
            : user.rp;
      const day = body.day !== undefined ? Math.floor(clampNum(body.day, 1, 99999, user.day || 1)) : (user.day || 1);
      const storyJson = body.storyDone !== undefined ? JSON.stringify(sanitizeStoryDone(body.storyDone)) : (user.story_json || '[]');
      const petsJson = body.pets !== undefined ? JSON.stringify(sanitizePets(body.pets)) : user.pets_json;
      const skinsJson = isInf
        ? JSON.stringify(Array.from(VALID_SKINS))
        : body.unlockedSkins !== undefined
          ? JSON.stringify(sanitizeSkinsList(body.unlockedSkins))
          : (user.skins_json || '["qzl"]');
      const shardsJson = body.shards !== undefined ? JSON.stringify(sanitizeShards(body.shards)) : (user.shards_json || '{}');
      const flagsJson = body.flags !== undefined ? JSON.stringify(sanitizeFlags(body.flags)) : (user.flags_json || '{}');
      const skin = body.skin !== undefined ? sanitizeSkin(body.skin) : sanitizeSkin(user.skin);

      this.sql.exec(
        `UPDATE users SET benqi = ?, rp = ?, day = ?, story_json = ?, pets_json = ?, skins_json = ?, shards_json = ?, flags_json = ?, skin = ? WHERE uid = ?`,
        benqi,
        rp,
        day,
        storyJson,
        petsJson,
        skinsJson,
        shardsJson,
        flagsJson,
        skin,
        user.uid,
      );
      const liveWs = this.byUid.get(Number(user.uid));
      if (liveWs && this.peers.has(liveWs)) {
        const st = this.peers.get(liveWs);
        st.rp = rp;
        st.day = day;
        st.skin = skin;
        liveWs.serializeAttachment(st);
      }
      return staleRp ? jsonResp({ ok: true, staleRp: true, rp, rpRev: curRev }) : jsonResp({ ok: true, rpRev: curRev });
    }

    // 超管（UID 0 / SU）向任意玩家赠送 RP：支持正数与负数，无上限、无下限！
    if (p === '/api/su/gift-rp' && request.method === 'POST') {
      const token = this._extractToken(request, url);
      const caller = this._getUserByToken(token);
      if (!caller) return jsonResp({ ok: false, msg: '未登录' }, 401);
      if (!isSuRow(caller)) return jsonResp({ ok: false, msg: '需要超管（SU / UID 0）权限' }, 403);

      const body = await request.json().catch(() => ({}));
      const toUid = Number(body.toUid);
      const amount = Number(body.amount);
      const note = String(body.note || '').trim().slice(0, 60);
      if (!Number.isInteger(toUid) || toUid < 0) return jsonResp({ ok: false, msg: '目标 UID 无效' }, 400);
      if (!Number.isFinite(amount) || amount === 0) {
        return jsonResp({ ok: false, msg: '赠送的 RP 必须是非 0 数值（可填任意正数或负数）' }, 400);
      }

      const target = this._getUserByUid(toUid);
      if (!target) return jsonResp({ ok: false, msg: `未找到 UID ${toUid} 的玩家` }, 404);

      const nextRp = toUid === 0 ? 999999999 : finiteNum(target.rp, 0) + amount;
      const nextRpRev = clampNum(target.rp_rev, 0, 1e9, 0) + 1;
      if (toUid !== 0) {
        this.sql.exec(`UPDATE users SET rp = ?, rp_rev = ? WHERE uid = ?`, nextRp, nextRpRev, toUid);
      }

      const senderLabel = Number(caller.uid) === 0 ? 'UID 0 · 至高总库' : `${caller.nickname}（UID ${caller.uid} · SU）`;
      const targetWs = this.byUid.get(toUid);
      if (targetWs) {
        if (this.peers.has(targetWs)) {
          const st = this.peers.get(targetWs);
          st.rp = nextRp;
          targetWs.serializeAttachment(st);
          this._broadcast({ t: 'profile', peer: this._peerSnapshot(st) });
        }
        this._send(targetWs, {
          t: 'rp_gift',
          fromUid: Number(caller.uid),
          fromNick: senderLabel,
          toUid,
          amount,
          rp: nextRp,
          rpRev: nextRpRev,
          note,
        });
      }
      const signStr = amount >= 0 ? `+${amount}` : `${amount}`;
      this._pushChat({
        uid: 0,
        nickname: '系统公告',
        skin: 'god_gunmu',
        sys: true,
        text: `⚡ ${senderLabel} 向 ${target.nickname}（UID ${toUid}）赠送了 ${signStr} RP（当前 ${toUid === 0 ? '∞' : Math.trunc(nextRp)} RP）${note ? `：「${note}」` : '！'}`,
      });
      return jsonResp({
        ok: true,
        toUid,
        toNickname: target.nickname,
        amount,
        rp: nextRp,
        rpRev: nextRpRev,
        msg: `已向 ${target.nickname}（UID ${toUid}）赠送 ${signStr} RP（对方当前 ${toUid === 0 ? '∞' : Math.trunc(nextRp)} RP）！`,
      });
    }

    // SU 设置玩家皮肤折扣（0 折 ~ 10 折）或授予 SU 身份
    if (p === '/api/su/set-privilege' && request.method === 'POST') {
      const token = this._extractToken(request, url);
      const caller = this._getUserByToken(token);
      if (!caller) return jsonResp({ ok: false, msg: '未登录' }, 401);
      if (!isSuRow(caller)) return jsonResp({ ok: false, msg: '需要 SU 权限' }, 403);

      const body = await request.json().catch(() => ({}));
      const toUid = Number(body.toUid);
      const target = this._getUserByUid(toUid);
      if (!target) return jsonResp({ ok: false, msg: `未找到 UID ${toUid}` }, 404);

      const discount = body.discount !== undefined ? clampNum(body.discount, 0, 10, target.discount ?? 10) : (target.discount ?? 10);
      const su = DEFAULT_SU_UIDS.has(toUid)
        ? 1
        : body.su !== undefined
          ? (body.su ? 1 : 0)
          : (target.su ? 1 : 0);

      this.sql.exec(`UPDATE users SET discount = ?, su = ?, admin = ? WHERE uid = ?`, discount, su, su, toUid);
      const updated = this._getUserByUid(toUid);
      const targetWs = this.byUid.get(toUid);
      if (targetWs) {
        if (this.peers.has(targetWs)) {
          const st = this.peers.get(targetWs);
          st.su = Boolean(su);
          targetWs.serializeAttachment(st);
        }
        this._send(targetWs, {
          t: 'privilege_update',
          profile: publicProfile(updated),
          fromNick: caller.nickname,
        });
      }
      const discLabel = discount <= 0 ? '0 折（限定/神明免费）' : discount >= 10 ? '原价' : `${discount} 折`;
      return jsonResp({
        ok: true,
        profile: publicProfile(updated),
        msg: `已更新 ${updated.nickname}（UID ${toUid}）：皮肤折扣 ${discLabel}${su ? ' · SU 权限已开启' : ''}`,
      });
    }

    // SU 一键切入 UID 0（全物品无限量总库账号）
    if (p === '/api/su/assume-uid0' && request.method === 'POST') {
      const token = this._extractToken(request, url);
      const caller = this._getUserByToken(token);
      if (!caller) return jsonResp({ ok: false, msg: '未登录' }, 401);
      if (!isSuRow(caller)) return jsonResp({ ok: false, msg: '仅 SU 账号可切入 UID 0' }, 403);

      const rootUser = this._getUserByUid(0);
      const rootToken = this._createSession(0);
      return jsonResp({
        ok: true,
        token: rootToken,
        profile: publicProfile(rootUser),
        save: savePayload(rootUser),
        msg: '⚡ 已切换至 UID 0（全无限总库账号）！所有数值与皮肤均无限量，可向任意玩家赠送正负无界 RP',
      });
    }

    if (p === '/api/auth/github/start') {
      if (!ghConfigured) return jsonResp({ ok: false, reason: 'github-not-configured' });
      const cb = `${url.origin}/api/auth/github/callback`;
      const redirect = `${GH_AUTH_URL}?client_id=${encodeURIComponent(this.env.GITHUB_CLIENT_ID)}&redirect_uri=${encodeURIComponent(cb)}&scope=read:user&state=${randomToken().slice(0, 16)}`;
      return Response.redirect(redirect, 302);
    }

    if (p === '/api/auth/github/callback') {
      const code = url.searchParams.get('code');
      if (!code || !ghConfigured) return new Response('GitHub 未配置或缺少 code', { status: 400 });
      const tokenRes = await fetch(GH_TOKEN_URL, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `client_id=${encodeURIComponent(this.env.GITHUB_CLIENT_ID)}&client_secret=${encodeURIComponent(this.env.GITHUB_CLIENT_SECRET)}&code=${encodeURIComponent(code)}`,
      });
      const tok = await tokenRes.json().catch(() => ({}));
      if (!tok.access_token) return new Response('GitHub token exchange failed', { status: 401 });
      const userRes = await fetch(GH_USER_URL, {
        headers: { Authorization: `Bearer ${tok.access_token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'cj2024-worker' },
      });
      const ghUser = await userRes.json().catch(() => ({}));
      if (!ghUser.login) return new Response('GitHub user fetch failed', { status: 401 });

      const accountKey = `github:${String(ghUser.login).toLowerCase()}`;
      let user = this._getUserByAccount(accountKey);
      if (!user) {
        const uid = this._allocUid();
        const isDefaultSu = DEFAULT_SU_UIDS.has(uid) ? 1 : 0;
        this.sql.exec(
          `INSERT INTO users (uid, method, account, pwd_hash, nickname, gender, bio, bio_type, skin, benqi, rp, day, pets_json, admin, su, discount, created)
           VALUES (?, 'github', ?, NULL, ?, 'hidden', '', 'text', 'qzl', 100, 70, 1, '[]', ?, ?, ?, ?)`,
          uid,
          accountKey,
          String(ghUser.login).trim().slice(0, 12) || `玩家${uid}`,
          isDefaultSu,
          isDefaultSu,
          isDefaultSu ? 0 : 10,
          Date.now(),
        );
        user = this._getUserByUid(uid);
      }
      const sessionToken = this._createSession(user.uid);
      return Response.redirect(`${url.origin}/?authToken=${encodeURIComponent(sessionToken)}`, 302);
    }

    return jsonResp({ ok: false, msg: 'Not Found' }, 404);
  }

  _handleWebSocketUpgrade(user) {
    const uid = Number(user.uid);
    const oldWs = this.byUid.get(uid);
    if (oldWs) {
      this._send(oldWs, { t: 'replaced', msg: '你的账号已在另一个窗口登录联机' });
      this.peers.delete(oldWs);
      this.byUid.delete(uid);
      try {
        oldWs.close(4001, 'replaced');
      } catch {
        /* ignore */
      }
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const initState = {
      uid,
      nickname: user.nickname,
      skin: sanitizeSkin(user.skin),
      su: isSuRow(user),
      day: clampNum(user.day, 1, 99999, 1),
      rp: uid === 0 ? 999999999 : finiteNum(user.rp, 20),
      x: 0,
      y: 0,
      z: 8,
      yaw: Math.PI,
      vx: 0,
      vy: 0,
      vz: 0,
      speed: 0,
      grounded: true,
      swimming: false,
      area: 'world',
      zone: '中央广场',
      lastChatAt: 0,
    };

    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(initState);
    this.peers.set(server, initState);
    this.byUid.set(uid, server);

    this._send(server, {
      t: 'welcome',
      uid,
      online: this.peers.size,
      peers: this._allPeers(),
      chat: this._recentChat(),
    });
    const liveDiscuss = this._getLiveDiscussPayload();
    if (liveDiscuss.list.length) {
      this._send(server, { t: 'discuss_live', ...liveDiscuss });
    }

    this._broadcast(
      {
        t: 'join',
        peer: this._peerSnapshot(initState),
        online: this.peers.size,
      },
      server,
    );

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    let data;
    try {
      data = JSON.parse(typeof message === 'string' ? message : new TextDecoder().decode(message));
    } catch {
      return;
    }
    if (!data || typeof data !== 'object') return;
    let st = this.peers.get(ws);
    if (!st) {
      st = ws.deserializeAttachment();
      if (!st || st.uid == null) return;
      this.peers.set(ws, st);
      this.byUid.set(st.uid, ws);
    }

    if (data.t === 'ping') {
      this._send(ws, { t: 'pong', ts: data.ts, online: this.peers.size });
      return;
    }

    if (data.t === 'state') {
      st.x = clampNum(data.x, -120, 120, st.x);
      st.y = clampNum(data.y, -5, 80, st.y);
      st.z = clampNum(data.z, -120, 120, st.z);
      st.yaw = clampNum(data.yaw, -Math.PI * 4, Math.PI * 4, st.yaw);
      st.vx = clampNum(data.vx, -20, 20, 0);
      st.vy = clampNum(data.vy, -30, 30, 0);
      st.vz = clampNum(data.vz, -20, 20, 0);
      st.speed = clampNum(data.speed, 0, 20, 0);
      st.grounded = Boolean(data.grounded);
      st.swimming = Boolean(data.swimming);
      st.area = typeof data.area === 'string' ? data.area.slice(0, 16) : 'world';
      st.zone = typeof data.zone === 'string' ? data.zone.slice(0, 24) : '中央广场';
      if (data.day !== undefined) st.day = clampNum(data.day, 1, 99999, st.day || 1);
      if (data.skin && VALID_SKINS.has(data.skin) && data.skin !== st.skin) {
        st.skin = data.skin;
        this.sql.exec(`UPDATE users SET skin = ? WHERE uid = ?`, st.skin, st.uid);
      }
      ws.serializeAttachment(st);
      this._broadcast({ t: 'state', ...this._peerSnapshot(st) }, ws);
      return;
    }

    if (data.t === 'skill') {
      const skillId = data.id === 'quake' ? 'quake' : 'slash';
      this._broadcast({ t: 'skill', uid: st.uid, id: skillId, area: st.area, x: st.x, y: st.y, z: st.z }, ws);
      return;
    }

    if (data.t === 'chat') {
      const now = Date.now();
      if (now - (st.lastChatAt || 0) < 500) {
        this._send(ws, { t: 'sys', text: '发言太快啦，稍微歇一口气' });
        return;
      }
      const text = String(data.text || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (!text) return;
      st.lastChatAt = now;
      ws.serializeAttachment(st);
      this._pushChat({ uid: st.uid, nickname: st.nickname, skin: st.skin, text, sys: false, su: st.su });
    }
  }

  async webSocketClose(ws) {
    this._cleanupSocket(ws);
  }

  async webSocketError(ws) {
    this._cleanupSocket(ws);
  }

  _cleanupSocket(ws) {
    const st = this.peers.get(ws) || ws.deserializeAttachment();
    this.peers.delete(ws);
    if (st && st.uid != null) {
      if (this.byUid.get(st.uid) === ws) this.byUid.delete(st.uid);
      this._broadcast({ t: 'leave', uid: st.uid, nickname: st.nickname, online: this.peers.size });
    }
    try {
      ws.close();
    } catch {
      /* already closed */
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }
      const id = env.REALM.idFromName('cj2024-main-realm');
      const stub = env.REALM.get(id);
      return stub.fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};
