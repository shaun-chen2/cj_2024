const $ = (id) => document.getElementById(id);

const UNLOCK_KEY = 'cj2024.collection.v1';

export const ARCHIVES = [
  // A · 王国见闻 (world)
  {
    id: 'plaza_fountain',
    cat: 'world',
    code: 'A01',
    title: '中央广场的永动喷泉',
    how: '抵达中央广场（初始解锁）',
    text: '码力王国的坐标原点。双层石砌水盆一年四季涌着清泉，据说出征比赛前绕喷泉走三圈，编译器就不会报莫名其妙的警告。',
  },
  {
    id: 'human_street',
    cat: 'world',
    code: 'A02',
    title: '人间烟火步行街',
    how: '踏入北侧「步行街 · 人间」',
    text: '穿过北侧双梁牌坊便是王国最热闹的商业街。从神秘盲盒种子、滚烫鬼包子到切得薄如蝉翼的 4090 刺身，只有想不到，没有买不到。',
  },
  {
    id: 'oj_study_room',
    cat: 'world',
    code: 'A03',
    title: '二楼码力自习室',
    how: '登上外挂钢梯进入二楼「码力王国自习室」',
    text: '藏在鬼包子铺二楼的刷题圣地。白板上写满动态规划与线段树复杂度，四台显示器常年亮着绿色的 Accepted，坐着发呆都能每 10 秒涨 1 RP。',
  },
  {
    id: 'poultry_ambush',
    cat: 'world',
    code: 'A04',
    title: '透明围栏里的伪装者',
    how: '掀开透明软门帘踏入「鸡鸭鹅 · 后院围栏」',
    text: '隔着透明玻璃墙往里看，四十五只鸡鸭鹅都在低头乖巧啄米；可一旦有人掀帘踏进领地，它们会在零点一秒内化作漫天飞羽糊满你的视线。',
  },
  {
    id: 'estate_homes',
    cat: 'world',
    code: 'A05',
    title: '南区四邻与生态管',
    how: '前往南侧「居民小区」或进入任意住宅',
    text: '四栋带小烟囱与窗台花箱的小洋房对称排开。屋里的生态管养着从仙境与湖畔带回的瓜球和生蚝，躺上床睡一觉就能收满整管 RP。',
  },
  {
    id: 'lakeside_pier',
    cat: 'world',
    code: 'A06',
    title: '湖畔木栈码头',
    how: '抵达最南端「湖畔」',
    text: '穿过居民小区南门便是碧波荡漾的南湖。木栈桥尽头挂着救生圈与夜航提灯，既能跳进湖心畅游，也能支起钓竿和生蚝斗智斗勇。',
  },

  // B · 角色逸闻 (character)
  {
    id: 'char_qzl',
    cat: 'character',
    code: 'B01',
    title: 'RP狂魔 · 黄金祈愿环',
    how: '穿戴或遇见角色「RP狂魔」（初始解锁）',
    text: '头顶迷你金冠，胸前斜套一圈永不停歇的「RP++」金环。哪怕算法复杂度稍微超了一点点，也总能靠玄学数据卡过最后一个测试点。',
  },
  {
    id: 'char_hyz',
    cat: 'character',
    code: 'B02',
    title: '修正者 · 蓝色钟盔与钳',
    how: '在角色图鉴中穿戴「修正者」',
    text: '戴着印有靶心徽记的蓝色钟形头盔，左手一把锃亮钢钳一张一合。任何代码里的边界偏差与数组越界，都会被他一把拧回正轨。',
  },
  {
    id: 'char_tsq',
    cat: 'character',
    code: 'B03',
    title: '人体拆卸者 · 寒光与红披风',
    how: '在角色图鉴中穿戴「人体拆卸者」',
    text: '右颊斜贴一块创可贴，身后猩红披风随风猎猎作响，左手重刃每隔片刻便掠过一道刺目寒光。名字听着吓人，其实是王国的创世主理人。',
  },
  {
    id: 'char_czy',
    cat: 'character',
    code: 'B04',
    title: '撕裂者 · 碎纸双翼',
    how: '在角色图鉴中穿戴「撕裂者」',
    text: '三股细金线缠成头顶光环，背后两扇草稿纸撕成的翅膀随步伐簌簌飘落纸屑。每一片碎纸上，都写满了被推翻重来的草稿公式。',
  },
  {
    id: 'char_dl_chh',
    cat: 'character',
    code: 'B05',
    title: '蒙眼披风与紫耳獠牙',
    how: '在角色图鉴中穿戴「窃取者」或「投机者」',
    text: '窃取者蒙着墨色眼罩悄然掠过街角；投机者竖着一对紫色尖耳露出小虎牙微笑——输出 YES 还是 NO，有时候全凭直觉一搏。',
  },
  {
    id: 'char_zah',
    cat: 'character',
    code: 'B06',
    title: '后室者 · 绒毛深处的 67',
    how: '在角色图鉴中穿戴「后室者」',
    text: '浑身披着银黑相间的蓬松长毛，唯独正脸清晰印着「67」两个白色大字。没人知道它从哪一层后室走出来，只知道它走路意外地轻巧。',
  },

  // C · 旅途纪念 (journey)
  {
    id: 'first_seed',
    cat: 'journey',
    code: 'C01',
    title: '第一颗神秘盲盒种子',
    how: '在宠物店购买一次「神秘种子」',
    text: '十点 RP 买不来吃亏，却有机会种出万年大瓜球——当然，也有百分之二的概率听见一声心碎的「种子坏了」。',
  },
  {
    id: 'oyster_hunter',
    cat: 'journey',
    code: 'C02',
    title: '湖畔抓蚝许可证',
    how: '开启一场「湖畔抓蚝」小游戏',
    text: '看准摆动的钩爪角度果断出手！无论是圆滚滚的小蚝球还是金光闪闪的万年生蚝精，抓上来不仅当场返还奖金，还能住进自家生态管。',
  },
  {
    id: 'fairy_valley',
    cat: 'journey',
    code: 'C03',
    title: '云栖谷的瀑布与灵晶',
    how: '踏入西侧「仙境」',
    text: '沿着彩色汀步穿过白石月门，巨大的发光相思树在夜里缓缓呼吸，尽头悬崖飞瀑坠入碧潭，野生瓜球与生蚝就在林间蹦跳。',
  },
  {
    id: 'street_gourmet',
    cat: 'journey',
    code: 'C04',
    title: '步行街试毒美食家',
    how: '在步行街任意店铺品尝一次美食或饮品',
    text: '吃下鬼包子或电脑刺身能健步如飞二十秒；至于码力特色小吃角落里那份标价 1 RP 的神秘锥形料理……真的有人会买来尝吗？',
  },
  {
    id: 'trial_warrior',
    cat: 'journey',
    code: 'C05',
    title: '稻草人陪练毕业证',
    how: '在北端「试炼场」击倒一个稻草人',
    text: '穿过废墟缺口便是武德充沛的试炼场。F 键扇形挥砍、Q 键大范围震地，哪怕把戴草帽的稻草人打翻在地，八秒后它又是一条好汉。',
  },
  {
    id: 'time_traveler',
    cat: 'journey',
    code: 'C06',
    title: '二十四时追光者',
    how: '打开右上角「世界时间」面板调节一次昼夜',
    text: '从清晨六点的柔金朝霞，到正午澄澈的蓝天，再到黄昏橘粉色的晚风与午夜亮起的温暖街灯，王国的每一刻都由你亲手拨动。',
  },

  // D · 特殊档案 (special)
  {
    id: 'ccf_tax',
    cat: 'special',
    code: 'D01',
    title: '魔界强制扣税回执',
    how: '踏入东侧「魔界 · CCF领地」',
    text: '天空骤然化作暗紫黑夜，四周岩浆翻涌。在这里每停留两秒就会被无情扣走 1 RP——没有实力与速度，千万别在魔界久留。',
  },
  {
    id: 'magic_crystal',
    cat: 'special',
    code: 'D02',
    title: '魔界深处的能量水晶',
    how: '在魔界触碰一次中央「能量水晶」',
    text: '悬浮在黑曜石符文祭坛之上的巨大蓝晶，四周盘旋着GESP与CSP精英守卫。勇敢冲到祭坛旁汲取码力的人，将获得丰厚的 RP 回报与疾跑祝福。',
  },
  {
    id: 'corn_berserk',
    cat: 'special',
    code: 'D03',
    title: '黄金玉米狂暴事件',
    how: '购买「投喂玉米」引爆鸡鸭鹅狂暴状态',
    text: '《观赏须知》里明明写着「投喂自负」，可总有勇士要在四十五只禽类面前掏出玉米粒——那一刻，连大鹅王的扇翅频率都突破了物理极限。',
  },
  {
    id: 'yinjian_drink',
    cat: 'special',
    code: 'D04',
    title: '阴间饮料品鉴记录',
    how: '购买并喝下一瓶「阴间饮料」',
    text: '瓶身泛着幽幽紫光，喝下一口仿佛看见了凌晨三点还在单步调试的自己。虽然没有任何属性加成，但精神状态已经遥遥领先。',
  },
  {
    id: 'online_passport',
    cat: 'special',
    code: 'D05',
    title: '全服联机冒险护照',
    how: '接入实时联机服务器或在世界频道发出一句话',
    text: '跨越浏览器的次元壁，每一位踏入码力王国的冒险者都拥有全服唯一的 UID。按 Enter 喊一声，头顶的气泡会把招呼带给身边的伙伴。',
  },
  {
    id: 'ac_legend',
    cat: 'special',
    code: 'D06',
    title: 'AC 率 99.8% 的传说',
    how: '在自习室累计获得一次刷题 RP 奖励',
    text: '自习室东墙书架顶上摆着那座金光闪闪的奖杯。剩下的 0.2% 去哪了？白板红字早已提醒过你：「注意边界与 long long 溢出！」',
  },
  {
    id: 'oic_114515',
    cat: 'special',
    code: 'D07',
    title: '灌水区 114515 浏览奇观',
    how: '在广场或自习室打开「OI-Coding 讨论区终端」考古神帖',
    text: '从《cj2024真有人玩么》《ccf 坚持用脚造数据🦶》到整整 61 个问号的标题，最离谱的当属那篇浏览量定格在 114,515 次的《自我介绍》——灌水区的传说永不落幕。',
  },
  {
    id: 'oic_sashimi_wa',
    cat: 'special',
    code: 'D08',
    title: '生吞电脑与西瓜达成',
    how: '在讨论区终端现场水一贴，或偷看自习室机房摸鱼屏',
    text: 'UID 264（电脑刺身·最强王者）立下的镇站铁律：「作弊一次生吞电脑，作弊两次生吞脑袋！」至于代码跑出 WA？别慌，那只是 Watermelon Achieved（西瓜达成🍉）。',
  },
  {
    id: 'mtoi_misstree',
    cat: 'special',
    code: 'D09',
    title: '树小姐与 MTOI 赛域',
    how: '在仙境「相思树」诗碑下许愿，或在终端翻阅 MT赛域（system_MT_）',
    text: '相思树的英文是 Acacia，而 Miss Tree 译过来便是「树小姐」——这正是 MTOJ / MTOI 的名字由来。「MTOI 的理念是用人类阴人类，传承神经精神」，哪怕在又一个寒冬里，树下的心愿依旧发光。',
  },
  {
    id: 'mtoi_steal_chicken',
    cat: 'special',
    code: 'D10',
    title: '偷鸡训练与年年沙发下',
    how: '在居民小屋往「沙发」底下摸索一眼，或阅读《偷鸡训练》',
    text: 'MTOJ 镇域训练题单写着八字真言：「且将打表代DP，偷坤进省一」；而 Round 4 的 P0019《年年沙发下》则记录了 tsq 与 ql 的抢沙发大战——没抢到的人会被创进沙发底下吃灰。',
  },
  {
    id: 'not_a_bug_feature',
    cat: 'special',
    code: 'D11',
    title: '这不是 BUG，这是 FEATURE',
    how: '在中央广场讨论栏背面的「Issues 栏」选择 BUG 并提交一次反馈',
    text: '建服以来码力王国的待修 BUG 数量始终保持为零——因为任何胆敢在讨论栏背面提交 BUG 的冒险者，都会在全屏通红的最高裁决下亲眼见证它被自动改为 FEATURE！',
  },
];

const CATEGORIES = [
  { id: 'world', name: '王国见闻', en: 'WORLD NOTES', code: 'A', tone: '#6ea5ff' },
  { id: 'character', name: '角色逸闻', en: 'CHARACTER NOTES', code: 'B', tone: '#b394ed' },
  { id: 'journey', name: '旅途纪念', en: 'JOURNEY KEEPSAKES', code: 'C', tone: '#62c6b0' },
  { id: 'special', name: '特殊档案', en: 'SPECIAL ARCHIVES', code: 'D', tone: '#e39a86' },
];

export class CollectionUI {
  constructor({ onToast } = {}) {
    this.root = $('collectionScreen');
    this.tabs = $('collectionTabs');
    this.grid = $('collectionGrid');
    this.onToast = onToast;
    this.categoryId = CATEGORIES[0].id;
    this.selectedIndex = 0;
    this.total = ARCHIVES.length;
    this.unlocked = this._loadUnlocked();
    this._buildTabs();
    this._refreshHeader();
    $('collectionClose').addEventListener('click', () => this.close());
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.close();
    });
  }

  _loadUnlocked() {
    const base = new Set(['plaza_fountain', 'char_qzl']);
    try {
      const raw = JSON.parse(localStorage.getItem(UNLOCK_KEY) || '[]');
      if (Array.isArray(raw)) {
        for (const id of raw) {
          if (ARCHIVES.some((a) => a.id === id)) base.add(id);
        }
      }
    } catch {
      /* ignore */
    }
    return base;
  }

  _saveUnlocked() {
    try {
      localStorage.setItem(UNLOCK_KEY, JSON.stringify(Array.from(this.unlocked)));
    } catch {
      /* ignore */
    }
  }

  /** 解锁指定档案；首次解锁时弹出轻量提示并刷新进度条（兼容 boolean 与 { silent } 参数） */
  unlock(id, optsOrSilent = false) {
    const silent = typeof optsOrSilent === 'object' ? Boolean(optsOrSilent?.silent) : Boolean(optsOrSilent);
    if (this.unlocked.has(id)) return false;
    const item = ARCHIVES.find((a) => a.id === id);
    if (!item) return false;
    this.unlocked.add(id);
    this._saveUnlocked();
    this._refreshHeader();
    if (this.isOpen) this.selectCategory(this.categoryId);
    if (!silent) {
      this.onToast?.(`📖 收录新档案 ·《${item.title}》`);
    }
    return true;
  }

  get isOpen() {
    return !this.root.classList.contains('hidden');
  }

  _entriesOf(catId) {
    return ARCHIVES.filter((a) => a.cat === catId);
  }

  _refreshHeader() {
    const done = this.unlocked.size;
    $('collectionTotal').textContent = String(this.total).padStart(2, '0');
    const rateB = this.root.querySelector('.collection-completion > b');
    if (rateB) {
      rateB.innerHTML = `${String(done).padStart(2, '0')} <i>/</i> <span id="collectionTotal">${String(this.total).padStart(2, '0')}</span>`;
    }
    const barFill = this.root.querySelector('.collection-completion > div > i');
    if (barFill) {
      barFill.style.width = `${Math.round((done / this.total) * 100)}%`;
    }
    for (const b of this.tabs.children) {
      const catId = b.dataset.category;
      const items = this._entriesOf(catId);
      const got = items.filter((x) => this.unlocked.has(x.id)).length;
      const em = b.querySelector('em');
      if (em) em.textContent = `${String(got).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
    }
  }

  _buildTabs() {
    this.tabs.innerHTML = '';
    for (const cat of CATEGORIES) {
      const items = this._entriesOf(cat.id);
      const got = items.filter((x) => this.unlocked.has(x.id)).length;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'collection-tab';
      b.dataset.category = cat.id;
      b.style.setProperty('--cat-tone', cat.tone);
      const code = document.createElement('span');
      code.className = 'collection-tab-code';
      code.textContent = cat.code;
      const copy = document.createElement('span');
      const title = document.createElement('b');
      title.textContent = cat.name;
      const en = document.createElement('small');
      en.textContent = cat.en;
      copy.append(title, en);
      const count = document.createElement('em');
      count.textContent = `${String(got).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
      b.append(code, copy, count);
      b.addEventListener('click', () => this.selectCategory(cat.id));
      this.tabs.append(b);
    }
  }

  selectCategory(id) {
    const cat = CATEGORIES.find((c) => c.id === id);
    if (!cat) return;
    this.categoryId = id;
    this.selectedIndex = 0;
    for (const b of this.tabs.children) {
      const on = b.dataset.category === id;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    const items = this._entriesOf(id);
    const got = items.filter((x) => this.unlocked.has(x.id)).length;
    $('collectionCategoryTitle').textContent = cat.name;
    $('collectionCategoryEn').textContent = cat.en;
    const subP = this.root.querySelector('.collection-browser-head > p');
    if (subP) subP.textContent = `本类已收录 ${got} / ${items.length} 条王国档案`;
    this._buildGrid(cat, items);
    this.selectEntry(0);
  }

  _buildGrid(cat, items) {
    this.grid.innerHTML = '';
    items.forEach((item, i) => {
      const isUnlocked = this.unlocked.has(item.id);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `collection-entry${isUnlocked ? ' unlocked' : ' locked'}`;
      b.dataset.index = String(i);
      b.style.setProperty('--cat-tone', isUnlocked ? cat.tone : '#4a5a75');
      b.setAttribute('aria-label', `查看档案 ${item.code}`);
      const thumb = document.createElement('span');
      thumb.className = 'collection-thumb';
      const code = document.createElement('span');
      code.className = 'collection-thumb-code';
      code.textContent = item.code;
      const mark = document.createElement('i');
      thumb.append(code, mark);
      const copy = document.createElement('span');
      copy.className = 'collection-entry-copy';
      const title = document.createElement('b');
      title.textContent = isUnlocked ? item.title : `未解锁 · ${item.code}`;
      const small = document.createElement('small');
      small.textContent = isUnlocked ? 'ARCHIVED ✓' : 'LOCKED';
      copy.append(title, small);
      b.append(thumb, copy);
      b.addEventListener('click', () => this.selectEntry(i));
      this.grid.append(b);
    });
  }

  selectEntry(index) {
    const cat = CATEGORIES.find((c) => c.id === this.categoryId);
    const items = this._entriesOf(this.categoryId);
    if (!cat || index < 0 || index >= items.length) return;
    this.selectedIndex = index;
    const item = items[index];
    const isUnlocked = this.unlocked.has(item.id);

    for (const b of this.grid.children) {
      const on = Number(b.dataset.index) === index;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }

    const visual = $('collectionDetailVisual');
    visual.style.setProperty('--cat-tone', isUnlocked ? cat.tone : '#536582');
    visual.dataset.code = item.code;
    const vTop = visual.querySelector('span');
    const vBot = visual.querySelector('b');
    if (vTop) vTop.textContent = isUnlocked ? cat.en : 'LOCKED RECORD';
    if (vBot) vBot.textContent = isUnlocked ? 'VERIFIED ARCHIVE' : 'UNDISCOVERED';

    $('collectionDetailCode').textContent = `ARCHIVE / ${item.code}`;
    $('collectionDetailTitle').textContent = isUnlocked ? item.title : '尚未收录的档案';
    $('collectionDetailText').textContent = isUnlocked
      ? item.text
      : `解锁条件：${item.how}。\n在码力王国中完成对应探索或互动后，该页手账将自动永久点亮。`;
    $('collectionDetailMeta').textContent = `${cat.name} · 条目 ${index + 1} / ${items.length}`;
    const badge = this.root.querySelector('.collection-detail-copy > div > b');
    if (badge) {
      badge.textContent = isUnlocked ? '已收录' : '待解锁';
      badge.style.borderColor = isUnlocked ? cat.tone : '#31435f';
      badge.style.color = isUnlocked ? cat.tone : '#7389aa';
    }
  }

  open() {
    if (this.isOpen) return;
    this._refreshHeader();
    this.selectCategory(this.categoryId);
    this.root.classList.remove('hidden');
    $('hud').classList.add('hidden');
    $('mobile').classList.add('hidden');
  }

  close() {
    this.root.classList.add('hidden');
    $('hud').classList.remove('hidden');
    if (window.matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 1)) {
      $('mobile').classList.remove('hidden');
    }
  }
}
