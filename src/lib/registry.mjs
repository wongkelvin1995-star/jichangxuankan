// 全站页面登记表：每个 URL 的标题、描述、主关键词和搜索意图只在这里定义一次。
// 页面模板、站点地图、RSS、关键词对照表、SEO 检查脚本都读它。
import { brands, stats } from './data.mjs';
// 选购札记 18 篇文章标题、teaser 里的数字取自 articleview.mjs 的 meta，和正文用同一份计算
import { meta as A } from './articleview.mjs';

const N = stats.brandCount;
const PUB = '2026-12-22';
// 最近一次全站改稿的日期。2026-12-23 这一次，56 个登记页面的标题、描述或正文相对 12-22 的版本都有实际变化
// （逐页比对过两次构建的成品文字），所以默认的 updated 取这一天。以后只改个别页面时，在那一页单独写 updated，不要动这个常量。
const REV = '2026-12-23';
// 2026-12-30：灵动云资料导语里关于测速的说法按站长的答复（「先删掉导语说法」）删去，页面上转述那句话的地方跟着改了。
// 核实方法页原来写「每份资料包含…测速记录」，与「灵动云的资料里没有测速一节」对不上，同一天改成按份数写。
// 成品文字确实变了的只有下面几页（逐页比对过改动前后的构建），只有它们的 updated 写这一天。
const REV_1230 = '2026-12-30';
const TOUCHED_1230 = ['/', '/samples/', '/method/', '/reading/plan-change-recheck/', '/plans/lingdongyun/'];
const revOf = (path) => (TOUCHED_1230.includes(path) ? REV_1230 : REV);

/** kind：home 首页｜tool 功能与目录｜topic 专题｜article 文章｜brand 品牌｜util 辅助页 */
const staticPages = [
  {
    path: '/', kind: 'home', nav: '机场推荐',
    title: `机场推荐 2026–2027｜${N}家机场套餐、价格与选购指南`,
    h1: '2026–2027 年度机场推荐',
    description: `2026-2027 机场推荐：${N}家机场按编辑部推荐顺序排列，前 ${brands.filter((b) => b.rankInfo).length} 家各写一条理由和一条短处，另列每家资料七项里能核对几项、首单用码价和测速记录覆盖情况。`,
    primary: '机场推荐', keywords: ['机场推荐', '2026-2027机场推荐', '机场排行榜', '机场排名', '好用机场推荐', '机场推荐排行'],
    intent: '想找一家机场，先看推荐顺序和理由，再按预算挑',
  },
  {
    path: '/2027/', kind: 'topic', parent: '/', nav: '2027',
    title: `2027机场推荐：${N}家首年用码价、次年原价与预付周期`,
    h1: '机场推荐 2027：首年、次年各付多少',
    description: `机场推荐 2027 年版：${N}家机场入门档首年用码实付、次年原价和两年合计逐家对照，另列成立时间与最长可预付周期。这份 2027 机场推荐沿用本站推荐顺序，不重排名次。`,
    primary: '2027机场推荐', keywords: ['2027机场推荐', '机场推荐2027', '2027年机场推荐'],
    intent: '为 2027 年挑机场，想知道首年和次年各付多少、最长能预付多久',
    teaser: `${brands.filter((b) => /2026/.test(b.founded || '')).length} 家成立于 2026 年，先短付`,
  },
  {
    path: '/2026/', kind: 'topic', parent: '/', nav: '2026',
    title: `2026机场推荐回顾：${N}家机场这一年的套餐与测速记录`,
    h1: '2026 机场推荐回顾',
    description: `2026 机场推荐回顾：回看 2026 年资料库里${N}家机场的成立时间、套餐形态和全年测速记录的时间线，说明哪些结论到年底仍然成立，哪些需要重新核对。`,
    primary: '2026机场推荐', keywords: ['2026机场推荐', '2026年机场推荐', '机场推荐2026'],
    intent: '想了解 2026 年这些机场的情况和可查的历史记录',
    teaser: `全年 ${brands.flatMap((b) => b.speed).filter((s) => /^2026/.test(s.time)).length} 条测速记录排成时间线`,
  },
  {
    path: '/vpn/', kind: 'topic', parent: '/', nav: 'VPN',
    title: `VPN推荐：先分清 VPN 和机场，再看${N}家每月给多少流量`,
    h1: 'VPN 推荐与选购指南',
    description: `VPN 推荐先分清一件事：中文里说的 VPN 常常指机场。本页按用途说明 VPN 和机场各适合谁，并列出${N}家机场入门档每月流量、折合每天多少和最大一档。`,
    primary: 'VPN推荐', keywords: ['VPN', 'VPN推荐', 'VPN机场', '科学上网工具', '梯子推荐', '稳定梯子推荐'],
    intent: '搜 VPN 或 VPN 推荐的人，想先知道 VPN 和机场是不是一回事、各适合谁',
    teaser: `入门档每天 ${(Math.min(...brands.map((b) => b.minMonth.gb)) / 30).toFixed(1)} 到 ${(Math.max(...brands.map((b) => b.minMonth.gb)) / 30).toFixed(1)} GB`,
  },
  {
    path: '/vpn/compare/', kind: 'topic', parent: '/vpn/',
    title: 'VPN 和机场的区别：协议、计费与使用方式对照',
    h1: 'VPN 与机场有什么区别',
    description: `VPN 和机场的区别分八项对照：工作方式、协议、计费、设备数、节点选择、客户端、分流和购买渠道。机场一栏用${N}家资料里写明的内容，并举例说明按流量计费意味着什么。`,
    primary: 'VPN和机场的区别', keywords: ['VPN和机场的区别', '机场是什么意思', '机场和VPN哪个好'],
    intent: '已经知道 VPN 和机场是两种东西，想逐项看差在哪里',
    teaser: `${brands.filter((b) => /不限/.test(b.client.devices)).length} 家的资料写了不限设备`,
  },
  {
    path: '/vpn/devices/', kind: 'topic', parent: '/vpn/',
    title: 'VPN 多设备怎么选：手机、电脑、路由器同时用的套餐条件',
    h1: '多设备同时使用怎么选套餐',
    description: `多设备机场推荐先算总流量：按人数和用途估算每月需要多少 GB，逐家对照${N}家机场的设备数限制原文和够两个人用的最低档，并说明各家“不限设备”写的范围有什么不同。`,
    primary: 'VPN多设备', keywords: ['VPN多设备', '机场设备数限制', '机场不限设备', '多设备机场推荐'],
    intent: '家里或团队多台设备一起用，想知道限制和该买多大流量',
    teaser: '两人每天各看 1 小时视频约 180 GB',
  },
  {
    path: '/clash/', kind: 'topic', parent: '/', nav: 'Clash',
    title: 'Clash 是什么、Clash 怎么用：订阅导入、配置文件与规则',
    h1: 'Clash 是什么，怎么用',
    description: 'Clash 是客户端，本身不带节点。本页讲清 Clash 订阅链接、配置文件、代理组和规则的关系，机场资料里和 Clash 有关的写法，以及拿到订阅后导入的七个步骤。',
    primary: 'Clash', keywords: ['Clash', 'Clash订阅', 'Clash怎么用', 'Clash配置', 'Clash Verge', 'Mihomo'],
    intent: '想弄明白 Clash 是什么、订阅怎么导入',
    teaser: `${brands.filter((b) => /VLESS|Hysteria2/.test(b.network.protocol || b.network.lineFeature || '')).length} 家的协议要 mihomo 内核`,
  },
  {
    path: '/clash/airports/', kind: 'topic', parent: '/clash/',
    title: `Clash机场推荐：${N}家机场的协议、内核要求与订阅拿法`,
    h1: 'Clash 机场推荐',
    description: `Clash 机场推荐按资料对照${N}家：标的是 Shadowsocks 还是 VLESS、要不要 mihomo 内核、Clash 订阅怎么拿、各地区有几个节点，并列出倍率说法带附加条件的品牌。`,
    primary: 'Clash机场推荐', keywords: ['Clash机场', 'Clash机场推荐', '支持Clash的机场'],
    intent: '已决定用 Clash，想找支持 Clash 订阅的机场',
    teaser: `${brands.filter((b) => /^Shadowsocks$/.test(b.network.protocol || '')).length} 家只标 Shadowsocks 协议`,
  },
  {
    path: '/shadowrocket/', kind: 'topic', parent: '/', nav: '小火箭',
    title: 'Shadowrocket 怎么用：小火箭订阅导入与常用设置',
    h1: 'Shadowrocket 小火箭怎么用',
    description: 'Shadowrocket 是 iPhone 和 iPad 上的代理客户端，中文用户叫它小火箭。本页说明它和机场的关系、添加订阅的步骤、全局路由四种模式的区别和连不上时的排查顺序。',
    primary: 'Shadowrocket', keywords: ['Shadowrocket', '小火箭', 'Shadowrocket怎么用', '小火箭订阅', 'Shadowrocket订阅'],
    intent: 'iPhone 用户想知道小火箭怎么添加订阅和设置',
    teaser: `${brands.filter((b) => /联系客服/.test(b.client.subscription)).length} 家的订阅要先找客服`,
  },
  {
    path: '/shadowrocket/airports/', kind: 'topic', parent: '/shadowrocket/',
    title: `Shadowrocket机场推荐：${N}家小火箭机场的 iOS 接入方式`,
    h1: 'Shadowrocket 机场推荐',
    description: `Shadowrocket 机场推荐按 iPhone 的情况对照${N}家小火箭机场：官方 iOS 接入是直接列 iOS、Nextin 登录还是自研客户端，资料写的 iOS 最低版本，以及订阅怎么向客服开口。`,
    primary: 'Shadowrocket机场推荐', keywords: ['Shadowrocket机场', 'Shadowrocket机场推荐', '小火箭机场推荐', '小火箭机场', 'iPhone机场推荐'],
    intent: '用 iPhone 和小火箭，想找合适的机场',
    teaser: `${brands.filter((b) => /Nextin/.test(b.client.systems)).length} 家的 iOS 接入写的是 Nextin`,
  },
  {
    path: '/clients/', kind: 'topic', parent: '/', nav: '客户端',
    title: '机场客户端知识：官方客户端、Clash、小火箭各自怎么接入',
    h1: '客户端知识中心',
    description: `机场怎么用：官方客户端账号登录、机场订阅导入第三方客户端、路由器三种接入方式。对照${N}家机场客户端支持的系统，说明订阅链接怎么向客服拿。`,
    primary: '机场客户端', keywords: ['机场客户端', '机场订阅', '机场怎么用', '订阅链接', 'Nextin'],
    intent: '买了或准备买机场，想知道用什么客户端接入',
    teaser: `${brands.filter((b) => /Linux/.test(b.client.systems)).length} 家写明支持 Linux`,
  },
  {
    path: '/plans/', kind: 'tool', parent: '/', nav: '品牌目录',
    title: `机场品牌与套餐目录：${N}家机场价格、流量一览`,
    h1: '机场品牌与套餐目录',
    description: `${N}家机场套餐的目录：每家的月付起价、档位数、付款周期种数、优惠码管几档、资料能核对几项和最近测速日期，可以按名称检索，点进去看完整价格表。`,
    primary: '机场套餐', keywords: ['机场套餐', '机场价格', '机场品牌', '机场列表'],
    intent: '想按品牌名查某家机场的套餐和价格',
  },
  {
    path: '/compare/', kind: 'tool', parent: '/', nav: '对比',
    title: '机场对比：任选两家并排比较套餐、价格与限制',
    h1: '机场套餐对比',
    description: `从${N}家机场里任选两家并排比较：各档价格、流量、每 GB 单价、线路、设备、优惠码范围、退款和测速资料，另附${N}家付款周期、退款、试用和付款方式的条款对照表。`,
    primary: '机场对比', keywords: ['机场对比', '机场套餐对比', '机场价格对比', '机场比较'],
    intent: '在两家之间犹豫，想并排看差异',
    teaser: '任选两家，22 项并排比较',
  },
  {
    path: '/calculator/', kind: 'tool', parent: '/', nav: '计算器',
    title: '机场费用计算器：月付、年付和提前停用的实际成本',
    h1: '月付年付费用计算器',
    description: '机场月付年付哪种更省：选一档套餐，填打算用几个月，算出月付、季付、年付各自的总支出和实际月均，看清提前停用时年付还省不省钱。',
    primary: '机场费用计算', keywords: ['机场费用计算', '机场月付年付', '机场费用计算器'],
    intent: '想算清月付和年付哪个实际更省',
  },
  {
    path: '/samples/', kind: 'tool', parent: '/', nav: '测速记录',
    title: `机场测速记录：${brands.filter((b) => b.speed.some((s) => s.type === 'brand-miaoko')).length} 家品牌方提供、${brands.filter((b) => b.speed.some((s) => s.type !== 'brand-miaoko')).length} 家站长提供，按口径分列`,
    h1: '机场测速记录：品牌方与站长提供，按口径分开看',
    description: `看机场测评先分清测速是谁做的：${N}家里 ${stats.withSpeed} 家已有的测速记录按品牌方批量测速、客户端延迟截图、站长单节点测速三种口径分列，品牌方提供的图本站没有复测。`,
    primary: '机场测速', keywords: ['机场测速', '机场节点测速', '机场测评', '机场速度'],
    intent: '想看某家机场已有的测速记录，以及这些记录是谁测的',
    teaser: `${stats.withSpeed} 家有记录，${N - stats.withSpeed} 家暂无`,
  },
  {
    path: '/method/', kind: 'tool', parent: '/', nav: '核实方法',
    title: '核实方法与七个可核对项：本站怎么核对机场价格、测速与推广关系',
    h1: '核实方法与七个可核对项',
    description: '本站不做机场评分，原因写在这一页。另说明价格和套餐从哪里来、怎么核对、七个可核对项各怎么判定、测速证据分哪三种口径，以及推荐顺序和推广关系。',
    primary: '机场评分', keywords: ['机场评分'],
    intent: '想知道本站的推荐和数据靠不靠得住',
    teaser: '七项逐条写了判定标准',
  },
  {
    path: '/reading/', kind: 'tool', parent: '/', nav: '选购札记',
    title: '机场选购指南：选购札记 18 篇，每篇一张独有的表',
    h1: '选购札记：机场选购指南',
    description: '机场选购指南索引：按预算、付款周期、流量用量和测速读图四个方向整理的原创文章，另有便宜机场、性价比机场两篇入口。每篇都有可以自己复算的例子或对照表。',
    primary: '机场选购指南', keywords: ['机场选购指南', '机场怎么选'],
    intent: '想系统看选机场的方法',
    teaser: '18 篇文章，分预算、周期、流量、测速四类',
  },
  {
    path: '/about/', kind: 'util', parent: '/',
    title: '关于本站：编辑说明、数据来源与利益披露',
    h1: '关于本站',
    description: '关于本站的四件事：页面由谁编辑、套餐与测速数据从哪里来、本站和所列机场有什么商业关系与佣金安排，以及发现价格或条款错误时怎么反馈。',
    primary: '', keywords: [], intent: '想了解站点背景与利益关系',
  },

  // —— 原创文章 ——
  {
    path: '/reading/one-more-gb/', kind: 'article', parent: '/reading/', group: '流量用量',
    title: `机场套餐升级值不值：升一档每多 1 GB 要 ${A.stepPerGb.min}–${A.stepPerGb.max} 元`,
    h1: '机场套餐升级：每月多用 1 GB，要不要升一档',
    description: `机场套餐升级前先算差价：用量卡在套餐边上时，升一档要多花多少钱、多得多少流量。按${N}家机场相邻两档逐组算出每多 1 GB 的成本，以及多用多少才抵得上低档位的价格。`,
    primary: '机场套餐升级', keywords: ['机场套餐升级', '机场流量不够用', '机场升档', '机场流量超了怎么办'],
    intent: '流量经常差一点不够，纠结要不要升档',
    teaser: `${A.stepCount} 组相邻档位逐组算差价`,
  },
  {
    path: '/reading/annual-stop-early/', kind: 'article', parent: '/reading/', group: '付款周期',
    title: `机场年付划算吗：${A.stopRows} 档逐档算，第 6 个月停用多花多少`,
    h1: '机场年付划算吗：提前停用要多花多少',
    description: `机场年付划算吗，要看用不用得满。本文逐档算出年付相当于几个月的月付、用到第几个月才比逐月付省，以及用到第 6 个月停用时年付多花的钱，共 ${A.stopRows} 档。`,
    primary: '机场年付划算吗', keywords: ['机场年付划算吗', '机场年付风险', '机场年付还是月付'],
    intent: '担心年付后中途不用或服务变化，想知道风险多大',
    teaser: `年付相当于 ${A.stopRatio.min} 到 ${A.stopRatio.max} 个月月付`,
  },
  {
    path: '/reading/same-price-traffic/', kind: 'article', parent: '/reading/', group: '预算',
    title: `性价比机场推荐：¥25 预算给 ${A.budgetGb.min}–${A.budgetGb.max} GB，每 GB 逐档算`,
    h1: '性价比机场推荐：性价比怎么算，同样的钱给多少流量',
    description: `性价比机场怎么比：本站把性价比定义为每 GB 多少钱，再看同样的钱给多少流量、首年用码价和可核对项。${N}家 ${A.offerCount} 档常规月付套餐逐档算，25、50、100 元三档预算分别对照。`,
    primary: '性价比机场推荐', keywords: ['性价比机场推荐', '性价比机场', '高性价比机场', '机场每GB价格', '大流量机场推荐'],
    intent: '预算固定，想买到尽量多的流量',
    teaser: `${A.offerCount} 档里 ${A.perGbRestCount} 档每 GB 不超过 ${A.perGbRestMax} 元`,
  },
  {
    path: '/reading/first-order-vs-yearly/', kind: 'article', parent: '/reading/', group: '预算',
    title: `机场首月优惠能省多少：8 折摊到全年只有 ${A.pct8}%`,
    h1: '机场首月优惠与全年实际支出',
    description: `机场首月优惠只管第一笔付款。本文算出首月用码摊到全年省几个百分点，以及先月付试一个月再转年付，比直接首单年付多付多少，${N}家入门档逐家列出。`,
    primary: '机场首月优惠', keywords: ['机场首月优惠', '机场优惠码能省多少', '机场新用户优惠'],
    intent: '看到 8 折优惠码，想知道全年到底省多少',
    teaser: `先试一个月多付 ¥${A.tryCost.min} 到 ¥${A.tryCost.max}`,
  },
  {
    path: '/reading/plan-forms-differences/', kind: 'article', parent: '/reading/', group: '付款周期',
    title: `机场套餐区别：四种形态逐项对照，${A.packLine} 档年付小包线路另标`,
    h1: '机场套餐区别：同一品牌四种形态的条件差异',
    description: '机场套餐区别不只在价格：同一个品牌下，年付小包的线路、设备数、刷新方式和能否用优惠码，可以和周期套餐不一样。资料写明有差别的逐条列出，附小包线路标注对照表。',
    primary: '机场套餐区别', keywords: ['机场套餐区别', '机场套餐形态'],
    intent: '想买便宜的年付小包或流量包，担心和正价套餐不一样',
    teaser: `${A.formsAll4} 家四种套餐形态都有`,
  },
  {
    path: '/reading/evening-peak-evidence/', kind: 'article', parent: '/reading/', group: '测速读图',
    title: `稳定机场推荐靠什么判断：${A.peakAll} 份测速仅 ${A.peakIn} 份在晚高峰`,
    h1: '稳定机场推荐靠什么判断：晚高峰测速能证明什么',
    description: `稳定机场推荐不能只凭一张测速图，本页不列稳定名单。晚上九点的图只说明当时那条线路，说明不了全年。用${N}家资料的测速时间，分清一次晚高峰测速能下、不能下的结论。`,
    primary: '稳定机场推荐', keywords: ['稳定机场推荐', '机场晚高峰测速', '晚高峰稳定机场', '机场晚上卡'],
    intent: '想靠测速图判断一家机场晚上稳不稳',
    teaser: `${A.peakAll} 份批量测速，${A.peakIn} 份测在晚高峰`,
  },
  {
    path: '/reading/overage-vs-upgrade/', kind: 'article', parent: '/reading/', group: '流量用量',
    title: `机场流量用完怎么办：${A.resetBrands} 家有重置包价格，超几次才升档`,
    h1: '机场流量用完怎么办：临时超额与全年升档的花费',
    description: '机场流量用完怎么办：偶尔超额和每月都超额是两回事。本文用资料里写明的重置包与不限时流量包价格，逐档算出一年超额几次以内不必升档，两种做法花费持平的情况单独标出。',
    primary: '机场流量用完怎么办', keywords: ['机场流量用完怎么办', '机场流量重置包', '机场加油包'],
    intent: '当月流量提前用完，想知道怎么补最省',
    teaser: `${A.resetSteps} 组档位逐组算分界次数`,
  },
  {
    path: '/reading/renewal-vs-first-order/', kind: 'article', parent: '/reading/', group: '付款周期',
    title: `机场续费比首购贵多少：${A.newOnly} 家优惠码只限新用户`,
    h1: '机场续费与首购的价格差',
    description: `机场续费为什么比第一年贵：${N}家机场里有多少家的优惠码写明只限新用户或首单，入门档年付第二年按原价要多付多少、相当于几个月的月付，按多付金额从多到少逐家列出。`,
    primary: '机场续费', keywords: ['机场续费', '机场续费优惠', '机场老用户', '机场续费价格'],
    intent: '用了一段时间准备续费，发现没有优惠了',
    teaser: `第二年最多多付 ¥${A.maxGap}`,
  },
  {
    path: '/reading/plan-change-recheck/', kind: 'article', parent: '/reading/', group: '付款周期',
    title: `机场套餐变化后推荐还算数吗：${A.stale} 家测速已超 90 天`,
    h1: '机场套餐变化后怎么复核推荐结论',
    description: '机场套餐变化以后，原来的推荐还算不算数：价格、流量、重置规则、优惠码范围任一项变了，结论都要重算。附逐项复核清单、资料里的不一致和各家测速距统计基准日的天数。',
    primary: '机场套餐变化', keywords: ['机场套餐变化', '机场改套餐', '机场涨价'],
    intent: '发现机场改了套餐，想知道之前看的推荐还能不能信',
    teaser: `${A.recent} 家测速在 90 天内，${A.stale} 家超过`,
  },
  {
    path: '/reading/read-speed-chart/', kind: 'article', parent: '/reading/', group: '测速读图',
    title: '机场测速图怎么看：八列逐列读，三种异常行怎么认',
    h1: '机场测速图怎么看',
    description: '机场测速图怎么看：MiaoKo 批量测速图有八列，逐列说明 TLS RTT、HTTPS 延迟、平均速度各自量的是什么，从样本图里照抄四行练习，再讲无读数、0 速度、提示信息行怎么认。',
    primary: '机场测速图怎么看', keywords: ['机场测速图怎么看', 'MiaoKo测速', 'TLS RTT', 'HTTPS延迟', '机场测速图'],
    intent: '看到一张测速图但看不懂各列',
    teaser: '一张 18 行的样本图，照抄 4 行来读',
  },
  {
    path: '/reading/latency-is-not-speed/', kind: 'article', parent: '/reading/', group: '测速读图',
    title: `机场节点延迟低为什么还卡：${A.ipCount} 条延迟与带宽读数对照`,
    h1: '机场节点延迟低为什么还会卡',
    description: '机场节点延迟是节点多久给出回应，决定不了视频清晰度。本文用资料里同一次测试同时记下的延迟、带宽和抖动读数，说明四个指标各管什么，以及只有延迟截图时能判断什么。',
    primary: '机场节点延迟', keywords: ['机场节点延迟', '机场延迟和速度', '节点延迟多少算好', '机场卡顿原因'],
    intent: '节点延迟很低但实际用着卡，想知道原因',
    teaser: `${A.ipCount} 条测速同时记了延迟和带宽`,
  },
  {
    path: '/reading/rate-multiplier-traffic/', kind: 'article', parent: '/reading/', group: '流量用量',
    title: '机场倍率怎么算：0.5×、3×、5× 节点上 100 GB 能用多少',
    h1: '机场节点倍率怎么算',
    description: `机场倍率决定流量按几倍扣。本文给出实际可用流量的换算表和混用节点时的算法，列出${N}家里倍率说明带套餐范围的几家，并用第三方测速样本说明倍率和速度读数怎么对应。`,
    primary: '机场倍率', keywords: ['机场倍率', '节点倍率是什么意思', '机场1x倍率'],
    intent: '看到节点名后面的倍率，不知道怎么影响流量',
    teaser: `${A.multPlain} 家写 1 倍，${A.multLimited} 家带套餐范围`,
  },
  {
    path: '/reading/monthly-around-20/', kind: 'article', parent: '/reading/', group: '预算',
    title: `便宜机场推荐：月付 20 元以内 ${A.cheapCount} 档，便宜的代价逐项数`,
    h1: '便宜机场推荐：月付 20 元以内便宜到什么程度',
    description: `便宜机场逐档对照：${N}家里月付不超过 20 元的常规套餐共 ${A.cheapCount} 档，各给多少流量、每 GB 多少钱，退款和测速资料少了什么，以及多付 5 元能多买多少。限时档另计。`,
    primary: '便宜机场推荐', keywords: ['便宜机场推荐', '便宜机场', '月付20元机场'],
    intent: '预算很低，想找每月 20 元上下的机场',
    teaser: `${A.cheapCount} 档里流量从 ${A.cheapGb.min} 到 ${A.cheapGb.max} GB`,
  },
  {
    path: '/reading/annual-under-100/', kind: 'article', parent: '/reading/', group: '预算',
    title: `年付机场推荐：${A.packCount} 档一年不到 100 元，折合每月 ${A.packPerMonth.min} 元起`,
    h1: '年付机场推荐：100 元以内的小包怎么选',
    description: `年付机场推荐里价格低的一类是年付小包。一年不到 100 元的 ${A.packCount} 档逐档对照：每月流量、全年总流量、折合每月和每 GB 多少钱，线路有没有单独标注，能不能用优惠码。`,
    primary: '年付机场推荐', keywords: ['年付机场推荐', '年付100元机场', '机场年付小包'],
    intent: '用量不大，想一年花不到 100 元',
    teaser: `${A.packCount} 档每月给 ${A.packGb.min} 到 ${A.packGb.max} GB`,
  },
  {
    path: '/reading/no-expiry-packs/', kind: 'article', parent: '/reading/', group: '流量用量',
    title: `不限时流量机场：流量包每 GB 是月付档的 ${A.noExpiryTimes.min}–${A.noExpiryTimes.max} 倍`,
    h1: '不限时流量机场：流量包值不值',
    description: `不限时流量机场对照：${A.unlimitedBrands} 家机场 ${A.noExpiryCount} 档不限时流量包逐档算每 GB 多少钱、是同品牌月付入门档的几倍，以及每月用量低于多少 GB 时买流量包花得更少。`,
    primary: '不限时流量机场', keywords: ['不限时流量机场', '永久流量机场', '机场流量包'],
    intent: '用得少且不规律，考虑买不过期的流量包',
    teaser: `${A.noExpiryCount} 档流量包，每 GB ${A.noExpiryPerGb.min} 元起`,
  },
  {
    path: '/reading/coupon-fine-print/', kind: 'article', parent: '/reading/', group: '预算',
    title: `机场优惠码怎么用：${A.couponAll} 家全部常规档可用，${N - A.couponAll} 家有限制`,
    h1: '机场优惠码的适用范围',
    description: `机场优惠码对照：有的只对一档有效，有的不能用于月付。${N}家的折扣、适用与不适用套餐、新用户限制和入门档用码后实付逐家列出，资料核对于 ${A.verifyMin} 至 ${A.verifyMax}。`,
    primary: '机场优惠码', keywords: ['机场优惠码', '机场优惠'],
    intent: '想找优惠码并确认能不能用在想买的那一档',
    teaser: A.discountText,
  },
  {
    path: '/reading/refund-and-trial/', kind: 'article', parent: '/reading/', group: '付款周期',
    title: `机场退款和试用：${A.refundYes} 家写明可退，${A.refundNo} 家写明不退`,
    h1: '机场退款与试用条款对照',
    description: `机场退款条款对照：${N}家机场里哪些写明支持退款、哪些写明不退、哪些要问客服，机场试用各家怎么写，以及没有免费试用时怎样用一个月的月付把风险压低。`,
    primary: '机场退款', keywords: ['机场退款', '机场试用', '机场免费试用', '机场能退款吗'],
    intent: '担心买了不好用，想先了解能不能退、能不能试',
    teaser: `${A.refundAsk} 家的退款要先问客服`,
  },
  {
    path: '/reading/line-types/', kind: 'article', parent: '/reading/', group: '测速读图',
    title: `IPLC、IEPL 专线机场怎么区分：${N} 家线路与协议对照`,
    h1: '机场线路类型怎么区分',
    description: `专线机场的线路名称怎么读：专线和中转的区别、IPLC 与 IEPL 名称上的差异，以及${N}家机场各自标注的线路类型和协议。线路名称是品牌自述，文中说明怎么自己验证。`,
    primary: '专线机场', keywords: ['专线机场', 'IPLC机场', 'IEPL机场', '专线机场推荐', 'IPLC和IEPL的区别', '高端机场推荐', '优质机场推荐'],
    intent: '想知道 IPLC、IEPL 这些名词是什么、哪些机场是专线',
    teaser: `${A.iplc} 家标了 IPLC，${A.iepl} 家标了 IEPL`,
  },
];

// 品牌页的 title / h1 / description / primary / keywords 由 brandview.mjs 的 brandMeta 按各家数据生成
// （import 声明会被提升，写在这里是为了和 brandPages 放在一起）
import { brandMeta } from './brandview.mjs';
const brandPages = brands.map((b) => ({
  path: b.url, kind: 'brand', parent: '/plans/', slug: b.slug,
  ...brandMeta(b),
  intent: `想了解${b.name}的价格和限制，决定买不买`,
  published: PUB, updated: b.updatedDate > revOf(b.url) ? b.updatedDate : revOf(b.url),
}));

export const pages = [...staticPages.map((p) => ({ published: PUB, updated: revOf(p.path), ...p })), ...brandPages];
export const pageByPath = Object.fromEntries(pages.map((p) => [p.path, p]));
export const page = (path) => {
  const p = pageByPath[path];
  if (!p) throw new Error('页面未登记：' + path);
  return p;
};
export const articles = pages.filter((p) => p.kind === 'article');
export const topics = pages.filter((p) => p.kind === 'topic');
export const navPages = pages.filter((p) => p.nav);

/** 面包屑：沿 parent 一路回到首页 */
export function crumbs(path) {
  const out = [];
  let cur = pageByPath[path];
  while (cur) { out.unshift(cur); cur = cur.parent ? pageByPath[cur.parent] : null; }
  return out;
}
export const crumbName = (p) => (p.path === '/' ? '首页' : p.nav || p.h1);
