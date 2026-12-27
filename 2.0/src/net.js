// 实时联机层（Cloudflare Workers + Durable Objects WebSocket）：
//  - 自动重连、心跳测速（RTT）、15Hz 运动状态与房间同步
//  - 世界实时聊天面板（Enter 聚焦发言，显示 [ROOT] / [SU] 徽标）+ 3D 头顶气泡联动
//  - 接收超管（UID 0 / SU）实时赠送的正负无界 RP 通知与折扣特权推送
//  - 在线玩家名册弹窗（查看他人手账、超管一键给对方赠送正负 RP、一键传送到好友身边）

import { auth, apiBase, GENDERS } from './auth.js';
import { getSkin, SKINS } from './characters/skins.js';
import { systems } from './systems.js';
import { renderMd } from './ui.js';
import { matchDiscussChatEasterEgg } from './discuss.js';

const $ = (id) => document.getElementById(id);

function wsEndpoint(token) {
  const base = apiBase();
  let origin;
  if (base && /^https?:\/\//i.test(base)) {
    origin = base.replace(/^http/i, 'ws');
  } else {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    origin = `${proto}//${window.location.host}`;
  }
  return `${origin}/api/ws?token=${encodeURIComponent(token)}`;
}

export class NetClient {
  constructor({ world, ui, onTeleportDone, onOnline, onRemoteGift, onLiveDiscuss }) {
    this.world = world;
    this.ui = ui;
    this.onTeleportDone = onTeleportDone;
    this.onOnline = onOnline;
    this.onRemoteGift = onRemoteGift;
    this.onLiveDiscuss = onLiveDiscuss;
    this.ws = null;
    this.connected = false;
    this.active = false;
    this.onlineCount = 1;
    this.rtt = null;
    this.peers = new Map(); // uid -> peer snapshot
    this._reconnectTimer = null;
    this._pingTimer = null;
    this._backoff = 1000;
    this._sendAcc = 0;
    this._idleAcc = 0;
    this._lastSent = null;
    this.chatCollapsed = false;

    this._bindDom();
    this.world.onSkill = (skillId) => {
      this._send({ t: 'skill', id: skillId });
    };
  }

  _bindDom() {
    const btnOnline = $('btnOnline');
    if (btnOnline) {
      btnOnline.addEventListener('click', () => this.openRoster());
    }
    const chatToggle = $('chatToggle');
    if (chatToggle) {
      chatToggle.addEventListener('click', () => {
        this.chatCollapsed = !this.chatCollapsed;
        $('chatWidget')?.classList.toggle('collapsed', this.chatCollapsed);
        chatToggle.textContent = this.chatCollapsed ? '展开' : '收起';
      });
    }
    const chatForm = $('chatForm');
    const chatInput = $('chatInput');
    if (chatForm && chatInput) {
      chatForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = chatInput.value.trim();
        if (!text) {
          chatInput.blur();
          return;
        }
        this.sendChat(text);
        chatInput.value = '';
      });
      chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          chatInput.blur();
        }
      });
    }
  }

  get chatFocused() {
    const el = $('chatInput');
    return Boolean(el && document.activeElement === el);
  }

  focusChat() {
    const widget = $('chatWidget');
    const input = $('chatInput');
    if (!widget || !input) return;
    if (this.chatCollapsed) {
      this.chatCollapsed = false;
      widget.classList.remove('collapsed');
      const toggle = $('chatToggle');
      if (toggle) toggle.textContent = '收起';
    }
    input.focus();
  }

  start() {
    this.active = true;
    this._updateStatusUi();
    this._connect();
  }

  restart() {
    this.stop();
    this.start();
  }

  stop() {
    this.active = false;
    clearTimeout(this._reconnectTimer);
    clearInterval(this._pingTimer);
    this._reconnectTimer = null;
    this._pingTimer = null;
    this.connected = false;
    this.peers.clear();
    this.world.clearRemotePeers();
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        /* ignore */
      }
      this.ws = null;
    }
    this._updateStatusUi();
  }

  _connect() {
    if (!this.active) return;
    if (!auth.isCloud || !auth.token) {
      this.connected = false;
      this._updateStatusUi('离线单机');
      return;
    }
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this._updateStatusUi('连接中…', 'warn');
    let ws;
    try {
      ws = new WebSocket(wsEndpoint(auth.token));
    } catch {
      this._scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      this.connected = true;
      this._backoff = 1000;
      this._lastSent = null;
      this._updateStatusUi();
      this._sendStateNow();
      clearInterval(this._pingTimer);
      this._pingTimer = setInterval(() => {
        this._send({ t: 'ping', ts: Date.now() });
      }, 6000);
      this._send({ t: 'ping', ts: Date.now() });
    };

    ws.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      this._handleMessage(msg);
    };

    ws.onclose = (ev) => {
      this.connected = false;
      clearInterval(this._pingTimer);
      this._pingTimer = null;
      this.peers.clear();
      this.world.clearRemotePeers();
      if (ev.code === 4001) {
        this._updateStatusUi('已在另一窗口连接', 'warn');
        return;
      }
      this._updateStatusUi('重连中…', 'warn');
      this._scheduleReconnect();
    };

    ws.onerror = () => {};
  }

  _scheduleReconnect() {
    if (!this.active || this._reconnectTimer) return;
    const wait = this._backoff;
    this._backoff = Math.min(12000, Math.round(this._backoff * 1.6));
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      this._connect();
    }, wait);
  }

  _send(obj) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(obj));
      return true;
    } catch {
      return false;
    }
  }

  _handleMessage(msg) {
    const myUid = auth.profile?.uid;
    if (!msg || typeof msg !== 'object') return;

    if (msg.t === 'welcome') {
      this.onlineCount = msg.online || (msg.peers ? msg.peers.length : 1);
      this.peers.clear();
      for (const p of msg.peers || []) this.peers.set(Number(p.uid), p);
      this.world.syncRemotePeers(msg.peers || [], myUid);
      const listEl = $('chatList');
      if (listEl) listEl.innerHTML = '';
      for (const c of msg.chat || []) this._appendChatDom(c);
      this._appendChatDom({ sys: true, text: `已接入码力王国实时服务器（当前在线 ${this.onlineCount} 人）` });
      this._updateStatusUi();
      this.onOnline?.();
      return;
    }

    if (msg.t === 'pong') {
      if (msg.ts) this.rtt = Math.max(1, Date.now() - Number(msg.ts));
      if (msg.online) this.onlineCount = msg.online;
      this._updateStatusUi();
      return;
    }

    if (msg.t === 'join' && msg.peer) {
      this.onlineCount = msg.online || this.onlineCount + 1;
      this.peers.set(Number(msg.peer.uid), msg.peer);
      this.world.upsertRemotePeer(msg.peer, myUid);
      if (Number(msg.peer.uid) !== Number(myUid)) {
        const tag = Number(msg.peer.uid) === 0 ? '[ROOT] ' : msg.peer.su ? '[SU] ' : '';
        this._appendChatDom({ sys: true, text: `${tag}${msg.peer.nickname}（UID ${msg.peer.uid}）进入了世界` });
      }
      this._updateStatusUi();
      return;
    }

    if (msg.t === 'state') {
      const existing = this.peers.get(Number(msg.uid)) || {};
      const merged = { ...existing, ...msg };
      this.peers.set(Number(msg.uid), merged);
      this.world.upsertRemotePeer(merged, myUid);
      return;
    }

    if (msg.t === 'profile' && msg.peer) {
      const existing = this.peers.get(Number(msg.peer.uid)) || {};
      const merged = { ...existing, ...msg.peer };
      this.peers.set(Number(msg.peer.uid), merged);
      this.world.upsertRemotePeer(merged, myUid);
      return;
    }

    if (msg.t === 'skill') {
      this.world.triggerRemoteSkill(msg.uid, msg.id);
      return;
    }

    if (msg.t === 'rp_gift') {
      systems.applyServerRp(msg.rp, msg.rpRev);
      this.ui.syncStats();
      this.onRemoteGift?.(msg);
      const amt = Number(msg.amount) || 0;
      const sign = amt >= 0 ? `+${amt}` : `${amt}`;
      const p = this.world.player;
      this.world.floatText(`${sign} RP`, p.x, p.y + 2.1, p.z, amt >= 0 ? '#ffd24a' : '#ff5a66');
      this.ui.banner(
        amt >= 0
          ? `⚡ 收到 ${msg.fromNick} 赠送的 ${sign} RP！`
          : `⚡ 被 ${msg.fromNick} 赠送了 ${sign} RP！`,
      );
      this.ui.toast(`RP 变动 ${sign}（当前 ${systems.isInfinite ? '∞' : Math.trunc(systems.rp)} RP）${msg.note ? `：「${msg.note}」` : ''}`);
      return;
    }

    if (msg.t === 'privilege_update' && msg.profile) {
      auth.applyPrivilegeUpdate(msg.profile);
      this.ui.syncStats();
      this.onRemoteGift?.(msg);
      const disc = msg.profile.discount <= 0 ? '0 折（免费）' : `${msg.profile.discount} 折`;
      this.ui.toast(`👑 ${msg.fromNick || 'SU'} 已更新你的专属皮肤折扣为 ${disc}`);
      return;
    }

    if (msg.t === 'leave') {
      this.onlineCount = Math.max(1, msg.online || this.onlineCount - 1);
      this.peers.delete(Number(msg.uid));
      this.world.removeRemotePeer(msg.uid);
      if (msg.nickname) {
        this._appendChatDom({ sys: true, text: `${msg.nickname} 离开了世界` });
      }
      this._updateStatusUi();
      return;
    }

    if (msg.t === 'chat') {
      this._appendChatDom(msg);
      const isSelf = Number(msg.uid) === Number(myUid);
      this.world.showChatBubble(msg.uid, msg.text, isSelf);
      return;
    }

    if (msg.t === 'discuss_live' && Array.isArray(msg.list)) {
      auth.applyLiveDiscussPush(msg);
      this.onLiveDiscuss?.(msg);
      return;
    }

    if (msg.t === 'sys') {
      this._appendChatDom({ sys: true, text: msg.text });
      return;
    }

    if (msg.t === 'replaced') {
      this.ui.toast(msg.msg || '账号已在另一窗口连接');
    }
  }

  sendChat(text) {
    const clean = String(text || '').trim().slice(0, 80);
    if (!clean) return;
    this.onOnline?.();
    const egg = matchDiscussChatEasterEgg(clean);
    if (!this.connected) {
      const p = auth.profile;
      this._appendChatDom({ uid: p?.uid ?? 1, nickname: p?.nickname || '我', skin: this.world.equippedId, su: auth.isSu, text: clean });
      this.world.showChatBubble(p?.uid ?? 1, clean, true);
      if (egg) setTimeout(() => this._appendChatDom({ sys: true, text: egg }), 180);
      return;
    }
    this._send({ t: 'chat', text: clean });
    if (egg) setTimeout(() => this._appendChatDom({ sys: true, text: egg }), 260);
  }

  _appendChatDom(item) {
    const list = $('chatList');
    if (!list) return;
    const row = document.createElement('div');
    if (item.sys) {
      row.className = 'chat-msg sys';
      row.textContent = item.text;
    } else {
      row.className = 'chat-msg';
      const skin = getSkin(item.skin) || SKINS[0];
      const badge = document.createElement('button');
      badge.type = 'button';
      badge.className = 'chat-author';
      badge.style.setProperty('--author-color', skin.body);
      const prefix = Number(item.uid) === 0 ? '[ROOT] ' : (item.su || item.uid === 3 || item.uid === 4) ? '[SU] ' : '';
      badge.textContent = `${prefix}${item.nickname}`;
      badge.title = `查看 UID ${item.uid} 的玩家手账`;
      badge.addEventListener('click', () => this.inspectPlayer(item.uid));
      const sep = document.createElement('span');
      sep.className = 'chat-colon';
      sep.textContent = '：';
      const txt = document.createElement('span');
      txt.className = 'chat-text';
      txt.textContent = item.text;
      row.append(badge, sep, txt);
    }
    list.appendChild(row);
    while (list.children.length > 50) list.removeChild(list.firstChild);
    list.scrollTop = list.scrollHeight;
  }

  _updateStatusUi(overrideText = null, state = null) {
    const dot = $('onlineDot');
    const txt = $('onlineText');
    const sub = $('onlineSub');
    if (!dot || !txt) return;
    const kind = state || (this.connected ? 'on' : auth.isCloud ? 'warn' : 'off');
    dot.className = `online-dot ${kind}`;
    if (overrideText) {
      txt.textContent = overrideText;
      if (sub) sub.textContent = auth.isCloud ? 'CLOUD REALM' : 'LOCAL MODE';
    } else if (this.connected) {
      txt.textContent = `在线 ${Math.max(1, this.onlineCount)} 人`;
      if (sub) sub.textContent = this.rtt != null ? `${this.rtt} ms · 实时联机` : '实时联机';
    } else {
      txt.textContent = auth.isCloud ? '未连接' : '单机模式';
      if (sub) sub.textContent = 'OFFLINE';
    }
  }

  _buildStatePacket() {
    const p = this.world.player;
    const speed = Math.hypot(p.vx, p.vz);
    return {
      t: 'state',
      x: Number(p.x.toFixed(3)),
      y: Number(p.y.toFixed(3)),
      z: Number(p.z.toFixed(3)),
      yaw: Number(p.yaw.toFixed(3)),
      vx: Number(p.vx.toFixed(2)),
      vy: Number(p.vy.toFixed(2)),
      vz: Number(p.vz.toFixed(2)),
      speed: Number(speed.toFixed(2)),
      grounded: Boolean(p.grounded),
      swimming: Boolean(this.world.swimming),
      area: this.world.area,
      zone: this.world.zone || this.world.zoneName(),
      skin: this.world.equippedId,
      day: systems.day,
    };
  }

  _sendStateNow() {
    if (!this.connected) return;
    const pkt = this._buildStatePacket();
    this._lastSent = pkt;
    this._send(pkt);
  }

  update(dt) {
    if (!this.connected) return;
    this._sendAcc += dt;
    this._idleAcc += dt;
    if (this._sendAcc < 0.066) return;
    this._sendAcc = 0;

    const pkt = this._buildStatePacket();
    const prev = this._lastSent;
    const moved =
      !prev ||
      prev.area !== pkt.area ||
      prev.skin !== pkt.skin ||
      prev.day !== pkt.day ||
      prev.grounded !== pkt.grounded ||
      Math.hypot(pkt.x - prev.x, pkt.z - prev.z) > 0.015 ||
      Math.abs(pkt.y - prev.y) > 0.015 ||
      Math.abs(pkt.yaw - prev.yaw) > 0.03 ||
      pkt.speed > 0.05;

    if (moved || this._idleAcc >= 1.2) {
      this._idleAcc = 0;
      this._lastSent = pkt;
      this._send(pkt);
    }
  }

  openRoster() {
    const myUid = auth.profile?.uid;
    this.ui.openModal(`在线玩家 · ${this.connected ? Math.max(1, this.onlineCount) : 1} 人`, (body) => {
      const note = document.createElement('p');
      note.className = 'm-note';
      note.textContent = this.connected
        ? `已接入实时联机服务器${this.rtt != null ? `（延迟 ${this.rtt} ms）` : ''}。点击玩家可查看手账、传送到 TA 身边${auth.isSu ? '，或以超管权限给 TA 赠送正负无界 RP' : ''}。`
        : '当前处于离线模式；部署在联机服务器后可与全服玩家同屏漫游、实时聊天。';
      body.append(note);

      this.ui.row(body, '🏆 查看全服 RP 排行榜', 'RP 管排名 →', () => this.ui.openLeaderboard());
      this.ui.row(body, '💬 打开 OI-Coding 讨论区神帖终端', '灌水彩蛋 (G) →', () => this.ui.openDiscussBoard({ source: 'roster' }));

      const list = Array.from(this.peers.values());
      if (!list.some((p) => Number(p.uid) === Number(myUid)) && auth.profile) {
        list.unshift({
          uid: auth.profile.uid,
          nickname: auth.profile.nickname,
          skin: this.world.equippedId,
          su: auth.isSu,
          day: systems.day,
          area: this.world.area,
          zone: this.world.zoneName(),
        });
      }
      list.sort((a, b) => (Number(a.uid) === Number(myUid) ? -1 : Number(b.uid) === Number(myUid) ? 1 : a.uid - b.uid));

      for (const peer of list) {
        const isMe = Number(peer.uid) === Number(myUid);
        const skin = getSkin(peer.skin) || SKINS[0];
        const roleTag = Number(peer.uid) === 0 ? ' [ROOT·∞]' : (peer.su || peer.uid === 3 || peer.uid === 4) ? ' [SU]' : '';
        const where = peer.zone || (peer.area === 'study' ? '码力王国自习室' : '中央广场');
        this.ui.row(
          body,
          `${isMe ? '🟢 ' : '✨ '}${peer.nickname}（UID ${peer.uid}）${roleTag} · ${skin.name}`,
          isMe ? `${where} · 我` : where,
          () => {
            if (isMe) {
              this.ui.closeModal();
              this.ui.profile();
            } else {
              this.inspectPlayer(peer.uid);
            }
          },
        );
      }
    });
  }

  async inspectPlayer(uid) {
    const myUid = auth.profile?.uid;
    if (Number(uid) === Number(myUid)) {
      this.ui.closeModal();
      this.ui.profile();
      return;
    }
    const livePeer = this.peers.get(Number(uid));
    const prof = (await auth.fetchUserProfile(uid)) || (livePeer ? {
      uid: livePeer.uid,
      nickname: livePeer.nickname,
      gender: 'hidden',
      bio: '',
      bioType: 'text',
      skin: livePeer.skin,
      su: livePeer.su,
      day: livePeer.day || 1,
      rp: livePeer.rp ?? 20,
      online: true,
      zone: livePeer.zone,
    } : null);

    if (!prof) {
      this.ui.toast('暂时无法读取该玩家的手账');
      return;
    }

    const skin = getSkin(prof.skin) || SKINS[0];
    const roleTag = Number(prof.uid) === 0 ? ' · ROOT 无限总库' : (prof.su || prof.uid === 3 || prof.uid === 4) ? ' · SU' : '';
    this.ui.openModal(`${prof.nickname} 的玩家手账`, (body) => {
      const card = document.createElement('div');
      card.className = 'peer-card-head';
      const av = document.createElement('div');
      av.className = 'peer-card-avatar';
      av.style.background = `radial-gradient(circle at 35% 30%, ${skin.body}, #1b2845)`;
      av.textContent = (prof.nickname || '?').slice(0, 1);
      const meta = document.createElement('div');
      meta.className = 'peer-card-meta';
      const line1 = document.createElement('strong');
      line1.textContent = `${prof.nickname} · UID ${prof.uid}${roleTag}`;
      const line2 = document.createElement('small');
      const gText = GENDERS[prof.gender] && prof.gender !== 'hidden' ? ` · ${GENDERS[prof.gender]}` : '';
      const rpText = Number(prof.uid) === 0 ? '∞ RP' : `${Math.trunc(Number(prof.rp ?? 0))} RP · Day ${prof.day || 1}`;
      const zText = prof.online ? `在线 · ${livePeer?.zone || prof.zone || '码力王国'}` : '离线';
      line2.textContent = `${skin.name}（${skin.type}）${gText} · ${rpText} · ${zText}`;
      meta.append(line1, line2);
      card.append(av, meta);
      body.append(card);

      const bioBox = document.createElement('div');
      bioBox.className = 'profile-preview peer-card-bio';
      if (!prof.bio || !prof.bio.trim()) {
        bioBox.textContent = '这位冒险者很神秘，还没有写下个人简介。';
        bioBox.style.opacity = '0.65';
      } else if (prof.bioType === 'md') {
        bioBox.innerHTML = renderMd(prof.bio);
      } else {
        bioBox.textContent = prof.bio;
      }
      body.append(bioBox);

      if (livePeer) {
        this.ui.row(body, `🧭 传送到 ${prof.nickname} 身边`, livePeer.zone || '前往', () => {
          this.ui.closeModal();
          if (this.world.teleportToPeer(livePeer)) {
            this.onTeleportDone?.();
          }
        });
      }
      if (auth.isSu) {
        this.ui.row(body, `⚡ [SU] 给 ${prof.nickname}（UID ${prof.uid}）赠送 RP（可正可负） / 打折`, '打开 SU 终端 →', () => {
          this.ui.openSuConsole(prof.uid);
        });
      }
      this.ui.row(body, '← 返回在线玩家列表', '', () => this.openRoster());
    });
  }
}
