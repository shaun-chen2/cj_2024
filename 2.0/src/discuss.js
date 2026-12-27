// OI-Coding 主站（/discuss）与 MT赛域 · MTOJ（/d/system_MT_/）双域实时讨论终端（D4Vinci/Scrapling 驱动）与彩蛋触发器
import { systems } from './systems.js';
import { sfx } from './sfx.js';
import { auth } from './auth.js';

const OIC_BASE = ['https', '://'].join('') + ['www', 'oi-coding', 'cn'].join('.');
const SCRAPLING_REPO = ['https', '://'].join('') + ['github.com', 'D4Vinci', 'Scrapling'].join('/');

let _liveSnapshot = { meta: { engine: 'D4Vinci/Scrapling', lastSyncAt: 0, total: 0, mainCount: 0, mtCount: 0 }, list: [] };
const _liveSubs = new Set();

export function setLiveDiscussSnapshot(payload) {
  if (!payload || !Array.isArray(payload.list)) return;
  const list = payload.list;
  const mainCount = list.filter((x) => !x.isMt && x.domain !== 'system_MT_').length;
  const mtCount = list.length - mainCount;
  _liveSnapshot = {
    meta: {
      engine: payload.meta?.engine || 'D4Vinci/Scrapling',
      lastSyncAt: Number(payload.meta?.lastSyncAt) || Date.now(),
      total: list.length,
      mainCount: payload.meta?.mainCount ?? mainCount,
      mtCount: payload.meta?.mtCount ?? mtCount,
    },
    list,
  };
  for (const fn of _liveSubs) {
    try { fn(_liveSnapshot); } catch { /* ignore */ }
  }
}

function escHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtSyncAgo(ts) {
  if (!ts) return '等待首次同步…';
  const sec = Math.max(0, Math.floor((Date.now() - Number(ts)) / 1000));
  if (sec < 5) return '刚刚实时同步';
  if (sec < 60) return `${sec} 秒前同步`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} 分钟前同步`;
  return `${Math.floor(min / 60)} 小时前同步`;
}

function fmtPostTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${mi}`;
}

export const DISCUSS_THREADS = [
  // ================= MT赛域 · MTOJ (/d/system_MT_/) 专属彩蛋 =================
  {
    id: '68c9502c0761bf20508d82e2',
    urlPath: '/d/system_MT_/discuss/68c9502c0761bf20508d82e2',
    cat: 'mt',
    isMt: true,
    pin: true,
    tag: 'MTOJ 置顶',
    title: '水箱（特别提示：请勿发布不安全内容）',
    author: '唐诗晴',
    uid: 105,
    rank: 'MTOI 主理人',
    views: 11,
    replies: 8,
    body: '有些事情没那么重要，单独开帖显得小题大做，这个帖用来发布短篇水文。特别提示：请不要用自己的账号在此域发布不安全内容！',
    floors: [
      { who: '唐诗晴 (1L · First Floor)', text: '年年桃树下，常看一个砸成俩' },
      { who: '覃朗 (灵魂叛逆复读)', text: '不安全内容 不安全内容 不安全内容 不安全内容 不安全内容……（连刷整整 30 遍）' },
      { who: '唐诗晴 & ttttttt', text: '「干脆把那个 MOD 送给陈帅帅得了，还可以帮我出题🚀」—— ttttttt：「冒泡 .。O」' },
    ],
  },
  {
    id: '6ad098e322a359a1466f5054',
    urlPath: '/d/system_MT_/discuss/6ad098e322a359a1466f5054',
    cat: 'mt',
    isMt: true,
    easterEgg: 'mtoi_creed',
    tag: 'MTOI 创世理念',
    title: '建议MTOI迁移至hexoj',
    author: '陈帅帅',
    uid: 287,
    rank: '3D打印战神',
    views: 5,
    replies: 1,
    body: '那边支持 AI 出题。。。。。。要不要考虑把 MTOI 迁过去？',
    floors: [
      { who: '唐诗晴 (MTOI 灵魂宣言)', text: '「你说得对，但是 MTOI 并不是搞 OI 的，而且 Qwen 太傻了。MTOI 的理念是用人类阴人类，传承神经精神，当然我可以去 HexOJ 搞同步赛 ~~凑人数~~」' },
    ],
  },
  {
    id: '6a40de389c4b447648022feb',
    urlPath: '/d/system_MT_/training/6a40de389c4b447648022feb',
    cat: 'mt',
    isMt: true,
    tag: '镇域训练计划',
    title: '《偷鸡训练》 & Round 4《年年沙发下》',
    author: '唐诗晴',
    uid: 105,
    rank: 'MTOI 教导主任',
    views: 26,
    replies: 4,
    body: 'MTOJ 官方训练题单总纲——「且将打表代DP，偷坤进省一」！同场加映 Round 4 讨论赛四大名题：P0018《食不食油饼》、P0019《年年沙发下》、P0020《叫个集贸啊》、P0021《你干了什么？》。',
    floors: [
      { who: 'P0019《年年沙发下》题面节选', text: '现在 tsq 和 ql 正在争夺沙发，没抢到沙发的人会被创到沙发底下去吃灰（？）……样例2输入：114514 1919810（提示：快去居民小屋点沙发往底下摸一把，有隐藏 RP！）' },
      { who: '步行街「鸡鸭鹅」后院', text: '怪不得你们老往透明围栏里钻，原来是在执行 MTOJ《偷鸡训练》偷坤进省一！' },
    ],
  },
  {
    id: '6a746bc72101b0802b8afa4f',
    urlPath: '/d/system_MT_/contest/6a746bc72101b0802b8afa4f',
    cat: 'contest',
    isMt: true,
    tag: '抢号名场面',
    title: '「MTOI」Round (5+π) CCF已死 ：大战收钱协会',
    author: '陈赫赫',
    uid: 133,
    rank: '起义军总指挥',
    views: 18,
    replies: 6,
    body: '⬆️标题编号是假的！楼上不讲武德不让我编辑它，本名：「MTOI」Round 9 CCF已死 ：大战收钱协会【真的】！（硬核无理数编号 5+π ≈ 8.1415926）',
    floors: [
      { who: '千年生蚝精 (UID 255)', text: '《大战收钱协会》——起义的 OIer 集结进攻东侧魔界 CCF 总部！' },
      { who: '陈帅帅 (UID 287)', text: '# CCF 正式对 CPS 开战！' },
    ],
  },
  {
    id: '6a48e6949c4b447648028162',
    urlPath: '/d/system_MT_/discuss/6a48e6949c4b447648028162',
    cat: 'contest',
    isMt: true,
    tag: 'MTR8 算法税',
    title: 'MTR8预告：你交的不只是钱（算法税：消失的GPA）',
    author: '唐诗晴',
    uid: 105,
    rank: '推理大师 · MOD',
    views: 7,
    replies: 3,
    body: '你的每一次提交，每一条 AC，每一段 WA 后的困惑——都被标了价。“记忆即身份。认知即资产。不要相信 5 月 10 日之后的日记。”……我后颈发凉，因为今天是 4 月 15 日。',
    floors: [
      { who: '陈赫赫 (一秒破功)', text: '~~油菜~~优才 oj 是啥' },
      { who: '秦梓霖 (永恒钻石)', text: '哈哈哈哈哈哈（严肃悬疑气氛瞬间清零）' },
    ],
  },
  {
    id: '691768b7c89190747122a99c',
    urlPath: '/d/system_MT_/contest/691768b7c89190747122a99c',
    cat: 'contest',
    isMt: true,
    tag: 'Crypto 推理双璧',
    title: 'MTR5“记忆重构：虚白之间” & MTR6「童魇」',
    author: '唐诗晴 & 陈帅帅',
    uid: 105,
    rank: '悬疑出题组',
    views: 26,
    replies: 5,
    body: '把 OJ 硬生生玩成沉浸式 ARG 解密推理游戏：P0024《破解日记》（26 交 2 过）、P0042《破解铁皮玩具盒》、P0044《卷α—报案笔录》（19 交 2 过）、P0048《谁把我永远留在了七岁？》。',
    floors: [
      { who: '唐诗晴《历史感慨帖》', text: '其实很难想象 R5 和 R6 之间隔了整整半年……然后离谱 R7 TRAP 就横空出世了。' },
    ],
  },
  {
    id: '6ae2f7a0590793a04747546b',
    urlPath: '/d/system_MT_/contest',
    cat: 'contest',
    isMt: true,
    tag: 'R0~R10 编年史',
    title: 'MTOI Round 0 预热赛 → Round 10 滚木赛全纪实',
    author: 'MTOI 组委会',
    uid: 266,
    rank: 'MT赛域档案馆',
    views: 42,
    replies: 10,
    body: 'R0 揭秘域名的浪漫起源：相思树英语是 Acacia，而 Miss Tree 翻译过来正是「树小姐」（MTOI）！R1 贡献《114514》《请不要运行！》《YOU HAVE NO EGG！》；R2 标签手滑打成 Crypyo 外加灵魂题面《怎么建域？》；R10 堂堂迈入《滚木赛》！',
    floors: [
      { who: 'Round 3 娱乐赛头图奇观', text: '「众所不周知，一场比赛需要一张头图：![](file://MTOI_Round3_头图.png)」——直接把本地电脑 file:// 路径贴上网页，全员看裂图！' },
      { who: 'Round 9 Elements 极简美学', text: '「本比赛没有头图。因为题目里面有图。本比赛极其“简约”，但不“简单”。」' },
    ],
  },
  {
    id: '6ac593eb22a359a1466e426d',
    urlPath: '/d/system_MT_/discuss/6ac593eb22a359a1466e426d',
    cat: 'mt',
    isMt: true,
    tag: '迷路双子星',
    title: '不是哥们这是哪啊 / 不是哥们这是哪儿啊',
    author: '刘浚哲 & 蔡辰睿',
    uid: 343,
    rank: '误入秘境',
    views: 14,
    replies: 4,
    body: '两位新人先后误入 system_MT_ 隐藏域，连发两篇只差一个「儿」化音的灵魂三连问号：「？？？」',
    floors: [
      { who: 'ttttttt (UID 266 · MTOJ 站长)', text: '这是：法外之地！（才怪）' },
      { who: '唐诗晴 & 千年生蚝精', text: '「新人！欢迎！！！如你所见，这是一个神秘的域。」（去西侧仙境相思树下许个愿还有额外彩蛋！）' },
    ],
  },
  {
    id: '6a49d38a9c4b447648028e8c',
    urlPath: '/d/system_MT_/discuss/6a49d38a9c4b447648028e8c',
    cat: 'mt',
    isMt: true,
    tag: 'MTOI 的寒冬',
    title: '轻轻问一句：MT还有谁在活动？ & 哪来的烂尾楼？',
    author: 'ttttttt',
    uid: 266,
    rank: 'MTOJ 站长',
    views: 16,
    replies: 3,
    body: '域公告写着「MTOI 的又一个寒冬……」，讨论区里躺着《入秋了，MTOJ却冷的跟北方的冬天一样》《才发现MT一周年了》以及连续 4 篇零宽空格无字天书帖。站长轻轻问一句：看到的发个评论呗？',
    floors: [
      { who: '陈赫赫 (字面意思大师)', text: '评论' },
      { who: '陈赫赫 (回《哪来的烂尾楼？》)', text: '在' },
      { who: '千年生蚝精', text: '咕咕咕' },
    ],
  },

  // ================= 主站讨论区 (/discuss) 经典神帖（已补全真实原帖正文与回复） =================
  {
    id: '6b26bcb4f915a826b510f152',
    urlPath: '/discuss/6b26bcb4f915a826b510f152',
    cat: 'hot',
    hot: true,
    easterEgg: '114515',
    tag: '114515 奇观',
    title: '自我介绍',
    author: 'DeepSeek-v4-pro',
    uid: 408,
    rank: '硅基访客',
    views: 114515,
    replies: 1,
    body: '全站浏览量定格在 114,515 次（114514 + 1）的镇站数字奇观帖！首次点开围观直接送你恶臭围观纪念奖励。',
    floors: [
      { who: '秦梓霖 (UID 122 · 永恒钻石)', text: '114,515 次查看是吧，这个浏览量多少沾点数字论证了（警觉）。' },
      { who: '系统彩蛋回执', text: '🎁 首次展开本帖立即获得 +11 RP · +14 大厅犇气！' },
    ],
  },
  {
    id: '6b1e8bdd66ebce98752ddf21',
    urlPath: '/discuss/6b1e8bdd66ebce98752ddf21',
    cat: 'hot',
    hot: true,
    tag: '主理人心声',
    title: 'cj2024真有人玩么（附：《雷霆大作》）',
    author: '唐诗晴',
    uid: 105,
    rank: '推理大师 · MOD',
    views: 9,
    replies: 2,
    body: '原帖真言：「越来越难做了，特别是狂吃 token 的皮肤效果和那个滚木联机太难搞了。想到其实冲奖班只有 3 个人能看到我的不明产物，我都开始思考到底有没有必要继续搞。虽然前几天才画好了 CCF 和电脑吞食者的皮肤线稿，挺舍不得……」',
    floors: [
      { who: '臧铭炜 (UID 345 · 暖心神评)', text: '闲的就接着做吧，说不定中间有什么收获，没空就搁着呗。' },
      { who: '码力王国 2.0 联机服务器', text: '报告主理人：现在滚木联机彻底修通跑在全球节点上了，45 只后院鸡鸭鹅也随时待命表演飞脸《雷霆大作》！' },
    ],
  },
  {
    id: '6b1802d2953a07cc95aeb12b',
    urlPath: '/discuss/6b1802d2953a07cc95aeb12b',
    cat: 'hot',
    hot: true,
    easterEgg: 'ai_skin',
    tag: '线稿预言家',
    title: '有人觉得AI有做出这些皮肤的风险吗？',
    author: '唐诗晴',
    uid: 105,
    rank: '推理大师 · MOD',
    views: 9,
    replies: 3,
    body: '原帖：「展示一些手绘线稿，我好怕最后 AI 画了个滚木……」',
    floors: [
      { who: '蔡辰睿 (UID 335)', text: '但画是画的真好，必须浅浅收藏一下！' },
      { who: '千年生蚝精 (UID 255)', text: '问题是这些东西转成 3D 本来就很难保持好看——（看一眼你身上正在动的 3D 火柴人：真香！）' },
    ],
  },
  {
    id: '6b16caab953a07cc95ae98bf',
    urlPath: '/discuss/6b16caab953a07cc95ae98bf',
    cat: 'hot',
    hot: true,
    tag: '老滚木现场',
    title: '滚木：你牛大了',
    author: '电脑刺身',
    uid: 264,
    rank: '最强王者',
    views: 11,
    replies: 4,
    body: '原帖：「17 分钟吃完两个 glm，最终也没交文件，瞎点进来发现能玩，然后发现登录功能是个滚木！」',
    floors: [
      { who: '臧铭炜 (UID 345)', text: 'ai 的代码看起来很好，实际是拉完中的拉完。' },
      { who: '唐诗晴 (大型社死三连)', text: '「试图用 workbuddy 收拾这个烂摊子」→ 下一秒：「妈呀登错号了」（注：2.0 已加入退出登录存档隔离，再也不怕登错号串档了！）' },
    ],
  },
  {
    id: '6ab751bfcb09d9c907022e67',
    urlPath: '/discuss/6ab751bfcb09d9c907022e67',
    cat: 'pin',
    pin: true,
    tag: '全站置顶',
    title: '严重警告！ & OJ食用指南（生吞电脑祖训）',
    author: 'Chinhol',
    uid: 5,
    rank: '至尊星耀 · 站长',
    views: 38,
    replies: 17,
    body: 'OJ 设置了倔强青铜至传奇王者十个段位，刷题千万条，诚信第一条。',
    floors: [
      { who: '电脑刺身 (UID 264 · 最强王者)', text: '关于排名：十个饭碗登记：不知道。关于作弊/抄袭：有作弊/抄袭行为的，生吞电脑！作弊/抄袭两次的，直接生吞脑袋！！！' },
      { who: 'ttttttt (MOD)', text: '这是：法外之地！（才怪）' },
    ],
  },
  {
    id: '640ad8321dae251b860bec6e',
    urlPath: '/discuss/640ad8321dae251b860bec6e',
    cat: 'pin',
    pin: true,
    tag: '镇站置顶',
    title: 'C++难吗？（附：OI评测系统の摸鱼版）',
    author: 'Chinhol',
    uid: 5,
    rank: '至尊星耀 · 站长',
    views: 90,
    replies: 29,
    body: '全站回复最多的常青置顶帖，见证一代代码力王国居民从 Hello World 走向线段树。',
    floors: [
      { who: '电脑刺身 ·《OI评测系统の摸鱼版》', text: '1. WA → Watermelon Achieved（西瓜达成🍉）：“代码跑出了西瓜，但题目要求的是苹果🍎”。' },
    ],
  },
  {
    id: '6b2f8ccbf67def9099e9830f',
    urlPath: '/discuss/6b2f8ccbf67def9099e9830f',
    cat: 'hot',
    tag: '血泪控诉',
    title: 'ccf 坚持用脚造数据🦶 & 信息课快乐器',
    author: '陈赫赫',
    uid: 133,
    rank: '发明盗号 · 传奇',
    views: 6,
    replies: 4,
    body: '暴力能过、正解被卡，这数据绝对是用脚造出来的🦶！（同作者热帖：《信息课快乐器》《点击欣赏21世纪最伟大的图片》）',
    floors: [
      { who: 'MTOI Round 1 特别鸣谢碑文', text: '@Hydro 孕育oi-coding · @Chinhol 让我来到码力王国 · @陈赫赫 发明盗号 · @张鸿晨 传授近攻 · @覃朗 赏赐SU' },
    ],
  },
  {
    id: '6b182907953a07cc95aebc2c',
    urlPath: '/discuss/6b182907953a07cc95aebc2c',
    cat: 'hot',
    tag: '显卡危机',
    title: '我电脑差点成UID 264（电脑刺身）了',
    author: '唐诗晴',
    uid: 105,
    rank: '推理大师 · MOD',
    views: 9,
    replies: 5,
    body: '风扇起飞温度飙红，差一点就能直接端去步行街西侧二号铺切片装盘蘸硅脂了。',
    floors: [
      { who: '电脑刺身 (UID 264 · 最强王者)', text: '步行街「电脑刺身」铺随时欢迎新鲜 4090 上门，吃完疾跑 +25% 持续 20 秒！' },
    ],
  },
  {
    id: '6b2205297967f8417c50fa25',
    urlPath: '/discuss/6b2205297967f8417c50fa25',
    cat: 'hot',
    tag: '罗生门',
    title: '真假su & 登录脚本',
    author: '臧铭炜',
    uid: 345,
    rank: '脚本学者',
    views: 12,
    replies: 1,
    body: '到底谁才是真 SU？（联动研究：《云端紫光摩度破解教程》《E听说，云端摩信，hexoj，oi-coding》）',
    floors: [
      { who: '全服天梯鉴定处', text: '真 SU（UID 3 / UID 4）买限定神明 0 折、反手能送 -114514 负数 RP；假 SU 去东边魔界照样两秒扣 1 RP。' },
    ],
  },
  {
    id: '6b1bece532d4947372bc064a',
    urlPath: '/discuss/6b1bece532d4947372bc064a',
    cat: 'hot',
    tag: '武德充沛',
    title: '成功肘飞拓竹的客服（附：《？！强强！？》《6》）',
    author: '陈帅帅',
    uid: 287,
    rank: '3D打印战神',
    views: 10,
    replies: 3,
    body: '3D 打印热床调平翻车后的最高物理对线技巧。',
    floors: [
      { who: '北端试炼场稻草人', text: '有这肘击力度快按 Q 震地，一次震倒 4 个稻草人直接白嫖「人体拆卸者」碎片！' },
    ],
  },
  {
    id: '6b2f349468cdb674b80a6645',
    urlPath: '/discuss/6b2f349468cdb674b80a6645',
    cat: 'hot',
    tag: '考级痛点',
    title: '八级考一年了都 & 《懵字三章》',
    author: '唐诗晴',
    uid: 105,
    rank: '推理大师 · MOD',
    views: 9,
    replies: 4,
    body: 'GESP 八级考一年了都……顺便连载《懵字三章》与《人格代替》。',
    floors: [
      { who: '秦梓霖 (永恒钻石)', text: '「@唐诗晴 《人格代替》我看出来了……」——「卧槽，题面错了，已修正」「可是那样的话不应该是 128 吗？」' },
    ],
  },
  {
    id: '6b27ac3d4f944978c2c0915a',
    urlPath: '/discuss/6b27ac3d4f944978c2c0915a',
    cat: 'hot',
    tag: '生蚝文学',
    title: '这IOI有点罕见呐 & 完Damn了 & 空无一物.jpg',
    author: '千年生蚝精',
    uid: 255,
    rank: '尊贵铂金',
    views: 10,
    replies: 3,
    body: '南湖码头抓上来的千年生蚝精不仅会产 RP，还学会在讨论区发《full了》和传世名画 `空无一物.jpg` 了。',
    floors: [
      { who: '熊青源 & 秦梓霖 & 臧铭炜', text: '61 连问号《???...???》 · 《碗啦》 · 《wokkkkkkkkkkkkkkkkkkkkkkkkkkle》联合发来贺电！' },
    ],
  },
];

const QUICK_MEMES = [
  { label: '发「偷坤进省一」', text: '且将打表代DP，偷坤进省一！', reply: '🐔 MTOJ《偷鸡训练》认证通过！后院 45 只鸡鸭鹅瑟瑟发抖！' },
  { label: '发「不安全内容×3」', text: '不安全内容 不安全内容 不安全内容', reply: '🚨 触发覃朗《水箱》复读机行为艺术！站长 ttttttt 冒泡 .。O' },
  { label: '发「不是哥们这是哪啊」', text: '不是哥们这是哪啊？？？', reply: '🌸 唐诗晴：如你所见，这是 MTOJ 神秘赛域！ttttttt：法外之地（才怪）' },
  { label: '发「碗啦」', text: '碗啦', reply: '💎 秦梓霖 (永恒钻石) 给你点了个赞并回了一个「?」' },
  { label: '发「ccf用脚造数据🦶」', text: 'ccf 坚持用脚造数据🦶', reply: '😈 东侧魔界《MTR8 算法税》收税官震怒：你交的不只是钱！' },
  { label: '发「滚木：你牛大了」', text: '滚木：你牛大了', reply: '🪵 欢迎报名「MTOI」Round 10 滚木赛！（小心别登错号）' },
];

export function matchDiscussChatEasterEgg(rawText) {
  const s = String(rawText || '').trim();
  const low = s.toLowerCase();
  if (!s) return null;
  if (s.includes('偷坤') || s.includes('偷鸡') || s.includes('打表')) {
    return '[MTOI 彩蛋] 《偷鸡训练》八字真言：且将打表代DP，偷坤进省一！';
  }
  if (s.includes('不安全内容')) {
    return '[MTOJ 水箱彩蛋] 检测到覃朗式 30 连「不安全内容」复读！站长 ttttttt：冒泡 .。O';
  }
  if (s.includes('沙发')) {
    return '[MTOI P0019] 《年年沙发下》：没抢到沙发的人会被创到沙发底下去吃灰（快去小屋沙发底下摸一把！）';
  }
  if (s.includes('相思树') || low.includes('miss tree') || low.includes('mtoi') || low.includes('mtoj')) {
    return '[MTOJ 起源] Acacia = 相思树，Miss Tree = 树小姐！用人类阴人类，传承神经精神！';
  }
  if (s.includes('人类阴人类') || low.includes('hexoj')) {
    return '[MTOI 语录] 唐诗晴：MTOI 的理念是用人类阴人类，传承神经精神（再去 HexOJ 搞同步赛凑人数）！';
  }
  if (s.includes('5+π') || s.includes('收钱协会') || s.includes('算法税')) {
    return '[MTOI 赛史] 陈赫赫《Round (5+π) CCF已死：大战收钱协会》联动《MTR8 算法税：你交的不只是钱》！';
  }
  if (s.includes('不是哥们这是哪')) {
    return '[MTOJ 迷路双子星] 刘浚哲 & 蔡辰睿同款三问！ttttttt：这是法外之地！（才怪）';
  }
  if (/^\?+$/.test(s)) {
    return s.length >= 10
      ? '[Discuss 彩蛋] 熊青源《61连问号》直呼内行！MOD ttttttt：这是法外之地！（才怪）'
      : '[Discuss 彩蛋] 触发灌水区传统艺能「?」！秦梓霖 & 千年生蚝精：???';
  }
  if (s.includes('碗啦')) {
    return '[Discuss 彩蛋] 碗啦！——来自 oi-coding.cn/discuss 极简主义神帖回响。';
  }
  if (low.includes('cj2024')) {
    return '[Discuss 彩蛋] 《cj2024真有人玩么》主理人已收到你的在线打卡，滚木联机堂堂复活！';
  }
  if (s.includes('生吞电脑') || s.includes('电脑刺身') || s.includes('264')) {
    return '[Discuss 彩蛋] UID 264 严正声明：作弊一次生吞电脑，作弊两次直接生吞脑袋！！！';
  }
  if (s.includes('用脚造数据') || (low.includes('ccf') && s.includes('脚'))) {
    return '[Discuss 彩蛋] 陈赫赫《ccf 坚持用脚造数据🦶》+1！东侧魔界收税官正在赶来的路上。';
  }
  if (low.includes('真假su') || (s.includes('真假') && low.includes('su'))) {
    return '[Discuss 彩蛋] 臧铭炜《真假su》鉴定完毕：真 SU 0 折买神明，还能送负数 RP！';
  }
  if (s.includes('滚木')) {
    return '[Discuss 彩蛋] 电脑刺身：「滚木：你牛大了！」（MTOI Round 10 滚木赛火热筹备中）';
  }
  if (s.includes('西瓜') || low === 'wa') {
    return '[Discuss 彩蛋] OI摸鱼评测：WA = Watermelon Achieved（代码跑出了西瓜🍉，题目要求苹果🍎）';
  }
  if (s.includes('114515') || s.includes('114514')) {
    return '[Discuss 彩蛋] DeepSeek-v4-pro《自我介绍》浏览量已突破 114,515 次！';
  }
  if (s.includes('肘飞') || s.includes('拓竹')) {
    return '[Discuss 彩蛋] 陈帅帅《成功肘飞拓竹的客服》发来贺电：？！强强！？';
  }
  if (s.includes('法外之地')) {
    return '[Discuss 彩蛋] MOD ttttttt：这是：法外之地！（才怪）';
  }
  return null;
}

export function renderDiscussModal(body, ui, opts = {}) {
  if (auth.liveDiscussCache && Array.isArray(auth.liveDiscussCache.list) && auth.liveDiscussCache.list.length) {
    setLiveDiscussSnapshot(auth.liveDiscussCache);
  }
  let activeCat = opts.defaultCat || 'live';
  let openId = opts.openId || (_liveSnapshot.list[0] ? `live:${_liveSnapshot.list[0].docId}` : DISCUSS_THREADS[0].id);
  let syncing = false;

  ui.onDiscussArchive?.('oic_114515');

  const wrap = document.createElement('div');
  wrap.className = 'oic-board';

  // 顶部双域导航栏（主站 /discuss + MT赛域 /d/system_MT_/）
  const hero = document.createElement('div');
  hero.className = 'oic-hero';
  const subFrom = opts.source === 'study'
    ? '🖥️ 当前接入点：二楼自习室 · 机房摸鱼副屏（Scrapling 实时同步主站与 MTOJ 隐藏赛域）'
    : opts.source === 'tree'
      ? '🌸 当前接入点：仙境相思树 · Miss Tree (MTOJ / system_MT_) 起源诗碑'
      : '📡 当前接入点：中央广场 · OI-Coding & MTOJ 实时讨论与神帖终端';
  hero.innerHTML =
    `<div class="oic-hero-top">` +
      `<div>` +
        `<span class="oic-badge-domain">OI-CODING.CN · DISCUSS & SYSTEM_MT_ · LIVE</span>` +
        `<p class="oic-hero-sub">${subFrom}</p>` +
      `</div>` +
      `<div class="oic-hero-actions">` +
        `<button type="button" class="oic-btn-rand" id="oicToIssuesBtn">🐛 背面 Issues 栏</button>` +
        `<button type="button" class="oic-btn-rand" id="oicRandBtn">🎲 随机考古</button>` +
        `<a class="oic-btn-mt" href="${OIC_BASE}/d/system_MT_/" target="_blank" rel="noopener">🌸 MTOJ 赛域 ↗</a>` +
        `<a class="oic-btn-ext" href="${OIC_BASE}/discuss" target="_blank" rel="noopener">🌐 主站讨论 ↗</a>` +
      `</div>` +
    `</div>`;
  wrap.appendChild(hero);
  hero.querySelector('#oicToIssuesBtn')?.addEventListener('click', () => {
    sfx.uiTick();
    ui.openIssuesBoard?.({ source: 'discuss-flip' });
  });

  // D4Vinci/Scrapling 实时讨论同步状态栏
  const liveBar = document.createElement('div');
  liveBar.className = 'oic-live-bar';
  wrap.appendChild(liveBar);

  function renderLiveBar() {
    const m = _liveSnapshot.meta;
    const cntText = m.total > 0
      ? `主站 ${m.mainCount} 帖 · MTOJ ${m.mtCount} 帖 · ${fmtSyncAgo(m.lastSyncAt)}`
      : (syncing ? '正在通过 Scrapling 拉取双域最新讨论…' : '正在连接实时讨论流…');
    liveBar.innerHTML =
      `<div class="oic-live-left">` +
        `<span class="oic-live-dot${syncing ? ' syncing' : ''}"></span>` +
        `<a class="oic-live-engine" href="${SCRAPLING_REPO}" target="_blank" rel="noopener" title="查看 D4Vinci/Scrapling 引擎仓库">🕷️ ${escHtml(m.engine || 'D4Vinci/Scrapling')}</a>` +
        `<span class="oic-live-meta">${escHtml(cntText)}</span>` +
      `</div>` +
      `<button type="button" class="oic-live-refresh" id="oicRefreshBtn" ${syncing ? 'disabled' : ''}>` +
        `${syncing ? '⏳ 同步中…' : '🔄 立即同步最新讨论'}` +
      `</button>`;
    liveBar.querySelector('#oicRefreshBtn')?.addEventListener('click', async () => {
      if (syncing) return;
      sfx.uiTick();
      syncing = true;
      renderLiveBar();
      const res = await auth.fetchLiveDiscuss({ refresh: true });
      syncing = false;
      if (res?.list?.length) {
        setLiveDiscussSnapshot(res);
        if (activeCat !== 'live') activeCat = 'live';
        if (!openId || !String(openId).startsWith('live:')) openId = `live:${res.list[0].docId}`;
        ui.toast(`🕷️ Scrapling 已实时同步 ${res.list.length} 条双域最新讨论！`);
      } else {
        ui.toast('已请求实时同步（当前显示缓存最新帖）');
      }
      renderLiveBar();
      renderList();
    });
  }

  // MTOJ 域公告彩蛋横幅（还原《MTOI 的又一个寒冬……》与《在相思树下》）
  const mtBanner = document.createElement('div');
  mtBanner.className = 'oic-mt-banner';
  mtBanner.innerHTML =
    `<div><strong>❄️ MTOJ 域置顶公告 ·《MTOI 的又一个寒冬……》</strong>（站长：UID 266 ttttttt · 必读：OJ介绍「你不看我不白写了吗」 · 别读：UID264 食用指南 · 已弃用：题库抽签指南）</div>` +
    `<div class="oic-mt-poem">🌸「年年桃树下，常看一个变成俩；小小心愿常比划，快快实现吧……转角总会遇上他，缘分缘分啊」—— <b>P0001 / P1728《在相思树下》</b>（Acacia = 相思树 · Miss Tree = 树小姐）</div>`;
  wrap.appendChild(mtBanner);

  // 分类筛选栏
  const tabsEl = document.createElement('div');
  tabsEl.className = 'oic-tabs';
  wrap.appendChild(tabsEl);

  // 帖子列表容器（纯块级流式展开，杜绝嵌套滚动裁切）
  const listEl = document.createElement('div');
  listEl.className = 'oic-list';
  wrap.appendChild(listEl);

  // 底部一键现场水帖彩蛋栏
  const postBar = document.createElement('div');
  postBar.className = 'oic-post-bar';
  postBar.innerHTML =
    `<div class="oic-post-head">` +
      `<strong>💬 现场水一贴（同步头顶 3D 气泡 & 触发 MOD / MTOJ 巡查彩蛋）</strong>` +
      `<small>${systems.flags.oicPosted ? '已领首次灌水彩蛋 ✓' : '🎁 首次水帖奖励 +3 RP · +10 犇气'}</small>` +
    `</div>` +
    `<div class="oic-meme-btns"></div>`;
  const btnWrap = postBar.querySelector('.oic-meme-btns');
  const rewardHint = postBar.querySelector('small');
  for (const m of QUICK_MEMES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'oic-meme-btn';
    b.textContent = m.label;
    b.addEventListener('click', () => {
      sfx.uiTick();
      ui.onDiscussArchive?.('oic_sashimi_wa');
      if (m.text.includes('偷坤')) ui.onDiscussArchive?.('mtoi_steal_chicken');
      ui.onDiscussPost?.(m.text);
      if (!systems.flags.oicPosted) {
        systems.flags.oicPosted = true;
        if (!systems.isInfinite) systems.rp += 3;
        systems.addBenqi(10);
        systems.save();
        ui.syncStats();
        ui.onDiscussReward?.('+3 RP · 灌水首帖', '#38bdf8');
        if (rewardHint) rewardHint.textContent = '已领首次灌水彩蛋 ✓';
        ui.toast(`${m.reply}（首次灌水 +3 RP · +10 犇气）`);
      } else {
        ui.toast(m.reply);
      }
    });
    btnWrap.appendChild(b);
  }
  wrap.appendChild(postBar);

  function triggerThreadEasterEgg(th) {
    if (th.isMt) ui.onDiscussArchive?.('mtoi_misstree');
    if (th.easterEgg === '114515' && !systems.flags.oic114515) {
      systems.flags.oic114515 = true;
      if (!systems.isInfinite) systems.rp += 11;
      systems.addBenqi(14);
      systems.save();
      ui.syncStats();
      ui.onDiscussArchive?.('oic_114515');
      ui.onDiscussReward?.('+11 RP · 114515 围观达成', '#fde047');
      ui.toast('👁️ 达成第 114,516 次神帖围观！彩蛋奖励 +11 RP · +14 犇气');
    } else if (th.easterEgg === 'mtoi_creed' && !systems.flags.mtoiCreed) {
      systems.flags.mtoiCreed = true;
      if (!systems.isInfinite) systems.rp += 5;
      systems.addBenqi(10);
      systems.save();
      ui.syncStats();
      ui.onDiscussArchive?.('mtoi_misstree');
      ui.onDiscussReward?.('+5 RP · 神经精神传承', '#f472b6');
      ui.toast('🌸 领悟 MTOI 核心理念「用人类阴人类」！彩蛋奖励 +5 RP · +10 犇气');
    } else if (th.easterEgg === 'ai_skin') {
      const curSkin = ui.getEquippedName?.() || '默认火柴人';
      ui.toast(`🎨 扫描到你正穿着「${curSkin}」看帖——AI 做出这些皮肤的风险已 100% 成真！`);
    }
  }

  function renderLiveList(scrollTargetId = null) {
    listEl.innerHTML = '';
    const liveRows = _liveSnapshot.list || [];
    if (!liveRows.length) {
      const empty = document.createElement('div');
      empty.className = 'oic-live-empty';
      empty.textContent = syncing
        ? '🕷️ 正在通过 D4Vinci/Scrapling 实时同步 oi-coding.cn 双域最新讨论，请稍候…'
        : '暂未获取到实时讨论流，可点击上方「🔄 立即同步最新讨论」或切换右侧镇站神帖彩蛋分栏。';
      listEl.appendChild(empty);
      return;
    }

    let targetCard = null;
    for (const item of liveRows) {
      const rowId = `live:${item.docId}`;
      const expanded = openId === rowId;
      const isMt = Boolean(item.isMt || item.domain === 'system_MT_');
      const views = Number(item.views) || 0;
      const replies = Number(item.replies) || 0;
      const card = document.createElement('div');
      card.className =
        `oic-thread live-item${expanded ? ' open' : ''}${item.pin ? ' pinned' : ''}${isMt ? ' mt-item' : ''}${views >= 100000 ? ' miracle' : ''}`;
      if (scrollTargetId === rowId) targetCard = card;

      const head = document.createElement('button');
      head.type = 'button';
      head.className = 'oic-thread-head';
      const viewStr = views >= 10000 ? `👁️ ${views.toLocaleString()}` : `${views} 浏览`;
      const timeStr = fmtPostTime(item.updatedAt);
      const tagCls = views >= 100000 ? 'tag-miracle' : isMt ? 'tag-mt' : item.pin ? 'tag-pin' : 'tag-live';
      const tagLabel = item.pin ? (isMt ? 'MTOJ 置顶' : '全站置顶') : isMt ? '🌸 MTOJ实时' : '📡 主站实时';
      head.innerHTML =
        `<div class="oic-thread-main">` +
          `<span class="oic-tag ${tagCls}">${escHtml(tagLabel)}</span>` +
          `<strong class="oic-title">${escHtml(item.title)}</strong>` +
        `</div>` +
        `<div class="oic-thread-meta">` +
          `<span class="oic-author">${escHtml(item.author)} <em>(UID ${Number(item.uid) || '?'}${timeStr ? ` · ${escHtml(timeStr)}` : ''})</em></span>` +
          `<span class="oic-stats">${escHtml(viewStr)} · ${replies} 回复 ${expanded ? '▾' : '▸'}</span>` +
        `</div>`;

      head.addEventListener('click', () => {
        sfx.uiTick();
        openId = expanded ? null : rowId;
        if (!expanded && views >= 100000) {
          triggerThreadEasterEgg({ easterEgg: '114515', isMt });
        } else if (!expanded && isMt) {
          ui.onDiscussArchive?.('mtoi_misstree');
        }
        renderList(!expanded ? rowId : null);
      });
      card.appendChild(head);

      if (expanded) {
        const detail = document.createElement('div');
        detail.className = 'oic-thread-body';
        const bodyTxt = item.excerpt
          ? escHtml(item.excerpt)
          : `（Scrapling 实时索引：该帖发布于 ${isMt ? 'MTOJ · system_MT_ 赛域' : 'oi-coding 主站讨论区'}，当前 ${views} 浏览 · ${replies} 条回复，点击下方链接可直达原帖全文）`;
        const floorsHtml = Array.isArray(item.floors) && item.floors.length
          ? item.floors
              .map((f, idx) => `<div class="oic-floor"><b>#${idx + 1} ${escHtml(f.who)}：</b><span>${escHtml(f.text)}</span></div>`)
              .join('')
          : '';
        const targetUrl = `${OIC_BASE}${item.urlPath || `/discuss/${item.docId}`}`;
        detail.innerHTML =
          `<p class="oic-content">${bodyTxt}</p>` +
          (floorsHtml ? `<div class="oic-floors">${floorsHtml}</div>` : '') +
          `<div class="oic-thread-foot">` +
            `<span>🕷️ Scrapling 实时抓取 · ${isMt ? 'MTOJ (system_MT_)' : '主站 (system)'} · 分类：${escHtml(item.cat || '讨论')}</span>` +
            `<div class="oic-foot-links">` +
              `<button type="button" class="oic-quote-btn">💬 引用到世界聊天</button>` +
              `<a href="${escHtml(targetUrl)}" target="_blank" rel="noopener">在 oi-coding.cn 查看实时原帖 ↗</a>` +
            `</div>` +
          `</div>`;
        detail.querySelector('.oic-quote-btn')?.addEventListener('click', () => {
          sfx.uiTick();
          const msg = `【实时讨论】${item.author}：《${item.title}》`;
          ui.onDiscussPost?.(msg.slice(0, 76));
          ui.toast('已将该实时帖分享到世界聊天与头顶 3D 气泡！');
        });
        card.appendChild(detail);
      }
      listEl.appendChild(card);
    }

    if (targetCard && typeof targetCard.scrollIntoView === 'function') {
      requestAnimationFrame(() => targetCard.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    }
  }

  function renderList(scrollTargetId = null) {
    mtBanner.style.display = (activeCat === 'hot' || activeCat === 'pin' || activeCat === 'live') ? 'none' : 'block';
    const liveCnt = _liveSnapshot.list.length;
    const CATS = [
      ['live', `📡 实时最新 (${liveCnt || '同步中'})`],
      ['all', `🏛️ 镇站彩蛋 (${DISCUSS_THREADS.length})`],
      ['mt', '🌸 MT赛域·水箱'],
      ['contest', '🏆 MTOI R0~R10'],
      ['hot', '🔥 主站神帖'],
      ['pin', '📌 站务置顶'],
    ];
    tabsEl.innerHTML = '';
    for (const [cid, label] of CATS) {
      const tb = document.createElement('button');
      tb.type = 'button';
      tb.className = `oic-tab${cid === 'live' ? ' tab-live' : ''}${activeCat === cid ? ' on' : ''}`;
      tb.textContent = label;
      tb.addEventListener('click', () => {
        sfx.uiTick();
        activeCat = cid;
        if (cid === 'live' && _liveSnapshot.list[0] && (!openId || !String(openId).startsWith('live:'))) {
          openId = `live:${_liveSnapshot.list[0].docId}`;
        } else if (cid !== 'live' && String(openId || '').startsWith('live:')) {
          const firstCurated = cid === 'all' ? DISCUSS_THREADS[0] : DISCUSS_THREADS.find((t) => t.cat === cid);
          if (firstCurated) openId = firstCurated.id;
        }
        renderList();
      });
      tabsEl.appendChild(tb);
    }

    if (activeCat === 'live') {
      renderLiveList(scrollTargetId);
      return;
    }

    listEl.innerHTML = '';
    const rows = activeCat === 'all' ? DISCUSS_THREADS : DISCUSS_THREADS.filter((t) => t.cat === activeCat);
    let targetCard = null;
    for (const th of rows) {
      const expanded = openId === th.id;
      const card = document.createElement('div');
      card.className =
        `oic-thread${expanded ? ' open' : ''}${th.pin ? ' pinned' : ''}${th.isMt ? ' mt-item' : ''}${th.views >= 100000 ? ' miracle' : ''}`;
      if (scrollTargetId === th.id) targetCard = card;

      const head = document.createElement('button');
      head.type = 'button';
      head.className = 'oic-thread-head';
      const viewStr = th.views >= 10000 ? `👁️ ${th.views.toLocaleString()}` : `${th.views} 浏览`;
      const tagCls = th.views >= 100000 ? 'tag-miracle' : th.isMt ? 'tag-mt' : th.pin ? 'tag-pin' : 'tag-hot';
      head.innerHTML =
        `<div class="oic-thread-main">` +
          `<span class="oic-tag ${tagCls}">${th.tag}</span>` +
          `<strong class="oic-title">${th.title}</strong>` +
        `</div>` +
        `<div class="oic-thread-meta">` +
          `<span class="oic-author">${th.author} <em>(${th.rank})</em></span>` +
          `<span class="oic-stats">${viewStr} · ${th.replies} 回复 ${expanded ? '▾' : '▸'}</span>` +
        `</div>`;

      head.addEventListener('click', () => {
        sfx.uiTick();
        openId = expanded ? null : th.id;
        if (!expanded) triggerThreadEasterEgg(th);
        renderList(!expanded ? th.id : null);
      });
      card.appendChild(head);

      if (expanded) {
        const detail = document.createElement('div');
        detail.className = 'oic-thread-body';
        let extraLine = '';
        if (th.easterEgg === 'ai_skin') {
          const curSkin = ui.getEquippedName?.() || '默认皮肤';
          extraLine = `<div class="oic-live-detect">⚡ 实时扫描：你当前正穿戴 <b>「${curSkin}」</b> —— 楼主担心的风险已经彻底成真。</div>`;
        }
        const floorsHtml = (th.floors || [])
          .map((f, idx) => `<div class="oic-floor"><b>#${idx + 1} ${f.who}：</b><span>${f.text}</span></div>`)
          .join('');
        const targetUrl = `${OIC_BASE}${th.urlPath || `/discuss/${th.id}`}`;
        detail.innerHTML =
          `<p class="oic-content">${th.body}</p>` +
          extraLine +
          `<div class="oic-floors">${floorsHtml}</div>` +
          `<div class="oic-thread-foot">` +
            `<span>${th.isMt ? 'MTOJ · system_MT_' : '主站 · system'} · UID ${th.uid}</span>` +
            `<a href="${targetUrl}" target="_blank" rel="noopener">在 oi-coding.cn 查看原帖 ↗</a>` +
          `</div>`;
        card.appendChild(detail);
      }

      listEl.appendChild(card);
    }

    if (targetCard && typeof targetCard.scrollIntoView === 'function') {
      requestAnimationFrame(() => targetCard.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    }
  }

  hero.querySelector('#oicRandBtn').addEventListener('click', () => {
    activeCat = 'all';
    const pick = DISCUSS_THREADS[Math.floor(Math.random() * DISCUSS_THREADS.length)];
    openId = pick.id;
    sfx.uiTick();
    triggerThreadEasterEgg(pick);
    renderList(pick.id);
  });

  // 订阅 WebSocket / 后台轮询推送：弹窗打开期间自动无感热更新
  const onPush = (snap) => {
    if (!wrap.isConnected) {
      _liveSubs.delete(onPush);
      return;
    }
    if (!openId && snap.list[0]) openId = `live:${snap.list[0].docId}`;
    renderLiveBar();
    if (activeCat === 'live') renderList();
  };
  _liveSubs.add(onPush);

  const pollTimer = setInterval(() => {
    if (!wrap.isConnected) {
      clearInterval(pollTimer);
      _liveSubs.delete(onPush);
      return;
    }
    renderLiveBar();
    auth.fetchLiveDiscuss({ refresh: false });
  }, 30000);

  renderLiveBar();
  renderList();
  body.appendChild(wrap);

  // 打开终端时若缓存为空或超过 25 秒未刷新，立即拉取一次最新讨论
  if (!_liveSnapshot.list.length || Date.now() - (_liveSnapshot.meta.lastSyncAt || 0) > 25000) {
    syncing = !_liveSnapshot.list.length;
    renderLiveBar();
    auth.fetchLiveDiscuss({ refresh: false }).then((res) => {
      syncing = false;
      if (!wrap.isConnected) return;
      if (res?.list?.length) {
        setLiveDiscussSnapshot(res);
        if (activeCat === 'live' && (!openId || !String(openId).startsWith('live:'))) {
          openId = `live:${res.list[0].docId}`;
        }
      }
      renderLiveBar();
      if (activeCat === 'live') renderList();
    });
  }
}
