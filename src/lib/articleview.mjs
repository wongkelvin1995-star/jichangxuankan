// 选购札记（/reading/ 下 18 篇文章）用到的派生数据。每篇文章独有的那张表、那个算法都在这里算，
// 页面只负责排版；登记表里带数字的标题和 teaser 也从这里取，保证标题、正文、测试用的是同一个数。
// 约定：凡是「取前几名」都用 takeWithTies，不在并列中间截断；凡是排序都写明第二、第三排序键，和推荐顺序无关。
import {
  brands, bySlug, monthOffers, offers, annualPacks, yuan, round2, round3, rankSort, takeWithTies, zhCmp,
  couponApplies, firstOrderPrice, refundClass, trialClass, REFUND_LABEL, TRIAL_LABEL, checkScore,
  latestSpeedDateText, speedAgeDays, isRecent, speedRecency, speedGroups, refundGroups, trialGroups,
  CYCLES, CYCLE_ORDER, STATS_DATE, RECENT_DAYS, verifyRange,
} from './data.mjs';
import { firstYearRows, couponRows, breakEvenRows, stepRows, packRows, budgetRows, budgetRanked, inPriceOrder, lineRows, resetRows, entryPlan } from './analysis.mjs';

export const N = brands.length;
const names = (list) => list.map((x) => x.name ?? x.brand).join('、');
const uniq = (list) => [...new Set(list)];
const minMax = (list) => ({ min: Math.min(...list), max: Math.max(...list) });
// 约定：倍数、抵平用量、分界用量这类「两个单价相比」的数，一律用原始价格和流量算，
// 不拿已经四舍五入过的每 GB 值再做乘除（那样会差出 0.01 倍或 1 GB，个别行连结论都会反过来）。
const EPS = 1e-9;
/** 两个数相除保留两位小数 */
const ratio2 = (num, den) => Math.round((num / den) * 100 + EPS) / 100;

/** 「20 家都」或「20 家里有 3 家」。后面直接接动词，全数满足时不会写成「20 家里有 20 家」 */
export const countText = (n, total = N) => (n === total ? `${total} 家都` : `${total} 家里有 ${n} 家`);
/** 同上，量词和名词可换：shareText(5, 5, '延迟截图') →「5 份延迟截图都」，shareText(6, 8, '批量测速') →「8 份批量测速里有 6 份」 */
export const shareText = (n, total, noun = '', unit = '份') => (n === total ? `${total} ${unit}${noun}都` : `${total} ${unit}${noun}里有 ${n} ${unit}`);

/** 优惠码的使用限制分三类：newOnly 写明只限新用户或首单｜other 写了别的限制（如「一次性使用」）｜none 资料没有写限制。全站的家数都按这三类数 */
export const couponLimitClass = (b) => (b.couponScope?.newOnly === true ? 'newOnly' : (b.coupon.limit || '').trim() ? 'other' : 'none');
const withLimit = (r) => ({ ...r, limitClass: couponLimitClass(bySlug[r.slug]), limit: (bySlug[r.slug].coupon.limit || '').trim() });
const fyRows = firstYearRows.map(withLimit);

/** 优惠码用在某一档上的一句话说明：折扣 + 能不能用、在哪些周期能用 */
export function couponNote(b, planName) {
  const s = b.couponScope;
  const p = b.plans.cycle.find((x) => x.name === planName);
  const usable = CYCLE_ORDER.filter((c) => p?.prices[c] && couponApplies(b, planName, c));
  const d = b.coupon.discountText.replace(/（.*$/, '');
  if (!usable.length) return '这一档用不了';
  if (s.cycles) return `${d}，${usable.map((c) => CYCLES[c].label).join('、')}可用`;
  if (!s.allRegular) return `${d}，只对这一档有效`;
  return `${d}，全部常规档可用`;
}
/** 最近一次测速的一句话：日期文字 + 距统计基准日的天数；没有测速写「暂无」 */
export const speedNote = (b) => (b.speed.length ? `${latestSpeedDateText(b)}（${speedAgeDays(b)} 天前）` : '暂无');

// ———————————————————————————— 便宜机场：/reading/monthly-around-20/ ————————————————————————————
export const CHEAP_LINE = 20;
export const NEXT_LINE = 25;
const offerRow = (o) => {
  const b = bySlug[o.slug];
  const p = b.plans.cycle.find((x) => x.name === o.plan);
  const cycles = CYCLE_ORDER.filter((c) => p.prices[c]);
  const coupon = couponApplies(b, o.plan, 'month');
  return {
    ...o, b, cycles, cyclesText: cycles.length === 1 ? '只有月付' : cycles.map((c) => CYCLES[c].label).join('、'), monthOnly: cycles.length === 1,
    coupon, first: firstOrderPrice(b, o.plan, 'month'), newOnly: b.couponScope?.newOnly ?? null, once: !!b.couponScope?.once,
    refund: refundClass(b), refundLabel: REFUND_LABEL[refundClass(b)], trial: trialClass(b), trialLabel: TRIAL_LABEL[trialClass(b)],
    hasSpeed: b.speed.length > 0, recent: isRecent(b), speedText: speedNote(b), check: checkScore(b),
  };
};
// 月付从低到高；同价的流量多的在前，再按品牌名
const byPriceThenGb = (a, b) => a.price - b.price || b.gb - a.gb || zhCmp(a.brand, b.brand);
// 流量从多到少；同流量按价格从低到高，再按品牌名
const byGbThenPrice = (a, b) => b.gb - a.gb || a.price - b.price || zhCmp(a.brand, b.brand);
const cheapUnder = monthOffers.filter((o) => o.price <= CHEAP_LINE).sort(byPriceThenGb).map(offerRow);
const cheapNext = monthOffers.filter((o) => o.price > CHEAP_LINE && o.price <= NEXT_LINE).sort(byGbThenPrice).map(offerRow);
const cheapBrands = uniq(cheapUnder.map((o) => o.b));
const priceCount = {};
monthOffers.forEach((o) => { priceCount[o.price] = (priceCount[o.price] || 0) + 1; });
const modeCount = Math.max(...Object.values(priceCount));
export const cheap = {
  /** 月付不超过 20 元的常规周期套餐（限时档不在内） */
  under: cheapUnder,
  /** 月付不超过 20 元的限时档，单独列出，不和常规档混排 */
  limited: offers.filter((o) => o.cycle === 'month' && o.limited && o.price <= CHEAP_LINE).sort(byPriceThenGb),
  /** 月付 20 元以上、25 元以内的常规档，按流量从多到少 */
  next: cheapNext,
  /** 20 家常规档里月付最低的一档（并列时全部带上） */
  lowest: takeWithTies(cheapUnder, 1, (o) => o.price),
  /** 20 元以内流量最多的一档（并列时全部带上） */
  mostGb: takeWithTies([...cheapUnder].sort(byGbThenPrice), 1, (o) => o.gb),
  /** 首单用码后月付不超过 20 元的全部常规档：用码后价格从低到高，同价流量多的在前，再按品牌名 */
  firstUnder: monthOffers.map(offerRow).filter((o) => o.coupon && o.first <= CHEAP_LINE).sort((a, b) => a.first - b.first || b.gb - a.gb || zhCmp(a.brand, b.brand)),
  /** 便宜的代价：20 元以内这几家在资料上少了什么 */
  cost: {
    brands: cheapBrands,
    gbUnder: minMax(cheapUnder.map((o) => o.gb)), gbNext: minMax(cheapNext.map((o) => o.gb)),
    perGbUnder: minMax(cheapUnder.map((o) => o.perGb)), perGbNext: minMax(cheapNext.map((o) => o.perGb)),
    noSpeed: cheapBrands.filter((b) => !b.speed.length), staleSpeed: cheapBrands.filter((b) => b.speed.length && !isRecent(b)), recentSpeed: cheapBrands.filter((b) => isRecent(b)),
    refundYes: cheapBrands.filter((b) => refundClass(b) === 'yes'), refundAsk: cheapBrands.filter((b) => refundClass(b) === 'ask'), refundNo: cheapBrands.filter((b) => refundClass(b) === 'no'),
    monthOnly: cheapUnder.filter((o) => o.monthOnly),
    check: minMax(cheapBrands.map((b) => checkScore(b).ok)),
  },
  /** 原价高于 20 元、首单用码后落到 20 元以内的档位 */
  firstOnly: [],
  /** 25 元以内的档位里，资料按周期档位区分线路的两家各标的是什么（品牌自述，原文照录） */
  tiered: ['tiziyun', 'wuyou'].map((s) => ({ b: bySlug[s], line: bySlug[s].network.lineType, entry: bySlug[s].minMonth })),
  /** 出现次数最多的月付价，以及有几档 */
  mode: { price: +Object.keys(priceCount).find((k) => priceCount[k] === modeCount), count: modeCount, unique: Object.values(priceCount).filter((n) => n === modeCount).length === 1 },
  /** 年付小包折合每月的范围，用来回答「有没有比 20 元更便宜的买法」 */
  packs: { perMonth: minMax(annualPacks.map((a) => a.perMonth)), gb: minMax(annualPacks.map((a) => a.gb)), cheapest: takeWithTies(annualPacks, 1, (a) => a.yearPrice) },
};
cheap.firstOnly = cheap.firstUnder.filter((o) => o.price > CHEAP_LINE);

// ———————————————————————————— 性价比机场：/reading/same-price-traffic/ ————————————————————————————
// 全站对「性价比」只用一个定义：每 GB 多少钱 = 常规档月付原价 ÷ 每月流量。
// 另外三个数只是同一件事的不同看法：固定预算能买多少流量、年付首单用码后的首年每 GB、同单价时资料能核对几项。
export const BUDGETS = [25, 50, 100];
const valueTables = BUDGETS.map((x) => budgetRows(x));
const valueRanked = BUDGETS.map((x) => budgetRanked(x));
// 对照表的行序：按 ¥25 一列的流量从多到少；¥25 以内没有档位的品牌排在后面，按 ¥50 一列，以此类推
const valueOrder = uniq(valueRanked.flatMap((t) => t.map((r) => r.slug)));
const perGbSorted = rankSort(monthOffers, (o) => o.perGb);
const firstYearPerGb = (b, p) => (p.prices.year ? round3(firstOrderPrice(b, p.name, 'year') / 12 / p.gb) : null);
const valueRow = (o) => {
  const b = bySlug[o.slug];
  const p = b.plans.cycle.find((x) => x.name === o.plan);
  return { ...o, b, year: p.prices.year ?? null, yearFirst: p.prices.year ? firstOrderPrice(b, p.name, 'year') : null, yearCoupon: p.prices.year ? couponApplies(b, p.name, 'year') : false, firstYearPerGb: firstYearPerGb(b, p), check: checkScore(b), couponNote: couponNote(b, o.plan), speedText: speedNote(b), refundLabel: REFUND_LABEL[refundClass(b)] };
};
// 同价同量：月付价和每月流量都相同的档位，至少 3 家才成组
const sameKey = {};
monthOffers.forEach((o) => { (sameKey[`${o.price}|${o.gb}`] ||= []).push(o); });
const sameGroups = Object.values(sameKey).filter((g) => new Set(g.map((o) => o.slug)).size >= 3)
  .map((g) => ({ price: g[0].price, gb: g[0].gb, perGb: g[0].perGb, rows: g.map(valueRow).sort((a, b) => (a.year ?? Infinity) - (b.year ?? Infinity) || zhCmp(a.brand, b.brand)) }))
  .sort((a, b) => a.price - b.price || a.gb - b.gb);
export const value = {
  tables: valueTables, ranked: valueRanked,
  /** 三档预算对照表的行：每行一家，cols 是三档预算下流量最多的一档 */
  rows: valueOrder.map((slug) => ({ slug, brand: bySlug[slug].name, url: bySlug[slug].url, cols: valueTables.map((t) => t.find((r) => r.slug === slug)) })),
  /** 预算内没有月付档位的品牌 */
  none: valueTables.map((t) => t.filter((r) => !r.gb)),
  /** 每档预算流量最多的三家（并列全带上）、流量最少的（并列全带上） */
  topGb: valueRanked.map((t) => takeWithTies(t, 3, (r) => r.gb)),
  leastGb: valueRanked.map((t) => t.filter((r) => r.gb === t[t.length - 1].gb)),
  /** 每档预算内每 GB 最低的三档（并列全带上）。和「流量最多」不是同一批 */
  topPerGb: BUDGETS.map((x) => takeWithTies(rankSort(monthOffers.filter((o) => o.price <= x), (o) => o.perGb), 3, (o) => o.perGb)),
  /** 全部常规月付档里每 GB 最低的 10 档（并列全带上） */
  perGbTop: takeWithTies(perGbSorted, 10, (o) => o.perGb).map(valueRow),
  perGb: minMax(monthOffers.map((o) => o.perGb)),
  offerCount: monthOffers.length,
  /** 每 GB 最高的那一档（并列全带上）和其余各档的上限。最高的一档若是资料单独标了线路的特殊档，范围要分开交代 */
  perGbHigh: (() => {
    const max = Math.max(...monthOffers.map((o) => o.perGb));
    const rest = monthOffers.filter((o) => o.perGb !== max);
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // 品牌线路说明里点名这一档的那半句，如「顶级专线·钻石无忧链接为 IEPL 专线」里的「IEPL 专线」；没有点名就是空串
    const lineNote = (o) => ((bySlug[o.slug].network.lineType || '').match(new RegExp(`${esc(o.plan)}为([^，；。）]+)`)) || [])[1]?.trim() || '';
    return { max, offers: monthOffers.filter((o) => o.perGb === max).map((o) => ({ ...o, lineNote: lineNote(o) })), restCount: rest.length, restMax: Math.max(...rest.map((o) => o.perGb)) };
  })(),
  sameGroups,
  /** 举例用：¥100 预算内流量最多的那一家，在三档预算下各买到什么 */
  ladder: BUDGETS.map((x, i) => valueTables[i].find((r) => r.slug === valueRanked[2][0].slug)),
};
// 预算加上去以后，同一家买到的流量和每 GB 怎么变：只看三档预算内都有档位的品牌
const valueFull = value.rows.filter((r) => r.cols.every((c) => c?.gb));
value.trend = {
  full: valueFull,
  /** ¥50 预算买到的流量至少是 ¥25 预算的两倍 */
  doubled: valueFull.filter((r) => r.cols[1].gb >= r.cols[0].gb * 2),
  /** 三档预算下每 GB 一档比一档低 */
  falling: valueFull.filter((r) => r.cols[0].perGb > r.cols[1].perGb && r.cols[1].perGb > r.cols[2].perGb),
  /** 至少有一次：预算高一档，买到的那一档每 GB 反而更高 */
  rising: valueFull.filter((r) => r.cols[1].perGb > r.cols[0].perGb || r.cols[2].perGb > r.cols[1].perGb),
};

// ———————————————————————————— 退款与试用：/reading/refund-and-trial/ ————————————————————————————
const REFUND_ORDER = ['yes', 'no', 'ask'];
export const refund = {
  /** 20 家条款原文，按归类分组（写明支持、写明不退、需问客服），组内按品牌名 */
  rows: brands.map((b) => ({
    slug: b.slug, brand: b.name, url: b.url, refund: b.support.refund, refundClass: refundClass(b), refundLabel: REFUND_LABEL[refundClass(b)],
    trial: b.support.trial, trialClass: trialClass(b), trialLabel: TRIAL_LABEL[trialClass(b)], payment: b.support.payment, hours: b.support.hours || '资料未写',
  })).sort((a, b) => REFUND_ORDER.indexOf(a.refundClass) - REFUND_ORDER.indexOf(b.refundClass) || zhCmp(a.brand, b.brand)),
  groups: refundGroups, trial: trialGroups,
  /** 最低月付最低的三家（并列全带上），口径是常规档 */
  cheapest: takeWithTies(rankSort(brands.map((b) => ({ brand: b.name, url: b.url, price: b.minMonth.price, plan: b.minMonth.plan, gb: b.minMonth.gb })), (r) => r.price), 3, (r) => r.price),
  /** 第一种付款方式里没有微信的品牌 */
  noWechat: brands.filter((b) => !/微信/.test(b.support.payment.split('；')[0])),
  noHours: brands.filter((b) => !b.support.hours),
  /** 订阅链接要找客服拿的品牌 */
  subAsk: brands.filter((b) => /客服/.test(b.client.subscription)),
};

// ———————————————————————————— 优惠码：/reading/coupon-fine-print/ ————————————————————————————
/** 某一类非常规套餐（年付小包、不限时流量包）能不能用码：excluded 资料点名不适用｜all 资料写全部套餐｜outOfScope 适用范围里本来就没有它 */
const offCycleCoupon = (b, packs, extra) => {
  if (!packs.length) return null;
  const ex = b.coupon.excludes || '';
  if (packs.some((p) => ex.includes(p.name)) || (extra && extra.test(ex))) return 'excluded';
  if (/(所有|全部)套餐/.test(b.coupon.applies)) return 'all';
  return 'outOfScope';
};
export const PACK_COUPON_LABEL = { excluded: '资料写明不适用', all: '资料写的是全部套餐', outOfScope: '不在码的适用范围里' };
export const packCouponClass = (b) => offCycleCoupon(b, b.plans.annualPack, null);
export const unlimitedCouponClass = (b) => offCycleCoupon(b, b.plans.unlimited, /不限时|流量包|永久套餐/);
const SCOPE_ORDER = ['all', 'cycle', 'entry'];
const couponSorted = [...couponRows].sort((a, b) => SCOPE_ORDER.indexOf(a.scope) - SCOPE_ORDER.indexOf(b.scope) || a.discount - b.discount || zhCmp(a.brand, b.brand));
const byDiscount = {};
couponRows.forEach((r) => { (byDiscount[r.discountText] ||= []).push(r.brand); });
const withPack = brands.filter((b) => b.plans.annualPack.length);
export const coupon = {
  /** 20 家优惠码：按适用范围分组（全部常规档、限付款周期、只限指定档位），组内按折扣从大到小、再按品牌名 */
  rows: couponSorted,
  all: couponSorted.filter((r) => r.scope === 'all'), cycle: couponSorted.filter((r) => r.scope === 'cycle'), entry: couponSorted.filter((r) => r.scope === 'entry'),
  /** 只限指定档位的那几家，限的是不是都是最低月付那一档 */
  entryAllLowest: couponSorted.filter((r) => r.scope === 'entry').every((r) => r.planCount === 1 && bySlug[r.slug].couponScope.plans[0] === bySlug[r.slug].minMonth.plan),
  byDiscount: Object.entries(byDiscount).map(([text, list]) => ({ text, count: list.length })).sort((a, b) => a.text.localeCompare(b.text)),
  discount: minMax(couponRows.map((r) => r.discount)),
  /** 使用限制三类：写明只限新用户或首单、写了别的限制（如「一次性使用」）、资料没有写限制。三类加起来是全部品牌 */
  newOnly: couponSorted.filter((r) => couponLimitClass(bySlug[r.slug]) === 'newOnly'),
  otherLimit: couponSorted.filter((r) => couponLimitClass(bySlug[r.slug]) === 'other'),
  unknownLimit: couponSorted.filter((r) => couponLimitClass(bySlug[r.slug]) === 'none'),
  once: couponSorted.filter((r) => r.once),
  /** 入门档用码后的价格：按用码后的金额从低到高，同价按品牌名；这一档用不了码的排在最后 */
  entryRows: [...couponRows].sort((a, b) => (a.exampleOff ?? Infinity) - (b.exampleOff ?? Infinity) || zhCmp(a.brand, b.brand)),
  /** 年付小包能不能用码，三类各有哪些品牌 */
  pack: {
    total: withPack.length,
    excluded: withPack.filter((b) => packCouponClass(b) === 'excluded'),
    all: withPack.filter((b) => packCouponClass(b) === 'all'),
    outOfScope: withPack.filter((b) => packCouponClass(b) === 'outOfScope'),
    cycleOnly: withPack.filter((b) => packCouponClass(b) === 'outOfScope' && !b.couponScope.plans),
    onePlan: withPack.filter((b) => packCouponClass(b) === 'outOfScope' && b.couponScope.plans),
  },
};

// ———————————————————————————— 年付小包：/reading/annual-under-100/ ————————————————————————————
export const PACK_LINE = 100;
// 年付小包的刷新方式，两处都算「资料写明了这一档怎么刷新」：
//   note 小包自己的备注里写了（「每月自动刷新」）
//   rule 备注没写，但品牌的流量规则里有半句点名了这一档（神行云「年付特惠版从购买日起每 30 天自动刷新流量」）
// 不点名套餐的通用规则（「每 30 天刷新流量」）和只说周期套餐的规则不算：它们没有说小包是不是一样，页面上写「没有单独写」，不写「资料未写」。
const REFRESH = /刷新|重置/;
const NO_REFRESH = /不(?:按周期)?(?:刷新|重置)/;
export const packRefresh = (a) => {
  const own = (a.note || '').split('；').map((t) => t.trim()).find((t) => REFRESH.test(t) && !NO_REFRESH.test(t));
  if (own) return { from: 'note', text: own, quote: own };
  // 规则里点名的写法：小包全名，或全名里「·」后面的款名（「神行·年付特惠版」在规则里写作「年付特惠版」）
  const called = uniq([a.name, a.name.split('·').pop()]).filter((n) => n.length >= 2);
  for (const rule of bySlug[a.slug].rules) for (const part of rule.split('；').map((t) => t.trim())) {
    if (!REFRESH.test(part) || NO_REFRESH.test(part)) continue;
    const hit = called.find((n) => part.includes(n));
    if (hit) return { from: 'rule', text: part.slice(part.indexOf(hit) + hit.length).replace(/^套餐/, ''), quote: part };
  }
  return null;
};
const packRow = (a) => {
  const b = bySlug[a.slug];
  return { ...a, b, refresh: packRefresh(a), couponClass: packCouponClass(b), couponLabel: PACK_COUPON_LABEL[packCouponClass(b)], entryMonth: b.minMonth.price, entryGb: b.minMonth.gb, entryPlan: b.minMonth.plan, months: round2(a.yearPrice / b.minMonth.price), gbShare: Math.round((a.gb / b.minMonth.gb) * 100) };
};
const packUnder = annualPacks.filter((a) => a.yearPrice <= PACK_LINE).map(packRow);
export const annual = {
  /** 一年不超过 100 元的年付小包：年付价从低到高，同价按每月流量从多到少，再按品牌名（annualPacks 的顺序） */
  under: packUnder,
  over: annualPacks.filter((a) => a.yearPrice > PACK_LINE).map(packRow),
  total: annualPacks.length,
  brandsWith: withPack, none: brands.filter((b) => !b.plans.annualPack.length),
  cheapest: takeWithTies(packUnder, 1, (a) => a.yearPrice),
  mostGb: takeWithTies([...packUnder].sort((a, b) => b.gb - a.gb || a.yearPrice - b.yearPrice || zhCmp(a.brand, b.brand)), 1, (a) => a.gb),
  lowestPerGb: takeWithTies(rankSort(packUnder, (a) => a.perGb, { price: (a) => a.yearPrice }), 1, (a) => a.perGb),
  perMonth: minMax(packUnder.map((a) => a.perMonth)), gb: minMax(packUnder.map((a) => a.gb)), price: minMax(annualPacks.map((a) => a.yearPrice)),
  /** 小包年费相当于同品牌入门月付档几个月的钱 */
  months: minMax(packUnder.map((a) => a.months)),
  withLine: packUnder.filter((a) => a.qualifier),
  /** 资料写明了这一档刷新方式的小包（备注里写的，或流量规则里点名的），和没有单独写的 */
  refresh: packUnder.filter((a) => a.refresh),
  noRefresh: packUnder.filter((a) => !a.refresh),
};

// ———————————————————————————— 首月优惠：/reading/first-order-vs-yearly/ ————————————————————————————
// 这一页独有的算法：先月付试一个月（码用在月付上），再转年付（原价），和直接首单年付用码相比，头一笔年付之前多付多少。
// 首年、次年各付多少的对照表在 /reading/renewal-vs-first-order/，这里不重复。
export const firstOrder = {
  rows: inPriceOrder(fyRows.map((r) => {
    const mFirst = r.monthCoupon ? round2(r.month * r.discount) : r.month;
    const monthSaved = round2(r.month - mFirst);
    return {
      ...r, mFirst, monthSaved,
      /** 先月付一个月（用码）再年付（原价），13 个月一共付多少 */
      tryThenYear: r.year ? round2(mFirst + r.year) : null,
      /** 比直接首单年付（用码，12 个月）多付多少：多出来的是 1 个月的使用期和一次反悔机会 */
      tryCost: r.year ? round2(mFirst + r.year - r.yearly) : null,
      /** 码用在年付上省的钱是用在月付上的几倍 */
      times: r.year && r.monthCoupon && r.yearCoupon ? round2(r.yearlySaved / monthSaved) : null,
    };
  })),
  /** 首月用码摊到全年省几个百分点，按折扣分 */
  pctByDiscount: uniq(firstYearRows.filter((r) => r.monthCoupon).map((r) => r.discount)).sort().map((d) => ({ discount: d, text: firstYearRows.find((r) => r.discount === d).discountText.replace(/（.*$/, ''), pct: firstYearRows.find((r) => r.monthCoupon && r.discount === d).monthlySavedPct })),
};
firstOrder.monthOk = firstOrder.rows.filter((r) => r.monthCoupon);
firstOrder.pct = minMax(firstOrder.monthOk.map((r) => r.monthlySavedPct));
firstOrder.tryCost = minMax(firstOrder.rows.filter((r) => r.tryCost != null).map((r) => r.tryCost));
firstOrder.yearOnly = firstOrder.rows.filter((r) => !r.monthCoupon && r.yearCoupon);
firstOrder.monthOnly = firstOrder.rows.filter((r) => r.monthCoupon && r.year && !r.yearCoupon);
firstOrder.noYear = firstOrder.rows.filter((r) => !r.year);
// 优惠码使用限制的三类（口径同 coupon-fine-print）：只限新用户或首单、写了别的限制、资料没有写限制
firstOrder.newOnly = firstOrder.rows.filter((r) => r.limitClass === 'newOnly');
firstOrder.otherLimit = firstOrder.rows.filter((r) => r.limitClass === 'other');
firstOrder.noLimit = firstOrder.rows.filter((r) => r.limitClass === 'none');

// ———————————————————————————— 续费：/reading/renewal-vs-first-order/ ————————————————————————————
const renewalRows = rankSort(
  fyRows.filter((r) => r.year).map((r) => {
    const gap = r.yearCoupon ? round2(r.year - r.yearly) : 0;
    return { ...r, gap, /** 第二年多付的钱相当于几个月的月付 */ gapMonths: round2(gap / r.month), /** 第二年比第一年贵百分之几 */ gapPct: r.yearly ? Math.round((gap / r.yearly) * 1000) / 10 : 0 };
  }),
  (r) => r.gap, { desc: true, price: (r) => r.year },
);
export const renewal = {
  /** 入门档年付第一年与第二年：按第二年多付的金额从多到少，同额按年付价从低到高，再按品牌名 */
  rows: renewalRows,
  maxGap: takeWithTies(renewalRows, 1, (r) => r.gap),
  zeroGap: renewalRows.filter((r) => r.gap === 0),
  /** 优惠码使用限制的三类，口径同 coupon-fine-print：newOnly 只限新用户或首单｜otherLimit 写了别的限制（如大佬云「一次性使用」）｜unknown 资料没有写限制 */
  newOnly: fyRows.filter((r) => r.limitClass === 'newOnly'), otherLimit: fyRows.filter((r) => r.limitClass === 'other'), unknown: fyRows.filter((r) => r.limitClass === 'none'),
  gapMonths: minMax(renewalRows.filter((r) => r.gap > 0).map((r) => r.gapMonths)),
  noYear: firstYearRows.filter((r) => !r.year),
};

// ———————————————————————————— 提前停用：/reading/annual-stop-early/ ————————————————————————————
export const STOP_AT = 6;
const stopRows = rankSort(breakEvenRows.map((r) => ({ ...r, /** 年付后只用 6 个月就停，比逐月付多花多少 */ stopCost: round2(r.year - r.month * STOP_AT) })), (r) => r.ratio, { price: (r) => r.year });
const stopDist = {};
stopRows.forEach((r) => { stopDist[r.months] = (stopDist[r.months] || 0) + 1; });
export const stopEarly = {
  /** 全部有年付价的常规档：按「年付相当于几个月月付」从低到高，同值按年付价从低到高，再按品牌名 */
  rows: stopRows,
  low: takeWithTies(stopRows, 1, (r) => r.ratio), high: stopRows.filter((r) => r.ratio === stopRows[stopRows.length - 1].ratio),
  ratio: minMax(stopRows.map((r) => r.ratio)), stopCost: minMax(stopRows.map((r) => r.stopCost)),
  dist: Object.keys(stopDist).map(Number).sort((a, b) => a - b).map((m) => ({ months: m, count: stopDist[m] })),
  over10: stopRows.filter((r) => r.ratio > 10).length,
  /** 资料里出现两年付或三年付的品牌：列了价格的，或在长周期说明里提到的 */
  longCycle: brands.filter((b) => b.cyclesOffered.includes('year2') || b.cyclesOffered.includes('year3') || (b.plans.longNotes || []).some((t) => /[两二]年付|三年付/.test(t))),
  /** 其中价目表列出了两年付或三年付金额的品牌（其余的只在长周期说明里提到，没有列金额） */
  longCyclePriced: brands.filter((b) => b.cyclesOffered.includes('year2') || b.cyclesOffered.includes('year3')),
  founded2026: brands.filter((b) => /2026/.test(b.founded || '')),
  earliest: Math.min(...brands.map((b) => +(b.founded || '').match(/\d{4}/)?.[0]).filter(Boolean)),
  packPrice: minMax(annualPacks.map((a) => a.yearPrice)),
};

// ———————————————————————————— 复核清单：/reading/plan-change-recheck/ ————————————————————————————
export const recheck = {
  asOf: STATS_DATE, days: RECENT_DAYS,
  /** 有测速的品牌，最近一次测速距统计基准日的天数：从近到远，同天数按品牌名 */
  ages: brands.filter((b) => b.speed.length).map((b) => ({ b, brand: b.name, url: b.url, text: latestSpeedDateText(b), days: speedAgeDays(b), recent: isRecent(b) })).sort((a, c) => a.days - c.days || zhCmp(a.brand, c.brand)),
  recent: speedRecency.recent, stale: speedRecency.stale, none: speedRecency.none,
};

// ———————————————————————————— 升一档：/reading/one-more-gb/ ————————————————————————————
const upgradeRows = rankSort(stepRows, (r) => r.perGb, { price: (r) => r.dPrice }).map((r) => {
  // 升档多付的钱，要多用掉多少 GB，摊下来才不高于低档位自己的每 GB 价格。
  // 多付的钱 ÷ (低档月付 ÷ 低档流量)，用原始价格算再向上取整；不用舍入过的 lowerPerGb
  const evenGb = Math.ceil((r.dPrice * r.lowerGb) / r.lowerPrice - EPS);
  return { ...r, evenGb, evenOk: evenGb <= r.dGb, evenPct: Math.round((evenGb / r.dGb) * 100) };
});
export const upgrade = {
  /** 相邻两档的升档成本：按每多 1 GB 的成本从低到高，同值按每月多付的金额从低到高，再按品牌名 */
  rows: upgradeRows,
  cheapest: takeWithTies(upgradeRows, 1, (r) => r.perGb), priciest: upgradeRows.filter((r) => r.perGb === upgradeRows[upgradeRows.length - 1].perGb),
  perGb: minMax(upgradeRows.map((r) => r.perGb)),
  /** 每多 1 GB 的成本严格低于低档位自己的每 GB 价格（按原始价格比） */
  cheaperThanBase: upgradeRows.filter((r) => r.dPrice * r.lowerGb < r.lowerPrice * r.dGb - EPS).length,
  /** 多出来的流量全用掉也抵不平的组 */
  notOk: upgradeRows.filter((r) => !r.evenOk),
  /** 抵不平，但表里两列单价四舍五入到 0.001 元后看着相同的组：页面要单独交代，免得读者以为算错了 */
  closeCall: upgradeRows.filter((r) => !r.evenOk && r.perGb === r.lowerPerGb),
  /** 资料写明「未用完的流量不结转」的品牌 */
  noCarry: brands.filter((b) => b.rules.some((r) => /不结转/.test(r))),
  /** 资料写明可以叠加流量包的品牌 */
  overlay: brands.filter((b) => b.rules.some((r) => /叠加/.test(r))),
};

// ———————————————————————————— 临时超额：/reading/overage-vs-upgrade/ ————————————————————————————
export const SMALL_PACK_GB = 150;
const smallPacks = rankSort(packRows.filter((p) => p.gb <= SMALL_PACK_GB), (p) => p.perGb);
export const overage = {
  /** 150 GB 以内的不限时流量包里每 GB 最低的 5 档，并列全带上 */
  cheapPacks: takeWithTies(smallPacks, 5, (p) => p.perGb),
  smallPackCount: smallPacks.length,
};

// ———————————————————————————— 不限时流量包：/reading/no-expiry-packs/ ————————————————————————————
const withUnlimited = brands.filter((b) => b.plans.unlimited.length);
// analysis.mjs 的 packRows 现在也按原始价格算 times、thresholdGb、annualThresholdGb，和这里逐行相同。
// 这里保留同一套算法，页面和登记表标题只用这里的值：
//   倍数 = (流量包价格 ÷ 流量包流量) ÷ (入门档月付 ÷ 入门档每月流量)
//   分界用量 = 入门档月付 ÷ 流量包每 GB 价格，向下取整
//   和年付小包比的分界用量 = 小包折合每月 ÷ 流量包每 GB 价格，向下取整
const expiryRows = packRows.map((r) => {
  const b = bySlug[r.slug];
  const e = entryPlan(b);
  const ap = annualPacks.filter((a) => a.slug === r.slug).sort((a, c) => a.yearPrice - c.yearPrice)[0];
  return {
    ...r, entryGb: e.gb,
    times: ratio2(r.price * e.gb, r.gb * e.prices.month),
    thresholdGb: Math.floor((e.prices.month * r.gb) / r.price + EPS),
    annualThresholdGb: ap ? Math.floor((ap.yearPrice * r.gb) / (12 * r.price) + EPS) : null,
  };
});
const nearOne = expiryRows.filter((r) => r.perGb >= 0.95 && r.perGb <= 1.05);
export const noExpiry = {
  /** 全部不限时流量包：按每 GB 从低到高，同价按总价从低到高，再按品牌名 */
  rows: rankSort(expiryRows, (r) => r.perGb),
  /** 线路说明里单独提到不限时包或永久套餐的品牌 */
  lineNoted: brands.filter((b) => /不限时|永久/.test(b.network.lineType || '')),
  /** 流量规则里写了「不过期」的原话 */
  neverExpire: brands.flatMap((b) => b.rules.filter((r) => /不过期/.test(r)).map((r) => ({ brand: b.name, rule: r }))),
  brandsWith: withUnlimited, none: brands.filter((b) => !b.plans.unlimited.length),
  perGb: minMax(expiryRows.map((r) => r.perGb)), times: minMax(expiryRows.map((r) => r.times)),
  /** 分界用量：每月用量低于它，流量包的月均成本才低于同品牌入门月付档 */
  threshold: minMax(expiryRows.map((r) => r.thresholdGb)),
  maxThreshold: expiryRows.filter((r) => r.thresholdGb === Math.max(...expiryRows.map((x) => x.thresholdGb))),
  nearOne: nearOne.length ? { count: nearOne.length, ...minMax(nearOne.map((r) => r.thresholdGb)) } : null,
  coupon: {
    excluded: withUnlimited.filter((b) => unlimitedCouponClass(b) === 'excluded'),
    all: withUnlimited.filter((b) => unlimitedCouponClass(b) === 'all'),
    outOfScope: withUnlimited.filter((b) => unlimitedCouponClass(b) === 'outOfScope'),
  },
  deviceLimited: uniq(expiryRows.filter((r) => /限 \d 台/.test(r.note || '')).map((r) => r.brand)),
  renew: expiryRows.filter((r) => /续费|重置/.test(r.note || '')),
  /** 成立于 2025 年或之后的品牌 */
  young: brands.filter((b) => +((b.founded || '').match(/\d{4}/) || [0])[0] >= 2025),
};

// ———————————————————————————— 倍率：/reading/rate-multiplier-traffic/ ————————————————————————————
const multLimited = brands.filter((b) => /未列|常规|周期套餐/.test(b.network.multiplier || ''));
export const multiplier = {
  /** 倍率说明带了套餐范围的品牌（只对某些档位写了 1 倍） */
  limited: multLimited,
  /** 不带范围、直接写全节点 1 倍的品牌 */
  plain: brands.filter((b) => !multLimited.includes(b) && /1(\.0)?\s*x/i.test(b.network.multiplier || '')),
  none: brands.filter((b) => !multLimited.includes(b) && !/1(\.0)?\s*x/i.test(b.network.multiplier || '')),
};

// ———————————————————————————— 晚高峰：/reading/evening-peak-evidence/ ————————————————————————————
export const peakHour = (t) => parseInt(((t || '').match(/(\d{2}):\d{2}/) || [])[1] ?? '-1', 10);
/** 本文的口径：20:00 到 23:59 之间开始的测试算晚高峰 */
export const isPeak = (h) => h >= 20 && h <= 23;
export const dayBand = (h) => (h < 6 ? '凌晨' : h < 12 ? '上午' : h < 18 ? '下午' : h < 20 ? '傍晚' : '晚高峰');
const miaoko = speedGroups.miaoko.map((b) => { const s = b.speed.find((x) => x.type === 'brand-miaoko'); const reg = (n) => s.regions.find((r) => r.region === n) ?? null; return { b, s, h: peakHour(s.time), hk: reg('香港'), us: reg('美国'), days: speedAgeDays(b) }; })
  // 按测试时间先后
  .sort((a, c) => (a.s.time < c.s.time ? -1 : a.s.time > c.s.time ? 1 : zhCmp(a.b.name, c.b.name)));
const latencyShots = speedGroups.latency.map((b) => { const s = b.speed.find((x) => x.type === 'client-latency'); return { b, s, h: peakHour(s.band) }; })
  // 按测试时段从早到晚
  .sort((a, c) => a.h - c.h || zhCmp(a.b.name, c.b.name));
export const peak = {
  g1: miaoko, g1Peak: miaoko.filter((x) => isPeak(x.h)), g1Off: miaoko.filter((x) => !isPeak(x.h)),
  g2: latencyShots, g2Peak: latencyShots.filter((x) => isPeak(x.h)),
  /** 批量测速用的线路和工具（8 份是不是同一条线路） */
  lines: uniq(miaoko.map((x) => x.s.line)), tools: uniq(miaoko.map((x) => x.s.tool)),
};

// ———————————————————————————— 延迟与带宽：/reading/latency-is-not-speed/ ————————————————————————————
const ipRows = speedGroups.ipcheck.map((b) => ({ b, s: b.speed.find((x) => x.type === 'owner-ipcheck'), l: b.speed.find((x) => x.type === 'client-latency') ?? null }))
  // 按测试时间先后
  .sort((a, c) => (a.s.time < c.s.time ? -1 : a.s.time > c.s.time ? 1 : 0));
const shotRegions = latencyShots.flatMap((x) => x.s.regions.filter((r) => r.avgMs != null).map((r) => ({ brand: x.b.name, ...r })));
const regionAvg = (name) => { const l = shotRegions.filter((r) => r.region === name).map((r) => r.avgMs); return l.length ? { count: l.length, ...minMax(l) } : null; };
export const latency = {
  ip: ipRows,
  /** 测速资料只有客户端延迟截图的品牌 */
  latencyOnly: speedGroups.latency.filter((b) => !b.speed.some((s) => s.type !== 'client-latency')),
  shots: latencyShots,
  /** 延迟截图里各地区平均延迟的范围 */
  asia: (() => { const l = shotRegions.filter((r) => r.region !== '美国').map((r) => r.avgMs); return { ...minMax(l) }; })(),
  us: regionAvg('美国'),
};

// ———————————————————————————— 线路类型：/reading/line-types/ ————————————————————————————
// 「原生 IP」「家宽 IP」这类词在资料里出现在两个地方。两处有重复的品牌，页面上分两句写、不相加；
// 各家的原话照录（微风网络写的是「住宅 IP」，不替它归到「原生」或「家宽」里）。
const IP_WORD = /原生|家宽|住宅/;
/** 套餐名称、线路标注或备注里写到这类词的档位：clause 是点到这个词的那半句原文；词在套餐名里的 clause 为空 */
const ipPlans = brands.flatMap((b) => [...b.plans.cycle, ...b.plans.annualPack, ...b.plans.unlimited, ...b.plans.dedicated]
  .filter((p) => IP_WORD.test(`${p.name}${p.qualifier || ''}${p.note || ''}`))
  .map((p) => ({ b, brand: b.name, url: b.url, plan: p.name, clause: IP_WORD.test(p.name) ? '' : [p.qualifier || '', p.note || ''].join('，').split(/[，、；]/).map((t) => t.trim()).find((t) => IP_WORD.test(t)) || '' })));
/** 品牌页「流媒体与 AI」一栏的 IP 说明，按原文分组：原文相同的品牌并在一起，家数多的在前 */
const ipNoteBrands = brands.filter((b) => (b.media?.ipNote || '').trim());
const ipNotes = uniq(ipNoteBrands.map((b) => b.media.ipNote.trim())).map((text) => ({ text, brands: ipNoteBrands.filter((b) => b.media.ipNote.trim() === text) }))
  .sort((a, b) => b.brands.length - a.brands.length || zhCmp(a.brands[0].name, b.brands[0].name));
export const lineTypes = {
  ipPlans, ipPlanBrands: uniq(ipPlans.map((x) => x.b)), ipNotes, ipNoteBrands,
  /** 品牌方批量测速里，香港节点的 TLS 延迟中位数 */
  hkTls: miaoko.filter((x) => x.hk).map((x) => ({ brand: x.b.name, tlsMs: x.hk.tlsMs })).sort((a, b) => a.tlsMs - b.tlsMs || zhCmp(a.brand, b.brand)),
  /** 逐地区写了线路的品牌 */
  perRegion: brands.filter((b) => (b.network.perRegionLines || []).length > 0),
};

// ———————————————————————————— 套餐形态：/reading/plan-forms-differences/ ————————————————————————————
// 设备数一行的三种写法，互不重叠：
//   split 按套餐类型给了不同的数（周期套餐不限、流量包限几台）
//   scoped 写了不限，但前面带着范围（「常规周期套餐不限…」），别的套餐形态没有提
//   plain 直接写不限，或写的是全部套餐不限
const devSplit = brands.filter((b) => /限 \d/.test(b.client.devices || '') || b.plans.unlimited.some((u) => /限 \d 台/.test(u.note || '')));
const devScoped = brands.filter((b) => !devSplit.includes(b) && /(常规|周期)套餐不限/.test(b.client.devices || ''));
const devPlain = brands.filter((b) => !devSplit.includes(b) && !devScoped.includes(b) && /不限/.test(b.client.devices || ''));
/** 某品牌除常规周期套餐以外还有哪几种套餐形态 */
const otherForms = (b) => [b.plans.annualPack.length && '年付小包', b.plans.unlimited.length && '不限时流量包', b.plans.dedicated.length && '定制线路'].filter(Boolean);
/** 这些形态的备注里有没有提到设备数（没提才能写「资料未写」） */
const otherFormsSilent = (b) => [...b.plans.annualPack, ...b.plans.unlimited, ...b.plans.dedicated].every((x) => !/设备|限 \d 台/.test(JSON.stringify(x)));
export const forms = {
  devicesPlain: devPlain,
  /** 带范围的不限：others 是它另有的套餐形态，silent 为 true 表示这些形态的设备数资料没有写 */
  devicesScoped: devScoped.map((b) => ({ b, name: b.name, url: b.url, text: b.client.devices, others: otherForms(b), silent: otherFormsSilent(b) })),
  /** 设备数一行写不出归类的品牌（三类都不是），正常应为空 */
  devicesOther: brands.filter((b) => !devSplit.includes(b) && !devScoped.includes(b) && !devPlain.includes(b)),
  /** 资料对年付小包单独标了线路的档位：按年付价从低到高（annualPacks 的顺序） */
  packLine: annualPacks.filter((a) => a.qualifier).map((a) => ({ a, b: bySlug[a.slug] })),
  /** 四种形态都有的品牌 */
  all4: brands.filter((b) => b.plans.cycle.length && b.plans.annualPack.length && b.plans.unlimited.length && b.plans.dedicated.length),
  /** 设备数一行出现「不限」二字的品牌（含带范围的和按套餐区分的；页面上的家数用 devicesPlain / devicesScoped / devicesSplit） */
  devicesUnlimited: brands.filter((b) => /不限/.test(b.client.devices || '')),
  /** 设备数按套餐类型区分的品牌 */
  devicesSplit: devSplit,
  /** 全部年付小包里，资料写明了这一档刷新方式的（口径同 annual.refresh：备注里写的，或流量规则里点名的），和没有单独写的 */
  refresh: annualPacks.map(packRow).filter((a) => a.refresh),
  noRefresh: annualPacks.map(packRow).filter((a) => !a.refresh),
  /** 资料列出了优惠码不适用范围的品牌 */
  couponEx: brands.filter((b) => b.coupon.excludes),
  /** 按档位或套餐类型分线路的三家，正文是手写的，资料改动时由页面里的 mustHave 拦住 */
  tieredSlugs: ['wuyou', 'tiziyun', 'guangsu'],
  latencySources: latencyShots.map((x) => ({ brand: x.b.name, source: x.s.source || '' })),
};

// ———————————————————————————— 登记表用的数字（标题、teaser） ————————————————————————————
export const meta = {
  cheapCount: cheap.under.length, cheapGb: minMax(cheap.under.map((o) => o.gb)),
  stopRatio: stopEarly.ratio, tryCost: firstOrder.tryCost,
  maxGap: renewal.maxGap[0].gap,
  resetSteps: resetRows.length,
  budgetGb: minMax(value.ranked[0].map((r) => r.gb)),
  perGb: value.perGb, offerCount: value.offerCount,
  /** 去掉每 GB 最高的那一档以后，其余各档的档数和上限 */
  perGbRestCount: value.perGbHigh.restCount, perGbRestMax: value.perGbHigh.restMax,
  /** 各品牌资料核对日期的最早和最晚一天 */
  verifyMin: verifyRange.min, verifyMax: verifyRange.max,
  packCount: annual.under.length, packPerMonth: annual.perMonth, packGb: annual.gb,
  pct8: firstOrder.pctByDiscount.find((x) => x.discount === 0.8)?.pct ?? null,
  newOnly: renewal.newOnly.length,
  stopCost: stopEarly.stopCost, stopRows: stopEarly.rows.length,
  stale: recheck.stale.length, recent: recheck.recent.length,
  stepPerGb: upgrade.perGb, stepCount: upgrade.rows.length,
  resetBrands: uniq(resetRows.map((r) => r.brand)).length,
  noExpiryCount: noExpiry.rows.length, noExpiryPerGb: noExpiry.perGb, noExpiryTimes: noExpiry.times,
  multPlain: multiplier.plain.length, multLimited: multiplier.limited.length,
  peakAll: peak.g1.length, peakIn: peak.g1Peak.length,
  ipCount: latency.ip.length,
  couponAll: coupon.all.length,
  discountText: coupon.byDiscount.map((d) => `${d.count} 家 ${d.text}`).join('，'),
  refundYes: refund.groups.yes.length, refundNo: refund.groups.no.length, refundAsk: refund.groups.ask.length,
  unlimitedBrands: noExpiry.brandsWith.length,
  packLine: forms.packLine.length, formsAll4: forms.all4.length,
  iplc: lineRows.filter((r) => /IPLC/.test(r.line)).length,
  iepl: lineRows.filter((r) => /IEPL/.test(r.line)).length,
};

export { names, yuan };
