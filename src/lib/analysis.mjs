// 文章和专题里反复用到的派生数据。全部由品牌数据算出，文章里不手写金额。
import { brands, brandsByPrice, bySlug, CYCLES, round2, round3, couponApplies, firstOrderPrice, refundClass, trialClass, REFUND_LABEL, TRIAL_LABEL, annualPacks, unlimitedPacks, rankSort, takeWithTies, tiesBeyond } from './data.mjs';
import { breakEven, costByCycle, stepCost } from './calc.mjs';

const regular = (b) => b.plans.cycle.filter((p) => !p.limited);
export const entryPlan = (b) => b.plans.cycle.find((p) => p.name === b.minMonth.plan);

// 下面按品牌逐家生成的行（firstYearRows、couponRows、refundRows、yearPlanRows 等）默认是推荐顺序。
// 价格类文章里的对照表不要直接用这个顺序：按表的主指标用 rankSort 排，或用 inPriceOrder 换成按最低月付的顺序。
const priceIndex = Object.fromEntries(brandsByPrice.map((b, i) => [b.slug, i]));
/** 把带 slug 的行换成「按最低月付从低到高（同价按品牌名）」的顺序；同一品牌的多行保持原有先后 */
export const inPriceOrder = (rows) => rows.map((r, i) => ({ r, i })).sort((a, c) => priceIndex[a.r.slug] - priceIndex[c.r.slug] || a.i - c.i).map((x) => x.r);
export { rankSort, takeWithTies, tiesBeyond };

/**
 * 相邻两档之间升一档的代价。
 * perGb（来自 stepCost）和 lowerPerGb 都四舍五入到 0.001 元，只用来显示。
 * 要比较「升档每多 1 GB」和「低档自身每 GB」哪个高，或者算抵平用量，用原始价格：
 *   dPrice * lowerGb 对 lowerPrice * dGb（D25）。拿两个舍入值相比，唯兔云 专业版→至尊版、
 *   大佬云 初云·福利版→初云·进阶版 这两组会被判反。
 */
export const stepRows = brands.flatMap((b) => {
  const ps = [...regular(b)].sort((a, c) => a.gb - c.gb || a.prices.month - c.prices.month);
  const out = [];
  for (let i = 0; i < ps.length - 1; i++) {
    const lo = ps[i], hi = ps[i + 1];
    if (hi.gb <= lo.gb || hi.prices.month <= lo.prices.month) continue; // 线路不同的特殊档不算“升一档”
    const s = stepCost({ price: lo.prices.month, gb: lo.gb }, { price: hi.prices.month, gb: hi.gb });
    // lowerPerGb：低档自身每 GB 的显示值（已舍入），不要拿它做除法或比较
    out.push({ slug: b.slug, brand: b.name, url: b.url, lower: lo.name, upper: hi.name, lowerGb: lo.gb, upperGb: hi.gb, lowerPrice: lo.prices.month, upperPrice: hi.prices.month, ...s, lowerPerGb: round3(lo.prices.month / lo.gb) });
  }
  return out;
});

/** 每档周期套餐的年付保本月数 */
export const breakEvenRows = brands.flatMap((b) =>
  regular(b).filter((p) => p.prices.month && p.prices.year).map((p) => {
    const be = breakEven(p.prices.month, p.prices.year);
    return { slug: b.slug, brand: b.name, url: b.url, plan: p.name, gb: p.gb, month: p.prices.month, year: p.prices.year, ratio: be.ratio, months: be.months, perMonth: round2(p.prices.year / 12) };
  }),
);

/** 固定月付预算下，每家流量最多的一档 */
export function budgetRows(budget) {
  return brands.map((b) => {
    const ok = regular(b).filter((p) => p.prices.month <= budget).sort((a, c) => c.gb - a.gb || a.prices.month - c.prices.month)[0];
    return { slug: b.slug, brand: b.name, url: b.url, plan: ok?.name ?? null, gb: ok?.gb ?? null, price: ok?.prices.month ?? null, perGb: ok ? round3(ok.prices.month / ok.gb) : null };
  });
}
/** 固定预算下各家能买到的档位，按流量从多到少排；流量相同按价格从低到高，再按品牌名。预算内没有档位的品牌不在其中 */
export function budgetRanked(budget) {
  return rankSort(budgetRows(budget).filter((r) => r.gb), (r) => r.gb, { desc: true });
}

/** 入门档一年的两种走法：逐月付（首月用码）与直接年付（首单用码） */
export const firstYearRows = brands.map((b) => {
  const e = entryPlan(b);
  const m = e.prices.month, y = e.prices.year ?? null;
  const mFirst = firstOrderPrice(b, e.name, 'month');
  const monthly = round2(m * 11 + mFirst);
  const yFirst = y ? firstOrderPrice(b, e.name, 'year') : null;
  return {
    slug: b.slug, brand: b.name, url: b.url, plan: e.name, gb: e.gb, month: m, year: y, discount: b.coupon.discount, discountText: b.coupon.discountText,
    monthCoupon: couponApplies(b, e.name, 'month'), yearCoupon: y ? couponApplies(b, e.name, 'year') : false,
    monthlyNoCoupon: round2(m * 12), monthly, monthlySavedPct: round2(((m * 12 - monthly) / (m * 12)) * 100),
    yearly: yFirst, yearlySaved: y ? round2(y - yFirst) : null, secondYear: y, newOnly: b.couponScope?.newOnly ?? null,
  };
});

export const couponRows = brands.map((b) => {
  const e = entryPlan(b);
  const s = b.couponScope;
  const cyc = ['month', 'quarter', 'half', 'year'].find((c) => e.prices[c] && couponApplies(b, e.name, c)) ?? null;
  return {
    slug: b.slug, brand: b.name, url: b.url, code: b.coupon.code, discountText: b.coupon.discountText.replace(/（.*$/, ''), discount: b.coupon.discount,
    applies: b.coupon.applies, excludes: b.coupon.excludes, limit: b.coupon.limit,
    scope: !s?.allRegular ? 'entry' : s?.cycles ? 'cycle' : 'all', planCount: s?.plans?.length ?? null, newOnly: s?.newOnly ?? null, once: !!s?.once,
    entry: e.name, exampleCycle: cyc, exampleFull: cyc ? e.prices[cyc] : null, exampleOff: cyc ? firstOrderPrice(b, e.name, cyc) : null,
  };
});

export const refundRows = brands.map((b) => ({
  slug: b.slug, brand: b.name, url: b.url, refund: b.support.refund, refundClass: refundClass(b), refundLabel: REFUND_LABEL[refundClass(b)],
  trial: b.support.trial, trialClass: trialClass(b), trialLabel: TRIAL_LABEL[trialClass(b)],
  payment: b.support.payment, month: b.minMonth.price, monthPlan: b.minMonth.plan, monthGb: b.minMonth.gb,
}));

/**
 * 不限时流量包对比同品牌入门月付。三个比较用的数都用原始价格和流量直接算（D25），
 * 不拿舍入过的 perGb / entryPerGb / perMonth 再相除：
 *   times 流量包每 GB 是入门档每 GB 的几倍 = (包价 × 入门档流量) ÷ (包流量 × 入门档月付)，保留两位小数
 *   thresholdGb 每月用量不超过它时，流量包的月均花费不高于入门档月付 = 入门档月付 × 包流量 ÷ 包价，向下取整
 *   annualThresholdGb 同上，和年付价最低的年付小包比 = 小包年付 × 包流量 ÷ (12 × 包价)，向下取整；没有年付小包为 null
 * entryPerGb 是显示用的舍入值。
 */
const PACK_EPS = 1e-9;
export const packRows = unlimitedPacks.map((u) => {
  const b = bySlug[u.slug];
  const e = entryPlan(b);
  const entryPerGb = round3(e.prices.month / e.gb);
  const ap = annualPacks.filter((a) => a.slug === u.slug).sort((a, c) => a.yearPrice - c.yearPrice)[0];
  return {
    ...u, entryPlan: e.name, entryMonth: e.prices.month, entryPerGb,
    times: Math.round(((u.price * e.gb) / (u.gb * e.prices.month)) * 100 + PACK_EPS) / 100,
    thresholdGb: Math.floor((e.prices.month * u.gb) / u.price + PACK_EPS),
    annualThresholdGb: ap ? Math.floor((ap.yearPrice * u.gb) / (12 * u.price) + PACK_EPS) : null,
  };
});

/**
 * 写明“重置包价格等于月付价”的品牌：超额几个月以内不必升档。
 * maxResets：买重置包严格更省的最多次数（n × 重置价 < 12 × 差价）。
 * tie / tieResets：正好有一个次数让两种做法全年花费相同（n × 重置价 = 12 × 差价，且 n 不超过 12）时，
 *   tie 为 true，tieResets 是这个次数；这一行在页面上要写「持平」，不能写成「超过 maxResets 次就该升档」。
 * tieEveryMonth：持平点正好是 12 次，也就是每月都超时两种做法同价（升档价 = 低档价的两倍）。
 *   这时每月用量在 tieGbFrom 到 tieGbTo 之间两种做法花费相同，超过 tieGbTo 升档更省；
 *   upgradeMoreGb 是持平时升档比「每月重置一次」多出的流量（为负表示更少）。
 */
export const resetRows = brands.filter((b) => b.rules.some((r) => /重置包/.test(r))).flatMap((b) =>
  stepRows.filter((s) => s.slug === b.slug).map((s) => {
    const upgradeYear = round2(s.dPrice * 12);
    const exact = upgradeYear / s.lowerPrice;
    const tieResets = Number.isInteger(round3(exact)) && round3(exact) >= 1 && round3(exact) <= 12 ? round3(exact) : null;
    const tieEveryMonth = tieResets === 12;
    return {
      ...s, resetPrice: s.lowerPrice, upgradeYear,
      // 一年里超额 n 次，买 n 次重置包；n × 重置价 < 12 × 差价 时不必升档
      maxResets: Math.min(12, Math.ceil(exact) - 1), doubleGb: s.lowerGb * 2,
      tie: tieResets != null, tieResets, tieEveryMonth,
      tieGbFrom: tieEveryMonth ? s.lowerGb : null, tieGbTo: tieEveryMonth ? s.lowerGb * 2 : null,
      upgradeMoreGb: tieEveryMonth ? s.upperGb - s.lowerGb * 2 : null,
    };
  }),
);

export const lineRows = brands.map((b) => ({
  slug: b.slug, brand: b.name, url: b.url, line: [b.network.lineType, b.network.lineFeature].filter(Boolean).join('；') || b.network.perRegionLines.join('；'), protocol: b.network.protocol || (/(VLESS|Shadowsocks|Trojan)/.exec(b.network.lineFeature || '') || [''])[0] || '资料未写',
  nodes: `${b.network.nodeCount}${b.network.nodeCountPlus ? '+' : ''}`, multiplier: b.network.multiplier,
}));

export const iosVia = (b) => (/Nextin/.test(b.client.systems) ? 'Nextin' : /官方自研/.test(b.client.systems) ? '官方自研客户端' : '资料列有 iOS');
export const hasRouter = (b) => /路由/.test(b.client.systems + b.client.devices);
export const hasLinux = (b) => /Linux/.test(b.client.systems);

/** 入门档覆盖一整年的三种方式 */
export const yearPlanRows = brands.map((b) => {
  const e = entryPlan(b);
  const ways = costByCycle(e.prices, 12);
  const pack = annualPacks.filter((a) => a.slug === b.slug).sort((a, c) => a.yearPrice - c.yearPrice)[0] ?? null;
  return { slug: b.slug, brand: b.name, url: b.url, plan: e.name, gb: e.gb, monthly12: round2(e.prices.month * 12), year: e.prices.year ?? null, best: ways[0], pack, saved: e.prices.year ? round2(e.prices.month * 12 - e.prices.year) : null, be: e.prices.year ? breakEven(e.prices.month, e.prices.year) : null };
});

export { CYCLES };
