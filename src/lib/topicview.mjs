// 专题页与工具页（/2027/、/2026/、/vpn/、/clash/、/shadowrocket/、/clients/、/samples/、/compare/ 等）共用的派生数据。
// 全部由品牌数据算出，页面上的「N 家」「几种」不手写。scripts/tests/topics.test.mjs 对这里的结果有断言。
import { brands, bySlug, brandsByPrice, STATS_DATE, CYCLES, round2, annualPacks, monthOffers, speedGroups, checkScore, rankSort, takeWithTies, tiesBeyond, zhCmp, speedAgeDays, isRecent, latestSpeedDateText } from './data.mjs';
import { firstYearRows, breakEvenRows, iosVia, hasRouter, hasLinux } from './analysis.mjs';

export const N = brands.length;
const names = (list) => list.map((b) => b.name).join('、');
export { names };

/**
 * 计数句的开头：n 等于总数时写「20 家都」，否则写「20 家里有 n 家」。
 * 用来避免模板在全数满足时输出「20 家里 20 家」这种病句。后面直接接动词，如 `${countText(n)}写明不限设备`。
 */
export const countText = (n, total = N) => (n === total ? `${total} 家都` : `${total} 家里有 ${n} 家`);

// —— 协议（Clash、Shadowrocket、VPN 对照页用）——
const PROTOS = ['Shadowsocks', 'VLESS', 'Trojan', 'Hysteria2'];
// 最初的 Clash 内核不支持这两种，要用 mihomo（原 Clash Meta）内核
const NEED_MIHOMO = ['VLESS', 'Hysteria2'];
/**
 * 一家的协议标注。list：资料里点到的协议；from：写在「协议」一行（protocol）还是只在「线路特点」里提到（lineFeature）；
 * none 表示资料没有写。reality：协议说明里提到 REALITY。mihomo：其中要 mihomo 内核的协议。
 */
export function protocolInfo(b) {
  const main = b.network.protocol || '';
  const text = main || b.network.lineFeature || '';
  const list = PROTOS.filter((p) => text.includes(p));
  return {
    list, from: !list.length ? 'none' : main ? 'protocol' : 'lineFeature', reality: /REALITY/.test(text),
    label: list.length ? list.join('、') : '资料未写', mihomo: list.filter((p) => NEED_MIHOMO.includes(p)),
  };
}
const has = (p) => (b) => protocolInfo(b).list.includes(p);
export const protoGroups = {
  /** 只标了 Shadowsocks 一种 */
  ssOnly: brands.filter((b) => protocolInfo(b).list.join() === 'Shadowsocks'),
  vless: brands.filter(has('VLESS')),
  /** Shadowsocks 和 VLESS 都标了 */
  ssAndVless: brands.filter((b) => has('Shadowsocks')(b) && has('VLESS')(b)),
  trojan: brands.filter(has('Trojan')),
  hysteria2: brands.filter(has('Hysteria2')),
  reality: brands.filter((b) => protocolInfo(b).reality),
  needMihomo: brands.filter((b) => protocolInfo(b).mihomo.length > 0),
  /** 协议一行是空的，协议只在「线路特点」里提到 */
  fromFeature: brands.filter((b) => protocolInfo(b).from === 'lineFeature'),
  none: brands.filter((b) => protocolInfo(b).from === 'none'),
};
/** 20 家资料里出现过的协议，按 PROTOS 的顺序 */
export const protoSeen = PROTOS.filter((p) => brands.some(has(p)));
/** Clash 内核要求的一句话 */
export function kernelNote(b) {
  const p = protocolInfo(b);
  if (!p.list.length) return '资料未写协议';
  if (!p.mihomo.length) return '各版本内核都能用';
  return p.mihomo.length === p.list.length ? '要 mihomo 内核' : `${p.mihomo.join('、')} 节点要 mihomo 内核`;
}

// —— 第三方客户端订阅 ——
/**
 * ask：资料写明「订阅链接不在用户中心直接显示」，要联系客服获取（各家后半句措辞不完全相同，页面上转述，不加引号）；
 * activate：写的是「购买套餐后联系客服，即可开通第三方客户端使用」，这一组没有说用户中心里有没有链接。
 * 两组都要先联系客服。页面上不能把 activate 这一组说成「没有把订阅链接放在用户中心」，那是资料之外的话。
 */
export const subWay = (b) => (/订阅链接不在用户中心/.test(b.client.subscription) ? 'ask' : /联系客服/.test(b.client.subscription) ? 'activate' : 'other');
export const SUB_LABEL = { ask: '联系客服获取', activate: '购买后联系客服开通', other: '资料未写' };
export const subGroups = {
  ask: brands.filter((b) => subWay(b) === 'ask'),
  activate: brands.filter((b) => subWay(b) === 'activate'),
  other: brands.filter((b) => subWay(b) === 'other'),
};
/** 订阅说明里写了要联系客服的品牌（ask + activate） */
export const subNeedSupport = [...subGroups.ask, ...subGroups.activate];
/** activate 这一组的原文：全组逐字相同时才给出，可以加引号引用；不相同为 null，页面改用转述 */
export const subActivateQuote = (() => {
  const texts = [...new Set(subGroups.activate.map((b) => b.client.subscription))];
  return texts.length === 1 ? texts[0] : null;
})();
/** 资料写明「所有套餐」都可以拿订阅的品牌 */
export const subAllPlans = brands.filter((b) => /所有套餐都可/.test(b.client.subscription));
/** 订阅说明里另外点名的第三方客户端（各家「第三方客户端」一行都写了 Clash 和 Shadowrocket，这里只算多出来的） */
const EXTRA_CLIENTS = ['Clash Verge', 'sing-box'];
export const extraClients = (b) => EXTRA_CLIENTS.filter((k) => b.client.subscription.includes(k));
export const extraClientBrands = brands.filter((b) => extraClients(b).length > 0);
/** 「第三方客户端」一行同时写了 Clash 和 Shadowrocket 的品牌 */
export const namesBoth = brands.filter((b) => /Clash/.test(b.client.thirdParty) && /Shadowrocket/.test(b.client.thirdParty));

// —— 倍率 ——
/**
 * limited：1 倍的说法带了套餐范围（如「周期套餐」「初阶套餐」），其余档位资料没有写。
 * allNodes：原文写明了范围是全部节点（「全节点」「所有节点」「全线」）；只写「1x」「1.0x」的不算。
 */
export function multiplierInfo(b) {
  const text = b.network.multiplier || '';
  return { text: text || '资料未写', one: /1(\.0)?\s*x/i.test(text), limited: /套餐/.test(text), allNodes: /全节点|所有节点|全线/.test(text) };
}
const plainMultiplier = brands.filter((b) => multiplierInfo(b).one && !multiplierInfo(b).limited);
export const multiplierGroups = {
  /** 1 倍、没有带套餐范围 = allNodes + bare */
  plain: plainMultiplier,
  /** 其中写明全部节点的 */
  allNodes: plainMultiplier.filter((b) => multiplierInfo(b).allNodes),
  /** 其中只写了 1x、没有写范围的 */
  bare: plainMultiplier.filter((b) => !multiplierInfo(b).allNodes),
  limited: brands.filter((b) => multiplierInfo(b).one && multiplierInfo(b).limited),
  none: brands.filter((b) => !multiplierInfo(b).one),
};

// —— 各地区节点数 ——
/**
 * 资料「各地区节点数」里写了数量的地区。counts：地区 → 个数；min：个数最少的地区（并列时全列出）。
 * 括注里把一个合计拆开的（「欧洲 3（欧洲为英国、德国、法国各 1 个）」）按拆开后的地区计。
 * unlisted：资料里还有没给数量的地区（「另有美国节点」「其余地区官网未标数量」，或「节点地区」一行列出的地区比给了数量的多）；
 * onRequest：资料写「其他地区需联系客服增加」；plus：节点总数带「+」。partial 是三者任一。
 */
export function regionCounts(b) {
  const counts = {};
  const raw = b.network.perRegion || '';
  for (const m of raw.replace(/（[^）]*）/g, '').matchAll(/([\u4e00-\u9fa5]+)\s*(\d+)/g)) counts[m[1]] = +m[2];
  for (const m of raw.matchAll(/（([\u4e00-\u9fa5]+)为([^）]+?)各\s*(\d+)\s*个）/g)) {
    const parts = m[2].split('、').map((s) => s.trim()).filter(Boolean);
    // 拆开后的合计要和原来的数对得上才替换
    if (counts[m[1]] === parts.length * +m[3]) { delete counts[m[1]]; for (const p of parts) counts[p] = +m[3]; }
  }
  if (!Object.keys(counts).length) for (const l of b.network.perRegionLines || []) { const m = l.match(/^(.+?)：.*?x\s*(\d+)/); if (m) counts[m[1].trim()] = +m[2]; }
  const list = Object.entries(counts).map(([region, n]) => ({ region, n }));
  const low = list.length ? Math.min(...list.map((x) => x.n)) : null;
  // 「节点地区」一行在「，共」之前逐个列出的地区
  const named = (b.network.regionsText || '').split(/，共/)[0].replace(/等$/, '').split('、').map((s) => s.trim()).filter(Boolean);
  const unlisted = list.length > 0 && (/另有|未标数量/.test(raw) || named.length > list.length);
  const onRequest = /需联系客服增加/.test(raw), plus = !!b.network.nodeCountPlus;
  return { counts, list, min: low == null ? null : { n: low, regions: list.filter((x) => x.n === low).map((x) => x.region) }, unlisted, onRequest, plus, partial: unlisted || onRequest || plus };
}
/** 写了分地区数量的品牌里，香港是节点最多（含并列最多）的那些 */
export const regionStats = (() => {
  const withCounts = brands.filter((b) => regionCounts(b).list.length > 0);
  const hkTop = withCounts.filter((b) => { const c = regionCounts(b); return c.counts['香港'] != null && c.counts['香港'] === Math.max(...c.list.map((x) => x.n)); });
  const mins = withCounts.map((b) => regionCounts(b).min.n);
  const hk = withCounts.map((b) => regionCounts(b).counts['香港']).filter((n) => n != null);
  return {
    withCounts, hkTop, hkAllTop: hkTop.length === withCounts.length, hkMin: Math.min(...hk), hkMax: Math.max(...hk),
    minLow: Math.min(...mins), minHigh: Math.max(...mins),
    unlisted: withCounts.filter((b) => regionCounts(b).unlisted), onRequest: withCounts.filter((b) => regionCounts(b).onRequest), plus: withCounts.filter((b) => regionCounts(b).plus),
  };
})();
/** 节点最少的地区不超过 n 个节点的品牌 */
export const thinRegions = (n) => regionStats.withCounts.map((b) => ({ b, min: regionCounts(b).min })).filter((x) => x.min.n <= n);

// —— iOS 与系统 ——
/** 资料写的 iOS 最低版本号（如 '15'、'12.0'），没写为 null。只取版本号，不带后面的括注 */
export const iosMinVersion = (b) => (b.client.systems.match(/iOS\s*(\d+(?:\.\d+)?)\s*及以上/) || [])[1] ?? null;
export const iosGroups = {
  nextin: brands.filter((b) => iosVia(b) === 'Nextin'),
  own: brands.filter((b) => iosVia(b) === '官方自研客户端'),
  listed: brands.filter((b) => iosVia(b) === '资料列有 iOS'),
  /** Nextin 那几家里，资料写了「获取方式联系客服」的 */
  nextinAsk: brands.filter((b) => iosVia(b) === 'Nextin' && /Nextin[^）]*联系客服/.test(b.client.systems)),
  withVersion: brands.filter((b) => iosMinVersion(b) != null),
};
export const sysGroups = {
  /** 「支持系统」或「设备数」里写了路由器、软路由的品牌 */
  router: brands.filter(hasRouter),
  linux: brands.filter(hasLinux),
  versions: brands.filter((b) => /及以上/.test(b.client.systems)),
};
/**
 * 资料「电视盒子、软路由等其他设备」一行写了内容、但「支持系统」「设备数」里没有写路由器的品牌。
 * 这一行在 brands.json 里是 client.other，只存了冒号后面的话（目前只有一家，写的是先咨询客服）。
 * 它不算写明支持路由器，所以不并进 sysGroups.router，页面上另起一句交代。
 */
export const OTHER_DEVICES_LABEL = '电视盒子、软路由等其他设备';
export const otherDeviceBrands = brands.filter((b) => (b.client.other || '').trim() && !hasRouter(b));
/** 另起的那一句，三页共用同一份措辞；withNames 为 false 时只写家数（名单留给归属页 /clients/） */
export const otherDeviceText = (withNames = true) => {
  if (!otherDeviceBrands.length) return '';
  const texts = [...new Set(otherDeviceBrands.map((b) => b.client.other.trim()))];
  const who = withNames ? names(otherDeviceBrands) : ` ${otherDeviceBrands.length} 家`;
  return `另有${who}在“${OTHER_DEVICES_LABEL}”一行写的是${texts.map((t) => `“${t}”`).join('、')}`;
};
/**
 * 设备数。unlimited：写了「不限」的。各家写的范围不一样，页面上不能统称「周期套餐不限同时在线设备数」：
 * allPlans 写的是全部套餐；cycleOnly 把范围限定在周期套餐；limited 在同一句里对某类套餐另写了台数限制；
 * login 写的是「登录设备数」而不是同时在线设备数；plain 是其余只写了不限、没有说范围的。
 */
const devText = (b) => b.client.devices || '';
export const deviceGroups = (() => {
  const unlimited = brands.filter((b) => /不限/.test(devText(b)));
  const allPlans = unlimited.filter((b) => /全部套餐|全套餐/.test(devText(b)));
  const cycleOnly = unlimited.filter((b) => /周期套餐/.test(devText(b)));
  const limited = brands.filter((b) => /限 \d/.test(devText(b)));
  const login = unlimited.filter((b) => /登录设备/.test(devText(b)));
  const scoped = new Set([...allPlans, ...cycleOnly, ...limited, ...login]);
  return { unlimited, allPlans, cycleOnly, limited, login, plain: unlimited.filter((b) => !scoped.has(b)) };
})();

// —— 成立时间与最长可预付周期（/2027/、/2026/）——
/** months：成立到统计基准日的整月数，只有资料把成立时间写到月份才算，只写年份的为 null */
export function foundedInfo(b) {
  const m = (b.founded || '').match(/(\d{4})\s*年(?:\s*(\d{1,2})\s*月)?/);
  if (!m) return { year: null, month: null, months: null, text: b.founded || '资料未写' };
  const year = +m[1], month = m[2] ? +m[2] : null;
  const [sy, sm] = STATS_DATE.split('-').map(Number);
  return { year, month, months: month ? (sy - year) * 12 + (sm - month) : null, text: b.founded };
}
/**
 * 资料的长周期说明（plans.longNotes）里提到的两年付、三年付。两条正则合起来就是 articleview.mjs 里 longCycle 用的
 * /[两二]年付|三年付/，两边口径一致（topics.test.mjs 有断言）。
 */
const LONG_NOTED = [{ cycle: 'year2', re: /[两二]年付/ }, { cycle: 'year3', re: /三年付/ }];
/**
 * 常规周期套餐里最长的付款周期。cycle / label / months 只算价目表列了金额的周期（cyclesOffered）。
 * noted：资料的长周期说明里另外提到、但价目表没有列金额的周期（两年付、三年付）的名称；没有金额，也没有写能不能下单，
 * 页面上不能把它当成有价格的周期，只能写「资料另写…，未列金额」。
 * mentionedLabel / mentionedMonths：把 noted 也算上，资料提到的最长周期。
 */
export function longestCycle(b) {
  const c = b.cyclesOffered[b.cyclesOffered.length - 1];
  const noted = LONG_NOTED.filter((x) => !b.cyclesOffered.includes(x.cycle) && (b.plans.longNotes || []).some((t) => x.re.test(t))).map((x) => x.cycle);
  const top = [c, ...noted].sort((a, d) => CYCLES[d].months - CYCLES[a].months)[0];
  return { cycle: c, label: CYCLES[c].label, months: CYCLES[c].months, noted: noted.map((x) => CYCLES[x].label), mentionedLabel: CYCLES[top].label, mentionedMonths: CYCLES[top].months };
}
export const prepayRows = brands.map((b) => ({ slug: b.slug, brand: b.name, url: b.url, founded: foundedInfo(b), longest: longestCycle(b), score: checkScore(b) }));
const statsYear = +STATS_DATE.slice(0, 4);
export const prepayStats = {
  statsMonth: STATS_DATE.slice(0, 7),
  /** 成立年份就是统计基准日那一年的品牌：到基准日运营不满 12 个月 */
  newThisYear: prepayRows.filter((r) => r.founded.year === statsYear),
  withMonth: prepayRows.filter((r) => r.founded.months != null),
  /** 成立时间写到月份、且资料提到的最长周期（没有列金额的两年付、三年付也算）比已运营的月数还多 */
  longerThanAge: prepayRows.filter((r) => r.founded.months != null && r.longest.mentionedMonths > r.founded.months),
  /** 价目表列出了两年付或三年付金额的品牌 */
  beyondYear: prepayRows.filter((r) => r.longest.months > 12),
  /** 资料提到两年付或三年付的品牌：列了金额的，加上只在长周期说明里提到的。与 articleview.mjs 的 stopEarly.longCycle 是同一批 */
  mentionedLong: prepayRows.filter((r) => r.longest.mentionedMonths > 12),
  /** 其中只在长周期说明里提到、没有列金额的 */
  notedOnly: prepayRows.filter((r) => r.longest.noted.length > 0),
};
/** 长周期说明里写了折扣「长期有效」的品牌（/2027/ 常见问题用；其余品牌的资料没有写折扣的有效期） */
export const longTermValid = brands.filter((b) => (b.plans.longNotes || []).some((t) => /长期有效/.test(t)));

// —— 入门档两年支出（/2027/ 主表）——
/**
 * 首年：入门档有年付价的按年付、首单用码（码不适用于年付就是原价）；没有年付价的按逐月付、首月用码。
 * 次年：同一种付法按原价。twoYears = 首年 + 次年。
 */
export const outlookRows = firstYearRows.map((r) => {
  const way = r.year != null ? 'year' : 'monthly';
  const first = way === 'year' ? r.yearly : r.monthly;
  const second = way === 'year' ? r.year : r.monthlyNoCoupon;
  return { ...r, way, first, second, couponUsed: way === 'year' ? r.yearCoupon : r.monthCoupon, twoYears: round2(first + second), gap: round2(second - first), score: checkScore(bySlug[r.slug]), once: !!bySlug[r.slug].couponScope?.once };
});
export const outlookStats = (() => {
  const yearRows = outlookRows.filter((r) => r.way === 'year');
  const by = (f) => rankSort(yearRows, f, { price: (r) => r.second });
  const lowFirst = by((r) => r.first), lowTwo = by((r) => r.twoYears);
  return {
    yearRows, monthlyOnly: outlookRows.filter((r) => r.way === 'monthly'),
    noCoupon: outlookRows.filter((r) => !r.couponUsed),
    /** 优惠码的使用限制分三组：写明只限新用户或首单；没写新用户、但写明一次性使用；两样都没写 */
    newOnly: outlookRows.filter((r) => r.newOnly === true),
    onceOnly: outlookRows.filter((r) => r.newOnly !== true && r.once),
    unknownReuse: outlookRows.filter((r) => r.newOnly == null && !r.once),
    lowestFirst: takeWithTies(lowFirst, 1, (r) => r.first), lowestTwoYears: takeWithTies(lowTwo, 1, (r) => r.twoYears),
    maxGap: takeWithTies(rankSort(yearRows, (r) => r.gap, { desc: true, price: (r) => r.second }), 1, (r) => r.gap),
    firstMin: Math.min(...outlookRows.map((r) => r.first)), firstMax: Math.max(...outlookRows.map((r) => r.first)),
  };
})();
/** 年付保本月数的分布：有年付价的常规档里，保本月数落在 lo 到 hi 之间的有几档 */
export const breakEvenSpread = (lo, hi) => ({ total: breakEvenRows.length, within: breakEvenRows.filter((r) => r.months >= lo && r.months <= hi).length });

/** 全部有年付价的常规档（不含限时档），不只是各家的入门档 */
export const yearOffers = brands.flatMap((b) => b.plans.cycle.filter((p) => !p.limited && p.prices.year).map((p) => ({ slug: b.slug, brand: b.name, url: b.url, plan: p.name, gb: p.gb, year: p.prices.year })));
/**
 * /2027/「按全年预算分三档」：每档取前 n 项，截断处有并列的全部带上（并列不靠推荐顺序决胜）。
 * 年付小包按年付价从低到高，并列指同价。
 * 常规档取自全部有年付价的常规档（yearOffers），按每月流量从多到少、同流量按年付原价从低到高、再按品牌名；
 * 并列指流量和年付原价都相同。sameGbMore：没列出来的档位里，流量与最后一项相同、年付原价更高的有几档。
 */
export function yearTiers(n = 4) {
  const byGb = (list) => rankSort(list, (r) => r.gb, { desc: true, price: (r) => r.year });
  const packsAll = annualPacks.filter((a) => a.yearPrice <= 100);
  const regular = (key, h, d, all) => {
    const sorted = byGb(all);
    const list = takeWithTies(sorted, n, (r) => `${r.gb}|${r.year}`);
    const last = list[list.length - 1];
    return { key, h, d, basis: '按每月流量从多到少，同流量按年付原价从低到高', total: sorted.length, sameGbMore: last ? sorted.slice(list.length).filter((r) => r.gb === last.gb).length : 0, lastGb: last?.gb ?? null, list: list.map((r) => ({ brand: r.brand, url: r.url, plan: r.plan, price: r.year, gb: r.gb })) };
  };
  return [
    { key: 'pack', h: '一年 100 元以内', d: '年付小包', basis: '按年付价从低到高', total: packsAll.length, sameGbMore: 0, lastGb: null, list: takeWithTies(packsAll, n, (a) => a.yearPrice).map((a) => ({ brand: a.brand, url: a.url, plan: a.name, price: a.yearPrice, gb: a.gb })) },
    regular('y200', '一年 200 元上下', '年付原价 210 元以内的常规档', yearOffers.filter((r) => r.year <= 210)),
    regular('y250', '一年 250 元上下', '年付原价 210 到 260 元的常规档', yearOffers.filter((r) => r.year > 210 && r.year <= 260)),
  ];
}

// —— 多设备（/vpn/devices/）——
/** 有月付价的限时档（不算常规档，monthOffers 里没有），按月付从低到高 */
export const limitedOffers = brands.flatMap((b) => b.plans.cycle.filter((p) => p.limited && p.prices.month).map((p) => ({ slug: b.slug, brand: b.name, url: b.url, plan: p.name, price: p.prices.month, gb: p.gb }))).sort((a, c) => a.price - c.price || zhCmp(a.brand, c.brand));
/**
 * 流量够 gb 的最低月付常规档（取自 monthOffers，不含限时档）。同价时流量多的在前，再按品牌名。
 * pick 是第一项；ties 是与它同价、流量也够的其余档位（页面写「另有 N 档同价」）。
 * limitedCheaper：流量也够、月付比 pick 更低的限时档（D19：写「最低」要带口径，页面要把它们注出来）。
 */
export function cheapestFor(gb) {
  const list = [...monthOffers].filter((o) => o.gb >= gb).sort((a, b) => a.price - b.price || b.gb - a.gb || zhCmp(a.brand, b.brand));
  const pick = list[0] ?? null;
  return { pick, ties: tiesBeyond(list, 1, (o) => o.price), limitedCheaper: pick ? limitedOffers.filter((o) => o.gb >= gb && o.price < pick.price) : [] };
}
/** 每家流量够 gb 的最低月付常规档（没有哪一档够就是 null） */
export function coverRows(gb) {
  return brands.map((b) => {
    const p = b.plans.cycle.filter((x) => !x.limited && x.prices.month && x.gb >= gb).sort((a, c) => a.prices.month - c.prices.month || c.gb - a.gb)[0] ?? null;
    return { slug: b.slug, brand: b.name, url: b.url, devices: b.client.devices, router: hasRouter(b), plan: p?.name ?? null, gb: p?.gb ?? null, price: p?.prices.month ?? null };
  });
}

// —— 当 VPN 用（/vpn/）——
/** 入门档和最大一档的流量，折合每天多少 GB（按 30 天，保留一位小数） */
export const vpnRows = brands.map((b) => ({
  slug: b.slug, brand: b.name, url: b.url, entry: b.minMonth, entryPerDay: Math.round((b.minMonth.gb / 30) * 10) / 10,
  max: b.maxGb, maxPerDay: Math.round((b.maxGb.gb / 30) * 10) / 10,
}));
export const vpnStats = {
  entryGbMin: Math.min(...brands.map((b) => b.minMonth.gb)), entryGbMax: Math.max(...brands.map((b) => b.minMonth.gb)),
  maxGbLow: Math.min(...brands.map((b) => b.maxGb.gb)), maxGbHigh: Math.max(...brands.map((b) => b.maxGb.gb)),
  /** 最大一档达到或超过 1000 GB 的品牌 */
  over1000: brands.filter((b) => b.maxGb.gb >= 1000),
  /** 常规档里最低月付最低的品牌（按价格顺序的第一位及并列） */
  cheapest: takeWithTies(brandsByPrice, 1, (b) => b.minMonth.price),
};

// —— 测速资料（/samples/、/2026/）——
const KIND_LABEL = { 'brand-miaoko': '品牌方批量测速', 'client-latency': '客户端延迟截图', 'owner-ipcheck': '站长单节点测速' };
export { KIND_LABEL };
/** 资料由谁提供：品牌方批量测速是品牌方给的；延迟截图和单节点测速是站长提供的 */
export const speedProviders = {
  brand: brands.filter((b) => b.speed.some((s) => s.type === 'brand-miaoko')),
  owner: brands.filter((b) => b.speed.some((s) => s.type !== 'brand-miaoko')),
  both: brands.filter((b) => b.speed.some((s) => s.type === 'brand-miaoko') && b.speed.some((s) => s.type !== 'brand-miaoko')),
  /** 有带宽读数（不是只有延迟）的品牌 */
  bandwidth: brands.filter((b) => b.speed.some((s) => s.type !== 'client-latency')),
};
/** 覆盖表的一行：口径、谁提供、最近一次（区间原样）、距统计基准日的天数、样本 */
export const coverageRows = brands.map((b) => {
  const types = [...new Set(b.speed.map((s) => s.type))];
  return {
    slug: b.slug, brand: b.name, url: b.url, has: b.speed.length > 0,
    kinds: Object.keys(KIND_LABEL).filter((k) => types.includes(k)).map((k) => KIND_LABEL[k]),
    provider: !b.speed.length ? null : types.every((t) => t === 'brand-miaoko') ? '品牌方' : types.every((t) => t !== 'brand-miaoko') ? '站长' : '品牌方、站长',
    latest: latestSpeedDateText(b), ageDays: speedAgeDays(b), recent: isRecent(b),
    sample: b.speed.map((s) => (s.type === 'owner-ipcheck' ? '1 个节点' : `${s.nodes} 个节点`)).join(' / '),
  };
});
/**
 * 测速记录里标的小时数（取开始时刻），读不出来为 null。
 * 品牌方批量测速的资料只有「2026-07-19 18:38」这样的时间，没有注明时区，页面上写「按图上标的时间，资料未注明时区」；
 * 资料写明北京时间的只有客户端延迟截图和站长单节点测速。
 */
export const speedHour = (s) => { const m = (s.band || s.time || '').match(/(\d{1,2}):\d{2}/); return m ? +m[1] : null; };
/** 这条记录的资料自己写明的时区（目前只会是「北京时间」）；资料没写的返回 null，页面上不替它补。 */
export const speedTimezone = (s) => ((s.time || '').match(/北京时间/) || [null])[0];
/** 一组记录的时区：每一条都写明且相同才返回，否则 null（这时逐条显示或不显示）。 */
export const sharedTimezone = (records) => { const z = [...new Set(records.map(speedTimezone))]; return z.length === 1 && z[0] ? z[0] : null; };
/** 批量测速记录里，某地区的一格 */
export const regionOf = (s, name) => (s.regions || []).find((r) => r.region === name) ?? null;
/**
 * 一组品牌方批量测速记录的读数范围。rows：[{ b, s }]。
 * usLowest：美国的速度中位数是该记录常见五地里最低的那些记录。
 */
export function miaokoStats(rows, regions = ['香港', '台湾', '日本', '新加坡', '美国']) {
  const val = (s, r, k) => regionOf(s, r)?.[k] ?? null;
  const range = (r, k) => { const v = rows.map(({ s }) => val(s, r, k)).filter((x) => x != null); return v.length ? { min: Math.min(...v), max: Math.max(...v) } : null; };
  return {
    hk: range('香港', 'medianMBs'), us: range('美国', 'medianMBs'), hkTls: range('香港', 'tlsMs'),
    usLowest: rows.filter(({ s }) => { const us = val(s, '美国', 'medianMBs'); return us != null && regions.every((r) => r === '美国' || val(s, r, 'medianMBs') == null || val(s, r, 'medianMBs') > us); }),
    nodeMismatch: rows.filter(({ b, s }) => s.nodes != null && b.network.nodeCount != null && s.nodes !== b.network.nodeCount),
  };
}
/**
 * 没有测速资料的品牌分两种：资料在测速一节写了「待观察实测中」的（statedPending），
 * 和资料里根本没有测速一节的（noSection，目前只有灵动云）。
 * 灵动云的资料标题和导语原来写着附有延迟实测和站长测速，正文却没有；2026-12-30 站长确认把那句话从资料里删去，
 * 页面上不再提它，只写「资料里没有测速一节」。
 * 「待观察实测中」这句没有进 brands.json，这里按品牌区分；topics.test.mjs 会拿 sources/brands 里的原文核对这份名单。
 */
const NO_SECTION = ['lingdongyun'];
export const noSpeed = {
  statedPending: speedGroups.none.filter((b) => !NO_SECTION.includes(b.slug)),
  noSection: speedGroups.none.filter((b) => NO_SECTION.includes(b.slug)),
};

// —— 其他计数 ——
/** 资料「Clash」一行写了支持的品牌 */
export const clashOk = brands.filter((b) => b.client.clash === '支持');
/** 资料写了客户端下载渠道仅限官网的品牌 */
export const officialDownload = brands.filter((b) => /仅限官网/.test(b.client.download || ''));
/** 常规档里有月付价、可以只买一个月的品牌 */
export const hasMonthly = brands.filter((b) => b.plans.cycle.some((p) => !p.limited && p.prices.month));
/** 限时档（不算常规档）里月付最低的一档，没有限时档为 null */
export const cheapestLimited = limitedOffers[0] ?? null;
