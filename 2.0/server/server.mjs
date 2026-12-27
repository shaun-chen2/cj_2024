// 冲奖王朝：2024 —— 本地零依赖全功能服务器（与 Cloudflare Worker 协议完全一致）
import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DATA_FILE = join(ROOT, 'server', '.data.json');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const UA = 'cj2024-local-server/2.0';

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

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
};

function loadDb() {
  let parsed = null;
  if (existsSync(DATA_FILE)) {
    try {
      const raw = JSON.parse(readFileSync(DATA_FILE, 'utf8'));
      if (raw && Array.isArray(raw.users)) parsed = raw;
    } catch {
      /* fallback */
    }
  }
  const base = parsed || { nextUid: 1, users: [], sessions: {}, chat: [], issues: [], liveDiscuss: null };
  if (!base.liveDiscuss || typeof base.liveDiscuss !== 'object' || !Array.isArray(base.liveDiscuss.list)) {
    base.liveDiscuss = { engine: 'D4Vinci/Scrapling', lastSyncAt: 0, list: [] };
  }
  if (!Array.isArray(base.issues) || !base.issues.length) {
    const now0 = Date.now();
    base.issues = [
      { id: 1, uid: 255, nickname: '千年生蚝精', skin: 'zah', origType: 'feature', type: 'feature', wasBug: false, title: '东侧魔界每 2 秒自动扣 1 RP 算法税', detail: '你交的不只是钱——MTR8 官方认证特性。', created: now0 - 360000 },
      { id: 2, uid: 4, nickname: 'chen', skin: 'chh', origType: 'bug', type: 'feature', wasBug: true, title: '超管送了 -114514 RP 之后我的排名变成负数了', detail: '没有下限还能扣成负分——系统裁决：正负无界天梯核心特性！', created: now0 - 240000 },
      { id: 3, uid: 264, nickname: '电脑刺身', skin: 'dl', origType: 'bug', type: 'feature', wasBug: true, title: '在二楼自习室走路被地板上的插线板电线绊倒了', detail: '不仅摔了个趔趄还冒电火花——系统裁决：老滚木物理引擎特性！', created: now0 - 120000 },
      { id: 4, uid: 3, nickname: 'tsq', skin: 'tsq', origType: 'bug', type: 'feature', wasBug: true, title: '掀开透明门帘进去瞬间 45 只鸡鸭鹅飞到脸上', detail: '外面看着风平浪静，一进去漫天飞羽糊脸——系统裁决：雷霆体验核心特性！', created: now0 - 60000 },
    ];
  }
  let root = base.users.find((u) => Number(u.uid) === 0);
  if (!root) {
    root = {
      uid: 0,
      method: 'system',
      account: 'system:admin',
      pwdHash: null,
      nickname: '至高无限·UID0',
      gender: 'hidden',
      bio: '全物品无限量总库 · 可向任意玩家赠送正负无界 RP',
      bioType: 'text',
      skin: 'god_gunmu',
      benqi: 100,
      rp: 999999999,
      day: 99,
      storyDone: [],
      pets: [],
      unlockedSkins: Array.from(VALID_SKINS),
      shards: {},
      flags: {},
      admin: true,
      su: true,
      discount: 0,
      created: Date.now(),
    };
    base.users.unshift(root);
  } else {
    root.admin = true;
    root.su = true;
    root.discount = 0;
    root.rp = 999999999;
  }
  for (const u of base.users) {
    if (DEFAULT_SU_UIDS.has(Number(u.uid))) {
      u.admin = true;
      u.su = true;
      if (u.discount === undefined || u.discount === 10) u.discount = 0;
    }
  }
  return base;
}

const db = loadDb();
let saveTimer = null;
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    try {
      await writeFile(DATA_FILE, JSON.stringify(db, null, 2), 'utf8');
    } catch {
      /* ignore */
    }
  }, 400);
}

function sha256Hex(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}
function randomToken() {
  return crypto.randomBytes(24).toString('hex');
}
function clampNum(v, min, max, fallback = 0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return n < min ? min : n > max ? max : n;
}
function finiteNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
function sanitizeSkin(s) {
  return VALID_SKINS.has(s) ? s : 'qzl';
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
function sanitizeSkinsList(raw) {
  const set = new Set(['qzl']);
  if (Array.isArray(raw)) for (const id of raw) if (VALID_SKINS.has(id)) set.add(id);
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
      if (VALID_SKINS.has(k) && Array.isArray(arr)) out[k] = [Boolean(arr[0]), Boolean(arr[1]), Boolean(arr[2])];
    }
  }
  return out;
}
function isSuUser(u) {
  return Boolean(u && (u.su || u.admin || DEFAULT_SU_UIDS.has(Number(u.uid))));
}
function publicProfile(u) {
  const uid = Number(u.uid);
  const su = isSuUser(u);
  const discount = uid === 0 ? 0 : Number.isFinite(Number(u.discount)) ? clampNum(u.discount, 0, 10, su ? 0 : 10) : su ? 0 : 10;
  return {
    uid,
    method: u.method,
    nickname: u.nickname,
    gender: u.gender || 'hidden',
    bio: u.bio || '',
    bioType: u.bioType === 'md' ? 'md' : 'text',
    skin: sanitizeSkin(u.skin),
    admin: Boolean(u.admin || su),
    su,
    infinite: uid === 0,
    discount,
    day: clampNum(u.day, 1, 99999, 1),
    rp: uid === 0 ? 999999999 : finiteNum(u.rp, 20),
    created: u.created,
  };
}
function savePayload(u) {
  const uid = Number(u.uid);
  const curSkin = sanitizeSkin(u.skin);
  const list = uid === 0 ? Array.from(VALID_SKINS) : sanitizeSkinsList(u.unlockedSkins);
  if (!list.includes(curSkin)) list.push(curSkin);
  return {
    benqi: uid === 0 ? 100 : clampNum(u.benqi, 0, 100, 100),
    rp: uid === 0 ? 999999999 : finiteNum(u.rp, 20),
    rpRev: clampNum(u.rpRev, 0, 1e9, 0),
    day: clampNum(u.day, 1, 99999, 1),
    storyDone: sanitizeStoryDone(u.storyDone),
    pets: sanitizePets(u.pets),
    unlockedSkins: list,
    shards: sanitizeShards(u.shards),
    flags: u.flags && typeof u.flags === 'object' ? u.flags : {},
    skin: curSkin,
  };
}

function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}
const json = (res, obj, code = 200) => send(res, code, JSON.stringify(obj));

function readJson(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 1e6) req.destroy();
    });
    req.on('end', () => {
      try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

function extractToken(req, url) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return url.searchParams.get('token') || '';
}

function userByToken(token) {
  const uid = token ? db.sessions[token] : undefined;
  if (uid === undefined) return null;
  return db.users.find((u) => Number(u.uid) === Number(uid)) || null;
}

/* ---------- RFC-6455 WebSocket ---------- */
const peers = new Map();
const byUid = new Map();

function wsSend(sock, obj) {
  if (!sock || sock.destroyed) return;
  const payload = Buffer.from(JSON.stringify(obj), 'utf8');
  const len = payload.length;
  let head;
  if (len < 126) {
    head = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    head = Buffer.alloc(4);
    head[0] = 0x81;
    head[1] = 126;
    head.writeUInt16BE(len, 2);
  } else {
    head = Buffer.alloc(10);
    head[0] = 0x81;
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(len), 2);
  }
  try { sock.write(Buffer.concat([head, payload])); } catch { /* ignore */ }
}

function wsCloseFrame(sock) {
  if (!sock || sock.destroyed) return;
  try { sock.end(Buffer.from([0x88, 0x00])); } catch { /* ignore */ }
}

function wsBroadcast(obj, except = null) {
  for (const sock of peers.keys()) if (sock !== except) wsSend(sock, obj);
}

function peerSnapshot(st) {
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

function handleWsMessage(sock, text) {
  let data;
  try { data = JSON.parse(text); } catch { return; }
  const st = peers.get(sock);
  if (!st || !data || typeof data !== 'object') return;

  if (data.t === 'ping') {
    wsSend(sock, { t: 'pong', ts: data.ts, online: peers.size });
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
      const u = db.users.find((x) => Number(x.uid) === Number(st.uid));
      if (u) {
        u.skin = st.skin;
        scheduleSave();
      }
    }
    wsBroadcast({ t: 'state', ...peerSnapshot(st) }, sock);
    return;
  }
  if (data.t === 'skill') {
    const skillId = data.id === 'quake' ? 'quake' : 'slash';
    wsBroadcast({ t: 'skill', uid: st.uid, id: skillId, area: st.area, x: st.x, y: st.y, z: st.z }, sock);
    return;
  }
  if (data.t === 'chat') {
    const now = Date.now();
    if (now - (st.lastChatAt || 0) < 500) {
      wsSend(sock, { t: 'sys', text: '发言太快啦，稍微歇一口气' });
      return;
    }
    const msg = String(data.text || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!msg) return;
    st.lastChatAt = now;
    const item = { uid: st.uid, nickname: st.nickname, skin: st.skin, su: st.su, text: msg, sys: false, ts: now };
    db.chat.push(item);
    if (db.chat.length > 60) db.chat.splice(0, db.chat.length - 60);
    scheduleSave();
    wsBroadcast({ t: 'chat', ...item });
  }
}

function attachWebSocket(sock, user) {
  const uid = Number(user.uid);
  const old = byUid.get(uid);
  if (old && old !== sock) {
    wsSend(old, { t: 'replaced', msg: '你的账号已在另一个窗口登录联机' });
    peers.delete(old);
    byUid.delete(uid);
    wsCloseFrame(old);
  }

  const st = {
    uid,
    nickname: user.nickname,
    skin: sanitizeSkin(user.skin),
    su: isSuUser(user),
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
  peers.set(sock, st);
  byUid.set(uid, sock);

  wsSend(sock, {
    t: 'welcome',
    uid,
    online: peers.size,
    peers: Array.from(peers.values()).map(peerSnapshot),
    chat: db.chat.slice(-35),
  });
  const ld = getLiveDiscussPayload();
  if (ld.list.length) wsSend(sock, { t: 'discuss_live', ...ld });
  wsBroadcast({ t: 'join', peer: peerSnapshot(st), online: peers.size }, sock);

  let buf = Buffer.alloc(0);
  const cleanup = () => {
    const cur = peers.get(sock);
    if (!cur) return;
    peers.delete(sock);
    if (byUid.get(cur.uid) === sock) byUid.delete(cur.uid);
    wsBroadcast({ t: 'leave', uid: cur.uid, nickname: cur.nickname, online: peers.size });
  };

  sock.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const first = buf[0];
      const second = buf[1];
      const opcode = first & 0x0f;
      const masked = (second & 0x80) !== 0;
      let len = second & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        len = Number(buf.readBigUInt64BE(2));
        offset = 10;
      }
      if (len > 1e5) {
        cleanup();
        wsCloseFrame(sock);
        return;
      }
      const maskBytes = masked ? 4 : 0;
      if (buf.length < offset + maskBytes + len) return;
      const payload = Buffer.from(buf.subarray(offset + maskBytes, offset + maskBytes + len));
      if (masked) {
        const mask = buf.subarray(offset, offset + 4);
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      }
      buf = buf.subarray(offset + maskBytes + len);

      if (opcode === 0x08) {
        cleanup();
        wsCloseFrame(sock);
        return;
      }
      if (opcode === 0x09) {
        try { sock.write(Buffer.concat([Buffer.from([0x8a, payload.length]), payload])); } catch { /* ignore */ }
        continue;
      }
      if (opcode === 0x01) handleWsMessage(sock, payload.toString('utf8'));
    }
  });
  sock.on('close', cleanup);
  sock.on('error', cleanup);
}

function ghConfigured() {
  return Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET);
}

function request(url, { method = 'GET', body = null, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(
      {
        hostname: u.hostname,
        port: u.port || (u.protocol === 'https:' ? 443 : 80),
        path: u.pathname + u.search,
        method,
        headers: {
          'User-Agent': UA,
          ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } : {}),
          ...headers,
        },
      },
      (res) => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode, body: data }));
      },
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function serveStatic(res, path) {
  if (path === '/') path = '/index.html';
  const file = normalize(join(ROOT, decodeURIComponent(path)));
  if (!file.startsWith(ROOT)) return send(res, 403, 'forbidden', 'text/plain');
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch {
    send(res, 404, '404 Not Found', 'text/plain; charset=utf-8');
  }
}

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

function getLiveDiscussPayload() {
  const list = Array.isArray(db.liveDiscuss?.list) ? db.liveDiscuss.list.slice(0, 36) : [];
  const mainCount = list.filter((x) => !x.isMt).length;
  const mtCount = list.filter((x) => x.isMt).length;
  return {
    meta: {
      engine: db.liveDiscuss?.engine || 'D4Vinci/Scrapling',
      lastSyncAt: Number(db.liveDiscuss?.lastSyncAt) || 0,
      total: list.length,
      mainCount,
      mtCount,
    },
    list,
  };
}

function upsertLiveDiscussLocal(rawThreads, engine = 'D4Vinci/Scrapling') {
  if (!Array.isArray(rawThreads) || !rawThreads.length) return 0;
  const byId = new Map((db.liveDiscuss.list || []).map((x) => [x.docId, x]));
  const now = Date.now();
  let stored = 0;
  rawThreads.slice(0, 48).forEach((t, idx) => {
    if (!t || typeof t !== 'object') return;
    const docId = String(t.docId || t.id || '').trim().slice(0, 40);
    const title = cleanDiscussText(t.title, 88);
    if (!docId || !title || LIVE_SKIP_RE.test(title)) return;
    const domain = t.domain === 'system_MT_' ? 'system_MT_' : 'system';
    const prev = byId.get(docId);
    const floors = Array.isArray(t.floors) && t.floors.length
      ? t.floors.slice(0, 5).map((f) => ({ who: cleanDiscussText(f?.who || '居民', 26), text: cleanDiscussText(f?.text || '', 150) })).filter((f) => f.text)
      : (prev?.floors || []);
    byId.set(docId, {
      docId,
      domain,
      isMt: domain === 'system_MT_',
      urlPath: String(t.urlPath || (domain === 'system_MT_' ? `/d/system_MT_/discuss/${docId}` : `/discuss/${docId}`)).slice(0, 120),
      title,
      author: cleanDiscussText(t.author || '码力居民', 24) || '码力居民',
      uid: clampNum(t.uid, 0, 1e9, 0),
      views: clampNum(t.views, 0, 1e9, 0),
      replies: clampNum(t.replies, 0, 1e9, 0),
      pin: Boolean(t.pin),
      cat: cleanDiscussText(t.cat || (domain === 'system_MT_' ? 'MTOJ' : '讨论'), 16) || '讨论',
      updatedAt: String(t.updatedAt || '').slice(0, 40),
      excerpt: cleanDiscussText(t.excerpt || '', 240) || prev?.excerpt || '',
      floors,
      sortOrd: idx,
      syncedAt: now,
    });
    stored++;
  });
  if (stored > 0) {
    db.liveDiscuss.list = Array.from(byId.values())
      .sort((a, b) => Number(b.pin) - Number(a.pin) || String(b.updatedAt).localeCompare(String(a.updatedAt)) || (a.sortOrd ?? 0) - (b.sortOrd ?? 0))
      .slice(0, 60);
    db.liveDiscuss.lastSyncAt = now;
    db.liveDiscuss.engine = String(engine || 'D4Vinci/Scrapling').slice(0, 48);
    scheduleSave();
    wsBroadcast({ t: 'discuss_live', ...getLiveDiscussPayload() });
  }
  return stored;
}

let _localPullAt = 0;
async function refreshLiveDiscussLocal(force = false) {
  const now = Date.now();
  if (!force && now - _localPullAt < 20000) return 0;
  if (force && now - _localPullAt < 5000) return 0;
  _localPullAt = now;

  // 优先调用本地 Python D4Vinci/Scrapling 同步脚本（若已配置 SCRAPLING_PYTHON 或系统已装 scrapling）
  const pyBin = process.env.SCRAPLING_PYTHON || 'python3';
  const scriptPath = join(ROOT, 'tools', 'scrapling_sync.py');
  if (existsSync(scriptPath)) {
    const viaPy = await new Promise((resolve) => {
      const tmpJson = join(ROOT, 'server', '.scrapling_latest.json');
      execFile(pyBin, [scriptPath, '--no-push', '--dump-json', tmpJson], { timeout: 18000 }, (err) => {
        if (err || !existsSync(tmpJson)) return resolve(0);
        try {
          const parsed = JSON.parse(readFileSync(tmpJson, 'utf8'));
          resolve(upsertLiveDiscussLocal(parsed.threads || [], parsed.engine || 'D4Vinci/Scrapling'));
        } catch {
          resolve(0);
        }
      });
    });
    if (viaPy > 0) return viaPy;
  }

  // 零依赖 HTTPS 实时拉取兜底
  const collected = [];
  for (const [path, domainId, limit] of [['/discuss', 'system', 16], ['/d/system_MT_/discuss', 'system_MT_', 14]]) {
    try {
      const r = await request(`${OIC_ORIGIN}${path}`, { headers: { Accept: 'application/json, text/html;q=0.8' } });
      const ctx = parseHydroContext(r.body);
      const ddocs = Array.isArray(ctx.ddocs) ? ctx.ddocs : [];
      const udict = ctx.udict && typeof ctx.udict === 'object' ? ctx.udict : {};
      let cnt = 0;
      for (const d of ddocs) {
        const docId = String(d?.docId || d?._id || '').trim();
        const title = cleanDiscussText(d?.title || '', 88);
        if (!docId || !title || LIVE_SKIP_RE.test(title)) continue;
        const ownerId = d?.owner;
        const u = udict[String(ownerId)] || udict[ownerId] || {};
        collected.push({
          docId,
          domain: domainId,
          urlPath: domainId === 'system_MT_' ? `/d/system_MT_/discuss/${docId}` : `/discuss/${docId}`,
          title,
          author: cleanDiscussText(u.displayName || u.uname || `UID ${ownerId}`, 22),
          uid: Number(ownerId) || 0,
          views: Number(d?.views) || 0,
          replies: Number(d?.nReply) || 0,
          pin: Boolean(d?.pin),
          cat: cleanDiscussText(d?.parentId || (domainId === 'system_MT_' ? 'MTOJ' : '分享'), 16),
          updatedAt: String(d?.updateAt || ''),
        });
        if (++cnt >= limit) break;
      }
    } catch { /* ignore */ }
  }
  return collected.length ? upsertLiveDiscussLocal(collected, 'D4Vinci/Scrapling + Local Sync') : 0;
}

const server = http.createServer(async (req, res) => {
  const hostHdr = req.headers.host || 'localhost';
  const url = new URL(req.url, ['http:', '', hostHdr].join('/'));
  const p = url.pathname;

  try {
    if (p === '/api/health') {
      return json(res, { ok: true, online: true, mode: 'node-local', github: ghConfigured(), players: peers.size });
    }
    if (p === '/api/online') {
      return json(res, { ok: true, online: peers.size, peers: Array.from(peers.values()).map(peerSnapshot) });
    }
    if (p === '/api/discuss/live' && req.method === 'GET') {
      const wantRefresh = url.searchParams.get('refresh') === '1';
      if (wantRefresh || !db.liveDiscuss.lastSyncAt || Date.now() - db.liveDiscuss.lastSyncAt > 45000) {
        await refreshLiveDiscussLocal(wantRefresh);
      }
      return json(res, { ok: true, ...getLiveDiscussPayload() });
    }
    if (p === '/api/discuss/refresh' && req.method === 'POST') {
      const pulled = await refreshLiveDiscussLocal(true);
      return json(res, { ok: true, pulled, ...getLiveDiscussPayload() });
    }
    if (p === '/api/discuss/sync' && req.method === 'POST') {
      const expectedKey = String(process.env.SCRAPLING_SYNC_KEY || 'cj2024-scrapling-live');
      const givenKey = String(req.headers['x-scrapling-key'] || '');
      const caller = userByToken(extractToken(req, url));
      if (givenKey !== expectedKey && !isSuUser(caller)) {
        return json(res, { ok: false, msg: 'Scrapling 同步密钥无效或需要 SU 权限' }, 403);
      }
      const body = await readJson(req);
      const stored = upsertLiveDiscussLocal(body.threads || [], body.engine || 'D4Vinci/Scrapling');
      return json(res, { ok: true, stored, ...getLiveDiscussPayload() });
    }
    if (p === '/api/issues' && req.method === 'GET') {
      return json(res, { ok: true, openBugs: 0, list: [...db.issues].sort((a, b) => b.id - a.id).slice(0, 50) });
    }
    if (p === '/api/issues' && req.method === 'POST') {
      const user = userByToken(extractToken(req, url));
      const body = await readJson(req);
      const title = String(body.title || '').replace(/\s+/g, ' ').trim().slice(0, 64);
      const detail = String(body.detail || '').trim().slice(0, 240);
      if (!title) return json(res, { ok: false, msg: '请先填写 Issue 标题' }, 400);
      const wasBug = String(body.type || '').toLowerCase() === 'bug';
      const nextId = (db.issues.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0) || 0) + 1;
      const item = {
        id: nextId,
        uid: user ? Number(user.uid) : 0,
        nickname: user ? user.nickname : String(body.nickname || '热心冒险者').slice(0, 12),
        skin: user ? sanitizeSkin(user.skin) : sanitizeSkin(body.skin),
        origType: wasBug ? 'bug' : 'feature',
        type: 'feature',
        wasBug,
        title,
        detail,
        created: Date.now(),
      };
      db.issues.push(item);
      if (db.issues.length > 100) db.issues.splice(0, db.issues.length - 100);
      scheduleSave();
      if (wasBug) {
        wsBroadcast({
          t: 'chat',
          uid: 0,
          nickname: 'Issues 裁决庭',
          skin: 'god_gunmu',
          sys: true,
          text: `🚨 ${item.nickname} 试图反馈 BUG《${title}》——系统裁决：这不是 BUG，这是 FEATURE ！！！（已自动改为 ✨ FEATURE）`,
          ts: Date.now(),
        });
      }
      return json(res, { ok: true, convertedFromBug: wasBug, openBugs: 0, issue: item });
    }
    if (p === '/api/leaderboard' && req.method === 'GET') {
      const list = db.users
        .filter((u) => Number(u.uid) > 0)
        .sort((a, b) => finiteNum(b.rp, 0) - finiteNum(a.rp, 0) || (Number(b.day) || 1) - (Number(a.day) || 1) || a.uid - b.uid)
        .slice(0, 50)
        .map((u, i) => ({
          rank: i + 1,
          uid: Number(u.uid),
          nickname: u.nickname,
          skin: sanitizeSkin(u.skin),
          rp: Math.trunc(finiteNum(u.rp, 0)),
          day: clampNum(u.day, 1, 99999, 1),
          su: isSuUser(u),
          online: byUid.has(Number(u.uid)),
        }));
      const root = db.users.find((u) => Number(u.uid) === 0);
      return json(res, {
        ok: true,
        root: root ? { uid: 0, nickname: root.nickname, skin: sanitizeSkin(root.skin), infinite: true, su: true, online: byUid.has(0) } : null,
        list,
      });
    }
    if (p.startsWith('/api/users/') && req.method === 'GET') {
      const uid = Number(p.slice('/api/users/'.length));
      const u = db.users.find((x) => Number(x.uid) === uid);
      if (!u) return json(res, { ok: false, msg: '未找到该玩家' }, 404);
      const liveSock = byUid.get(uid);
      const live = liveSock ? peers.get(liveSock) : null;
      return json(res, {
        ok: true,
        profile: { ...publicProfile(u), online: Boolean(live), area: live?.area || null, zone: live?.zone || null },
      });
    }
    if (p === '/api/auth/register' && req.method === 'POST') {
      const body = await readJson(req);
      const method = String(body.method || '');
      const rawAcc = String(body.account || '').trim();
      const clientHash = String(body.hash || '');
      const nickname = String(body.nickname || '').trim();
      if (method !== 'phone' && method !== 'email') return json(res, { ok: false, msg: '请使用手机号或邮箱注册' });
      if (method === 'phone' && !PHONE_RE.test(rawAcc)) return json(res, { ok: false, msg: '手机号格式不对（需要 11 位大陆手机号）' });
      if (method === 'email' && !EMAIL_RE.test(rawAcc)) return json(res, { ok: false, msg: '邮箱格式不对' });
      if (!HEX64_RE.test(clientHash)) return json(res, { ok: false, msg: '密码校验格式无效' });
      if (nickname.length < 1 || nickname.length > 12) return json(res, { ok: false, msg: '昵称需要 1~12 个字' });

      const accountKey = `${method}:${rawAcc.toLowerCase()}`;
      if (db.users.some((u) => u.account === accountKey)) {
        return json(res, { ok: false, msg: '这个账号已经注册过了，直接登录吧' });
      }
      const uid = db.nextUid++;
      const isSu = DEFAULT_SU_UIDS.has(uid);
      const user = {
        uid,
        method,
        account: accountKey,
        pwdHash: sha256Hex(`cj2024-srv::${accountKey}::${clientHash}`),
        nickname,
        gender: 'hidden',
        bio: '',
        bioType: 'text',
        skin: sanitizeSkin(body.skin),
        benqi: clampNum(body.benqi, 0, 100, 100),
        rp: finiteNum(body.rp, 20),
        rpRev: 0,
        day: clampNum(body.day, 1, 9999, 1),
        storyDone: [],
        pets: sanitizePets(body.pets),
        unlockedSkins: ['qzl'],
        shards: { qzl: [true, true, true] },
        flags: {},
        admin: isSu,
        su: isSu,
        discount: isSu ? 0 : 10,
        created: Date.now(),
      };
      db.users.push(user);
      const token = randomToken();
      db.sessions[token] = uid;
      scheduleSave();
      return json(res, {
        ok: true,
        token,
        profile: publicProfile(user),
        save: savePayload(user),
        msg: `注册成功！你的全服唯一 UID 是 ${uid}${isSu ? '（已激活 SU 权限与 0 折特权）' : ''}`,
      });
    }
    if (p === '/api/auth/login' && req.method === 'POST') {
      const body = await readJson(req);
      const method = String(body.method || '');
      const rawAcc = String(body.account || '').trim();
      const clientHash = String(body.hash || '');
      if (!rawAcc || !HEX64_RE.test(clientHash)) return json(res, { ok: false, msg: '请输入完整的账号和密码' });

      let user = null;
      if (method === 'uid') {
        if (Number(rawAcc) === 0) return json(res, { ok: false, msg: 'UID 0 请通过 SU 账号在 SU 终端一键切入' });
        user = db.users.find((u) => Number(u.uid) === Number(rawAcc));
      } else if (method === 'phone' || method === 'email') {
        user = db.users.find((u) => u.account === `${method}:${rawAcc.toLowerCase()}`);
      } else return json(res, { ok: false, msg: '登录方式不对' });

      const expected = user?.pwdHash || sha256Hex('dummy');
      const cand = user ? sha256Hex(`cj2024-srv::${user.account}::${clientHash}`) : '';
      if (!user || !user.pwdHash || cand !== expected) return json(res, { ok: false, msg: '账号或密码不对' });

      const token = randomToken();
      db.sessions[token] = user.uid;
      scheduleSave();
      return json(res, {
        ok: true,
        token,
        profile: publicProfile(user),
        save: savePayload(user),
        msg: `欢迎回来，${user.nickname}（UID ${user.uid}${isSuUser(user) ? ' · SU' : ''}）`,
      });
    }
    if (p === '/api/auth/me' && req.method === 'GET') {
      const user = userByToken(extractToken(req, url));
      if (!user) return json(res, { ok: false, msg: '未登录' }, 401);
      return json(res, { ok: true, profile: publicProfile(user), save: savePayload(user) });
    }
    if (p === '/api/auth/logout' && req.method === 'POST') {
      const tok = extractToken(req, url);
      if (tok) {
        delete db.sessions[tok];
        scheduleSave();
      }
      return json(res, { ok: true });
    }
    if (p === '/api/profile/update' && req.method === 'POST') {
      const user = userByToken(extractToken(req, url));
      if (!user) return json(res, { ok: false, msg: '未登录' }, 401);
      const body = await readJson(req);
      if (body.nickname !== undefined) {
        const n = String(body.nickname).trim();
        if (n.length < 1 || n.length > 12) return json(res, { ok: false, msg: '昵称需要 1~12 个字' });
        user.nickname = n;
      }
      if (body.gender !== undefined && VALID_GENDERS.has(body.gender)) user.gender = body.gender;
      if (body.bio !== undefined) user.bio = String(body.bio).slice(0, 500);
      if (body.bioType !== undefined) user.bioType = body.bioType === 'md' ? 'md' : 'text';
      if (body.skin !== undefined) user.skin = sanitizeSkin(body.skin);
      scheduleSave();
      const liveSock = byUid.get(Number(user.uid));
      if (liveSock && peers.has(liveSock)) {
        const st = peers.get(liveSock);
        st.nickname = user.nickname;
        st.skin = user.skin;
        wsBroadcast({ t: 'profile', peer: peerSnapshot(st) });
      }
      return json(res, { ok: true, profile: publicProfile(user) });
    }
    if (p === '/api/save/sync' && req.method === 'POST') {
      const user = userByToken(extractToken(req, url));
      if (!user) return json(res, { ok: false, msg: '未登录' }, 401);
      const body = await readJson(req);
      const isInf = Number(user.uid) === 0;
      const curRev = clampNum(user.rpRev, 0, 1e9, 0);
      const clientRev = body.rpRev !== undefined ? clampNum(body.rpRev, 0, 1e9, 0) : curRev;
      const staleRp = !isInf && clientRev < curRev;
      if (!isInf && body.benqi !== undefined) user.benqi = clampNum(body.benqi, 0, 100, user.benqi ?? 100);
      if (!isInf && !staleRp && body.rp !== undefined) user.rp = finiteNum(body.rp, user.rp ?? 20);
      if (body.day !== undefined) user.day = Math.floor(clampNum(body.day, 1, 99999, user.day ?? 1));
      if (body.storyDone !== undefined) user.storyDone = sanitizeStoryDone(body.storyDone);
      if (body.pets !== undefined) user.pets = sanitizePets(body.pets);
      if (!isInf && body.unlockedSkins !== undefined) user.unlockedSkins = sanitizeSkinsList(body.unlockedSkins);
      if (body.shards !== undefined) user.shards = sanitizeShards(body.shards);
      if (body.flags !== undefined && typeof body.flags === 'object') user.flags = body.flags;
      if (body.skin !== undefined) user.skin = sanitizeSkin(body.skin);
      scheduleSave();
      return staleRp ? json(res, { ok: true, staleRp: true, rp: user.rp, rpRev: curRev }) : json(res, { ok: true, rpRev: curRev });
    }
    if (p === '/api/su/gift-rp' && req.method === 'POST') {
      const caller = userByToken(extractToken(req, url));
      if (!caller) return json(res, { ok: false, msg: '未登录' }, 401);
      if (!isSuUser(caller)) return json(res, { ok: false, msg: '需要超管（SU / UID 0）权限' }, 403);
      const body = await readJson(req);
      const toUid = Number(body.toUid);
      const amount = Number(body.amount);
      const note = String(body.note || '').trim().slice(0, 60);
      const target = db.users.find((u) => Number(u.uid) === toUid);
      if (!target) return json(res, { ok: false, msg: `未找到 UID ${toUid}` }, 404);
      if (!Number.isFinite(amount) || amount === 0) return json(res, { ok: false, msg: '赠送数量需为非 0 数值' }, 400);
      const nextRpRev = clampNum(target.rpRev, 0, 1e9, 0) + 1;
      if (toUid !== 0) {
        target.rp = finiteNum(target.rp, 0) + amount;
        target.rpRev = nextRpRev;
      }
      scheduleSave();
      const senderLabel = Number(caller.uid) === 0 ? 'UID 0 · 至高总库' : `${caller.nickname}（UID ${caller.uid} · SU）`;
      const sock = byUid.get(toUid);
      if (sock) {
        if (peers.has(sock)) {
          const st = peers.get(sock);
          st.rp = target.rp;
          wsBroadcast({ t: 'profile', peer: peerSnapshot(st) });
        }
        wsSend(sock, { t: 'rp_gift', fromUid: caller.uid, fromNick: senderLabel, toUid, amount, rp: target.rp, rpRev: nextRpRev, note });
      }
      const signStr = amount >= 0 ? `+${amount}` : `${amount}`;
      wsBroadcast({
        t: 'chat',
        uid: 0,
        nickname: '系统公告',
        skin: 'god_gunmu',
        sys: true,
        text: `⚡ ${senderLabel} 向 ${target.nickname}（UID ${toUid}）赠送了 ${signStr} RP（当前 ${toUid === 0 ? '∞' : Math.trunc(target.rp)} RP）${note ? `：「${note}」` : '！'}`,
        ts: Date.now(),
      });
      return json(res, { ok: true, toUid, toNickname: target.nickname, amount, rp: target.rp, rpRev: nextRpRev, msg: `已向 ${target.nickname}（UID ${toUid}）赠送 ${signStr} RP！` });
    }
    if (p === '/api/su/set-privilege' && req.method === 'POST') {
      const caller = userByToken(extractToken(req, url));
      if (!caller) return json(res, { ok: false, msg: '未登录' }, 401);
      if (!isSuUser(caller)) return json(res, { ok: false, msg: '需要 SU 权限' }, 403);
      const body = await readJson(req);
      const toUid = Number(body.toUid);
      const target = db.users.find((u) => Number(u.uid) === toUid);
      if (!target) return json(res, { ok: false, msg: `未找到 UID ${toUid}` }, 404);
      if (body.discount !== undefined) target.discount = clampNum(body.discount, 0, 10, 10);
      if (body.su !== undefined && !DEFAULT_SU_UIDS.has(toUid)) {
        target.su = Boolean(body.su);
        target.admin = Boolean(body.su);
      }
      scheduleSave();
      const sock = byUid.get(toUid);
      if (sock) wsSend(sock, { t: 'privilege_update', profile: publicProfile(target), fromNick: caller.nickname });
      return json(res, { ok: true, profile: publicProfile(target), msg: `已更新 UID ${toUid} 的折扣与权限` });
    }
    if (p === '/api/su/assume-uid0' && req.method === 'POST') {
      const caller = userByToken(extractToken(req, url));
      if (!caller) return json(res, { ok: false, msg: '未登录' }, 401);
      if (!isSuUser(caller)) return json(res, { ok: false, msg: '仅 SU 可切入 UID 0' }, 403);
      const root = db.users.find((u) => Number(u.uid) === 0);
      const token = randomToken();
      db.sessions[token] = 0;
      scheduleSave();
      return json(res, {
        ok: true,
        token,
        profile: publicProfile(root),
        save: savePayload(root),
        msg: '⚡ 已切换至 UID 0（全无限总库账号）！',
      });
    }
    if (p === '/api/auth/github/start') {
      if (!ghConfigured()) return json(res, { ok: false, reason: 'github-not-configured' });
      const cb = `${['http:', '', hostHdr].join('/')}/api/auth/github/callback`;
      const redirect = `${GH_AUTH_URL}?client_id=${encodeURIComponent(process.env.GITHUB_CLIENT_ID)}&redirect_uri=${encodeURIComponent(cb)}&scope=read:user&state=${randomToken().slice(0, 12)}`;
      res.writeHead(302, { Location: redirect });
      return res.end();
    }
    if (p === '/api/auth/github/callback') {
      const code = url.searchParams.get('code');
      if (!code || !ghConfigured()) return send(res, 400, 'github 未配置或缺少 code', 'text/plain; charset=utf-8');
      const tokRes = await request(GH_TOKEN_URL, {
        method: 'POST',
        body: `client_id=${encodeURIComponent(process.env.GITHUB_CLIENT_ID)}&client_secret=${encodeURIComponent(process.env.GITHUB_CLIENT_SECRET)}&code=${encodeURIComponent(code)}`,
        headers: { Accept: 'application/json' },
      });
      const tok = JSON.parse(tokRes.body || '{}');
      if (!tok.access_token) return send(res, 401, 'github token exchange failed', 'text/plain');
      const userRes = await request(GH_USER_URL, {
        headers: { Authorization: `Bearer ${tok.access_token}`, Accept: 'application/vnd.github+json' },
      });
      const gh = JSON.parse(userRes.body || '{}');
      if (!gh.login) return send(res, 401, 'github user fetch failed', 'text/plain');
      const accKey = `github:${String(gh.login).toLowerCase()}`;
      let user = db.users.find((u) => u.account === accKey);
      if (!user) {
        const uid = db.nextUid++;
        const isSu = DEFAULT_SU_UIDS.has(uid);
        user = {
          uid,
          method: 'github',
          account: accKey,
          pwdHash: null,
          nickname: String(gh.login).trim().slice(0, 12),
          gender: 'hidden',
          bio: '',
          bioType: 'text',
          skin: 'qzl',
          benqi: 100,
          rp: 70,
          day: 1,
          pets: [],
          admin: isSu,
          su: isSu,
          discount: isSu ? 0 : 10,
          created: Date.now(),
        };
        db.users.push(user);
      }
      const token = randomToken();
      db.sessions[token] = user.uid;
      scheduleSave();
      res.writeHead(302, { Location: `/?authToken=${encodeURIComponent(token)}` });
      return res.end();
    }

    return await serveStatic(res, p);
  } catch (e) {
    return send(res, 500, JSON.stringify({ ok: false, reason: 'server-error', detail: String((e && e.message) || e) }));
  }
});

server.on('upgrade', (req, socket) => {
  const hostHdr = req.headers.host || 'localhost';
  const url = new URL(req.url, ['http:', '', hostHdr].join('/'));
  if (url.pathname !== '/api/ws') {
    socket.destroy();
    return;
  }
  const user = userByToken(extractToken(req, url));
  if (!user) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
    return;
  }
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = crypto
    .createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
  );
  attachWebSocket(socket, user);
});

server.listen(PORT, HOST, () => {
  console.log(`[冲奖王朝：2024] 本地联机服务器已启动 (PORT=${PORT})`);
});
