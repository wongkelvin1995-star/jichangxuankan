// 首页专用的计算（src/pages/index.astro；目录页 /plans/ 也取其中的优惠码范围和首单用码）。
// 只用 data.mjs 和三个 view 文件里已有的数，页面上的「N 家」「几档」都从这里取，不手写。
// scripts/tests/home.test.mjs 对这里的每个导出都有断言。
import {
  brands, bySlug, featured, monthOffers, annualPacks, yuan, round2, checkScore, checkItems, couponApplies, firstOrderPrice,
  CYCLES, takeWithTies, zhCmp, speedGroups, speedRecency, refundGroups, stats, STATS_DATE, RECENT_DAYS,
} from './data.mjs';
import { couponCoverage, regularPlans } from './brandview.mjs';
import { foundedInfo, speedProviders, subNeedSupport, namesBoth } from './topicview.mjs';
import { cheap, value, renewal, upgrade, stopEarly, forms, CHEAP_LINE, BUDGETS } from './articleview.mjs';

export const N = brands.length;
/** 逐家写了理由的品牌（推荐顺序里点名的），和排在后面、没有逐家写理由的品牌 */
export const ranked = brands.filter((b) => b.rankInfo);
export const unranked = brands.filter((b) => !b.rankInfo);

const hasCoupon = (b) => !!(b.coupon?.code && b.coupon.discount && b.couponScope);
const entryOf = (b) => regularPlans(b).find((p) => p.name === b.minMonth.plan);

/**
 * 入门档（常规档里月付最低的一档）首单用码要付多少。
 * 月付能用码就按月付算；月付用不了码的（目前只有飞猫云），按能用码的最短付款周期算，文字里写明是哪个周期。
 * 没有优惠码写「无优惠码」；有码但入门档哪个周期都用不了，写「入门档用不了码」。
 */
export function firstOrderInfo(b) {
  if (!hasCoupon(b)) return { has: false, cycle: null, price: null, full: null, text: '无优惠码' };
  const e = entryOf(b);
  const cycle = b.cyclesOffered.find((c) => e.prices[c] && couponApplies(b, e.name, c)) ?? null;
  if (!cycle) return { has: true, cycle: null, price: null, full: null, text: '入门档用不了码' };
  const price = firstOrderPrice(b, e.name, cycle);
  return { has: true, cycle, price, full: e.prices[cycle], plan: e.name, text: `首单${cycle === 'month' ? '' : CYCLES[cycle].label}用码 ${yuan(price)}` };
}

/**
 * 优惠码范围的短语，档数口径同品牌页（brandview.couponCoverage，只数常规档）：
 * 「8 折码：全部 4 档」「8 折码：全部 4 档，月付除外」「8 折码：只管入门档」「8 折码：只管入门档，年付除外」。
 * 只管一档、而且这一档就是入门档时写「只管入门档」；其余写「n 档里管 k 档」。
 */
export function couponScopeText(b) {
  if (!hasCoupon(b)) return '无优惠码';
  const c = couponCoverage(b);
  const cyc = c.excludedCycles.length ? `，${c.excludedCycles.map((x) => CYCLES[x].label).join('、')}除外` : '';
  if (c.k === c.n) return `${c.discount}码：全部 ${c.n} 档${cyc}`;
  if (c.k === 1 && c.plans[0] === b.minMonth.plan) return `${c.discount}码：只管入门档${cyc}`;
  return `${c.discount}码：${c.n} 档里管 ${c.k} 档${cyc}`;
}

/**
 * 排行榜每条的小字行：可核对 n/7、首单用码价、优惠码范围、有没有测速、成立年份。每项一个 { key, text }。
 * 「测速：暂无」必须是显式字样：ranking.mjs 第 2 位起的 watch 不再重复「没有测速」，靠的就是这一项。
 */
export function rankMeta(b) {
  const cs = checkScore(b);
  const f = foundedInfo(b);
  const first = firstOrderInfo(b);
  return [
    { key: 'check', text: `可核对 ${cs.ok}/${cs.total}` },
    { key: 'first', text: first.text },
    first.has && { key: 'coupon', text: couponScopeText(b) },
    { key: 'speed', text: `测速：${b.speed.length ? '有' : '暂无'}` },
    { key: 'founded', text: f.year ? `${f.year} 年成立` : '成立时间资料未写' },
  ].filter(Boolean);
}

/** 没有逐家写理由的那几家：只列可核对项几项、有没有测速，不替它们说「资料完整」 */
export const unrankedRows = unranked.map((b) => ({ b, name: b.name, url: b.url, rank: b.rank, check: checkScore(b), hasSpeed: b.speed.length > 0 }));

/** 七项全满足的品牌，和它们在推荐顺序里的位置（用来说明推荐顺序不按可核对项排） */
export const fullCheck = brands.filter((b) => { const c = checkScore(b); return c.ok === c.total; });
/** 可核对项的最少和最多 */
export const checkRange = (() => { const l = brands.map((b) => checkScore(b).ok); return { min: Math.min(...l), max: Math.max(...l), total: checkScore(brands[0]).total }; })();
/**
 * 首页核对表的列名简称。键和 checkItems 的 key 一一对应。
 * 完整说法仍是 checkItems 的 label（/method/ 的小标题和品牌页 #checks 的行名都用它），这里不改它，只在首页的窄表头上换成简称。
 */
export const CHECK_SHORT = { month: '月付档', refund: '退款写明', nodes: '节点数确切', coupon: '码全覆盖', speed: '有测速', bandwidth: '有带宽', recent: `${RECENT_DAYS} 天内` };
/** 核对表的列：顺序同 checkItems，每列一个 { key, short, label } */
export const checkCols = checkItems(brands[0]).map((c) => ({ key: c.key, short: CHECK_SHORT[c.key], label: c.label }));

// ———————————————————————————— 按预算的四个起点 ————————————————————————————
// 卡片正文（lead）：条件内流量最多（或每 GB 最低）的一档，并列全带上，不靠推荐顺序决胜。
// 另给一个对照（byCheck）：条件内资料可核对项最多的品牌，取它在条件内最合适的一档。两者不是同一档时，卡片上两行都写。
const byGb = (a, b) => b.gb - a.gb || a.price - b.price || zhCmp(a.brand, b.brand);
// 每 GB 用原价直接除，不拿四舍五入后的 perGb 比（D25）
const rawPerGb = (x) => x.price / x.gb;
const byPerGb = (a, b) => rawPerGb(a) - rawPerGb(b) || a.price - b.price || zhCmp(a.brand, b.brand);
function pickByCheck(cands, order, metric) {
  const perBrand = [...new Set(cands.map((c) => c.slug))]
    .map((slug) => ({ ...cands.filter((c) => c.slug === slug).sort(order)[0], check: checkScore(bySlug[slug]) }))
    .sort((a, b) => b.check.ok - a.check.ok || order(a, b));
  const plain = [...cands].sort(order).map((c) => ({ ...c, check: checkScore(bySlug[c.slug]) }));
  return {
    /** 条件内的档位数、涉及的品牌数 */
    pool: cands.length, brandCount: perBrand.length,
    /** 可核对项最多的品牌在条件内最合适的一档；可核对项并列的全部带上 */
    top: takeWithTies(perBrand, 1, (x) => x.check.ok),
    /** 不看可核对项时的第一名（并列全带上） */
    plain: takeWithTies(plain, 1, metric),
  };
}
const packOffers = annualPacks.map((a) => ({ slug: a.slug, brand: a.brand, url: a.url, plan: a.name, price: a.yearPrice, gb: a.gb, perGb: a.perGb }));
const pickDefs = [
  { key: 'm20', h: '每月 ¥20 以内', unit: '月', by: 'gb', cands: monthOffers.filter((o) => o.price <= 20) },
  { key: 'm25', h: '每月 ¥25 以内', unit: '月', by: 'gb', cands: monthOffers.filter((o) => o.price <= 25) },
  { key: 'y100', h: '一年 ¥100 以内', unit: '年', by: 'gb', cands: packOffers.filter((o) => o.price <= 100) },
  { key: 'big', h: '每月 1000 GB 以上', unit: '月', by: 'perGb', cands: monthOffers.filter((o) => o.gb >= 1000) },
];
export const budgetPicks = pickDefs.filter((d) => d.cands.length).map((d) => {
  const r = d.by === 'gb' ? pickByCheck(d.cands, byGb, (x) => x.gb) : pickByCheck(d.cands, byPerGb, rawPerGb);
  const same = (a, b) => a.slug === b.slug && a.plan === b.plan;
  return {
    key: d.key, h: d.h, unit: d.unit, by: d.by, pool: r.pool, brandCount: r.brandCount,
    /** 条件内流量最多（by 为 perGb 时是每 GB 最低）的一档，并列全带上 */
    lead: r.plain,
    /** 条件内资料可核对项最多的品牌的那一档（并列全带上） */
    byCheck: r.top,
    /** byCheck 里不在 lead 里的那些；为空说明两种选法选到的是同一档 */
    checkOther: r.top.filter((t) => !r.plain.some((p) => same(t, p))),
  };
});

// ———————————————————————————— 主推品牌：卡片和 FAQ 用的数 ————————————————————————————
export const featuredFacts = (() => {
  const F = featured;
  const tiers = regularPlans(F);
  const entry = entryOf(F);
  const yearFirst = entry.prices.year ? firstOrderPrice(F, entry.name, 'year') : null;
  return {
    F, tiers, entry,
    cycles: F.cyclesOffered.map((c) => CYCLES[c].label),
    /** 价目表列到三年付的品牌 */
    year3Brands: brands.filter((b) => b.cyclesOffered.includes('year3')),
    coverage: couponCoverage(F),
    first: firstOrderInfo(F),
    check: checkScore(F),
    missing: checkItems(F).filter((c) => !c.ok).map((c) => c.label),
    /** 入门档年付：首单用码价与次年原价 */
    year: entry.prices.year ? { first: yearFirst, second: entry.prices.year, coupon: couponApplies(F, entry.name, 'year'), gap: round2(entry.prices.year - yearFirst) } : null,
    /** 各档年付相当于几个月的月付（去重后从小到大） */
    yearRatios: [...new Set(tiers.filter((p) => p.prices.year).map((p) => round2(p.prices.year / p.prices.month)))].sort((a, b) => a - b),
    /** 月付与入门档同价的品牌里，入门档流量各是多少 */
    samePrice: brands.filter((b) => b.minMonth.price === F.minMonth.price).map((b) => ({ name: b.name, gb: b.minMonth.gb })),
  };
})();

// ———————————————————————————— 首年用码价对次年原价、升一档 ————————————————————————————
const gapRows = renewal.rows.filter((r) => r.gap > 0);
export const renewalFacts = {
  /** 入门档有年付价的品牌数 */
  withYear: renewal.rows.length,
  noYear: renewal.noYear,
  /** 第二年多付的金额范围（只算多付大于 0 的） */
  gap: gapRows.length ? { min: Math.min(...gapRows.map((r) => r.gap)), max: Math.max(...gapRows.map((r) => r.gap)) } : null,
  maxGap: renewal.maxGap,
  /** 两年同价：优惠码用不到入门档的年付上 */
  zeroGap: renewal.zeroGap,
  /** 第二年要多付的家数 */
  gapCount: gapRows.length,
  /** 优惠码使用限制三类（文章口径，D26）：只限新用户或首单｜写了别的限制｜资料没有写 */
  newOnly: renewal.newOnly.length,
  otherLimit: renewal.otherLimit.map((r) => ({ brand: r.brand, limit: r.limit })),
  unknown: renewal.unknown.length,
};
/** 升一档：同一品牌相邻两档有几组、每多 1 GB 的成本范围、其中几组比低档位自己的每 GB 价格低 */
export const upgradeFacts = { groups: upgrade.rows.length, perGb: upgrade.perGb, cheaperThanBase: upgrade.cheaperThanBase };

// ———————————————————————————— 便宜机场、性价比机场（#value，只写两三句） ————————————————————————————
const budgetGbs = value.ranked[0].map((r) => r.gb);
export const valueFacts = {
  cheapLine: CHEAP_LINE, cheapCount: cheap.under.length, cheapGb: cheap.cost.gbUnder,
  offerCount: value.offerCount, perGb: value.perGb,
  /** 每 GB 最低的那几档（取前 10，并列全带上）里，月付最低是多少；有几档落在「便宜」那条线以内 */
  topCount: value.perGbTop.length, topMinPrice: Math.min(...value.perGbTop.map((o) => o.price)),
  topUnderCheap: value.perGbTop.filter((o) => o.price <= CHEAP_LINE).length,
  /** 同样的月付预算（第一档预算），各家流量最多的一档给多少 */
  budget: BUDGETS[0], budgetBrands: value.ranked[0].length, budgetGb: { min: Math.min(...budgetGbs), max: Math.max(...budgetGbs) },
};

// ———————————————————————————— 月付与年付 ————————————————————————————
export const yearlyFacts = { rows: stopEarly.rows.length, ratio: stopEarly.ratio, over10: stopEarly.over10 };

// ———————————————————————————— 测速记录覆盖情况 ————————————————————————————
// 一家品牌可以有不止一种口径的记录（目前是飞V、隐形人）。这样的品牌在三种口径的家数里各算一次，
// 所以三项相加会比「有测速资料的家数」多。页面上列三项家数时要带上 multiText 这半句，否则读者会以为数错了。
const speedKinds = (b) => new Set(b.speed.map((s) => s.type)).size;
const multiKind = brands.filter((b) => speedKinds(b) > 1);
export const speedFacts = {
  asOf: STATS_DATE, days: RECENT_DAYS,
  withSpeed: stats.withSpeed, none: speedGroups.none,
  miaoko: speedGroups.miaoko.length, latency: speedGroups.latency.length, ipcheck: speedGroups.ipcheck.length,
  /** 有不止一种口径记录的品牌；multiExtra 是它们让三项相加多出来的家数 */
  multi: multiKind, multiExtra: multiKind.reduce((n, b) => n + speedKinds(b) - 1, 0),
  /** 「飞V、隐形人各有两种口径的记录」；没有这样的品牌时是空串 */
  multiText: multiKind.length
    ? `${multiKind.map((b) => b.name).join('、')}${multiKind.length > 1 ? '各' : ''}有${multiKind.every((b) => speedKinds(b) === 2) ? '两种' : '不止一种'}口径的记录`
    : '',
  byBrand: speedProviders.brand.length, byOwner: speedProviders.owner.length,
  bandwidth: speedProviders.bandwidth.length,
  recent: speedRecency.recent, stale: speedRecency.stale.length,
};

// ———————————————————————————— FAQ 里的其他计数 ————————————————————————————
export const faqFacts = {
  refundYes: refundGroups.yes.length,
  /** 年付小包一共几档，其中资料单独标了线路的几档；主推品牌如有这样的档位，拿来举例 */
  packTotal: annualPacks.length, packLine: forms.packLine.length,
  packExample: forms.packLine.find((x) => x.b.slug === featured.slug) ?? forms.packLine[0] ?? null,
  /** 资料写了订阅要先联系客服的品牌数、「第三方客户端」一行同时写了 Clash 和 Shadowrocket 的品牌数 */
  subNeedSupport: subNeedSupport.length, namesBoth: namesBoth.length,
};

/** 筛选表的默认顺序：一次实付从低到高，同价流量多的在前，再按品牌名（和推荐顺序无关） */
export const offersByPrice = [...monthOffers].sort((a, b) => a.price - b.price || b.gb - a.gb || zhCmp(a.brand, b.brand));
