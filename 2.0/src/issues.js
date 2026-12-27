// 中央广场讨论栏背面 · Issues 反馈栏（可选 BUG / FEATURE；提交 BUG 时弹出全屏大红色「这不是 BUG，这是 FEATURE ！！！」并自动改为 FEATURE）
import { auth } from './auth.js';
import { systems } from './systems.js';
import { sfx } from './sfx.js';

const PRESETS = [
  { label: '🐔 鸡鸭鹅糊脸', title: '走进透明门帘一瞬间 45 只鸡鸭鹅全飞到我脸上了', detail: '在店外面看着明明都在安静啄米，结果一掀帘子差点把屏幕震碎' },
  { label: '⚡ 自习室绊脚', title: '在二楼自习室正常走路居然被地上乱拉的电线绊倒了', detail: '摔了一跤还冒电火花，这也太离谱了吧' },
  { label: '📉 负数 RP', title: '超管给我送了负数 RP，我的全服积分直接跌破零了', detail: 'RP 居然没有保底 0 分下限' },
  { label: '😈 魔界乱扣税', title: '刚踏进东边魔界什么都没干就被扣走了 RP', detail: '每两秒自动收一次算法税' },
];

/**
 * 归一化工单类型：任何试图提交的 bug 均被最高裁决强制改为 feature
 */
export function resolveSubmittedIssueType(selectedType) {
  const wasBug = String(selectedType || '').toLowerCase() === 'bug';
  return {
    wasBug,
    finalType: 'feature',
    headline: wasBug ? '这不是 BUG，这是 FEATURE ！！！' : null,
  };
}

let _alertOverlay = null;
let _alertTimer = 0;

export function showFullScreenBugToFeatureAlert({ title = '', onClose } = {}) {
  sfx.bugAlert();
  if (typeof document === 'undefined' || !document.body) {
    onClose?.();
    return;
  }
  if (_alertOverlay) {
    _alertOverlay.remove();
    _alertOverlay = null;
  }
  clearTimeout(_alertTimer);

  const el = document.createElement('div');
  el.id = 'bugFeatureOverlay';
  el.className = 'bug-feature-overlay';
  el.setAttribute('role', 'alertdialog');
  el.setAttribute('aria-modal', 'true');

  const safeTitle = String(title || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  el.innerHTML =
    `<div class="bf-stripes bf-stripes-top"></div>` +
    `<div class="bf-center">` +
      `<div class="bf-kicker">🚨 SYSTEM SUPREME VERDICT · 码力王国最高裁决 🚨</div>` +
      `<h1 class="bf-headline">这不是 BUG，这是 FEATURE ！！！</h1>` +
      `<div class="bf-morph">` +
        `<span class="bf-pill-bug"><del>🐛 BUG</del></span>` +
        `<span class="bf-arrow">━━▶ 自动改为 ━━▶</span>` +
        `<span class="bf-pill-feat">✨ FEATURE</span>` +
      `</div>` +
      (safeTitle ? `<p class="bf-sub">反馈项《<b>${safeTitle}</b>》已自动改为 <b>FEATURE</b> 并永久归档至特性库！</p>` : '') +
      `<button type="button" class="bf-ok-btn">赞美特性！（已自动改为 FEATURE）</button>` +
    `</div>` +
    `<div class="bf-stripes bf-stripes-bot"></div>`;

  let closed = false;
  const dismiss = () => {
    if (closed) return;
    closed = true;
    clearTimeout(_alertTimer);
    if (typeof window !== 'undefined') window.removeEventListener('keydown', onKey, true);
    el.classList.add('out');
    setTimeout(() => {
      el.remove();
      if (_alertOverlay === el) _alertOverlay = null;
      onClose?.();
    }, 220);
  };

  const onKey = (e) => {
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      dismiss();
    }
  };

  el.addEventListener('click', dismiss);
  el.querySelector('.bf-ok-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    dismiss();
  });
  if (typeof window !== 'undefined') window.addEventListener('keydown', onKey, true);

  document.body.appendChild(el);
  _alertOverlay = el;
  _alertTimer = setTimeout(dismiss, 3400);
}

export function renderIssuesModal(body, ui, opts = {}) {
  let selectedType = opts.defaultType === 'feature' ? 'feature' : 'bug';
  let cachedList = [];

  const wrap = document.createElement('div');
  wrap.className = 'iss-board';

  // 顶部状态头栏（待修 BUG 永远为 0）
  const hero = document.createElement('div');
  hero.className = 'iss-hero';
  hero.innerHTML =
    `<div class="iss-hero-top">` +
      `<div>` +
        `<span class="iss-kicker">CENTRAL PLAZA BACKSIDE · ISSUES TRACKER</span>` +
        `<p class="iss-sub">📍 中央广场讨论栏背面 · Issues 反馈栏（可选 BUG 或 FEATURE 提交工单）</p>` +
      `</div>` +
      `<button type="button" class="iss-flip-btn" id="issToDiscuss">← 💬 绕回正面讨论栏</button>` +
    `</div>` +
    `<div class="iss-metrics">` +
      `<div class="iss-metric bug-zero"><span>🐛 当前待修 BUG</span><strong>0</strong><small>历史存活率 0.00%</small></div>` +
      `<div class="iss-metric feat-cnt"><span>✨ 已认证 FEATURE</span><strong id="issFeatCount">--</strong><small>100% 特性驱动</small></div>` +
    `</div>`;
  wrap.appendChild(hero);

  hero.querySelector('#issToDiscuss').addEventListener('click', () => {
    sfx.uiTick();
    ui.openDiscussBoard?.({ source: 'plaza' });
  });

  // 提交表单卡片（可选 BUG 和 FEATURE）
  const formCard = document.createElement('div');
  formCard.className = 'iss-form-card';
  formCard.innerHTML =
    `<div class="iss-form-label">1. 选择反馈类型（可选 BUG 或 FEATURE）</div>` +
    `<div class="iss-type-grid" role="radiogroup" aria-label="选择 Issue 类型">` +
      `<button type="button" class="iss-type-btn type-bug" data-type="bug">` +
        `<strong>🐛 BUG</strong><span>程序缺陷 / 异常报错</span>` +
      `</button>` +
      `<button type="button" class="iss-type-btn type-feature" data-type="feature">` +
        `<strong>✨ FEATURE</strong><span>特性建议 / 新功能提案</span>` +
      `</button>` +
    `</div>` +
    `<div class="iss-presets">` +
      `<small>快捷填入槽点：</small>` +
    `</div>` +
    `<input id="issTitleInput" class="m-input iss-input" type="text" maxlength="64" placeholder="一句话描述你遇到的 BUG 或想提的 FEATURE…" />` +
    `<textarea id="issDetailInput" class="m-bio iss-textarea" rows="2" maxlength="240" placeholder="补充细节或复现经过（选填）…"></textarea>` +
    `<button type="button" id="issSubmitBtn" class="iss-submit-btn">🐛 提交 BUG 反馈</button>`;
  wrap.appendChild(formCard);

  const typeBtns = Array.from(formCard.querySelectorAll('.iss-type-btn'));
  const titleInput = formCard.querySelector('#issTitleInput');
  const detailInput = formCard.querySelector('#issDetailInput');
  const submitBtn = formCard.querySelector('#issSubmitBtn');
  const presetsWrap = formCard.querySelector('.iss-presets');

  function syncTypeUi() {
    for (const b of typeBtns) {
      const on = b.dataset.type === selectedType;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    }
    if (selectedType === 'bug') {
      submitBtn.textContent = '🐛 提交 BUG 反馈';
      submitBtn.classList.add('is-bug');
    } else {
      submitBtn.textContent = '✨ 提交 FEATURE 提案';
      submitBtn.classList.remove('is-bug');
    }
  }
  syncTypeUi();

  for (const b of typeBtns) {
    b.addEventListener('click', () => {
      sfx.uiTick();
      selectedType = b.dataset.type === 'feature' ? 'feature' : 'bug';
      syncTypeUi();
    });
  }

  for (const pr of PRESETS) {
    const pb = document.createElement('button');
    pb.type = 'button';
    pb.className = 'iss-preset-chip';
    pb.textContent = pr.label;
    pb.addEventListener('click', () => {
      sfx.uiTick();
      selectedType = 'bug';
      syncTypeUi();
      titleInput.value = pr.title;
      detailInput.value = pr.detail;
    });
    presetsWrap.appendChild(pb);
  }

  // 全服工单列表
  const listHead = document.createElement('div');
  listHead.className = 'iss-list-head';
  listHead.innerHTML = `<strong>📋 全服已归档工单列表</strong><small>所有工单实时同步</small>`;
  wrap.appendChild(listHead);

  const listEl = document.createElement('div');
  listEl.className = 'iss-list';
  listEl.innerHTML = `<p class="m-note">正在同步全服 Issues 列表…</p>`;
  wrap.appendChild(listEl);

  function renderIssueRows(highlightId = null) {
    const cntEl = hero.querySelector('#issFeatCount');
    if (cntEl) cntEl.textContent = String(cachedList.length);
    listEl.innerHTML = '';
    if (!cachedList.length) {
      listEl.innerHTML = `<p class="m-note">暂无工单记录。</p>`;
      return;
    }
    for (const item of cachedList) {
      const card = document.createElement('div');
      card.className = `iss-item${item.id === highlightId ? ' just-added' : ''}`;
      const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const convertBadge = item.wasBug
        ? `<span class="iss-converted-tag">🔥 原报 BUG · 已自动改为 FEATURE</span>`
        : '';
      card.innerHTML =
        `<div class="iss-item-top">` +
          `<span class="iss-feat-badge">✨ FEATURE</span>` +
          convertBadge +
          `<strong class="iss-item-title">${esc(item.title)}</strong>` +
        `</div>` +
        (item.detail ? `<p class="iss-item-detail">${esc(item.detail)}</p>` : '') +
        `<div class="iss-item-meta">` +
          `<span>#${item.id} · 提交者：${esc(item.nickname)} (UID ${item.uid})</span>` +
          `<span>状态：✅ 认证特性 (CLOSED AS FEATURE)</span>` +
        `</div>`;
      listEl.appendChild(card);
    }
  }

  auth.fetchIssues().then((res) => {
    cachedList = Array.isArray(res?.list) ? res.list : [];
    renderIssueRows();
  });

  submitBtn.addEventListener('click', async () => {
    const rawTitle = titleInput.value.trim();
    const rawDetail = detailInput.value.trim();
    if (!rawTitle) {
      ui.toast('请先输入一条 BUG 或 FEATURE 标题（也可以点上方快捷填入）');
      titleInput.focus();
      return;
    }

    const verdict = resolveSubmittedIssueType(selectedType);
    submitBtn.disabled = true;
    const res = await auth.submitIssue({
      type: selectedType,
      title: rawTitle,
      detail: rawDetail,
    });
    submitBtn.disabled = false;

    if (!res?.ok) {
      ui.toast(res?.msg || '提交失败，请稍后重试');
      return;
    }

    titleInput.value = '';
    detailInput.value = '';
    if (res.issue) {
      cachedList = [res.issue, ...cachedList.filter((x) => x.id !== res.issue.id)];
    }

    if (verdict.wasBug) {
      // 自动把选择器本身也改为 feature！
      selectedType = 'feature';
      syncTypeUi();
      ui.onDiscussArchive?.('not_a_bug_feature');

      if (!systems.flags.bugToFeature) {
        systems.flags.bugToFeature = true;
        if (!systems.isInfinite) systems.rp += 4;
        systems.addBenqi(10);
        systems.save();
        ui.syncStats();
      }

      renderIssueRows(res.issue?.id);
      showFullScreenBugToFeatureAlert({
        title: rawTitle,
        onClose: () => {
          ui.onDiscussReward?.('✨ 这不是 BUG，这是 FEATURE！', '#ef4444');
          ui.toast('🚨 系统已将你提交的 BUG 自动改为 ✨ FEATURE！（当前待修 BUG 仍为 0）');
        },
      });
    } else {
      sfx.fanfare();
      renderIssueRows(res.issue?.id);
      ui.onDiscussReward?.('✨ 新 FEATURE 已收录', '#10b981');
      ui.toast('✨ 感谢提交 FEATURE 提案！已收录至全服特性库');
    }
  });

  body.appendChild(wrap);
}
