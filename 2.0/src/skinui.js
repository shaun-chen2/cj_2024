import { SKINS, SKIN_TIERS, TOTAL_SKINS, getSkin } from './characters/skins.js';
import { systems } from './systems.js';

/**
 * 角色图鉴与三阶皮肤界面（普通 / 限定 / 神明）：
 *  - 左侧列表按「普通皮肤 / 限定皮肤 / 神明皮肤」分组，保留圆形透明 .portrait 实时 3D 头像视口
 *  - 右侧展示角色信息 + 普通皮肤碎片进度（含隐晦线索提示与单碎片 RP 直购按钮）或 限定/神明折扣购买面板
 */
export class SkinUI {
  constructor({ onSelect, onEquipOrBuy, onBuyShard, onBack }) {
    this.root = document.getElementById('skinScreen');
    this.list = document.getElementById('skinList');
    this.info = document.getElementById('skinInfo');
    this.el = {
      name: document.getElementById('skinName'),
      code: document.getElementById('skinCode'),
      en: document.getElementById('skinEn'),
      type: document.getElementById('skinType'),
      tagline: document.getElementById('skinTagline'),
      acquire: document.getElementById('skinAcquirePanel'),
      rpReadout: document.getElementById('skinRpVal'),
    };
    this.btnEquip = document.getElementById('btnEquip');
    this.equipLabel = document.getElementById('equipLabel');
    this.toastEl = document.getElementById('toast');
    this.equippedId = null;
    this.selectedId = null;
    this._toastTimer = 0;

    this.onSelect = onSelect;
    this.onEquipOrBuy = onEquipOrBuy;
    this.onBuyShard = onBuyShard;

    document.getElementById('totalCount').textContent = TOTAL_SKINS;
    document.getElementById('btnBack').addEventListener('click', onBack);
    this.btnEquip.addEventListener('click', () => this.onEquipOrBuy?.(this.selectedId));
    this.build();
  }

  build() {
    this.list.innerHTML = '';
    const frag = document.createDocumentFragment();
    const head = (title, note, tierKey) => {
      const h = document.createElement('div');
      h.className = `list-head tier-${tierKey}`;
      const a = document.createElement('span');
      a.textContent = title;
      h.append(a);
      if (note) {
        const i = document.createElement('i');
        i.textContent = note;
        h.append(i);
      }
      return h;
    };

    for (const tier of SKIN_TIERS) {
      const group = SKINS.filter((s) => s.tier === tier.key);
      if (!group.length) continue;
      const unlockedInGroup = group.filter((s) => systems.isSkinUnlocked(s.id)).length;
      const note =
        tier.key === 'normal'
          ? `${unlockedInGroup}/${group.length} · 必可免费肝出`
          : systems.discount <= 0 || systems.isInfinite
            ? `${unlockedInGroup}/${group.length} · 0折特权`
            : systems.discount < 10
              ? `${unlockedInGroup}/${group.length} · ${systems.discount}折`
              : `${unlockedInGroup}/${group.length}`;
      frag.append(head(tier.label, note, tier.key));

      for (const s of group) {
        const unlocked = systems.isSkinUnlocked(s.id);
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `skin-item tier-item-${s.tier}${unlocked ? '' : ' not-owned'}`;
        b.dataset.id = s.id;

        let statusTag = '';
        if (unlocked) {
          statusTag = this.equippedId === s.id ? '使用中' : '已拥有';
        } else if (s.tier === 'normal') {
          const sh = systems.getSkinShards(s.id);
          const got = sh.filter(Boolean).length;
          statusTag = `碎片 ${got}/${sh.length}`;
        } else {
          const eff = systems.getEffectiveSkinPrice(s);
          statusTag = eff === 0 ? '0折免费' : `${eff} RP`;
        }

        b.innerHTML =
          `<span class="portrait" data-portrait="${s.id}"></span>` +
          `<span class="meta">` +
          `<span class="nm">${s.name}</span>` +
          `<span class="sub">${s.code} · <em class="skin-tier-pill pill-${s.tier}">${s.type}</em> · ${statusTag}</span>` +
          `</span>`;
        b.addEventListener('click', () => this.onSelect?.(s.id));
        frag.append(b);
      }
    }
    this.list.append(frag);
    this.refreshHeaderCounts();
  }

  refreshHeaderCounts() {
    const unlockedTotal = SKINS.filter((s) => systems.isSkinUnlocked(s.id)).length;
    document.getElementById('unlockedCount').textContent = unlockedTotal;
    document.getElementById('totalCount').textContent = TOTAL_SKINS;
    if (this.el.rpReadout) {
      const n = Math.trunc(Number(systems.rp) || 0);
      const exact = systems.isInfinite ? '∞' : String(n);
      let shown = exact;
      if (!systems.isInfinite) {
        const abs = Math.abs(n);
        if (abs >= 1e12) shown = `${(n / 1e12).toFixed(2).replace(/\.?0+$/, '')}万亿`;
        else if (abs >= 1e8) shown = `${(n / 1e8).toFixed(2).replace(/\.?0+$/, '')}亿`;
      }
      this.el.rpReadout.textContent = shown;
      if (this.el.rpReadout.parentElement) {
        this.el.rpReadout.parentElement.title = `当前精确 RP：${exact}`;
      }
    }
  }

  refresh() {
    const scrollTop = this.list.scrollTop;
    this.build();
    this.list.scrollTop = scrollTop;
    if (this.selectedId) this.select(this.selectedId, false);
  }

  select(id, animate = true) {
    const def = getSkin(id);
    if (!def) return;
    this.selectedId = id;
    for (const el of this.list.querySelectorAll('.skin-item[data-id]')) {
      el.classList.toggle('active', el.dataset.id === id);
    }
    this.info.style.setProperty('--accent', def.accent);
    this.el.name.textContent = def.name;
    this.el.code.textContent = def.code;
    this.el.en.textContent = def.en;
    this.el.type.textContent = `${def.type}皮肤`;
    this.el.type.className = `skin-type-badge badge-${def.tier}`;
    this.el.tagline.textContent = def.tagline;
    this.renderAcquirePanel(def);
    if (animate) {
      this.info.classList.remove('anim');
      void this.info.offsetWidth;
      this.info.classList.add('anim');
    }
    this.updateEquip();
    this.refreshHeaderCounts();
  }

  renderAcquirePanel(def) {
    const box = this.el.acquire;
    if (!box) return;
    box.innerHTML = '';
    const unlocked = systems.isSkinUnlocked(def.id);

    if (def.tier === 'normal' && Array.isArray(def.shards)) {
      const owned = systems.getSkinShards(def.id);
      const gotCount = owned.filter(Boolean).length;

      const secret = document.createElement('div');
      secret.className = 'skin-secret-note';
      secret.textContent = unlocked
        ? '✅ 已集齐全部角色碎片，永久免费拥有'
        : `【绝密】普通皮肤 100% 必可凭操作或等待免费集齐（无概率抽奖） · 当前碎片 ${gotCount}/${def.shards.length}`;
      box.appendChild(secret);

      const list = document.createElement('div');
      list.className = 'shard-list';
      def.shards.forEach((sh, idx) => {
        const has = Boolean(owned[idx]);
        const row = document.createElement('div');
        row.className = `shard-card${has ? ' owned' : ''}`;

        const top = document.createElement('div');
        top.className = 'shard-card-top';
        const title = document.createElement('strong');
        const kindTag = sh.kind === 'wait' ? '等待凝聚' : '隐秘操作';
        title.textContent = `${has ? '✦' : '◇'} 碎片 ${idx + 1} · ${kindTag}`;
        top.appendChild(title);

        if (has) {
          const ok = document.createElement('span');
          ok.className = 'shard-owned-tag';
          ok.textContent = '已获得';
          top.appendChild(ok);
        } else {
          const buyBtn = document.createElement('button');
          buyBtn.type = 'button';
          buyBtn.className = 'shard-buy-btn';
          buyBtn.textContent = systems.isInfinite ? '0 RP 直领' : `${sh.cost} RP 购买`;
          buyBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.onBuyShard?.(def.id, idx);
          });
          top.appendChild(buyBtn);
        }

        const hint = document.createElement('p');
        hint.className = 'shard-hint';
        hint.textContent = `线索：「${sh.hint}」`;
        row.append(top, hint);
        list.appendChild(row);
      });
      box.appendChild(list);
      return;
    }

    // 限定 / 神明皮肤价格与专属折扣展示
    const card = document.createElement('div');
    card.className = `premium-price-card tier-${def.tier}`;
    if (unlocked) {
      card.innerHTML = `<div class="prem-owned">✨ 已永久解锁此款${def.type}皮肤</div>`;
    } else {
      const orig = def.priceCoin || 0;
      const eff = systems.getEffectiveSkinPrice(def);
      const hasDisc = eff < orig;
      const discText =
        systems.isInfinite
          ? 'UID 0 无限特权 · 0 RP'
          : systems.discount <= 0
            ? '👑 专属 0 折特权 · 免费直领'
            : systems.discount < 10
              ? `🏷️ 专属 ${systems.discount} 折优惠`
              : `${def.type}典藏直购`;
      card.innerHTML =
        `<div class="prem-badge">${discText}</div>` +
        `<div class="prem-price-line">` +
        (hasDisc ? `<del>${orig} RP</del>` : '') +
        `<strong>${eff} <span>RP</span></strong>` +
        `</div>`;
    }
    box.appendChild(card);
  }

  setEquipped(id) {
    this.equippedId = id;
    this.updateEquip();
  }

  updateEquip() {
    const def = getSkin(this.selectedId);
    if (!def) return;
    const unlocked = systems.isSkinUnlocked(def.id);
    const on = unlocked && this.equippedId === this.selectedId;
    this.btnEquip.classList.toggle('equipped', on);
    this.btnEquip.classList.toggle('locked-btn', !unlocked && def.tier === 'normal');
    this.btnEquip.classList.toggle('buy-btn', !unlocked && def.tier !== 'normal');

    if (unlocked) {
      this.equipLabel.textContent = on ? '使用中' : '穿戴';
    } else if (def.tier === 'normal') {
      const got = systems.getSkinShards(def.id).filter(Boolean).length;
      const total = def.shards ? def.shards.length : 3;
      this.equipLabel.textContent = `集齐碎片解锁 (${got}/${total})`;
    } else {
      const eff = systems.getEffectiveSkinPrice(def);
      this.equipLabel.textContent = eff === 0 ? `0 折免费解锁 · ${def.type}` : `解锁并穿戴 · ${eff} RP`;
    }
  }

  toast(msg) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.toastEl.classList.remove('show'), 1800);
  }

  show() {
    this.refresh();
    this.root.classList.remove('hidden');
  }

  hide() {
    this.root.classList.add('hidden');
  }

  getPortraits() {
    const out = [];
    const lr = this.list.getBoundingClientRect();
    for (const el of this.root.querySelectorAll('.portrait[data-portrait]')) {
      const r = el.getBoundingClientRect();
      const x0 = Math.max(r.left, lr.left);
      const y0 = Math.max(r.top, lr.top);
      const x1 = Math.min(r.right, lr.right);
      const y1 = Math.min(r.bottom, lr.bottom);
      if (x1 - x0 < 6 || y1 - y0 < 6) continue;
      out.push({ id: el.dataset.portrait, x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
    return out;
  }
}
