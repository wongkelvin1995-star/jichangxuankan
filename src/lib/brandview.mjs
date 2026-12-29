// 品牌页专用的计算。只用 data.mjs / analysis.mjs 里已有的数据，结果都是算出来的事实，不写评价。
// 每个导出函数在 scripts/tests/brandpage.test.mjs 里都有断言；改口径时先改测试。
import {
  brands, CYCLES, CYCLE_ORDER, yuan, round2, checkItems, checkScore, couponApplies, firstOrderPrice,
  refundClass, trialClass, REFUND_LABEL, latestSpeedDateText, speedAgeDays, speedDateInfo, isRecent,
  nodeHistoryNote, screenshotBrands, STATS_DATE, RECENT_DAYS, zhCmp,
} from './data.mjs';
import { stepRows, lineRows } from './analysis.mjs';
// R2：付款周期只数价目表列了金额的；资料另外提到、没有列金额的两年付、三年付用 /2027/、/compare/、/plans/ 的同一份结果注明
import { longestCycle } from './topicview.mjs';

const N = brands.length;
const short = (c) => CYCLES[c].label.replace(/付$/, '');
const discountShort = (b) => b.coupon.discountText.replace(/（.*$/, '').trim();
const link = (x) => ({ slug: x.slug, name: x.name, url: x.url });

/** 常规档（不含限时开放的档位）与限时档 */
export const regularPlans = (b) => b.plans.cycle.filter((p) => !p.limited);
export const limitedPlans = (b) => b.plans.cycle.filter((p) => p.limited);

/** 半角宽：汉字和全角标点算 2，其余算 1。用来把 description 控制在 160 以内 */
export const textWidth = (s) => [...s].reduce((n, ch) => n + (ch.codePointAt(0) > 0xff ? 2 : 1), 0);

/**
 * R11：品牌页页头第四张卡在手机上是两列里的一格，每行只放八到十个字。
 * 线路说明超过约 20 个汉字宽（半角宽 40）时，卡里不放全文，只写节点数并指到「线路与协议」一节（全文在那一节的表里）。
 */
export const LINE_CARD_MAX = 40;
export const lineSummaryLong = (b) => textWidth(b.lineSummary || '') > LINE_CARD_MAX;

const LATIN = /[A-Za-z0-9]/;
const HAN = /[\u4e00-\u9fff]/;
/** 两段文字相接处要不要补空格：一边是拉丁字母或数字、另一边是汉字时返回一个空格，否则返回空字符串 */
export function zhGap(a, b) {
  const x = String(a ?? '').at(-1), y = String(b ?? '')[0];
  return x && y && ((LATIN.test(x) && HAN.test(y)) || (HAN.test(x) && LATIN.test(y))) ? ' ' : '';
}
/** 依次拼接，只在相接处按 zhGap 补空格，各段内部不动（「飞V」「超量150G」这类名字保持原样） */
export function zhJoin(...parts) {
  let out = '';
  for (const p of parts) {
    const s = p == null || p === false ? '' : String(p);
    if (s) out += zhGap(out, s) + s;
  }
  return out;
}
/** 模板标签：zh`${b.name}的${plan}给 ${gb} GB` 得到「Firefly 的 Lite 给 150 GB」。登记的关键词（××机场、××套餐等）不要用它拼 */
export const zh = (strings, ...vals) => zhJoin(...strings.flatMap((s, i) => (i < vals.length ? [s, vals[i]] : [s])));

/**
 * 优惠码管几档：k 是能用码的常规档数，n 是常规档总数；excludedCycles 是这家有、但优惠码用不了的付款周期。
 * short 是页面里用的短语，如「管 4/4 档」「管 1/4 档（年付除外）」。
 * once：只能用一次。按含义判定，资料写「一次」「一次性」或「首单专享」都算；firstOrder：资料写明只能用在第一单。
 */
export function couponCoverage(b) {
  const reg = regularPlans(b);
  const covered = reg.filter((p) => CYCLE_ORDER.some((c) => p.prices[c] && couponApplies(b, p.name, c)));
  const s = b.couponScope;
  const limit = b.coupon.limit || '';
  const excludedCycles = s?.cycles ? b.cyclesOffered.filter((c) => !s.cycles.includes(c)) : [];
  const cyc = excludedCycles.length ? `（${excludedCycles.map((c) => CYCLES[c].label).join('、')}除外）` : '';
  return {
    k: covered.length, n: reg.length,
    plans: covered.map((p) => p.name), uncovered: reg.filter((p) => !covered.includes(p)).map((p) => p.name),
    excludedCycles, once: !!s?.once || /一次|首单/.test(limit), firstOrder: /首单/.test(limit), newOnly: s?.newOnly ?? null,
    discount: discountShort(b), short: `管 ${covered.length}/${reg.length} 档${cyc}`,
  };
}

/** 套餐构成的一句话，如「4 档周期套餐、1 个年付小包、3 个不限时流量包、1 档定制线路」 */
export function planSummary(b) {
  const lim = limitedPlans(b).length;
  return [
    `${regularPlans(b).length} 档周期套餐`,
    lim && `${lim} 档限时`,
    b.plans.annualPack.length && `${b.plans.annualPack.length} 个年付小包`,
    b.plans.unlimited.length && `${b.plans.unlimited.length} 个不限时流量包`,
    b.plans.dedicated.length && `${b.plans.dedicated.length} 档定制线路`,
  ].filter(Boolean).join('、');
}

/**
 * 品牌页的 title / h1 / description / keywords（registry.mjs 的 brandPages 用）。
 * 标题按 D21：「××机场怎么样：n 档套餐月付 ¥N 起，价格与优惠码」，n 是常规周期套餐档数（限时档不算）；不超过 40 字。
 * 资料里没有优惠码的品牌，「价格与优惠码」换成「价格与付款周期」。「管 k/n 档」只写在描述和正文里，不进标题。
 * 描述以「××机场共 n 档周期套餐」开头。可核对项 n/7、年付价、测速记录条数写在描述里。年付价是年付小包的价格时写明「年付小包」，免得被读成入门档的年付价。
 * 「××测评」只登记给有测速记录的品牌，页面的测速一节里有这个词。
 */
export function brandMeta(b) {
  const cs = checkScore(b);
  const cov = couponCoverage(b);
  const lim = limitedPlans(b).length;
  const price = yuan(b.minMonth.price);
  const year = !b.minYear ? '' : b.minYear.kind === 'annualPack' ? `，年付小包 ${yuan(b.minYear.price)}/年` : `，年付 ${yuan(b.minYear.price)} 起`;
  return {
    title: `${b.name}机场怎么样：${cov.n} 档套餐月付 ${price} 起，${b.coupon?.code ? '价格与优惠码' : '价格与付款周期'}`,
    h1: `${b.name}机场：套餐、价格与使用条件`,
    // 「××机场」是登记的关键词，原样连写，不经 zh 补空格（R5：描述开头带上「机场」）
    description: `${b.name}机场` + zh`共 ${cov.n} 档周期套餐${lim ? `（另有 ${lim} 档限时）` : ''}，月付 ${price} 起（${b.minMonth.gb} GB）${year}；优惠码 ${b.coupon.code} ${cov.discount}，${cov.short}；${cs.total} 项资料可核对 ${cs.ok} 项，${b.speed.length ? `附 ${b.speed.length} 条测速记录` : '暂无测速资料'}。`,
    primary: `${b.name}机场`,
    keywords: [`${b.name}机场`, `${b.name}优惠码`, `${b.name}套餐`, `${b.name}怎么样`, ...(b.speed.length ? [`${b.name}测评`] : [])],
  };
}

/**
 * 「20 家里最低月付最低」这句话的口径：最低月付只算常规档。
 * 别家有更便宜的限时档时返回一句括注，否则返回空字符串。
 */
export function priceStandingNote(b) {
  const cheaperLimited = brands.flatMap((x) => limitedPlans(x).filter((p) => p.prices.month < b.minMonth.price).map((p) => zh`${x.name}另有 ${yuan(p.prices.month)} 的限时档`));
  const noneCheaper = !brands.some((x) => x.minMonth.price < b.minMonth.price);
  return noneCheaper && cheaperLimited.length ? `按常规档算，${cheaperLimited.join('、')}` : '';
}

/** 同价位：最低月付相差不超过这个数（元） */
export const PRICE_BAND = 1;
/**
 * 同价位几家的入门档对照。basis 为 'band'：最低月付相差 ¥1 以内的全部品牌；
 * 一家都没有时为 'nearest'：取最低月付最接近的那一组。rows 含本品牌（self），按每月流量从多到少、月付从低到高、品牌名排。
 */
export function samePricePeers(b) {
  const p = b.minMonth.price;
  const others = brands.filter((x) => x.slug !== b.slug);
  const gapOf = (x) => Math.abs(x.minMonth.price - p);
  let basis = 'band';
  let peers = others.filter((x) => gapOf(x) <= PRICE_BAND + 1e-9);
  if (!peers.length) {
    basis = 'nearest';
    const gap = Math.min(...others.map(gapOf));
    peers = others.filter((x) => Math.abs(gapOf(x) - gap) < 1e-9);
  }
  const row = (x) => {
    const entry = x.plans.cycle.find((q) => q.name === x.minMonth.plan);
    const cyc = CYCLE_ORDER.filter((c) => entry.prices[c]);
    const cov = couponCoverage(x);
    const cs = checkScore(x);
    const lim = limitedPlans(x)[0];
    return {
      ...link(x), self: x.slug === b.slug, price: x.minMonth.price, plan: x.minMonth.plan, gb: x.minMonth.gb,
      dGb: x.minMonth.gb - b.minMonth.gb, cycles: cyc.length, cycleText: cyc.map(short).join('、'),
      // cycles / cycleText 只数这一档列了金额的周期；notedCycles 是资料另外提到、没有列金额的两年付、三年付（R2）
      notedCycles: longestCycle(x).noted,
      couponK: cov.k, couponN: cov.n, couponText: `${cov.discount}，${cov.short}`, checkOk: cs.ok, checkTotal: cs.total,
      limitedNote: lim ? `另有限时档 ${yuan(lim.prices.month)}／${lim.gb} GB` : '',
      limited: lim ? { month: lim.prices.month, gb: lim.gb } : null,
    };
  };
  const rows = [b, ...peers].map(row).sort((x, y) => y.gb - x.gb || x.price - y.price || zhCmp(x.name, y.name));
  const rest = rows.filter((r) => !r.self);
  const maxGb = Math.max(...rest.map((r) => r.gb));
  return {
    basis, band: PRICE_BAND, price: p, gb: b.minMonth.gb, rows, peerCount: rest.length,
    // 页面上的表只列每月流量和本品牌不同的几家（加本品牌一行作参照）；流量相同的几家在 same 里，页面并成一句带链接的名单。
    // 并列的不拆（D6）：同一个流量的几家要么都在表里，要么都在名单里
    diffRows: rows.filter((r) => r.self || r.dGb !== 0),
    // 流量比本品牌多的几家里给得最多的（并列时全部列出）；没有比本品牌多的则为空
    top: rest.filter((r) => r.dGb > 0 && r.gb === maxGb),
    prices: [...new Set(rest.map((r) => r.price))].sort((x, y) => x - y),
    more: rest.filter((r) => r.dGb > 0), same: rest.filter((r) => r.dGb === 0), less: rest.filter((r) => r.dGb < 0),
  };
}
/**
 * 「同价位对照」一节的 H2：带品牌名、入门档的月付和流量，以及同价位几家里各有几家更多、一样、更少。
 * 20 个品牌页互不相同（测试里有断言）。basis 为 nearest 时写「月付最接近的 n 家」，不写「同价位」。
 */
export function peersHeading(b) {
  const p = samePricePeers(b);
  const n = p.peerCount;
  const scope = p.basis === 'band' ? `同价位 ${n} 家` : `月付最接近的 ${n} 家`;
  const tail = p.more.length === n ? `${scope}都给得更多`
    : p.less.length === n ? `${scope}都给得更少`
      : p.same.length === n ? `${scope}给的流量都一样`
        : `${scope}里 ` + [p.more.length && `${p.more.length} 家更多`, p.same.length && `${p.same.length} 家一样`, p.less.length && `${p.less.length} 家更少`].filter(Boolean).join('、');
  return zh`${b.name}的${b.minMonth.plan}月付 ${yuan(p.price)} 给 ${p.gb} GB：${tail}`;
}

// 两档的价格行是否相同：两家都标了价的付款周期（至少含月付在内的两种）金额全部相同。返回这些周期，不相同返回 null
function sameRowCycles(p, q) {
  const cs = CYCLE_ORDER.filter((c) => p.prices[c] && q.prices[c]);
  return cs.length >= 2 && cs.includes('month') && cs.every((c) => p.prices[c] === q.prices[c]) ? cs : null;
}
// 别家里和这一档价格行相同、每月流量不同的那一档
function rowMatches(mine, theirs) {
  return mine.flatMap((p) => {
    for (const q of theirs) {
      const cs = q.gb !== p.gb && sameRowCycles(p, q);
      if (cs) return [{ mine: p.name, theirs: q.name, gb: p.gb, theirGb: q.gb, month: p.prices.month, cycles: cs }];
    }
    return [];
  });
}
/**
 * 和别家重合的档位。只比较数据，不推测两家的关系。
 * twins：别家有两档以上的「每月流量 + 月付价」与本品牌完全相同（最多取重合档数最多的两家）。
 *   shared 是这些档；rows 是 shared 之外、各付款周期价格相同但流量不同的档；diffs 是几家资料里不一样的字段（固定几项，不含逐档价格）。
 * gbDiffs：本品牌不在 shared 里的档，twins 里有一档每月流量相同、月付不同（灵动云驭浪 300 GB ¥50，暮光加速、全球云同流量是 ¥40）。
 *   每条是 { mine, gb, month, groups: [{ month, peers: [{ name, url, slug, plan }] }] }，对方按月付分组。
 * near：不够算 twins、但整张价目表只差一样的品牌，相同情况的几家并成一条（peers）：
 *   kind 'gb'  每一档的每月流量都相同、月付不同，tiers 里 d 是本品牌月付减对方月付；
 *   kind 'row' 有两档以上各付款周期的价格相同、每月流量不同，tiers 里 theirGb 是对方的流量。
 */
export function ladderTwins(b) {
  const key = (p) => `${p.gb}|${p.prices.month}`;
  const mine = regularPlans(b);
  const others = brands.filter((x) => x.slug !== b.slug).map((x) => {
    const theirs = regularPlans(x);
    const shared = mine.flatMap((p) => { const q = theirs.find((y) => key(y) === key(p)); return q ? [{ gb: p.gb, month: p.prices.month, mine: p.name, theirs: q.name }] : []; });
    const rows = rowMatches(mine.filter((p) => !shared.some((s) => s.mine === p.name)), theirs);
    const sameGb = mine.length === theirs.length && mine.every((p) => theirs.some((q) => q.gb === p.gb));
    const gbTiers = sameGb ? mine.map((p) => ({ mine: p.name, gb: p.gb, month: p.prices.month, d: round2(p.prices.month - theirs.find((q) => q.gb === p.gb).prices.month) })) : [];
    return { ...link(x), brand: x, shared, rows, gbTiers, all: shared.length === mine.length && shared.length === theirs.length };
  });
  const twins = others.filter((t) => t.shared.length >= 2).sort((x, y) => y.shared.length - x.shared.length || x.brand.rank - y.brand.rank).slice(0, 2);
  const near = [];
  for (const t of others.filter((x) => x.shared.length < 2).sort((x, y) => x.brand.rank - y.brand.rank)) {
    const item = t.gbTiers.length && t.gbTiers.some((g) => g.d !== 0) ? { kind: 'gb', tiers: t.gbTiers }
      : t.rows.length >= 2 ? { kind: 'row', tiers: t.rows.map(({ theirs, ...r }) => r) } : null;
    if (!item) continue;
    const sig = JSON.stringify(item);
    const hit = near.find((n) => n.sig === sig);
    if (hit) hit.peers.push(link(t)); else near.push({ ...item, sig, peers: [link(t)] });
  }
  const nearOut = near.map(({ sig, ...n }) => n);
  if (!twins.length) return { twins: [], diffs: [], gbDiffs: [], near: nearOut };
  // 不在 shared 里的档：对方有一档每月流量相同、月付不同。按本品牌的档归并，对方按月付分组（同价的几家写在一起）
  const gbDiffs = mine.flatMap((p) => {
    const hits = twins.flatMap((t) => {
      if (t.shared.some((s) => s.mine === p.name)) return [];
      const q = regularPlans(t.brand).find((y) => y.gb === p.gb && y.prices.month !== p.prices.month);
      return q ? [{ ...link(t), plan: q.name, month: q.prices.month }] : [];
    });
    if (!hits.length) return [];
    const groups = [...new Set(hits.map((h) => h.month))].map((m) => ({ month: m, peers: hits.filter((h) => h.month === m).map(({ month, ...h }) => h) }));
    return [{ mine: p.name, gb: p.gb, month: p.prices.month, groups }];
  });
  const speedText = (x) => (x.speed.length ? speedSummary(x).items.map((i) => `${i.label}（${i.dateText}）`).join('、') : '无');
  const fields = [
    ['入门档年付', (x) => { const e = x.plans.cycle.find((q) => q.name === x.minMonth.plan); return e.prices.year ? `${yuan(e.prices.year)}（${e.name}）` : '没有年付价'; }],
    ['付款周期', (x) => { const noted = longestCycle(x).noted; return x.cyclesOffered.map(short).join('、') + (noted.length ? `；资料另写${noted.join('、')}，未列金额` : ''); }],
    ['最低年付', (x) => (x.minYear ? `${yuan(x.minYear.price)}（${x.minYear.name}，每月 ${x.minYear.gb} GB）` : '无')],
    ['优惠码', (x) => { const c = couponCoverage(x); return `${c.discount}，${c.short}`; }],
    ['退款', (x) => REFUND_LABEL[refundClass(x)]],
    ['节点数', (x) => `${x.network.nodeCount}${x.network.nodeCountPlus ? '+' : ''}`],
    ['测速记录', speedText],
    ['可核对项', (x) => { const c = checkScore(x); return `${c.ok}/${c.total}`; }],
  ];
  const diffs = fields.map(([field, f]) => ({ field, self: f(b), peers: twins.map((t) => f(t.brand)) })).filter((d) => d.peers.some((v) => v !== d.self));
  return { twins: twins.map(({ brand, gbTiers, ...t }) => t), diffs, gbDiffs, near: nearOut };
}

/** 把「每档差多少」并成短句用：相邻几档的差额相同就合在一起。返回 [{ gbs, d }] */
export function groupTierDiffs(tiers) {
  const out = [];
  for (const t of tiers) {
    const last = out.at(-1);
    if (last && last.d === t.d) last.gbs.push(t.gb); else out.push({ gbs: [t.gb], d: t.d });
  }
  return out;
}

/**
 * 首年用码对次年原价：每个有年付价的常规档，首单用优惠码的年付价和不用码的年付价差多少。
 * status：ok 至少一档能用码；cycle-excluded 优惠码不适用于年付；plan-excluded 能用码的档没有年付价；no-year 没有年付价。
 * renew：once 优惠码只能用一次（口径同 couponCoverage().once，「首单专享」也算）；new-only 限新用户；unknown 资料没有写是否限新用户。
 */
export function firstVsSecondYear(b) {
  const s = b.couponScope;
  const rows = regularPlans(b).filter((p) => p.prices.year).map((p) => {
    const applies = couponApplies(b, p.name, 'year');
    const first = firstOrderPrice(b, p.name, 'year');
    return { plan: p.name, gb: p.gb, year: p.prices.year, applies, first, saved: round2(p.prices.year - first) };
  });
  const usable = rows.filter((r) => r.applies);
  const status = usable.length ? 'ok' : !rows.length ? 'no-year' : s?.cycles && !s.cycles.includes('year') ? 'cycle-excluded' : 'plan-excluded';
  const renew = couponCoverage(b).once ? 'once' : s?.newOnly === true ? 'new-only' : 'unknown';
  return { status, rows, usable, noYearPlans: regularPlans(b).filter((p) => !p.prices.year).map((p) => p.name), renew, code: b.coupon.code, discount: discountShort(b) };
}

/**
 * 升一档每多 1 GB 多少钱：相邻两档的月付差价除以多出的流量（analysis.mjs 的 stepRows）。
 * aboveOwn：这一步的每 GB 加价高于低档自身的每 GB 单价，也就是多出的流量全用掉也抵不平多付的钱。
 *   按原始价格比（D25）：dPrice × lowerGb > lowerPrice × dGb，不拿舍入到 0.001 元的 perGb、lowerPerGb 相比。
 *   口径和 articleview.mjs 的 upgrade.notOk（/reading/one-more-gb/「用满也抵不平」）相同，测试里逐家对过。
 * closeCall：aboveOwn 为真，但 perGb 和 lowerPerGb 舍入后是同一个数（唯兔云 专业版→至尊版、大佬云 初云·福利版→初云·进阶版），
 *   页面上要换一种说法，不能写成「0.12 元高于 0.12 元」。
 * cheapest：每 GB 加价最低的一步（并列时全部列出）。
 * skipped：没有出现在任何一步里的常规档（stepRows 只算「流量更多、月付更高」的相邻两档）。
 *   bigger 是这家另一个流量不比它少、月付不比它高的档，用来说明它为什么不算升档；找不到时为 null。
 */
export function upgradeSteps(b) {
  const rows = stepRows.filter((s) => s.slug === b.slug).map((s) => {
    const aboveOwn = s.dPrice * s.lowerGb > s.lowerPrice * s.dGb + 1e-9;
    return { ...s, aboveOwn, closeCall: aboveOwn && s.perGb === s.lowerPerGb };
  });
  const min = rows.length ? Math.min(...rows.map((r) => r.perGb)) : null;
  const reg = regularPlans(b);
  const used = new Set(rows.flatMap((r) => [r.lower, r.upper]));
  const skipped = reg.filter((p) => !used.has(p.name)).map((p) => {
    const q = reg.filter((x) => x !== p && x.gb >= p.gb && x.prices.month <= p.prices.month).sort((x, y) => x.prices.month - y.prices.month)[0];
    return { plan: p.name, gb: p.gb, month: p.prices.month, bigger: q ? { plan: q.name, gb: q.gb, month: q.prices.month } : null };
  });
  return { rows, cheapest: rows.filter((r) => r.perGb === min), aboveOwn: rows.filter((r) => r.aboveOwn), skipped };
}

/**
 * 各付款周期相当于几个月的月付。uniform：每个周期在所有常规档上的比值都相同（这时页面只写一句话，不列整张表）。
 * yearBreakEven：有年付价的档，年付相当于几个月月付、用满几个月才比逐月付省。
 * compact：不是 uniform，但每一档都有年付价且比值相同，其余周期只有个别档标了价、标了价的比值也相同（跨界云）。
 *   这时页面也只写一句话；sparse 列出这些周期各是哪几档有价、相当于几个月。
 */
export function cycleRatios(b) {
  const reg = regularPlans(b);
  const cycles = b.cyclesOffered.filter((c) => c !== 'month');
  const rows = reg.map((p) => ({
    plan: p.name, gb: p.gb, month: p.prices.month,
    ratios: Object.fromEntries(cycles.filter((c) => p.prices[c]).map((c) => [c, round2(p.prices[c] / p.prices.month)])),
  }));
  const perCycle = Object.fromEntries(cycles.map((c) => {
    const vals = rows.map((r) => r.ratios[c] ?? null);
    const have = vals.filter((v) => v != null);
    return [c, { all: have.length === vals.length, same: new Set(have).size === 1, value: have[0] ?? null }];
  }));
  const uniform = cycles.length > 0 && cycles.every((c) => perCycle[c].all && perCycle[c].same);
  // 用满几个月按原价的比值算（D25），不拿舍入到两位的 ratio 算
  const yearBreakEven = reg.filter((p) => p.prices.year).map((p) => ({ plan: p.name, ratio: round2(p.prices.year / p.prices.month), months: breakEvenMonths(p.prices.year / p.prices.month) }));
  const compact = !uniform && !!perCycle.year?.all && cycles.every((c) => perCycle[c].same);
  const sparse = cycles.filter((c) => !perCycle[c].all && perCycle[c].same).map((c) => ({ cycle: c, plans: rows.filter((r) => r.ratios[c] != null).map((r) => r.plan), value: perCycle[c].value }));
  return {
    cycles, rows, perCycle, uniform, compact, sparse,
    uniformRatios: uniform ? Object.fromEntries(cycles.map((c) => [c, perCycle[c].value])) : null,
    yearBreakEven, monthOnly: rows.filter((r) => !Object.keys(r.ratios).length).map((r) => r.plan),
  };
}
// 年付的钱相当于 raw 个月的月付时，用满几个月才比逐月付省
const breakEvenMonths = (raw) => Math.floor(raw + 1e-9) + 1;

/**
 * 「年付折算」一节用的数。
 * example：举例用的那一档。入门档有年付价就用入门档（isEntry 为 true），没有（大佬云）就用有年付价的档里月付最低的一档。
 *   cycles 是这一档月付以外各付款周期的金额、相当于几个月月付（ratio）、比逐月付同样月数少付多少（saved，可能为负）。
 * lo / hi：年付折算最低、最高的档。先按原价的比值（年付 ÷ 月付，不舍入）排，舍入到两位后相同的几档并列列出（D25、D6）：
 *   plans 按原价比值从低到高；ratio 是舍入后的数；exact 表示这几档按原价也完全相同；months 是用满几个月才比逐月付省（按原价算）。
 * allSame：有年付价的各档舍入后是同一个数；allExact：按原价也完全相同。没有年付价时 example、lo、hi 都是 null。
 */
export function yearlySummary(b) {
  const reg = regularPlans(b);
  const withYear = reg.filter((p) => p.prices.year).map((p) => {
    const raw = p.prices.year / p.prices.month;
    return { plan: p.name, month: p.prices.month, year: p.prices.year, raw, ratio: round2(raw), months: breakEvenMonths(raw) };
  });
  if (!withYear.length) return { count: 0, total: reg.length, example: null, lo: null, hi: null, allSame: false, allExact: false };
  const entry = reg.find((p) => p.name === b.minMonth.plan);
  const ex = entry?.prices.year ? entry : [...reg].filter((p) => p.prices.year).sort((x, y) => x.prices.month - y.prices.month)[0];
  const example = {
    plan: ex.name, gb: ex.gb, month: ex.prices.month, year: ex.prices.year, isEntry: ex === entry, ratio: round2(ex.prices.year / ex.prices.month),
    cycles: CYCLE_ORDER.filter((c) => c !== 'month' && ex.prices[c]).map((c) => ({
      cycle: c, label: CYCLES[c].label, price: ex.prices[c], span: CYCLES[c].months,
      ratio: round2(ex.prices[c] / ex.prices.month), saved: round2(CYCLES[c].months * ex.prices.month - ex.prices[c]),
    })),
  };
  const sorted = [...withYear].sort((x, y) => x.raw - y.raw);
  const group = (ratio) => {
    const g = sorted.filter((x) => x.ratio === ratio);
    return { plans: g.map((x) => x.plan), ratio, exact: g.at(-1).raw - g[0].raw < 1e-9, months: [...new Set(g.map((x) => x.months))] };
  };
  const lo = group(sorted[0].ratio), hi = group(sorted.at(-1).ratio);
  return { count: withYear.length, total: reg.length, example, lo, hi, allSame: lo.ratio === hi.ratio, allExact: sorted.at(-1).raw - sorted[0].raw < 1e-9 };
}
/**
 * 「年付折算」一节的 H2：带品牌名、举例那一档的年付金额和它相当于几个月的月付。20 个品牌页互不相同（测试里有断言）。
 */
export function yearlyHeading(b) {
  const ex = yearlySummary(b).example;
  if (!ex) return zh`${b.name}年付折算：资料没有年付价`;
  return zh`${b.name}年付折算：${ex.plan}年付 ${yuan(ex.year)}，相当于 ${ex.ratio} 个月的月付`;
}
/**
 * 「流量规则」一节的节首说明。规则是照录的品牌资料；里面有不限速、不降速或带宽数字时，点明这是品牌的说法、本站没有测过。
 * 只生成这一句说明，不改动、不补写资料里的条目。
 */
export function rulesNote(b) {
  const all = b.rules.join('；');
  const said = [/不限速/.test(all) && '不限速', /不降速/.test(all) && '不降速', /bps|带宽/i.test(all) && '带宽上限'].filter(Boolean);
  return said.length ? `以下是品牌资料原文；${said.join('、')}是品牌的说法，本站没有测过。` : '以下是品牌资料原文。';
}

const SPEED_KIND = {
  'brand-miaoko': { label: '品牌方批量测速', anchor: 'g1' },
  'client-latency': { label: '客户端节点延迟截图', anchor: 'g2' },
  'owner-ipcheck': { label: '站长单节点测速', anchor: 'g3' },
};
// 一条测速记录的一句话读数：只照录记录里的数，批量测速取各地区中位数里最低和最高的两个
function speedHeadline(s) {
  if (s.type === 'brand-miaoko') {
    const rs = s.regions.filter((r) => r.medianMBs != null).sort((x, y) => x.medianMBs - y.medianMBs);
    const lo = rs[0], hi = rs.at(-1);
    const own = '品牌方提供，本站未复测';
    if (!lo) return `${s.nodes} 个节点，${own}`;
    return lo === hi
      ? `${s.nodes} 个节点，${lo.region}的平均速度中位数 ${lo.medianMBs} MB/s，${own}`
      : `${s.nodes} 个节点，各地区平均速度中位数最低 ${lo.medianMBs} MB/s（${lo.region}），最高 ${hi.medianMBs} MB/s（${hi.region}），${own}`;
  }
  if (s.type === 'client-latency') return `${s.nodes} 个节点里 ${s.responded} 个有响应，平均延迟 ${s.avgMs} ms，没有带宽读数`;
  return `只测了一个节点（${s.node.replace(/（.*$/, '')}），下载 ${s.downMbps} Mbps，上传 ${s.upMbps} Mbps，延迟 ${s.latencyMs} ms`;
}
/** 测速记录的概况：几条、各是什么口径、日期（区间原样显示）、一句话读数、最近一次距统计基准日多少天 */
export function speedSummary(b) {
  return {
    count: b.speed.length,
    items: b.speed.map((s) => ({ type: s.type, ...SPEED_KIND[s.type], dateText: speedDateInfo(s)?.text ?? '资料未写日期', hasBandwidth: s.type !== 'client-latency', headline: speedHeadline(s) })),
    latestText: latestSpeedDateText(b), ageDays: speedAgeDays(b), recent: isRecent(b), asOf: STATS_DATE, recentDays: RECENT_DAYS,
  };
}

/**
 * 没有测速记录时写在「下单前核对」里的那一条，各家同一句。
 * 灵动云的资料标题和导语原来提到过测速（正文没有这一节），2026-12-30 站长确认删去那句话，这里不再单独说明。
 */
export function noSpeedNote(b) {
  if (b.speed.length) return '';
  return '没有测速记录，本站也不借用别家的数据。先买一个月，在自己常用的时段试。';
}

/** 七个可核对项逐项的结果，detail 是这家资料里对应的原话或数字 */
export function checkDetail(b) {
  const cov = couponCoverage(b);
  const sp = speedSummary(b);
  const none = '没有测速记录';
  const detail = {
    month: zh`${b.minMonth.plan}月付 ${yuan(b.minMonth.price)}`,
    refund: `资料原文：「${b.support.refund}」`,
    nodes: b.network.nodeCountPlus ? `资料写的是 ${b.network.nodeCount}+ 个` : `${b.network.nodeCount} 个`,
    coupon: zh`${b.coupon.code} ${cov.discount}，${cov.short}${cov.uncovered.length ? zh`，不含${cov.uncovered.join('、')}` : ''}`,
    speed: sp.count ? `${sp.count} 条：${sp.items.map((i) => i.label).join('、')}` : none,
    bandwidth: !sp.count ? none : sp.items.some((i) => i.hasBandwidth) ? `${sp.items.filter((i) => i.hasBandwidth).map((i) => i.label).join('、')}有带宽读数` : '现有记录只有延迟读数',
    recent: sp.count ? `最近一次 ${sp.latestText}，距统计基准日 ${STATS_DATE} ${sp.ageDays} 天` : none,
  };
  return checkItems(b).map((c) => ({ ...c, detail: detail[c.key] }));
}

/** 协议名的列表。资料没有单列协议时（神行云）从「线路特点」里取 */
export function protocolsOf(b) {
  const text = lineRows.find((r) => r.slug === b.slug)?.protocol || '';
  return text === '资料未写' ? [] : text.replace(/（[^）]*）/g, '').split('、').map((t) => t.trim()).filter(Boolean);
}

const FIVE = ['香港', '台湾', '日本', '新加坡', '美国'];
/** 资料列出的节点地区里，常见五地之外的那些 */
export function regionsBeyondFive(b) {
  return b.network.regionsText.split('，共')[0].split('、').map((r) => r.replace(/等$/, '').trim()).filter((r) => r && !FIVE.includes(r));
}
const foundedYear = (b) => +((b.founded || '').match(/\d{4}/) || [0])[0] || null;
const directPay = (b) => b.support.payment.split('；')[0].replace(/^仅支持/, '').replace(/（.*$/, '').split('、').map((t) => t.trim());

/** 少见：20 家里不超过这么多家满足 */
export const RARE_MAX = 3;
// 逐条定义「这家资料里有、别家多数没有」的事实。每条都能由 20 家数据判定，好坏都收。
// key 相同的品牌算同一组，所以 label 只写这一组共同的判定条件，同一个 key 下各家的 label 必须逐字相同；
// 只属于这一家的数字、档名、原文放进 own，页面上接在 label 后面的括号里。
// bare 为 true 的条目本身已经是「20 家里最…」，后面不再接家数。
const FEATURES = [
  (b) => { const c = checkScore(b); return c.ok === c.total && { key: 'check-all', label: `${c.total} 个可核对项全部满足` }; },
  (b) => (b.cyclesOffered.includes('year2') || b.cyclesOffered.includes('year3')) && { key: 'long-price', label: '价目表列出了两年付、三年付的金额' },
  (b) => limitedPlans(b).length > 0 && { key: 'limited', label: '有限时开放的档位', own: limitedPlans(b).map((p) => `${p.name}，月付 ${yuan(p.prices.month)}`).join('；') },
  (b) => refundClass(b) === 'yes' && { key: 'refund-yes', label: '退款一栏写明支持退款', own: `原文「${b.support.refund}」` },
  (b) => refundClass(b) === 'no' && { key: 'refund-no', label: '退款一栏写明不支持退款' },
  (b) => trialClass(b) === 'unknown' && { key: 'trial-unknown', label: '资料没有写试用规则' },
  (b) => screenshotBrands.some((x) => x.slug === b.slug) && { key: 'screenshot', label: '核实依据里另附官网套餐页截图' },
  (b) => protocolsOf(b).map((t) => ({ key: `proto:${t}`, label: `协议里列了 ${t}` })),
  (b) => b.network.perRegionLines.length > 0 && { key: 'region-lines', label: '逐个地区写了线路类型' },
  (b) => { const r = regionsBeyondFive(b); return r.length > 0 && { key: 'regions-wide', label: `节点地区不止${FIVE.join('、')}`, own: `另列了${r.slice(0, 3).join('、')}${r.length > 3 ? `等 ${r.length} 处` : ''}` }; },
  (b) => { const d = directPay(b); return d.length === 1 && d[0] === '支付宝' && { key: 'pay-alipay-only', label: '不用找客服就能用的付款方式只有支付宝', own: `原文「${b.support.payment}」` }; },
  (b) => !/USDT/i.test(b.support.payment) && { key: 'no-usdt', label: '付款方式里没有 USDT' },
  (b) => couponCoverage(b).once && { key: 'coupon-once', label: '优惠码只能用一次', own: `原文「${b.coupon.limit}」` },
  // 按具体周期分组：光速云不能用于年付、飞猫云不能用于月付，是两件事，不能算成同一组
  (b) => { const c = couponCoverage(b); return c.excludedCycles.length > 0 && { key: `coupon-cycle:${c.excludedCycles.join('+')}`, label: `优惠码不能用于${c.excludedCycles.map((x) => CYCLES[x].label).join('、')}` }; },
  (b) => ({ key: `discount:${b.coupon.discount}`, label: `优惠码是 ${discountShort(b)}` }),
  (b) => ({ key: `plans:${regularPlans(b).length}`, label: `常规周期套餐是 ${regularPlans(b).length} 档` }),
  (b) => { const m = regularPlans(b).filter((p) => CYCLE_ORDER.every((c) => c === 'month' || !p.prices[c])); return m.length > 0 && { key: 'month-only', label: '有只列了月付价的档位', own: m.map((p) => p.name).join('、') }; },
  (b) => b.maxGb.gb === Math.max(...brands.map((x) => x.maxGb.gb)) && { key: 'max-gb', bare: true, label: zh`${b.maxGb.plan}档每月 ${b.maxGb.gb} GB，${N} 家的周期套餐里没有更大的单档` },
  (b) => new Set(b.speed.map((s) => s.type)).size >= 2 && { key: 'two-kinds', label: '有两种口径的测速记录' },
  (b) => /Linux/.test(b.client.systems) && { key: 'linux', label: '支持系统里写了 Linux' },
  (b) => !!nodeHistoryNote(b) && { key: 'node-history', label: '资料里另有一条历史节点数记录' },
  (b) => b.media.unlockTests.some((t) => /品牌方检测/.test(t) && /(OpenAI|Gemini|Copilot)/.test(t)) && { key: 'ai-unlock', label: '附了品牌方做的 AI 解锁检测' },
  (b) => b.plans.unlimited.some((p) => /限\s*\d+\s*台/.test(p.note || '')) && { key: 'pack-device-limit', label: '不限时流量包限制设备数' },
  (b) => { const y = foundedYear(b); return y && y === Math.min(...brands.map(foundedYear).filter(Boolean)) && { key: 'founded-earliest', bare: true, label: `资料标注成立于 ${y} 年，${N} 家里年份最早` }; },
  (b) => b.rules.some((r) => /重置包/.test(r)) && { key: 'reset-pack', label: '写明流量用完可以买同档重置包，价格等于该档月付价' },
  (b) => !b.support.hours && { key: 'hours-missing', label: '资料没有写客服时间' },
  (b) => b.network.nodeCountPlus && { key: 'node-plus', label: '节点总数只写了约数，没有确切数字', own: `这家写的是 ${b.network.nodeCount}+` },
  (b) => b.plans.unlimited.length === 0 && { key: 'no-unlimited', label: '没有不限时流量包' },
  (b) => ({ key: `annual-packs:${b.plans.annualPack.length}`, label: `年付小包有 ${b.plans.annualPack.length} 个` }),
];
const featuresOf = (b) => FEATURES.flatMap((f) => { const r = f(b); return !r ? [] : Array.isArray(r) ? r : [r]; });
const featureOwners = (() => {
  const m = new Map();
  for (const x of brands) for (const f of featuresOf(x)) (m.get(f.key) || m.set(f.key, []).get(f.key)).push(x);
  return m;
})();
/**
 * 这家资料里少见的事实：20 家里不超过 RARE_MAX 家满足的条目。
 * count 是满足的家数（含本品牌），others 是另外几家；only 表示只有这一家。按家数从少到多排。
 * label 是这一组共同的判定条件，own 是只属于这一家的数字或原文（可能没有），text 是两者拼好的整句。
 */
export function rareFacts(b) {
  return featuresOf(b)
    .map((f, i) => { const owners = featureOwners.get(f.key); return { ...f, text: f.own ? `${f.label}（${f.own}）` : f.label, i, count: owners.length, total: N, only: owners.length === 1, others: owners.filter((x) => x.slug !== b.slug).map(link) }; })
    .filter((f) => f.count <= RARE_MAX)
    .sort((x, y) => x.count - y.count || x.i - y.i)
    .map(({ i, ...f }) => f);
}

/** 流量规则里有没有写周期套餐怎么重置。只提到某个年付小包或流量包名字的不算 */
export function cycleResetKnown(b) {
  const packNames = [...b.plans.annualPack, ...b.plans.unlimited].map((p) => p.name.split('·').pop().trim()).filter(Boolean);
  return b.rules.some((r) => /(重置|刷新)/.test(r) && (/周期套餐/.test(r) || !packNames.some((n) => r.includes(n))));
}

/** 资料里的检测记录。站长实测如果没有写日期，加上「资料未写日期和节点」的标注 */
export function unlockRecords(b) {
  return [
    ...b.media.unlockTests.map((t) => ({ text: t, undated: /^站长实测/.test(t) && !/\d{4}-\d{2}-\d{2}/.test(t) })),
    ...b.media.unlockNotes.map((t) => ({ text: t, undated: false })),
  ];
}

/**
 * 检测记录里有「站长实测」、这家又没有任何测速记录时为 true（目前只有灵动云）。
 * 页面上要在检测记录前说明：这是连通性检测，不是测速。有测速记录的品牌（飞V、浪网、隐形人）和只有品牌方检测的品牌不输出这句。
 */
export const unlockNotSpeed = (b) => b.speed.length === 0 && b.media.unlockTests.some((t) => /^站长实测/.test(t));

/** 「支持系统」里提到 Nextin 的那一段原文（都是 iOS 那一项）；没提到返回空字符串 */
export function nextinNote(b) {
  const sys = b.client.systems || '';
  if (!/Nextin/.test(sys)) return '';
  return (sys.match(/iOS[^、，（]*（[^）]*Nextin[^）]*）/) || sys.match(/[^、，]*Nextin[^、，]*/) || [''])[0].trim();
}

/**
 * 下单前核对：每一条都由这家的资料生成，资料里缺的关键项也列在这里。
 * key 用来测试；带 anchor 的条目在页面上挂对应的 id（没有测速一节的品牌用它承接 #speed 链接）。
 */
export function todoList(b) {
  const out = [];
  const add = (key, text, anchor) => out.push({ key, text, ...(anchor ? { anchor } : {}) });
  const cov = couponCoverage(b);
  const s = b.couponScope;
  const refund = refundClass(b);
  const sp = speedSummary(b);
  // R20：其余档不能用码是本站按「适用套餐」一栏的推断，不是资料原话，句子里写明出处
  if (cov.uncovered.length) add('coupon-plans', zh`优惠码 ${b.coupon.code}：资料的适用套餐一栏只列了「${cov.plans.join('、')}」，本站按${cov.uncovered.join('、')}不能用码计算，下单前在结算页确认。`);
  if (cov.excludedCycles.length) add('coupon-cycles', `优惠码不能用于${cov.excludedCycles.map((c) => CYCLES[c].label).join('、')}。`);
  if (cov.once) add('coupon-once', cov.firstOrder
    ? `优惠码只能用在第一单（资料原文「${b.coupon.limit}」），第一单买哪一档、选哪种付款周期先想好，续费按原价算。`
    : `优惠码只能用一次（资料原文「${b.coupon.limit}」），用在哪一单先想好。`);
  else if (s?.newOnly) add('coupon-new', '优惠码限新用户，续费按原价算。');
  for (const p of limitedPlans(b)) add('limited', `「${p.name}」是限时开放的档位，资料没有写开放时间，月付 ${yuan(p.prices.month)} 不能当常规价。`);
  if (refund === 'no') add('refund-no', '资料写明不支持退款，第一次购买先选月付。');
  if (refund === 'ask') add('refund-ask', `退款的说法是「${b.support.refund}」，付款前向客服问清条件并留下记录。`);
  if (trialClass(b) === 'unknown') add('trial-unknown', '资料未见试用说明，能不能试用要自己问客服。');
  if (!sp.count) add('no-speed', noSpeedNote(b), 'speed');
  else if (!sp.recent) add('stale-speed', `最近一次测速是 ${sp.latestText}，距统计基准日 ${STATS_DATE} 已有 ${sp.ageDays} 天，超过 ${RECENT_DAYS} 天。`);
  if (b.network.nodeCountPlus) add('node-plus', `节点总数资料只写了 ${b.network.nodeCount}+，以客户端里实际显示的为准。`);
  if (nodeHistoryNote(b)) add('node-history', nodeHistoryNote(b));
  if (!cycleResetKnown(b)) add('reset-unknown', '周期套餐的流量重置与结转规则资料未写，下单前问清。');
  const nextin = nextinNote(b);
  if (nextin) add('nextin', `iOS 要用 Nextin（资料原文「${nextin}」），先确认自己能装上。`);
  if (!/微信/.test(b.support.payment.split('；')[0])) add('payment', `付款方式是「${b.support.payment}」，确认自己用得上。`);
  if (!b.support.hours) add('hours-missing', '资料没有写客服时间，着急时能不能找到人要自己试。');
  return out;
}

/**
 * 资料类小节的先后：哪一节在这家的资料里内容多、或者有别家少见的东西，就排在前面。
 * 分数只用来排序，不显示。没有测速记录时不含 speed（那一节整节不输出）。
 */
export function detailOrder(b) {
  const cov = couponCoverage(b);
  const sp = speedSummary(b);
  const rare = (key) => (featureOwners.get(key)?.length ?? 99) <= RARE_MAX;
  const score = {
    speed: sp.count ? 2 * sp.count + (sp.items.some((i) => i.hasBandwidth) ? 1 : 0) + (sp.recent ? 1 : 0) : -1,
    network: 1 + (b.network.perRegionLines.length ? 3 : 0) + (protocolsOf(b).some((t) => rare(`proto:${t}`)) ? 3 : 0) + (regionsBeyondFive(b).length ? 2 : 0) + (/；/.test(b.network.lineType || '') ? 1 : 0) + (b.network.extra.length ? 1 : 0),
    media: 1 + 2 * b.media.unlockTests.length + 2 * b.media.unlockNotes.length,
    coupon: 2 + (cov.uncovered.length ? 2 : 0) + (cov.excludedCycles.length ? 2 : 0) + (cov.once ? 1 : 0),
    rules: 1 + (b.rules.some((r) => /重置包/.test(r)) ? 2 : 0) + (b.rules.length >= 4 ? 1 : 0),
    client: 1 + (/Nextin/.test(b.client.systems) ? 2 : 0) + (b.client.other ? 1 : 0) + (/限/.test(b.client.devices) ? 1 : 0),
    support: 1 + (refundClass(b) !== 'ask' ? 3 : 0) + (/微信/.test(b.support.payment.split('；')[0]) ? 0 : 1) + (b.support.hours ? 0 : 1) + (b.officialSite ? 1 : 0),
  };
  const base = ['speed', 'network', 'media', 'coupon', 'rules', 'client', 'support'];
  return base.filter((id) => score[id] >= 0).sort((x, y) => score[y] - score[x] || base.indexOf(x) - base.indexOf(y));
}
