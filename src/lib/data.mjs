// 品牌数据的唯一读取入口。页面、测试、检查脚本都从这里取数，保证口径一致。
import raw from '../data/brands.json' with { type: 'json' };
import logos from '../data/logos.json' with { type: 'json' };
import { ranking, rankOf } from '../data/ranking.mjs';

export const CYCLES = {
  month: { label: '月付', months: 1 },
  quarter: { label: '季付', months: 3 },
  half: { label: '半年付', months: 6 },
  year: { label: '年付', months: 12 },
  year2: { label: '两年付', months: 24 },
  year3: { label: '三年付', months: 36 },
};
export const CYCLE_ORDER = Object.keys(CYCLES);

/** ¥ 金额：最多两位小数，去掉多余的 0 */
export const yuan = (n) => (n == null || Number.isNaN(n) ? '—' : '¥' + (Math.round(n * 100) / 100).toString());
export const round2 = (n) => Math.round(n * 100) / 100;
export const round3 = (n) => Math.round(n * 1000) / 1000;
export const gbText = (gb) => (gb == null ? '—' : gb >= 1000 && gb % 100 === 0 ? `${gb} GB` : `${gb} GB`);

// 优惠码适用范围：把 MD 里的文字描述整理成可计算的结构。plans 为 null 表示全部周期套餐。
// cycles 为 null 表示不限付款周期。newOnly：true 新用户专享，false 明确不限，null 资料未写。
const COUPON_SCOPE = {
  kuajie: { plans: null, cycles: null, newOnly: true },
  wavenet: { plans: null, cycles: null, newOnly: true },
  lingmao: { plans: null, cycles: null, newOnly: null },
  muguang: { plans: null, cycles: null, newOnly: null },
  quanqiuyun: { plans: ['入门方案'], cycles: null, newOnly: true },
  shanyue: { plans: null, cycles: null, newOnly: null },
  shenxing: { plans: null, cycles: null, newOnly: true },
  tiziyun: { plans: ['初阶网络·基础视界'], cycles: null, newOnly: null },
  weifeng: { plans: null, cycles: null, newOnly: null },
  weitu: { plans: ['普通版', '进阶版', '专业版', '至尊版'], cycles: null, newOnly: true },
  wuyou: { plans: ['舒心链接'], cycles: null, newOnly: null },
  stardream: { plans: ['超量150G'], cycles: null, newOnly: true },
  yinxingren: { plans: null, cycles: null, newOnly: true },
  firefly: { plans: null, cycles: null, newOnly: true },
  sogo: { plans: ['基础版'], cycles: null, newOnly: null },
  dalaoyun: { plans: null, cycles: null, newOnly: null, once: true },
  flyv: { plans: null, cycles: null, newOnly: true },
  flycat: { plans: null, cycles: ['quarter', 'half', 'year'], newOnly: true },
  guangsu: { plans: ['极速A版'], cycles: ['month', 'quarter', 'half'], newOnly: true },
  lingdongyun: { plans: null, cycles: null, newOnly: null },
};

const isLimited = (p) => /限时/.test(p.name) || /限时/.test(p.note || '');

/** 统计基准日：90 天判断、「截至某日」的计数都按这一天算，不随构建当天变化。改这一天时要同步改受影响页面的 updated。 */
export const STATS_DATE = '2026-12-23';

export const zhCmp = (a, b) => String(a).localeCompare(String(b), 'zh-Hans-CN');

/**
 * 线路摘要：资料有「线路类型」一行就用它；没有（目前只有飞V）就把「各地区线路类型」按线路归并成一句。
 * 归并只是把同一种线路的地区写在一起，不改资料里的用词。from 标明来源：lineType / perRegion / none。
 */
function lineSummaryOf(n) {
  if (n.lineType) return { text: n.lineType, from: 'lineType' };
  const rows = (n.perRegionLines || []).map((l) => {
    const m = l.match(/^(.+?)：(.+?)(?:\s*x\s*\d+\s*个?\s*节点)?$/);
    return m ? { region: m[1].trim(), line: m[2].trim() } : null;
  });
  if (!rows.length) return { text: '资料未写', from: 'none' };
  if (rows.some((r) => !r)) return { text: n.perRegionLines.join('；'), from: 'perRegion' };
  const groups = [];
  for (const r of rows) { const g = groups.find((x) => x.line === r.line); if (g) g.regions.push(r.region); else groups.push({ line: r.line, regions: [r.region] }); }
  return { text: groups.map((g) => `${g.regions.join('、')}：${g.line}`).join('；'), from: 'perRegion' };
}

const brandsRaw = raw
  .map((b) => {
    const cycle = b.plans.cycle.map((p) => ({ ...p, limited: isLimited(p) }));
    const regular = cycle.filter((p) => !p.limited);
    // 同价时取流量多的一档，同流量时取便宜的一档，结果不依赖资料里的书写顺序
    const minMonthPlan = [...regular].sort((a, c) => a.prices.month - c.prices.month || c.gb - a.gb)[0];
    const yearOptions = [
      ...b.plans.annualPack.map((p) => ({ kind: 'annualPack', name: p.name, gb: p.gb, price: p.yearPrice })),
      ...regular.filter((p) => p.prices.year).map((p) => ({ kind: 'cycle', name: p.name, gb: p.gb, price: p.prices.year })),
    ].sort((a, c) => a.price - c.price || c.gb - a.gb);
    const maxGbPlan = [...regular].sort((a, c) => c.gb - a.gb || a.prices.month - c.prices.month)[0];
    const line = lineSummaryOf(b.network);
    return {
      ...b,
      plans: { ...b.plans, cycle },
      logo: logos[b.slug]?.src ?? null,
      url: `/plans/${b.slug}/`,
      // 展示用的线路摘要：页面上凡是要写一句「线路类型」的地方用它，不要直接用 network.lineType（飞V 为空）
      lineSummary: line.text, lineSummaryFrom: line.from,
      minMonth: { plan: minMonthPlan.name, price: minMonthPlan.prices.month, gb: minMonthPlan.gb },
      minYear: yearOptions[0] ?? null,
      maxGb: { plan: maxGbPlan.name, gb: maxGbPlan.gb, month: maxGbPlan.prices.month },
      // allRegular：优惠码是否覆盖全部常规（非限时）周期套餐
      couponScope: COUPON_SCOPE[b.slug] && { ...COUPON_SCOPE[b.slug], allRegular: !COUPON_SCOPE[b.slug].plans || regular.every((p) => COUPON_SCOPE[b.slug].plans.includes(p.name)) },
      cyclesOffered: CYCLE_ORDER.filter((c) => regular.some((p) => p.prices[c])),
    };
  })
  // 先按最低月付从低到高排一遍（同价按名称），作为“按价格”的顺序
  .sort((a, b) => a.minMonth.price - b.minMonth.price || a.name.localeCompare(b.name, 'zh-Hans-CN'));

/** 按价格排的顺序，价格类的表格用它 */
export const brandsByPrice = [...brandsRaw];
// 展示顺序：编辑部推荐顺序（src/data/ranking.mjs）在前，没列入的品牌排在后面、彼此按最低月付从低到高。
// 这是编辑推荐，不是测速名次，也不是打分。
export const brands = [
  ...ranking.map((r) => { const b = brandsRaw.find((x) => x.slug === r.slug); if (!b) throw new Error('推荐顺序里有不存在的品牌：' + r.slug); return b; }),
  ...brandsRaw.filter((b) => !(b.slug in rankOf)),
].map((b, i) => ({ ...b, rank: i + 1, rankInfo: ranking.find((r) => r.slug === b.slug) ?? null }));
/** 主推品牌：推荐顺序的第一位 */
export const featured = brands[0];

export const bySlug = Object.fromEntries(brands.map((b) => [b.slug, b]));
export const brand = (slug) => {
  const b = bySlug[slug];
  if (!b) throw new Error('未知品牌：' + slug);
  return b;
};
/** 取某品牌的某档周期套餐，名称写错时直接报错，避免文章里引用了不存在的档位 */
export const plan = (slug, name) => {
  const p = brand(slug).plans.cycle.find((x) => x.name === name);
  if (!p) throw new Error(`品牌 ${slug} 没有套餐：${name}`);
  return p;
};

/** 所有「品牌 × 周期套餐 × 付款周期」的一行一档清单 */
export const offers = brands.flatMap((b) =>
  b.plans.cycle.flatMap((p) =>
    CYCLE_ORDER.filter((c) => p.prices[c]).map((c) => ({
      slug: b.slug, brand: b.name, url: b.url, plan: p.name, limited: p.limited, cycle: c, cycleLabel: CYCLES[c].label,
      price: p.prices[c], gb: p.gb, perMonth: round2(p.prices[c] / CYCLES[c].months),
      perGb: round3(p.prices[c] / CYCLES[c].months / p.gb), updated: b.updatedDate,
    })),
  ),
);
// 价格类清单的排序都带并列处理：主指标相同按价格从低到高，再按品牌名，和推荐顺序无关。
/** 年付小包：年付价从低到高；同价按每月流量从多到少，再按品牌名 */
export const annualPacks = brands
  .flatMap((b) => b.plans.annualPack.map((p) => ({ slug: b.slug, brand: b.name, url: b.url, ...p, perMonth: round2(p.yearPrice / 12), perGb: round3(p.yearPrice / 12 / p.gb), yearGb: p.gb * 12 })))
  .sort((a, b) => a.yearPrice - b.yearPrice || b.gb - a.gb || zhCmp(a.brand, b.brand));
/** 不限时流量包：每 GB 单价从低到高；同单价按总价从低到高，再按品牌名 */
export const unlimitedPacks = brands
  .flatMap((b) => b.plans.unlimited.map((p) => ({ slug: b.slug, brand: b.name, url: b.url, ...p, perGb: round3(p.price / p.gb) })))
  .sort((a, b) => a.perGb - b.perGb || a.price - b.price || zhCmp(a.brand, b.brand));
export const dedicated = brands.flatMap((b) => b.plans.dedicated.map((p) => ({ slug: b.slug, brand: b.name, url: b.url, ...p })));

export const monthOffers = offers.filter((o) => o.cycle === 'month' && !o.limited);

/**
 * 价格类榜单的通用排序：主指标 → 价格从低到高 → 品牌名。
 * primary 取主指标；desc 为 true 时主指标从大到小。price、name 不传时按常见字段取。
 */
export function rankSort(list, primary, { desc = false, price = (x) => x.price ?? x.yearPrice ?? x.year ?? x.month ?? 0, name = (x) => x.brand ?? x.name ?? '' } = {}) {
  return [...list].sort((a, b) => (desc ? primary(b) - primary(a) : primary(a) - primary(b)) || price(a) - price(b) || zhCmp(name(a), name(b)));
}
/**
 * 取前 n 项；第 n 项之后还有主指标相同的，全部带上，不在并列中间截断。
 * list 要先按 keyFn 的指标排好序。想写「另有 N 档同价」时用 tiesBeyond 取被带上的那几项。
 */
export function takeWithTies(list, n, keyFn = (x) => x) {
  if (n <= 0) return [];
  if (list.length <= n) return [...list];
  const cut = keyFn(list[n - 1]);
  let end = n;
  while (end < list.length && keyFn(list[end]) === cut) end++;
  return list.slice(0, end);
}
/** 第 n 项之后、与第 n 项主指标相同的那些项（没有并列时是空数组） */
export function tiesBeyond(list, n, keyFn = (x) => x) {
  return takeWithTies(list, n, keyFn).slice(n);
}

/**
 * 最低月付在全部品牌里的位置，按家数算，不按去重后的价格档算。
 * cheaper：最低月付比它低的家数；same：与它同价的其他家数；text：品牌页直接用的那句话。
 */
export function priceStanding(b) {
  const total = brands.length;
  const p = b.minMonth.price;
  const cheaper = brands.filter((x) => x.minMonth.price < p).length;
  const same = brands.filter((x) => x.slug !== b.slug && x.minMonth.price === p).length;
  let text;
  if (cheaper === 0) text = `${total} 家里最低月付最低${same ? `，另有 ${same} 家同价` : ''}`;
  else if (cheaper === total - 1) text = `${total} 家里最低月付最高`;
  else text = `${total} 家里有 ${cheaper} 家的最低月付比它低${same ? `，${same} 家同价` : ''}`;
  return { cheaper, same, total, text };
}

/** 优惠码能否用于某档某周期 */
export function couponApplies(b, planName, cycle) {
  const s = b.couponScope;
  if (!s || !b.coupon.discount) return false;
  if (s.plans && !s.plans.includes(planName)) return false;
  if (s.cycles && !s.cycles.includes(cycle)) return false;
  return true;
}
/** 首单价（用得上优惠码就打折，用不上就是原价） */
export function firstOrderPrice(b, planName, cycle) {
  const p = b.plans.cycle.find((x) => x.name === planName);
  const full = p?.prices[cycle];
  if (full == null) return null;
  return couponApplies(b, planName, cycle) ? round2(full * b.coupon.discount) : full;
}

/**
 * 退款判定。yes：资料写明支持退款（「提供退款」「支持不满意退款」）；no：资料写明不支持退款；
 * ask：其余一律算「需问客服」，包括「可申请退款，具体条件以平台指引为准」「可通过工单申请，以客服答复为准」这类
 * 只说可以申请、没有写条件的说法。
 */
export function refundClass(b) {
  const t = b.support.refund || '';
  if (/不支持退款/.test(t) && !/特殊商品/.test(t)) return 'no';
  if (/^(提供退款|支持不满意退款)/.test(t)) return 'yes';
  return 'ask';
}
/** 试用判定。no：资料写明没有免费试用；ask：要问客服；unknown：资料写的是「未见…说明」，即资料未写 */
export function trialClass(b) {
  const t = b.support.trial || '';
  if (!t || /^未见/.test(t)) return 'unknown';
  if (/^(无免费试用|官方不提供试用|不提供免费试用)/.test(t)) return 'no';
  return 'ask';
}
/** 两项判定在页面上的统一叫法 */
export const REFUND_LABEL = { yes: '资料写明支持退款', no: '资料写明不退款', ask: '需问客服' };
export const TRIAL_LABEL = { no: '无免费试用', ask: '需问客服', unknown: '资料未写' };

const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);
const firstDate = (s) => (s.match(/\d{4}-\d{2}-\d{2}/) || [])[0];

/**
 * 一条测速记录的日期。资料里有的记录只给了区间（如「2026-11-30 至 2026-12-02 之间」）：
 * start 是判断用的日期，区间取起始日；text 是显示用的文字，区间原样保留，不写成某一天。
 */
export function speedDateInfo(s) {
  const ds = [...(s.time || '').matchAll(/\d{4}-\d{2}-\d{2}/g)].map((m) => m[0]);
  if (!ds.length) return null;
  const start = ds[0];
  const end = ds[ds.length - 1];
  const isRange = end !== start;
  const text = isRange ? `${start} 至 ${end.slice(0, 4) === start.slice(0, 4) ? end.slice(5) : end} 之间` : start;
  return { start, end, isRange, text };
}
/** 最近一条测速记录的日期信息（按判断用的日期比先后），没有测速时为 null */
export function latestSpeed(b) {
  const list = b.speed.map(speedDateInfo).filter(Boolean).sort((x, y) => (x.start < y.start ? -1 : x.start > y.start ? 1 : x.end < y.end ? -1 : x.end > y.end ? 1 : 0));
  return list.pop() ?? null;
}
/** 最近一次测速的判断用日期（区间取起始日）。只用于计算天数；要显示给读者时用 latestSpeedDateText */
export function latestSpeedDate(b) {
  return latestSpeed(b)?.start ?? null;
}
/** 最近一次测速的显示用文字：单日写日期，区间写「2026-11-30 至 12-02 之间」，没有测速时为 null */
export function latestSpeedDateText(b) {
  return latestSpeed(b)?.text ?? null;
}
/** 「近期」的天数门槛 */
export const RECENT_DAYS = 90;
/** 最近一次测速距统计基准日多少天（区间按起始日算），没有测速时为 null */
export function speedAgeDays(b, asOf = STATS_DATE) {
  const d = latestSpeedDate(b);
  return d ? daysBetween(d, asOf) : null;
}
/** 最近一次测速是否在统计基准日前 90 天内。可核对项和文章共用这一个判断 */
export function isRecent(b, asOf = STATS_DATE) {
  const n = speedAgeDays(b, asOf);
  return n != null && n <= RECENT_DAYS;
}

/** 可核对项：只统计资料里能逐条核对的客观事实，不是质量评分。日期默认按统计基准日，不按构建当天 */
export function checkItems(b, today = STATS_DATE) {
  return [
    { key: 'month', label: '有月付档，可以先买一个月', ok: b.plans.cycle.some((p) => !p.limited && p.prices.month) },
    { key: 'refund', label: '资料写明支持退款或明确不退', ok: refundClass(b) !== 'ask' },
    { key: 'nodes', label: '资料写了确切的节点总数', ok: b.network.nodeCount != null && !b.network.nodeCountPlus },
    { key: 'coupon', label: '优惠码覆盖全部常规周期套餐', ok: !!b.couponScope && b.couponScope.allRegular && !b.couponScope.cycles },
    { key: 'speed', label: '有测速资料', ok: b.speed.length > 0 },
    { key: 'bandwidth', label: '测速资料包含带宽读数', ok: b.speed.some((s) => s.type !== 'client-latency') },
    { key: 'recent', label: `最近一次测速在 ${RECENT_DAYS} 天内`, ok: isRecent(b, today) },
  ];
}
/** 可核对项满足几项，如 { ok: 3, total: 7 } */
export function checkScore(b, today = STATS_DATE) {
  const items = checkItems(b, today);
  return { ok: items.filter((c) => c.ok).length, total: items.length };
}
/** 资料里另有历史节点数记录时（目前只有梯子云），品牌页「下单前核对」里要加的一句；没有时为空字符串 */
export function nodeHistoryNote(b) {
  const h = (b.network.extra || []).find((e) => /^历史记录：/.test(e));
  return h ? `资料另记有历史节点数（${h.replace(/^历史记录：/, '')}），以客户端当前显示为准。` : '';
}

export const speedGroups = {
  miaoko: brands.filter((b) => b.speed.some((s) => s.type === 'brand-miaoko')),
  latency: brands.filter((b) => b.speed.some((s) => s.type === 'client-latency')),
  ipcheck: brands.filter((b) => b.speed.some((s) => s.type === 'owner-ipcheck')),
  none: brands.filter((b) => b.speed.length === 0),
};

/** 按统计基准日把有测速的品牌分成两组：90 天内 / 超过 90 天。两组之和等于有测速的品牌数 */
export const speedRecency = {
  asOf: STATS_DATE,
  recent: brands.filter((b) => b.speed.length > 0 && isRecent(b)),
  stale: brands.filter((b) => b.speed.length > 0 && !isRecent(b)),
  none: speedGroups.none,
};

/** 退款、试用两项判定各有几家，页面上的「N 家」都从这里取，不写死 */
export const refundGroups = {
  yes: brands.filter((b) => refundClass(b) === 'yes'),
  no: brands.filter((b) => refundClass(b) === 'no'),
  ask: brands.filter((b) => refundClass(b) === 'ask'),
};
export const trialGroups = {
  no: brands.filter((b) => trialClass(b) === 'no'),
  ask: brands.filter((b) => trialClass(b) === 'ask'),
  unknown: brands.filter((b) => trialClass(b) === 'unknown'),
};

/** 各品牌资料核对日期的范围（各品牌的核对日期不同，不能只报最晚的一天） */
const verifyDates = brands.map((b) => b.verifiedDate).sort();
export const verifyRange = { min: verifyDates[0], max: verifyDates[verifyDates.length - 1] };
/** 核实依据里写了「官网套餐页截图」的品牌 */
export const screenshotBrands = brands.filter((b) => /官网套餐页截图/.test(b.verifyBasis || ''));
/** 页面统一用的两句话：核对日期范围、核实依据 */
export const verifyRangeText = verifyRange.min === verifyRange.max
  ? `各品牌资料核对于 ${verifyRange.min}`
  : `各品牌资料核对于 ${verifyRange.min} 至 ${verifyRange.max}（各品牌页分别标注）`;
export const verifyBasisText = `站长核实的品牌资料${screenshotBrands.length ? `，其中 ${screenshotBrands.length} 家另附官网套餐页截图` : ''}`;

export const stats = {
  statsDate: STATS_DATE,
  verifyMin: verifyRange.min,
  verifyMax: verifyRange.max,
  screenshotCount: screenshotBrands.length,
  refundYes: refundGroups.yes.length,
  refundNo: refundGroups.no.length,
  refundAsk: refundGroups.ask.length,
  recentSpeed: speedRecency.recent.length,
  brandCount: brands.length,
  cyclePlanCount: brands.reduce((n, b) => n + b.plans.cycle.length, 0),
  annualPackCount: annualPacks.length,
  unlimitedCount: unlimitedPacks.length,
  dedicatedCount: dedicated.length,
  offerCount: offers.length,
  withSpeed: brands.filter((b) => b.speed.length).length,
  latestUpdate: brands.map((b) => b.updatedDate).sort().pop(),
  latestVerify: brands.map((b) => b.verifiedDate).sort().pop(),
  minMonth: Math.min(...monthOffers.map((o) => o.price)),
};

export { firstDate, daysBetween };
