import { PET_INFO, systems } from './systems.js';
import { auth, GENDERS } from './auth.js';
import { SKINS, getSkin } from './characters/skins.js';
import { renderDiscussModal } from './discuss.js';
import { renderIssuesModal } from './issues.js';

// 大厅 HUD（犇气 / RP / Day / SU 终端）与功能弹窗（全服 RP 排行榜、每日剧情与下一天、SU 正负无界 RP 控制台、住宅家具面板）

const $ = (id) => document.getElementById(id);

export function renderMd(src) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = (s) => {
    s = esc(s);
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    return s;
  };
  const lines = String(src || '').replace(/\r/g, '').split('\n');
  const out = [];
  let list = null;
  const flush = () => {
    if (!list) return;
    out.push((list.ordered ? '<ol>' : '<ul>') + list.items.join('') + (list.ordered ? '</ol>' : '</ul>'));
    list = null;
  };
  for (const raw of lines) {
    if (/^###\s+/.test(raw)) { flush(); out.push('<h3>' + inline(raw.replace(/^###\s+/, '')) + '</h3>'); continue; }
    if (/^##\s+/.test(raw)) { flush(); out.push('<h2>' + inline(raw.replace(/^##\s+/, '')) + '</h2>'); continue; }
    if (/^#\s+/.test(raw)) { flush(); out.push('<h1>' + inline(raw.replace(/^#\s+/, '')) + '</h1>'); continue; }
    const ul = /^[-*]\s+/.exec(raw);
    const ol = /^\d+\.\s+/.exec(raw);
    if (ul || ol) {
      const ordered = !!ol;
      if (!list || list.ordered !== ordered) flush();
      if (!list) list = { ordered, items: [] };
      list.items.push('<li>' + inline(raw.replace(ul ? /^[-*]\s+/ : /^\d+\.\s+/, '')) + '</li>');
      continue;
    }
    flush();
    out.push(raw.trim() === '' ? '' : '<p>' + inline(raw) + '</p>');
  }
  flush();
  return out.join('\n');
}

export class UI {
  constructor({ onBuySeed, onEat, onSleep, onGoHome, onVisit, onAdvanceDay }) {
    this.benqiVal = $('benqiVal');
    this.benqiChip = $('benqiChip');
    this.rpVal = $('rpVal');
    this.rpChip = $('rpChip');
    this.dayText = $('dayText');
    this.daySub = $('daySub');
    this.dayChip = $('btnDay');
    this.suBtn = $('btnSu');
    this.statusPills = $('statusPills');
    this._lastPillKey = '';

    this.promptEl = $('ePrompt');
    this.bannerEl = $('zoneBanner');
    this.toastEl = $('toast');
    this.modal = $('modal');
    this.modalTitle = $('modalTitle');
    this.modalBody = $('modalBody');
    this.fade = $('fade');
    this._toastTimer = 0;
    this._bannerTimer = 0;

    this.onBuySeed = onBuySeed;
    this.onEat = onEat;
    this.onSleep = onSleep;
    this.onGoHome = onGoHome;
    this.onVisit = onVisit;
    this.onAdvanceDay = onAdvanceDay;
    this.onInspectPlayer = null;

    $('modalClose').addEventListener('click', () => this.closeModal());
    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) this.closeModal();
    });

    $('benqiChip')?.addEventListener('click', () => this.openBenqiInfo());
    $('rpChip')?.addEventListener('click', () => this.openLeaderboard());
    $('btnDay')?.addEventListener('click', () => this.openDayPanel());
    $('btnSu')?.addEventListener('click', () => this.openSuConsole());
  }

  get modalOpen() {
    return !this.modal.classList.contains('hidden');
  }

  bumpChip(el, key) {
    if (!el) return;
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
    clearTimeout(this[key]);
    this[key] = setTimeout(() => el.classList.remove('bump'), 320);
  }

  syncStats() {
    this.setBenqi(systems.benqi);
    this.setRp(systems.rp);
    this.setDay();
    if (this.suBtn) {
      this.suBtn.classList.toggle('hidden', !auth.isSu);
      this.suBtn.textContent = systems.isInfinite ? '⚡ UID0 无限终端' : '👑 SU 终端';
    }
  }

  setBenqi(v) {
    if (!this.benqiVal) return;
    const shown = systems.isInfinite ? '∞' : String(Math.floor(v));
    const pct = systems.isInfinite ? 100 : Math.max(0, Math.min(100, Math.round((v / systems.maxBenqi) * 100)));
    if (this.benqiChip) this.benqiChip.style.setProperty('--bq-pct', `${pct}%`);
    if (shown === this._bqShown) return;
    this._bqShown = shown;
    this.benqiVal.textContent = shown;
  }

  setRp(v) {
    if (!this.rpVal) return;
    const n = Number(v) || 0;
    const exact = systems.isInfinite ? '∞' : String(Math.trunc(n));
    let shown = exact;
    if (!systems.isInfinite) {
      const abs = Math.abs(Math.trunc(n));
      if (abs >= 1e12) shown = `${(n / 1e12).toFixed(2).replace(/\.?0+$/, '')}万亿`;
      else if (abs >= 1e8) shown = `${(n / 1e8).toFixed(2).replace(/\.?0+$/, '')}亿`;
    }
    this.rpChip?.classList.toggle('neg', !systems.isInfinite && n < 0);
    if (this.rpChip) {
      this.rpChip.title = `当前精确 RP：${exact} · 点击查看全服 RP 排行榜（L）`;
    }
    if (shown === this._rpShown) return;
    const first = this._rpShown === undefined;
    this._rpShown = shown;
    this.rpVal.textContent = shown;
    if (!first) this.bumpChip(this.rpVal.parentElement, '_rpT');
  }

  setDay() {
    if (!this.dayText || !this.daySub) return;
    const st = systems.currentStory();
    this.dayText.textContent = `Day ${systems.day}`;
    this.daySub.textContent = st.allDone ? '剧情完成 · 点下一天' : `今日剧情 ${st.doneCount}/${st.totalCount}`;
    this.dayChip?.classList.toggle('ready', st.allDone);
  }

  updateBuffs({ speedBuff = 0, slowBuff = 0, slashCd = 0, quakeCd = 0, magicSprintLeft = 0 } = {}) {
    if (!this.statusPills) return;
    const pills = [];
    if (speedBuff > 0.05) pills.push(['pill-speed', `🏃 疾跑 +25% · ${speedBuff.toFixed(1)}s`]);
    if (slowBuff > 0.05) pills.push(['pill-slow', `🐌 减速 -30% · ${slowBuff.toFixed(1)}s`]);
    if (magicSprintLeft > 0.05) pills.push(['pill-sprint', `💎 免税冲刺窗口 · ${magicSprintLeft.toFixed(1)}s`]);
    if (slashCd > 0.05) pills.push(['pill-cd', `⚔️ 挥砍 ${slashCd.toFixed(1)}s`]);
    if (quakeCd > 0.05) pills.push(['pill-cd', `💥 震地 ${quakeCd.toFixed(1)}s`]);
    const key = pills.map((p) => p[1]).join('|');
    if (key === this._lastPillKey) return;
    this._lastPillKey = key;
    if (!pills.length) {
      this.statusPills.innerHTML = '';
      return;
    }
    this.statusPills.innerHTML = pills
      .map(([cls, txt]) => `<span class="status-pill ${cls}">${txt}</span>`)
      .join('');
  }

  setPrompt(text, sub = '') {
    if (text) {
      const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const html = `<span>${esc(text)}</span>` + (sub ? `<small>${esc(sub)}</small>` : '');
      if (this.promptEl.innerHTML !== html) this.promptEl.innerHTML = html;
      this.promptEl.classList.toggle('with-sub', !!sub);
      this.promptEl.classList.add('show');
    } else {
      this.promptEl.classList.remove('show', 'with-sub');
    }
  }

  banner(text) {
    this.bannerEl.textContent = text;
    this.bannerEl.classList.add('show');
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => this.bannerEl.classList.remove('show'), 2400);
  }

  toast(msg) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.toastEl.classList.remove('show'), 2200);
  }

  closeModal() {
    this.modal.classList.add('hidden');
  }

  openModal(title, build) {
    this.modalTitle.textContent = title;
    this.modalBody.innerHTML = '';
    build(this.modalBody, this);
    this.modal.classList.remove('hidden');
  }

  row(parent, left, right, onClick, cls = '') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `m-row ${cls}`;
    const l = document.createElement('span');
    l.textContent = left;
    const r = document.createElement('span');
    r.className = 'm-right';
    r.textContent = right;
    b.append(l, r);
    if (onClick) b.addEventListener('click', onClick);
    parent.append(b);
    return b;
  }

  /* ---------- 1. 大厅犇气说明面板 ---------- */

  openBenqiInfo() {
    this.openModal('大厅犇气 · 状态详情', (body) => {
      const val = systems.isInfinite ? '∞ / 100' : `${Math.floor(systems.benqi)} / ${systems.maxBenqi}`;
      const p = document.createElement('p');
      p.className = 'm-note';
      p.textContent =
        `当前大厅犇气：${val}。犇气是大厅漫游专属活力值（进入对局后局内犇气独立计算）：释放挥砍（F，消耗 8）与震地（Q，消耗 18）会消耗大厅犇气；漫步休息自动回气，品尝美食、汲取魔界水晶、在家睡觉或进入「下一天」均可瞬间恢复犇气。`;
      body.appendChild(p);
      this.row(body, '⚡ 原地深呼吸吐纳（+15 大厅犇气）', '恢复活力', () => {
        systems.addBenqi(15);
        this.syncStats();
        this.toast('吐纳顺畅，大厅犇气 +15');
        this.closeModal();
      });
    });
  }

  /* ---------- 1.5 OI-Coding 讨论区（oi-coding.cn/discuss）神帖彩蛋终端 ---------- */

  openDiscussBoard(opts = {}) {
    this.openModal('💬 OI-Coding & MTOJ · 双域神帖终端', (body) => {
      renderDiscussModal(body, this, opts);
    });
  }

  openIssuesBoard(opts = {}) {
    this.openModal('🐛 Issues 反馈栏 · BUG & FEATURE 工单中心', (body) => {
      renderIssuesModal(body, this, opts);
    });
  }

  /* ---------- 2. 全服 RP 排行榜（RP 管排名，支持任意正负数无界展示） ---------- */

  async openLeaderboard() {
    this.openModal('全服 RP 排行榜 · 冲奖天梯', (body) => {
      const loading = document.createElement('p');
      loading.className = 'm-note';
      loading.textContent = '正在拉取码力王国全服 RP 排名…';
      body.appendChild(loading);

      auth.fetchLeaderboard().then((data) => {
        body.innerHTML = '';
        const head = document.createElement('p');
        head.className = 'm-note';
        head.textContent = `RP 决定全服排名，无上限、无下限！你的当前 RP：${systems.isInfinite ? '∞' : Math.trunc(systems.rp)}（生态管宠物每分钟产出 +${systems.rate} RP，自习室与抓生蚝亦可涨分）。`;
        body.appendChild(head);

        if (data.root) {
          this.row(
            body,
            `⚡ [无限总库] ${data.root.nickname}（UID 0）`,
            `∞ RP${data.root.online ? ' · 在线' : ''}`,
            () => this.onInspectPlayer?.(0),
          );
        }

        const myUid = auth.profile?.uid;
        if (!data.list || !data.list.length) {
          const empty = document.createElement('p');
          empty.className = 'm-note';
          empty.textContent = '暂无上榜玩家记录。';
          body.appendChild(empty);
          return;
        }

        for (const item of data.list) {
          const medal = item.rank === 1 ? '🥇 ' : item.rank === 2 ? '🥈 ' : item.rank === 3 ? '🥉 ' : `#${item.rank} `;
          const skin = getSkin(item.skin) || SKINS[0];
          const suBadge = item.su ? ' [SU]' : '';
          const meTag = Number(item.uid) === Number(myUid) ? ' · 我' : '';
          this.row(
            body,
            `${medal}${item.nickname}（UID ${item.uid}）${suBadge} · ${skin.name}`,
            `${item.rp} RP · Day ${item.day}${meTag}`,
            () => {
              if (Number(item.uid) === Number(myUid)) {
                this.closeModal();
                this.profile();
              } else {
                this.onInspectPlayer?.(item.uid);
              }
            },
          );
        }
      });
    });
  }

  /* ---------- 3. Day 天数与每日剧情面板 ---------- */

  openDayPanel() {
    const st = systems.currentStory();
    this.openModal(`Day ${systems.day} ·《${st.title}》`, (body) => {
      const desc = document.createElement('p');
      desc.className = 'm-note';
      desc.textContent = `${st.summary}（注：Day 天数不随自然日期或右上角昼夜光影自动增加，必须完成当日全部剧情后手动点击下方「进入下一天」推进。）`;
      body.appendChild(desc);

      for (const step of st.steps) {
        const row = document.createElement('div');
        row.className = `day-step-row${step.done ? ' done' : ''}`;
        row.innerHTML =
          `<span class="day-step-icon">${step.done ? '✅' : '⏳'}</span>` +
          `<span class="day-step-text">${step.text}</span>` +
          `<b class="day-step-tag">${step.done ? '已完成' : '进行中'}</b>`;
        body.appendChild(row);
      }

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = `btn-gold day-next-btn${st.allDone ? '' : ' disabled'}`;
      nextBtn.disabled = !st.allDone;
      nextBtn.textContent = st.allDone
        ? `🌅 今日剧情已完结 · 点击进入 Day ${systems.day + 1}`
        : `🔒 需完成今日全部剧情才可进入下一天（${st.doneCount}/${st.totalCount}）`;
      nextBtn.addEventListener('click', () => {
        if (!st.allDone) return;
        this.closeModal();
        this.onAdvanceDay?.();
      });
      body.appendChild(nextBtn);
    });
  }

  /* ---------- 4. SU 超级终端（UID 0 / UID 3 / UID 4 专属：正负无界赠送 RP） ---------- */

  openSuConsole(prefillUid = '') {
    if (!auth.isSu) {
      this.toast('需要 SU 权限');
      return;
    }
    const p = auth.profile;
    this.openModal(`👑 SU 超级终端 · 当前 ${p?.nickname || ''} (UID ${p?.uid})`, (body) => {
      const note = document.createElement('p');
      note.className = 'm-note';
      note.textContent =
        p?.uid === 0
          ? '当前处于【UID 0 · 全无限总库】身份：犇气、RP 与全图鉴皮肤全部无限量！可向任意 UID 玩家赠送 RP（支持负数，无上限、无下限）或设置 0 折皮肤特权。'
          : `你拥有 SU（超级管理员）与专属 ${systems.discount <= 0 ? '0 折（限定/神明免费）' : `${systems.discount} 折`}特权！可一键切入 UID 0 无限账号，或直接给任意玩家赠送 RP（可为负数，无上限、无下限）。`;
      body.appendChild(note);

      // 切换 UID 0 / 切回原 SU 账号
      if (p?.uid === 0) {
        if (auth.hasSuReturn) {
          this.row(body, '↩️ 切回原 SU 账号（UID 3 / UID 4）', '退出 UID 0 视角', async () => {
            const res = await auth.switchBackFromUid0();
            this.toast(res.msg || '已切回');
            this.syncStats();
            if (res.ok) this.closeModal();
          });
        }
      } else {
        this.row(body, '⚡ 一键切换至 UID 0（全无限总库账号）', '无限犇气 / RP / 全皮肤', async () => {
          const res = await auth.switchToUid0();
          this.toast(res.msg || '已切入 UID 0');
          this.syncStats();
          if (res.ok) this.closeModal();
        });
      }

      // 超管赠送 RP 表单（支持任意正数或负数，无上限、无下限）
      const giftBox = document.createElement('div');
      giftBox.className = 'su-form-card';
      giftBox.innerHTML =
        `<div class="su-form-title">⚡ 向任意玩家赠送 RP（支持负数，无上限、无下限）</div>` +
        `<div class="su-form-grid">` +
        `<input id="suTargetUid" class="m-input" type="number" min="0" placeholder="目标 UID（如 3 或 4）" value="${prefillUid !== '' ? prefillUid : p?.uid ?? ''}" />` +
        `<input id="suRpAmt" class="m-input" type="number" step="any" placeholder="RP 数值（可正可负，无上下限）" value="1000" />` +
        `</div>` +
        `<div class="su-quick-amts">` +
        `<button type="button" data-amt="-114514">-114514</button>` +
        `<button type="button" data-amt="-1000">-1000</button>` +
        `<button type="button" data-amt="520">+520</button>` +
        `<button type="button" data-amt="10000">+10000</button>` +
        `<button type="button" data-amt="114514">+114514</button>` +
        `</div>` +
        `<input id="suGiftNote" class="m-input" type="text" maxlength="40" placeholder="附言（可选，会显示在世界频道与对方提示中）" />` +
        `<button id="suGiftSubmit" type="button" class="btn-gold su-submit-btn">立即赠送 RP</button>`;
      body.appendChild(giftBox);

      const uidInput = giftBox.querySelector('#suTargetUid');
      const amtInput = giftBox.querySelector('#suRpAmt');
      const noteInput = giftBox.querySelector('#suGiftNote');
      for (const qb of giftBox.querySelectorAll('.su-quick-amts button')) {
        qb.addEventListener('click', () => {
          amtInput.value = qb.dataset.amt;
        });
      }
      giftBox.querySelector('#suGiftSubmit').addEventListener('click', async () => {
        const res = await auth.giftRp({
          toUid: Number(uidInput.value),
          amount: Number(amtInput.value),
          note: noteInput.value,
        });
        this.toast(res.msg || '操作完成');
        this.syncStats();
        this.onStatsChanged?.();
      });

      // 专属皮肤折扣授予（0 折 / 5 折 / 原价）
      const discBox = document.createElement('div');
      discBox.className = 'su-form-card';
      discBox.innerHTML =
        `<div class="su-form-title">🏷️ 给玩家设置限定/神明皮肤折扣（支持 0 折免费）</div>` +
        `<div class="su-quick-amts">` +
        `<button type="button" data-disc="0">设为 0 折（免费）</button>` +
        `<button type="button" data-disc="1">设为 1 折</button>` +
        `<button type="button" data-disc="5">设为 5 折</button>` +
        `<button type="button" data-disc="10">恢复原价</button>` +
        `</div>`;
      body.appendChild(discBox);

      for (const db of discBox.querySelectorAll('button[data-disc]')) {
        db.addEventListener('click', async () => {
          const targetUid = Number(uidInput.value);
          const res = await auth.setPrivilege({ toUid: targetUid, discount: Number(db.dataset.disc) });
          this.toast(res.msg || '折扣已更新');
          this.syncStats();
          this.onStatsChanged?.();
        });
      }

      // 快捷推进今日剧情（方便 SU 调试任意 Day 天数）
      this.row(body, `⏭️ [SU 调试] 直接完结今日剧情并推进到 Day ${systems.day + 1}`, `当前 Day ${systems.day}`, () => {
        this.closeModal();
        this.onAdvanceDay?.({ force: true });
      });
    });
  }

  /* ---------- 住宅与室内互动面板 ---------- */

  homeDoor(skinId, skinName, isOwn) {
    this.openModal(isOwn ? `${skinName}的家 · 回家` : `${skinName}的家`, (body) => {
      if (isOwn) {
        this.row(body, '🏠 回家（进入自己的家）', '', () => {
          this.closeModal();
          this.onGoHome(skinId);
        });
      }
      this.row(body, '🚪 串门（去TA家里看看）', '', () => {
        this.closeModal();
        this.onVisit(skinId);
      });
      if (!isOwn) {
        const p = document.createElement('p');
        p.className = 'm-note';
        p.textContent = '串门请文明：别人家的东西不能带走。';
        body.append(p);
      }
    });
  }

  tank(isOwn) {
    this.openModal(isOwn ? '生态管' : '生态管 · 别人家', (body, ui) => {
      if (!isOwn) {
        const p = document.createElement('p');
        p.className = 'm-note';
        p.textContent = '管里养着别人家的几只宠物，正贴着玻璃看你。看看就好，别人家的东西不能带走。';
        body.append(p);
        this.row(body, '👀 隔着玻璃看看', '', () => ui.toast('它们冲你吐了个泡泡'));
        return;
      }
      if (!systems.pets.length) {
        const p = document.createElement('p');
        p.className = 'm-note';
        p.textContent = '里面空空如也。去步行街的宠物店用 RP 买种子，或去码头抓生蚝吧。';
        body.append(p);
        return;
      }
      const head = document.createElement('p');
      head.className = 'm-note';
      head.textContent = `共 ${systems.pets.length} 只 · 持续产出 ${systems.rate} RP/分钟（助力全服排名）`;
      body.append(head);
      const counts = {};
      systems.pets.forEach((p, i) => {
        const key = `${p.kind}|${p.tier}`;
        if (!counts[key]) counts[key] = { info: PET_INFO[p.kind].tiers[p.tier], kind: p.kind, idxs: [] };
        counts[key].idxs.push(i);
      });
      for (const k of Object.keys(counts)) {
        const c = counts[k];
        this.row(body, `✨ ${c.info.n} × ${c.idxs.length}`, `${c.info.rate} RP/分/只`, () => {
          const p = document.createElement('p');
          p.className = 'm-note';
          p.textContent = '点击「放生一只」会送走一只（没有退款）。';
          p.id = 'releaseNote';
          const old = body.querySelector('#releaseNote');
          if (old) old.remove();
          body.append(p);
          const btn = this.row(body, `放生一只${c.info.n}`, '', () => {
            systems.removePet(c.idxs.pop());
            systems.save();
            this.toast('放生成功，江湖再见');
            this.syncStats();
            this.onTankChange?.();
            this.tank(isOwn);
          }, 'danger');
          btn.id = 'releaseBtn';
        });
      }
    });
  }

  profile() {
    const p = auth.profile;
    if (!p) {
      this.toast('还没有登录');
      return;
    }
    const screen = $('profileScreen');
    const avatar = $('profileAvatar');
    const uidEl = $('profileUid');
    const metaEl = $('profileMeta');
    const nick = $('profileNick');
    const genderSeg = $('profileGenderSeg');
    const fmtSeg = $('profileFmtSeg');
    const bio = $('profileBio');
    const counter = $('profileCounter');
    const preview = $('profilePreview');

    const how = { phone: '手机号注册', email: '邮箱注册', github: 'GitHub 注册', system: '系统总库' }[p.method] || p.method;
    const avatarColor = (this.getEquippedColor && this.getEquippedColor()) || '#ffc53d';
    avatar.textContent = (p.nickname || '?').slice(0, 1);
    avatar.style.background = `radial-gradient(circle at 35% 30%, ${avatarColor}, rgba(0,0,0,0.3))`;
    const roleTag = p.uid === 0 ? ' · 无限总库' : auth.isSu ? ' · SU' : '';
    const discTag = systems.discount <= 0 ? ' · 0折特权' : systems.discount < 10 ? ` · ${systems.discount}折` : '';
    uidEl.textContent = `UID ${p.uid}${roleTag}`;
    metaEl.textContent = `${how} · Day ${systems.day}${discTag}`;

    nick.value = p.nickname;
    bio.value = p.bio || '';

    let curGender = p.gender || 'hidden';
    let curType = p.bioType === 'md' ? 'md' : 'text';

    const drawPreview = () => {
      preview.innerHTML = '';
      if (!bio.value.trim()) {
        preview.textContent = '（空）';
        preview.style.opacity = '0.4';
        return;
      }
      preview.style.opacity = '1';
      if (curType === 'md') {
        preview.innerHTML = renderMd(bio.value);
      } else {
        preview.textContent = bio.value;
      }
    };
    const updCounter = () => (counter.textContent = `${bio.value.length} / 500`);

    genderSeg.innerHTML = '';
    const gOpts = ['male', 'female', 'other', 'hidden'];
    const gBtns = gOpts.map((g) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = GENDERS[g];
      if (g === curGender) b.classList.add('on');
      b.addEventListener('click', () => {
        const r = auth.setGender(g);
        if (!r.ok) return this.toast(r.msg);
        curGender = g;
        gBtns.forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        this.toast(`性别已设为「${GENDERS[g]}」`);
        this.onProfile?.();
      });
      genderSeg.appendChild(b);
      return b;
    });

    fmtSeg.innerHTML = '';
    const fmtBtns = [];
    for (const [v, label] of [['text', '纯文本'], ['md', 'Markdown']]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      if (v === curType) b.classList.add('on');
      b.addEventListener('click', () => {
        curType = v;
        fmtBtns.forEach((x) => x.classList.toggle('on', x.dataset.fmt === v));
        drawPreview();
      });
      b.dataset.fmt = v;
      fmtBtns.push(b);
      fmtSeg.appendChild(b);
    }

    if (!this._profileInited) {
      this._profileInited = true;
      bio.addEventListener('input', () => { updCounter(); drawPreview(); });
      $('profileSave').addEventListener('click', () => {
        const rn = auth.setNickname(nick.value);
        if (!rn.ok) return this.toast(rn.msg);
        const rb = auth.setBio(bio.value, curType);
        if (!rb.ok) return this.toast(rb.msg);
        avatar.textContent = (rn.profile.nickname || '?').slice(0, 1);
        this.toast('已保存');
        this.onProfile?.();
      });
      $('profileClose').addEventListener('click', () => this.closeProfile());
      $('profileLogout').addEventListener('click', () => {
        auth.logout();
        this.closeProfile();
        this.onLogout?.();
      });
    }
    updCounter();
    drawPreview();

    screen.classList.remove('hidden');
    $('hud').classList.add('hidden');
    $('mobile').classList.add('hidden');
    this._profilePaused = true;
  }

  closeProfile() {
    $('profileScreen').classList.add('hidden');
    if (this._profilePaused) {
      this._profilePaused = false;
      $('hud').classList.remove('hidden');
      if (window.matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 1)) {
        $('mobile').classList.remove('hidden');
      }
    }
  }

  get profileOpen() {
    return !$('profileScreen').classList.contains('hidden');
  }

  desk() {
    this.openModal('书桌', (body) => {
      const p = document.createElement('p');
      p.className = 'm-note';
      p.textContent = '桌上摊着五三、错题本和一台风扇。';
      body.append(p);
      this.row(body, '✍️ 学习一会儿（恢复 20 犇气）', '', () => this.onSleep('desk'));
      this.row(body, '😴 趴着睡一觉（收取 1 分钟宠物 RP + 恢复满犇气）', '', () => this.onSleep('deskNap'));
    });
  }

  bed() {
    this.openModal('床', (body) => {
      const p = document.createElement('p');
      p.className = 'm-note';
      p.textContent = '被子蓬松，枕头刚拍过，还有一点阳光的味道。';
      body.append(p);
      this.row(body, '😴 睡一觉（收取 1 分钟宠物 RP + 恢复满犇气）', '', () => this.onSleep('bed'));
    });
  }

  sofa() {
    this.openModal('沙发', (body) => {
      const p = document.createElement('p');
      p.className = 'm-note';
      p.textContent = '一坐下去就会发出「塌——」的声音的那种好沙发。沙发缝里似乎还塞着一张 MTOI Round 4 的草稿纸……';
      body.append(p);
      this.row(body, '🛋️ 瘫一会儿（恢复 30 犇气）', '', () => this.onSleep('sofa'));
      this.row(body, '🔍 往沙发底下摸索一眼（MTOI P0019 · 年年沙发下）', systems.flags.mtoiSofa ? '已摸过' : '隐藏彩蛋', () => this.onSleep('underSofa'));
    });
  }

  table() {
    this.openModal('餐桌', (body) => {
      const p = document.createElement('p');
      p.className = 'm-note';
      p.textContent = '桌上有果盘和一杯温开水。';
      body.append(p);
      this.row(body, '🍽️ 吃点水果（恢复 25 犇气）', '', () => this.onSleep('fruit'));
    });
  }
}
