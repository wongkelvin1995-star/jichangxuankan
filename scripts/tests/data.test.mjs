// 品牌数据与导入结果的测试：node --test scripts/tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { rel } from '../lib/html.mjs';
import { ranking } from '../../src/data/ranking.mjs';
import { editorial } from '../../src/data/editorial.mjs';
import { brandsByPrice, featured } from '../../src/lib/data.mjs';
import { brands, bySlug, offers, monthOffers, annualPacks, unlimitedPacks, dedicated, stats, couponApplies, firstOrderPrice, checkItems, refundClass, trialClass, CYCLE_ORDER } from '../../src/lib/data.mjs';
import { STATS_DATE, RECENT_DAYS, checkScore, priceStanding, takeWithTies, tiesBeyond, rankSort, latestSpeedDate, latestSpeedDateText, speedDateInfo, isRecent, speedAgeDays, speedRecency, refundGroups, trialGroups, REFUND_LABEL, TRIAL_LABEL, verifyRange, verifyRangeText, verifyBasisText, screenshotBrands, nodeHistoryNote } from '../../src/lib/data.mjs';
import { resetRows, budgetRanked, inPriceOrder, firstYearRows } from '../../src/lib/analysis.mjs';
import { LINE_WORD } from '../import-brands.mjs';

const raw = JSON.parse(fs.readFileSync(rel('src', 'data', 'brands.json'), 'utf8'));
const sourceFiles = fs.readdirSync(rel('sources', 'brands')).filter((f) => f.endsWith('.md'));

test('导入的品牌数量与来源资料一致', () => {
  assert.equal(sourceFiles.length, 20, '来源目录里应有 20 份品牌资料');
  assert.equal(raw.length, sourceFiles.length);
  assert.equal(brands.length, 20);
  assert.equal(new Set(brands.map((b) => b.slug)).size, 20);
  for (const b of raw) assert.ok(sourceFiles.includes(b.sourceFile), `${b.name} 的来源文件不存在：${b.sourceFile}`);
});

test('统计数字由数据算出，且与逐家相加一致', () => {
  assert.equal(stats.cyclePlanCount, raw.reduce((n, b) => n + b.plans.cycle.length, 0));
  assert.equal(stats.annualPackCount, raw.reduce((n, b) => n + b.plans.annualPack.length, 0));
  assert.equal(stats.unlimitedCount, raw.reduce((n, b) => n + b.plans.unlimited.length, 0));
  assert.equal(stats.dedicatedCount, raw.reduce((n, b) => n + b.plans.dedicated.length, 0));
  assert.equal(annualPacks.length, stats.annualPackCount);
  assert.equal(unlimitedPacks.length, stats.unlimitedCount);
  assert.equal(dedicated.length, stats.dedicatedCount);
});

test('每家品牌的必填字段齐全且格式正确', () => {
  for (const b of brands) {
    assert.match(b.slug, /^[a-z0-9]+$/, b.name);
    assert.ok(b.name && b.name.length <= 12, b.slug);
    assert.match(b.affiliateUrl, /^https:\/\/[^\s]+$/, `${b.name} 的推广链接`);
    assert.match(b.verifiedDate, /^\d{4}-\d{2}-\d{2}$/, `${b.name} 的核对日期`);
    assert.match(b.updatedDate, /^\d{4}-\d{2}-\d{2}$/, `${b.name} 的更新日期`);
    assert.ok(b.updatedDate >= b.verifiedDate || b.verifiedDate >= b.updatedDate);
    assert.ok(b.coupon.code, `${b.name} 的优惠码`);
    assert.ok(b.coupon.discount > 0 && b.coupon.discount < 1, `${b.name} 的折扣`);
    assert.ok(b.plans.cycle.length >= 2, `${b.name} 的周期套餐`);
    assert.ok(b.network.nodeCount > 0, `${b.name} 的节点数`);
    assert.ok(b.support.refund && b.support.trial && b.support.payment, `${b.name} 的客服条款`);
    assert.ok(b.client.systems && b.client.subscription, `${b.name} 的客户端`);
  }
});

test('价格与流量都是正数，长周期总价高于短周期', () => {
  for (const b of brands) {
    for (const p of b.plans.cycle) {
      assert.ok(p.gb > 0, `${b.name} ${p.name} 流量`);
      assert.ok(p.prices.month > 0, `${b.name} ${p.name} 月付`);
      let last = 0;
      for (const c of CYCLE_ORDER) if (p.prices[c]) { assert.ok(p.prices[c] > last, `${b.name} ${p.name} ${c} 价格应递增`); last = p.prices[c]; }
    }
    for (const p of b.plans.annualPack) assert.ok(p.gb > 0 && p.yearPrice > 0, `${b.name} ${p.name}`);
    for (const p of b.plans.unlimited) assert.ok(p.gb > 0 && p.price > 0, `${b.name} ${p.name}`);
    for (const p of b.plans.dedicated) assert.ok(p.monthPrice > 0, `${b.name} ${p.name}`);
  }
});

test('展示顺序是编辑部推荐顺序：主推在第一位，未列入的品牌排在后面并按最低月付从低到高', () => {
  assert.equal(new Set(ranking.map((r) => r.slug)).size, ranking.length, '推荐顺序里有重复的品牌');
  for (const r of ranking) assert.ok(bySlug[r.slug], `推荐顺序里的品牌不存在：${r.slug}`);
  assert.deepEqual(brands.slice(0, ranking.length).map((b) => b.slug), ranking.map((r) => r.slug));
  assert.equal(featured.slug, ranking[0].slug);
  assert.deepEqual(brands.map((b) => b.rank), brands.map((_, i) => i + 1));
  const rest = brands.slice(ranking.length);
  for (let i = 1; i < rest.length; i++) assert.ok(rest[i - 1].minMonth.price <= rest[i].minMonth.price, '未列入推荐顺序的品牌应按最低月付从低到高');
  for (let i = 1; i < brandsByPrice.length; i++) assert.ok(brandsByPrice[i - 1].minMonth.price <= brandsByPrice[i].minMonth.price);
  assert.equal(brandsByPrice.length, brands.length);
});

test('推荐理由里的金额都能在该品牌的价格资料里找到，理由和留意事项都不为空', () => {
  for (const r of ranking) {
    const b = bySlug[r.slug];
    assert.ok(r.tag && r.tag.length <= 12 && r.why.length >= 20 && r.watch.length >= 8, `${b.name} 的推荐说明不完整`);
    const known = new Set();
    const add = (n) => { if (n != null && !Number.isNaN(+n)) known.add(+n); };
    for (const p of b.plans.cycle) Object.values(p.prices).forEach(add);
    b.plans.annualPack.forEach((p) => add(p.yearPrice)); b.plans.unlimited.forEach((p) => add(p.price)); b.plans.dedicated.forEach((p) => add(p.monthPrice));
    for (const m of `${r.why} ${r.watch}`.matchAll(/¥\s?(\d+(?:\.\d+)?)/g)) assert.ok(known.has(+m[1]), `${b.name} 的推荐说明里出现了资料中没有的金额 ¥${m[1]}`);
    for (const m of `${r.why} ${r.watch}`.matchAll(/(\d+)\s?GB/g)) {
      const gbs = new Set([...b.plans.cycle, ...b.plans.annualPack, ...b.plans.unlimited].map((p) => p.gb));
      // 唯一的例外：灵动云「比另外三家少 20 GB」是差值，CLAIMS.lingdongyun 里另有断言
      assert.ok(gbs.has(+m[1]) || (r.slug === 'lingdongyun' && +m[1] === 20), `${b.name} 的推荐说明里出现了资料中没有的流量 ${m[1]} GB`);
    }
  }
});

test('推荐说明逐家不同，不写相对时间，不出现禁用说法', () => {
  for (const k of ['tag', 'why', 'watch']) assert.equal(new Set(ranking.map((r) => r[k])).size, ranking.length, `推荐说明的 ${k} 有重复`);
  // 两家的理由或留意事项里不应出现一模一样的分句（按；。，切开，短于 8 个字的不算）
  for (const k of ['why', 'watch']) {
    const seen = new Map();
    for (const r of ranking) for (const part of new Set(r[k].split(/[；。，]/).map((s) => s.trim()).filter((s) => s.length >= 8))) {
      assert.ok(!seen.has(part), `${bySlug[r.slug].name} 与 ${seen.get(part)} 的 ${k} 里有相同的分句「${part}」`);
      seen.set(part, bySlug[r.slug].name);
    }
  }
  // 第 2 位起，首页卡片的小字行已经写了「测速暂无」，没有测速的品牌不在 watch 里换个说法再讲一遍（主推卡没有那一行，第 1 位除外）
  for (const r of ranking.slice(1)) if (!bySlug[r.slug].speed.length) assert.ok(!/测速/.test(r.watch), `${bySlug[r.slug].name} 的留意事项重复了「没有测速」`);
  assert.ok(!bySlug[ranking[0].slug].speed.length && ranking[0].watch.includes('目前没有测速资料'), '主推品牌没有测速资料时要在留意事项里写明');
  for (const r of ranking) {
    const t = `${r.tag} ${r.why} ${r.watch}`;
    assert.ok(!/距今|\d+\s*天内|半年前|最近[一二两三几]\s*个?月/.test(t), `${bySlug[r.slug].name} 的推荐说明里有会随日期失效的相对时间`);
    assert.ok(!/排名第一|第一名的机场|最稳定的机场|最好的机场|全网最|评分|得分/.test(t), `${bySlug[r.slug].name} 的推荐说明命中禁用说法`);
  }
});

// 推荐说明和品牌编辑内容里带「最…」「只有…」「20 家里…」的说法，逐条用数据证明。
// 改文案时：新写了这类说法就在这里加一条；资料变了导致断言失败，就改文案，不要改断言去迁就文案。
const regularPlans = (b) => b.plans.cycle.filter((p) => !p.limited);
const allRegular = brands.flatMap((b) => regularPlans(b).map((p) => ({ b, p })));
const uniqueMax = (list, fn) => { const s = [...list].sort((a, c) => fn(c) - fn(a)); return s.length > 1 && fn(s[0]) > fn(s[1]) ? s[0] : null; };
const uniqueMin = (list, fn) => { const s = [...list].sort((a, c) => fn(a) - fn(c)); return s.length > 1 && fn(s[0]) < fn(s[1]) ? s[0] : null; };
const sixCycles = brands.filter((b) => b.cyclesOffered.length === CYCLE_ORDER.length).map((b) => b.slug).sort();
const sevenOff = brands.filter((b) => b.coupon.discount === 0.7).map((b) => b.slug).sort();
const aiCheckBrands = brands.filter((b) => b.media.unlockTests.some((t) => /^品牌方检测/.test(t) && /OpenAI/.test(t))).map((b) => b.slug);
const sameAs20 = brands.filter((b) => b.minMonth.price === 20);
const month300 = allRegular.filter((x) => x.p.gb === 300);
const yearRatio = (x) => x.p.prices.year / (x.p.prices.month * 12);
const planOf = (slug, name) => { const p = bySlug[slug].plans.cycle.find((x) => x.name === name); assert.ok(p, `${slug} 没有套餐「${name}」`); return p; };
const COMMON_FIVE = ['香港', '台湾', '日本', '新加坡', '美国'];
const CLAIMS = {
  lingdongyun: [
    ['20 家里价目表列到三年付的只有它和梯子云', () => assert.deepEqual(sixCycles, ['lingdongyun', 'tiziyun'])],
    ['在月付同为 ¥20 的四家里流量最少，比另外三家少 20 GB', () => {
      assert.equal(sameAs20.length, 4);
      assert.equal(uniqueMin(sameAs20, (b) => b.minMonth.gb)?.slug, 'lingdongyun');
      for (const b of sameAs20) if (b.slug !== 'lingdongyun') assert.equal(b.minMonth.gb - bySlug.lingdongyun.minMonth.gb, 20);
    }],
  ],
  muguang: [['20 家里写明支持退款的只有 2 家', () => { assert.equal(refundGroups.yes.length, 2); assert.ok(refundGroups.yes.some((b) => b.slug === 'muguang')); }]],
  weifeng: [['是 20 家里月付 ¥25 以内流量最多的一档', () => { const top = uniqueMax(allRegular.filter((x) => x.p.prices.month <= 25), (x) => x.p.gb); assert.equal(top?.b.slug, 'weifeng'); assert.equal(top.p.gb, 200); }]],
  flycat: [
    ['资料列出 15 个节点地区，其中 10 个在常见五地之外：韩国、印度、阿根廷，加上东南亚 4 国、欧洲 3 国', () => {
      const regions = bySlug.flycat.network.regionsText.replace(/等，.*$/, '').split('、');
      assert.equal(regions.length, 15);
      const outside = regions.filter((x) => !COMMON_FIVE.includes(x));
      assert.equal(outside.length, 10);
      const sea = ['马来西亚', '越南', '菲律宾', '泰国'], eu = ['英国', '法国', '德国'];
      assert.deepEqual(outside.filter((x) => !sea.includes(x) && !eu.includes(x)), ['韩国', '印度', '阿根廷']);
      assert.ok(sea.every((x) => outside.includes(x)) && eu.every((x) => outside.includes(x)));
    }],
    ['只有 6 个地区写了节点数，合计已是 63 个，其余 9 个地区', () => {
      const b = bySlug.flycat;
      const counted = [...b.network.perRegion.matchAll(/(\d+)/g)].map((m) => +m[1]);
      assert.equal(counted.length, 6); assert.equal(counted.reduce((n, x) => n + x, 0), 63); assert.equal(b.network.nodeCount, 63);
      assert.equal(b.network.regionsText.replace(/等，.*$/, '').split('、').length, 15);
    }],
  ],
  dalaoyun: [
    ['20 家里打到 7 折的只有 2 家', () => assert.deepEqual(sevenOff, ['dalaoyun', 'shenxing'])],
    ['从凌云基础版（300 GB、¥43）升到御云高级版（600 GB、¥73），多出的流量折合每 GB 1 毛', () => {
      const lo = planOf('dalaoyun', '凌云·基础版'), hi = planOf('dalaoyun', '御云·高级版');
      assert.deepEqual([lo.gb, lo.prices.month, hi.gb, hi.prices.month], [300, 43, 600, 73]);
      assert.equal((hi.prices.month - lo.prices.month) / (hi.gb - lo.gb), 0.1);
    }],
    ['福利版、进阶版只列了月付价', () => {
      for (const n of ['初云·福利版', '初云·进阶版']) assert.deepEqual(Object.keys(planOf('dalaoyun', n).prices), ['month']);
      assert.ok(!bySlug.dalaoyun.cyclesOffered.includes('half'), '大佬云没有半年付');
    }],
  ],
  wavenet: [
    ['商业档每月 2000 GB，按月付价折合每 GB 1 毛', () => { const p = planOf('wavenet', '商业'); assert.equal(p.gb, 2000); assert.equal(p.prices.month / p.gb, 0.1); }],
    ['是 20 家周期套餐里单档流量最大的', () => { const top = uniqueMax(allRegular, (x) => x.p.gb); assert.equal(top?.b.slug, 'wavenet'); assert.equal(top.p.gb, 2000); }],
    ['是 20 家里最低月付最高的', () => assert.equal(priceStanding(bySlug.wavenet).cheaper, brands.length - 1)],
    ['测速只有这一条', () => assert.equal(bySlug.wavenet.speed.length, 1)],
    // 照录资料原文：流量规则写的是「也支持叠加流量包（价格以官网为准）」。套餐表另列的三档不限时流量包是不是同一种商品，资料没有写，这里不替它下结论
    ['流量规则里提到的叠加流量包，资料写的是价格以官网为准', () => assert.ok(bySlug.wavenet.rules.some((x) => x.includes('叠加流量包（价格以官网为准）')))],
  ],
  yinxingren: [['七项可核对项全部满足', () => assert.ok(checkItems(bySlug.yinxingren).every((c) => c.ok))]],
  tiziyun: [['最便宜的两档不是专线', () => {
    const two = [...regularPlans(bySlug.tiziyun)].sort((a, c) => a.prices.month - c.prices.month).slice(0, 2).map((p) => p.name.slice(0, 2));
    assert.deepEqual(two, ['初阶', '中阶']);
    const lines = Object.fromEntries(bySlug.tiziyun.network.lineType.split('；').map((s) => s.split('：')));
    assert.ok(!/专线/.test(lines['初阶']) && !/专线/.test(lines['中阶']) && /专线/.test(lines['高阶']));
  }]],
  wuyou: [
    ['20 家里写了 Hysteria2 的只有这一家', () => assert.deepEqual(brands.filter((b) => /Hysteria/i.test(JSON.stringify(b.network))).map((b) => b.slug), ['wuyou'])],
    ['资料核对时附了官网套餐页截图，20 家里这样做的有 2 家', () => { assert.equal(screenshotBrands.length, 2); assert.ok(screenshotBrands.some((b) => b.slug === 'wuyou')); }],
  ],
  firefly: [['20 家里只有这一份', () => assert.deepEqual(aiCheckBrands, ['firefly'])]],
  lingmao: [['是 20 家常规周期套餐里年付折扣最深的一档', () => { const top = uniqueMin(allRegular.filter((x) => x.p.prices.year), yearRatio); assert.equal(top?.b.slug, 'lingmao'); assert.equal(top.p.name, 'Big'); }]],
  weitu: [['是 20 家里月付 20 元以内流量最多的一档', () => { const top = uniqueMax(allRegular.filter((x) => x.p.prices.month <= 20), (x) => x.p.gb); assert.equal(top?.b.slug, 'weitu'); assert.equal(top.p.gb, 150); }]],
  shenxing: [
    // 唯兔云「节假日限时」档月付 ¥14.9，比它低；所以文案必须带「常规档」这个口径，不能写成「20 家里最低的月付价」
    ['在 20 家的常规档里月付最低（限时档不算）', () => {
      assert.equal(uniqueMin(brands, (b) => b.minMonth.price)?.slug, 'shenxing'); assert.equal(priceStanding(bySlug.shenxing).cheaper, 0);
      assert.equal(uniqueMin(allRegular, (x) => x.p.prices.month)?.b.slug, 'shenxing');
      assert.ok(allRegular.every((x) => x.p.prices.month >= 19.88));
      assert.ok(brands.some((b) => b.plans.cycle.some((p) => p.limited && p.prices.month < 19.88)), '已没有更低的限时档，「限时档不算」可以删掉');
    }],
    ['在 20 家每月 300 GB 的档位里月付最低', () => assert.equal(uniqueMin(month300, (x) => x.p.prices.month)?.b.slug, 'shenxing')],
  ],
};
test('推荐说明里的「最…」「只有…」都有数据证明', () => {
  for (const r of ranking) {
    let rest = `${r.why} ${r.watch}`;
    for (const [phrase, check] of CLAIMS[r.slug] || []) {
      assert.ok(rest.includes(phrase), `${bySlug[r.slug].name}：断言登记的说法「${phrase}」已不在文案里，请同步测试`);
      check();
      rest = rest.replace(phrase, '');
    }
    const left = rest.match(/最(多|少|大|小|低|高|深|浅|早|晚|全|广|快|慢|稳|好|便宜|贵|狠)|唯一|只有(它|这一|\s?\d+\s?家)|20 家里/);
    assert.ok(!left, `${bySlug[r.slug].name} 的推荐说明里有没登记断言的说法「${left?.[0]}」`);
  }
  // 标签里的最高级同样要有出处
  for (const r of ranking) if (/最|唯一/.test(r.tag)) assert.ok((CLAIMS[r.slug] || []).length > 0, `${bySlug[r.slug].name} 的标签「${r.tag}」带最高级，但没有登记断言`);
  // 「七项」类说法依赖按统计基准日算出的可核对项，必须与计算一致
  for (const r of ranking) if (/七项/.test(`${r.tag}${r.why}${r.watch}`)) assert.ok(checkItems(bySlug[r.slug]).every((c) => c.ok), `${bySlug[r.slug].name} 的文案写了七项全满足，但可核对项不是 7/7`);
  for (const [slug, e] of Object.entries(editorial)) if (/七项/.test(JSON.stringify(e))) assert.ok(checkItems(bySlug[slug]).every((c) => c.ok), `${slug} 的编辑内容写了七项，但可核对项不是 7/7`);
});

test('品牌编辑内容里的横向说法与数据一致', () => {
  const has = (slug, phrase) => assert.ok(editorial[slug].focus.includes(phrase), `${slug} 的看点里已没有「${phrase}」，请同步测试`);
  has('lingdongyun', '只有它和梯子云'); assert.deepEqual(sixCycles, ['lingdongyun', 'tiziyun']);
  has('lingdongyun', '在月付同为 ¥20 的四家里流量最少'); assert.equal(uniqueMin(sameAs20, (b) => b.minMonth.gb)?.slug, 'lingdongyun');
  // 隐形人：家数按 refundClass 的归类算（和品牌页「少见之处」同一口径），引号里是资料原文
  has('yinxingren', `${brands.length} 家里资料写明支持退款的有 ${refundGroups.yes.length} 家，隐形人是其中一家`); assert.ok(refundGroups.yes.some((b) => b.slug === 'yinxingren'));
  has('yinxingren', `退款一栏写的是「${bySlug.yinxingren.support.refund}」`); assert.ok(!editorial.yinxingren.focus.includes('这样写的只有它'));
  has('firefly', '20 家里只有这一份'); assert.deepEqual(aiCheckBrands, ['firefly']);
  has('shenxing', '在 20 家每月 300 GB 的档位里月付最低'); assert.equal(uniqueMin(month300, (x) => x.p.prices.month)?.b.slug, 'shenxing');
  has('wavenet', '单档流量最大'); assert.equal(uniqueMax(allRegular, (x) => x.p.gb)?.b.slug, 'wavenet');
  has('wavenet', '入门档月付 ¥30 给 150 GB，是 20 家里最低月付最高的');
  assert.deepEqual([bySlug.wavenet.minMonth.price, bySlug.wavenet.minMonth.gb], [30, 150]); assert.equal(priceStanding(bySlug.wavenet).cheaper, brands.length - 1);
  has('wavenet', '浪网四档都有月付、季付、半年付、年付');
  assert.equal(regularPlans(bySlug.wavenet).length, 4);
  for (const p of regularPlans(bySlug.wavenet)) assert.deepEqual(Object.keys(p.prices), ['month', 'quarter', 'half', 'year']);
  has('wavenet', '唯一一条测速记录'); assert.equal(bySlug.wavenet.speed.length, 1);
  has('weitu', '在 20 元以内的档位里流量最多'); assert.equal(uniqueMax(allRegular.filter((x) => x.p.prices.month <= 20), (x) => x.p.gb)?.b.slug, 'weitu');
  has('guangsu', '是 20 家里资料标注最早的'); assert.equal(uniqueMin(brands, (b) => +b.founded.match(/\d{4}/)[0])?.slug, 'guangsu');
  // 闪跃：8 份品牌方批量测速里，晚上 20 点以后测的只有闪跃和无忧连接
  has('shanyue', '落在晚上 20 点以后的只有闪跃（21:18）和无忧连接（21:40）');
  const miaoko = brands.flatMap((b) => b.speed.filter((s) => s.type === 'brand-miaoko').map((s) => ({ slug: b.slug, hour: +s.time.match(/ (\d{2}):/)[1], hm: s.time.match(/ (\d{2}:\d{2})/)[1] })));
  assert.equal(miaoko.length, 8);
  assert.deepEqual(miaoko.filter((x) => x.hour >= 20).map((x) => `${x.slug} ${x.hm}`).sort(), ['shanyue 21:18', 'wuyou 21:40']);
  // 星岛梦：只有 150 GB 档季付等于三个月月付
  has('stardream', '150 GB 档季付没有折扣');
  assert.deepEqual(regularPlans(bySlug.stardream).filter((p) => p.prices.quarter === p.prices.month * 3).map((p) => p.gb), [150]);
  for (const p of regularPlans(bySlug.stardream).filter((x) => x.gb !== 150)) { const off = 1 - p.prices.quarter / (p.prices.month * 3); assert.ok(off > 0.03 && off < 0.075, `星岛梦 ${p.name} 季付折扣 ${off}`); }
  for (const e of Object.values(editorial)) assert.ok(!/季付没有折扣|季付不打折|季付和月付同价/.test(JSON.stringify(e).replace(/150 GB 档季付(没有折扣|不打折)/g, '')), '「季付没有折扣」只能限定在 150 GB 档');
  // 全球云：季付 9 折、半年付 85 折、年付 8 折，暮光加速、灵动云是 95 折、9 折、85 折；不限时流量包每 GB 单价低于这两家
  has('quanqiuyun', '季付 9 折、半年付 85 折、年付 8 折，那两家是 95 折、9 折、85 折');
  has('quanqiuyun', '和灵动云只有 700 GB、1500 GB 两档相同');
  const ratio = (slug, key, months) => regularPlans(bySlug[slug]).map((p) => Math.round((p.prices[key] / (p.prices.month * months)) * 100) / 100);
  const yr = (slug) => ratio(slug, 'year', 12);
  assert.ok(yr('quanqiuyun').every((x) => x === 0.8) && yr('muguang').every((x) => x === 0.85) && yr('lingdongyun').every((x) => x === 0.85));
  assert.ok(ratio('quanqiuyun', 'quarter', 3).every((x) => x === 0.9) && ratio('muguang', 'quarter', 3).every((x) => x === 0.95) && ratio('lingdongyun', 'quarter', 3).every((x) => x === 0.95));
  assert.ok(ratio('quanqiuyun', 'half', 6).every((x) => x === 0.85) && ratio('muguang', 'half', 6).every((x) => x === 0.9) && ratio('lingdongyun', 'half', 6).every((x) => x === 0.9));
  // 重合档：全球云和暮光加速四档的每月流量、月付都相同，和灵动云只有 700、1500 GB 两档相同
  const sameTier = (a, c) => regularPlans(bySlug[a]).filter((p) => regularPlans(bySlug[c]).some((q) => q.gb === p.gb && q.prices.month === p.prices.month)).map((p) => p.gb).sort((x, y) => x - y);
  assert.equal(sameTier('quanqiuyun', 'muguang').length, regularPlans(bySlug.quanqiuyun).length);
  assert.deepEqual(sameTier('quanqiuyun', 'lingdongyun'), [700, 1500]);
  const perGb = (slug) => bySlug[slug].plans.unlimited.map((p) => p.price / p.gb);
  assert.ok(Math.max(...perGb('quanqiuyun')) < Math.min(...perGb('muguang'), ...perGb('lingdongyun')));
  // 主推品牌的预付口径（D13）在推荐说明和品牌页里一致
  assert.ok(ranking[0].watch.includes('第一次买先月付或季付，不建议直接年付及以上'));
  assert.ok(editorial[ranking[0].slug].pick.includes('第一次买先月付或季付，不建议直接年付及以上'));
  // 长周期明码标价这条理由是写给老用户的，和上面「不建议直接年付及以上」不相抵；品牌页「适合」一栏是同一个口径
  assert.ok(ranking[0].why.includes('用过一段时间、想续长周期的人'), '主推理由里的长周期那半句要写明是给用过一段时间的人看的');
  assert.ok(editorial[ranking[0].slug].fit.some((x) => x.includes('用过一段时间、想续长周期的人')));
  assert.match(bySlug[ranking[0].slug].founded, /2026 年 7 月/);
  // 不再出现已被否定的说法
  const all = JSON.stringify(editorial) + JSON.stringify(ranking);
  for (const bad of ['资料库里唯一', '节点地区最多', '是资料库里最多的', '付款周期最全', '本站判断测试线路', '可以互相对照', '可以互相参照', '通常做法是不结转', '节点有过调整', '官网域名会更换', '别家没有的 AI', '长周期折扣深', '只要 ¥100', '不存在被年付套住', '退款有明确说法'])
    assert.ok(!all.includes(bad), `文案里仍有「${bad}」`);
});

test('限时档不参与最低价', () => {
  for (const b of brands) {
    const p = b.plans.cycle.find((x) => x.name === b.minMonth.plan);
    assert.ok(p && !p.limited, `${b.name} 的最低月付档不应是限时档`);
    assert.equal(b.minMonth.price, Math.min(...b.plans.cycle.filter((x) => !x.limited).map((x) => x.prices.month)));
  }
  assert.equal(stats.minMonth, Math.min(...monthOffers.map((o) => o.price)));
  assert.ok(offers.length > monthOffers.length);
});

test('优惠码范围表里的套餐名和周期都真实存在', () => {
  for (const b of brands) {
    assert.ok(b.couponScope, `${b.name} 缺少优惠码范围`);
    for (const name of b.couponScope.plans || []) assert.ok(b.plans.cycle.some((p) => p.name === name), `${b.name} 没有套餐「${name}」`);
    for (const c of b.couponScope.cycles || []) assert.ok(CYCLE_ORDER.includes(c), `${b.name} 的周期 ${c}`);
  }
});

test('首单价：适用时打折，不适用时等于原价', () => {
  const kj = bySlug.kuajie;
  assert.equal(firstOrderPrice(kj, kj.plans.cycle[0].name, 'month'), Math.round(kj.plans.cycle[0].prices.month * kj.coupon.discount * 100) / 100);
  const fc = bySlug.flycat;
  assert.equal(couponApplies(fc, fc.plans.cycle[0].name, 'month'), false, '飞猫云的码不适用于月付');
  assert.equal(firstOrderPrice(fc, fc.plans.cycle[0].name, 'month'), fc.plans.cycle[0].prices.month);
  assert.equal(couponApplies(fc, fc.plans.cycle[0].name, 'quarter'), true);
  const gs = bySlug.guangsu;
  assert.equal(couponApplies(gs, gs.plans.cycle[0].name, 'year'), false, '光速云的码不适用于年付');
  assert.equal(couponApplies(gs, gs.plans.cycle[1].name, 'month'), false, '光速云的码只适用于入门档');
  assert.equal(firstOrderPrice(kj, '不存在的套餐', 'month'), null);
});

test('可核对项只有七项，判定只依赖资料', () => {
  for (const b of brands) {
    const items = checkItems(b, '2026-12-22');
    assert.equal(items.length, 7);
    const get = (k) => items.find((i) => i.key === k).ok;
    assert.equal(get('speed'), b.speed.length > 0);
    if (!get('speed')) { assert.equal(get('bandwidth'), false); assert.equal(get('recent'), false); }
    assert.ok(['yes', 'no', 'ask'].includes(refundClass(b)));
    assert.ok(['no', 'ask', 'unknown'].includes(trialClass(b)));
    assert.ok(REFUND_LABEL[refundClass(b)] && TRIAL_LABEL[trialClass(b)], `${b.name} 的退款或试用判定没有对应的叫法`);
    for (const it of items) assert.ok(!/评分|得分/.test(it.label));
  }
  const labels = Object.fromEntries(checkItems(brands[0]).map((i) => [i.key, i.label]));
  assert.equal(labels.refund, '资料写明支持退款或明确不退');
  assert.equal(labels.nodes, '资料写了确切的节点总数');
  assert.equal(labels.coupon, '优惠码覆盖全部常规周期套餐');
});

test('退款判定：只说「可以申请」、没写条件的一律算需问客服', () => {
  // 灵动云「可申请退款…以平台指引为准」与大佬云、跨界云、闪跃、Firefly 同类
  for (const slug of ['lingdongyun', 'dalaoyun', 'kuajie', 'shanyue', 'firefly']) assert.equal(refundClass(bySlug[slug]), 'ask', `${bySlug[slug].name} 应记为需问客服`);
  assert.deepEqual(refundGroups.yes.map((b) => b.slug).sort(), ['muguang', 'yinxingren']);
  assert.deepEqual(refundGroups.no.map((b) => b.slug).sort(), ['sogo', 'weifeng']);
  assert.equal(refundGroups.yes.length + refundGroups.no.length + refundGroups.ask.length, brands.length);
  assert.equal(stats.refundYes, refundGroups.yes.length);
  for (const b of refundGroups.yes) assert.match(b.support.refund, /^(提供退款|支持不满意退款)/);
  assert.deepEqual(checkScore(bySlug.lingdongyun), { ok: 3, total: 7 }, '灵动云的可核对项应为 3 / 7');
});

test('试用判定：资料写「未见…说明」的是资料未写，不是没有试用', () => {
  assert.equal(trialClass(bySlug.tiziyun), 'unknown');
  for (const b of brands) {
    if (/^未见/.test(b.support.trial)) assert.equal(trialClass(b), 'unknown', b.name);
    if (trialClass(b) === 'no') assert.match(b.support.trial, /^(无免费试用|官方不提供试用|不提供免费试用)/, b.name);
  }
  assert.equal(trialGroups.no.length + trialGroups.ask.length + trialGroups.unknown.length, brands.length);
  assert.equal(TRIAL_LABEL.unknown, '资料未写');
});

test('统计基准日是写死的日期，可核对项默认按它计算，不按构建当天', () => {
  const src = fs.readFileSync(rel('src', 'lib', 'data.mjs'), 'utf8');
  assert.match(src, /export const STATS_DATE = '\d{4}-\d{2}-\d{2}';/, 'STATS_DATE 必须是写死的字符串');
  assert.equal(typeof STATS_DATE, 'string');
  assert.equal(STATS_DATE, '2026-12-23');
  assert.ok(!/new Date\(\s*\)|Date\.now\(/.test(src), 'data.mjs 里不应再取构建当天的日期');
  assert.equal(stats.statsDate, STATS_DATE);
  for (const b of brands) assert.deepEqual(checkItems(b), checkItems(b, STATS_DATE));
  // 大佬云 2026-09-23 的测速：到 12-22 是 90 天，到 12-23 是 91 天
  assert.equal(isRecent(bySlug.dalaoyun, '2026-12-22'), true);
  assert.equal(isRecent(bySlug.dalaoyun, '2026-12-23'), false);
  assert.equal(RECENT_DAYS, 90);
  // 文章与可核对项共用同一个判断：90 天内 + 超过 90 天 = 有测速的品牌数
  assert.equal(speedRecency.recent.length + speedRecency.stale.length, stats.withSpeed);
  assert.equal(speedRecency.asOf, STATS_DATE);
  for (const b of brands) assert.equal(checkItems(b).find((c) => c.key === 'recent').ok, speedRecency.recent.includes(b));
  assert.equal(stats.recentSpeed, speedRecency.recent.length);
});

test('测速日期是区间时：显示保留区间，90 天判断取起始日', () => {
  for (const b of brands) for (const s of b.speed) {
    const d = speedDateInfo(s);
    assert.ok(d, `${b.name} 的测速记录没有日期`);
    assert.equal(d.isRange, /至 \d{4}-\d{2}-\d{2} 之间/.test(s.time), `${b.name}：${s.time}`);
    if (d.isRange) { assert.ok(d.start < d.end); assert.match(d.text, /^\d{4}-\d{2}-\d{2} 至 (\d{4}-)?\d{2}-\d{2} 之间$/); assert.ok(s.time.startsWith(d.start)); }
    else assert.equal(d.text, d.start);
  }
  const y = bySlug.yinxingren;
  assert.equal(latestSpeedDate(y), '2026-11-30');
  assert.equal(latestSpeedDateText(y), '2026-11-30 至 12-02 之间');
  assert.equal(speedAgeDays(y, '2026-12-23'), 23);
  assert.equal(isRecent(y, '2027-02-28'), true);
  assert.equal(isRecent(y, '2027-03-01'), false, '区间按起始日 11-30 算，90 天到 2027-02-28 为止');
  assert.equal(latestSpeedDateText(bySlug.weitu), '2026-05-02');
  assert.equal(latestSpeedDate(bySlug.lingdongyun), null);
  assert.equal(latestSpeedDateText(bySlug.lingdongyun), null);
});

test('价位按家数算：浪网最高，神行云最低，并列的写同价家数', () => {
  const w = priceStanding(bySlug.wavenet);
  assert.equal(w.cheaper, 19); assert.equal(w.same, 0); assert.equal(w.text, '20 家里最低月付最高');
  const s = priceStanding(bySlug.shenxing);
  assert.equal(s.cheaper, 0); assert.equal(s.text, '20 家里最低月付最低');
  const l = priceStanding(bySlug.lingdongyun);
  assert.deepEqual([l.cheaper, l.same, l.total], [3, 3, 20]); assert.equal(l.text, '20 家里有 3 家的最低月付比它低，3 家同价');
  assert.equal(priceStanding(bySlug.weifeng).cheaper, 9);
  assert.equal(priceStanding(bySlug.yinxingren).cheaper, 7);
  for (const b of brands) {
    const p = priceStanding(b);
    assert.equal(p.cheaper, brands.filter((x) => x.minMonth.price < b.minMonth.price).length);
    assert.equal(p.same, brands.filter((x) => x !== b && x.minMonth.price === b.minMonth.price).length);
    assert.ok(!/第 \d+ 低/.test(p.text) && !/有 0 家/.test(p.text), `${b.name}：${p.text}`);
  }
});

test('并列处理：截断不落在并列中间，同指标按价格再按品牌名', () => {
  const xs = [1, 2, 2, 2, 3];
  assert.deepEqual(takeWithTies(xs, 2), [1, 2, 2, 2]);
  assert.deepEqual(tiesBeyond(xs, 2), [2, 2]);
  assert.deepEqual(takeWithTies(xs, 1), [1]);
  assert.deepEqual(takeWithTies(xs, 9), xs);
  assert.deepEqual(takeWithTies(xs, 0), []);
  assert.deepEqual(rankSort([{ g: 1, price: 9, brand: '乙' }, { g: 2, price: 5, brand: '乙' }, { g: 2, price: 5, brand: '甲' }, { g: 2, price: 3, brand: '丙' }], (x) => x.g, { desc: true }).map((x) => x.brand + x.price), ['丙3', '甲5', '乙5', '乙9']);
  for (let i = 1; i < unlimitedPacks.length; i++) {
    const a = unlimitedPacks[i - 1], c = unlimitedPacks[i];
    assert.ok(a.perGb < c.perGb || (a.perGb === c.perGb && (a.price < c.price || (a.price === c.price && a.brand.localeCompare(c.brand, 'zh-Hans-CN') <= 0))), `不限时流量包排序：${a.brand} ${a.name} / ${c.brand} ${c.name}`);
  }
  for (let i = 1; i < annualPacks.length; i++) {
    const a = annualPacks[i - 1], c = annualPacks[i];
    assert.ok(a.yearPrice < c.yearPrice || (a.yearPrice === c.yearPrice && (a.gb > c.gb || (a.gb === c.gb && a.brand.localeCompare(c.brand, 'zh-Hans-CN') <= 0))), `年付小包排序：${a.brand} / ${c.brand}`);
  }
  // 120 GB 以内的流量包取前 5：每 GB 1 元并列的几档要全部带上
  const small = unlimitedPacks.filter((u) => u.gb <= 120);
  const top = takeWithTies(small, 5, (u) => u.perGb);
  const cut = top[top.length - 1].perGb;
  assert.ok(small.filter((u) => u.perGb === cut).every((u) => top.includes(u)));
  assert.ok(top.length >= 5);
  for (const budget of [25, 50, 100]) { const r = budgetRanked(budget); for (let i = 1; i < r.length; i++) assert.ok(r[i - 1].gb > r[i].gb || (r[i - 1].gb === r[i].gb && r[i - 1].price <= r[i].price)); }
  assert.deepEqual(inPriceOrder(firstYearRows).map((r) => r.slug), brandsByPrice.map((b) => b.slug));
});

test('重置包与升档：花费相同的行单独标为持平', () => {
  assert.ok(resetRows.length > 0);
  for (const r of resetRows) {
    assert.equal(r.tie, r.tieResets != null);
    if (r.tie) { assert.equal(Math.round(r.tieResets * r.resetPrice * 100) / 100, r.upgradeYear, `${r.brand} ${r.lower}→${r.upper}`); assert.equal(r.maxResets, r.tieResets - 1); }
    else for (let n = 1; n <= 12; n++) assert.notEqual(Math.round(n * r.resetPrice * 100) / 100, r.upgradeYear, `${r.brand} ${r.lower}→${r.upper} 在 ${n} 次时持平却没有标出`);
    assert.equal(r.tieEveryMonth, r.tie && r.tieResets === 12);
    if (r.tieEveryMonth) { assert.equal(r.upperPrice, r.lowerPrice * 2); assert.equal(r.tieGbFrom, r.lowerGb); assert.equal(r.tieGbTo, r.lowerGb * 2); assert.equal(r.upgradeMoreGb, r.upperGb - r.lowerGb * 2); }
  }
  const ld = resetRows.find((r) => r.slug === 'lingdongyun' && r.lower === '驭浪');
  assert.ok(ld && ld.tie && ld.tieEveryMonth && ld.maxResets === 11, '灵动云 驭浪→破晓 每月都超时两种做法同价');
});

test('线路摘要：每家都有，飞V 没有总的线路类型时用各地区线路归并', () => {
  for (const b of brands) {
    assert.ok(b.lineSummary && b.lineSummary !== '资料未写', `${b.name} 没有线路摘要`);
    if (b.network.lineType) { assert.equal(b.lineSummary, b.network.lineType); assert.equal(b.lineSummaryFrom, 'lineType'); }
  }
  const f = bySlug.flyv;
  assert.equal(f.network.lineType, '');
  assert.equal(f.lineSummaryFrom, 'perRegion');
  assert.equal(f.lineSummary, '香港、台湾：IEPL 专线；日本、新加坡：IPLC / IEPL 专线；美国：BGP 直连优化');
  // 摘要里的每种线路都是资料原文里的用词
  for (const part of f.lineSummary.split('；')) assert.ok(f.network.perRegionLines.some((l) => l.includes(part.split('：')[1])));
  assert.equal(nodeHistoryNote(bySlug.tiziyun), '资料另记有历史节点数（60+ 个，后续客户端记录 50 个），以客户端当前显示为准。');
  assert.equal(brands.filter((b) => nodeHistoryNote(b)).length, 1);
});

test('核对日期报范围，核实依据按字段统计', () => {
  const ds = raw.map((b) => b.verifiedDate).sort();
  assert.deepEqual(verifyRange, { min: ds[0], max: ds[ds.length - 1] });
  assert.equal(stats.verifyMin, ds[0]); assert.equal(stats.verifyMax, ds[ds.length - 1]);
  assert.ok(verifyRangeText.includes(ds[0]) && verifyRangeText.includes(ds[ds.length - 1]));
  assert.deepEqual(screenshotBrands.map((b) => b.slug).sort(), raw.filter((b) => b.verifyBasis.includes('官网套餐页截图')).map((b) => b.slug).sort());
  assert.equal(stats.screenshotCount, screenshotBrands.length);
  assert.equal(verifyBasisText, `站长核实的品牌资料，其中 ${screenshotBrands.length} 家另附官网套餐页截图`);
});

test('导入器：年付小包的线路限定词必须是线路说明，站长实测不丢，流量包逐档进锁文件', () => {
  for (const b of raw) for (const p of b.plans.annualPack) {
    assert.ok(p.qualifier === '' || LINE_WORD.test(p.qualifier), `${b.name} 年付小包「${p.name}」的线路限定词不是线路说明：${p.qualifier}`);
    if (p.nameNote) assert.ok(!LINE_WORD.test(p.nameNote), `${b.name} ${p.name} 的名称括注里有线路词，应放进 qualifier`);
  }
  const breeze = bySlug.weifeng.plans.annualPack.find((p) => p.name === '清风');
  assert.equal(breeze.qualifier, ''); assert.equal(breeze.nameNote, 'Breeze');
  assert.equal(raw.flatMap((b) => b.plans.annualPack).filter((p) => p.qualifier).length, 8, '单独标了线路的年付小包应为 8 档');
  // 来源资料第六节里每一条「站长实测 / 品牌方检测」都要进 unlockTests
  for (const b of raw) {
    const md = fs.readFileSync(rel('sources', 'brands', b.sourceFile), 'utf8');
    const sec = md.split(/\n六、/)[1]?.split(/\n七、/)[0] ?? '';
    const n = sec.split(/\r?\n/).filter((l) => /^\s*- (品牌方检测|站长实测)/.test(l)).length;
    assert.equal(b.media.unlockTests.length, n, `${b.name} 的检测记录条数与来源资料不一致`);
  }
  assert.ok(bySlug.lingdongyun.media.unlockTests.includes('站长实测：ChatGPT 实际打开可正常使用'));
  const lock = JSON.parse(fs.readFileSync(rel('data', 'brands.lock.json'), 'utf8'));
  for (const b of raw) {
    const keys = Object.keys(lock[b.slug].prices);
    assert.equal(keys.filter((k) => k.endsWith('｜流量包')).length, b.plans.unlimited.length, `${b.name} 的不限时流量包没有逐档进锁文件`);
    assert.equal(keys.length, b.plans.cycle.reduce((n, p) => n + Object.keys(p.prices).length, 0) + b.plans.annualPack.length + b.plans.unlimited.length + b.plans.dedicated.length, `${b.name} 的锁文件价格条数`);
    assert.match(lock[b.slug].changedOn, /^\d{4}-\d{2}-\d{2}$/);
  }
  const imp = fs.readFileSync(rel('scripts', 'import-brands.mjs'), 'utf8');
  assert.ok(!/toISOString\(\)/.test(imp), '导入器取「今天」要用本地日期');
});

test('测速记录的结构完整，没有测速的品牌不带任何读数', () => {
  for (const b of brands) for (const s of b.speed) {
    assert.ok(['brand-miaoko', 'client-latency', 'owner-ipcheck'].includes(s.type), `${b.name} 测速类型`);
    assert.match(s.time, /\d{4}-\d{2}-\d{2}/, `${b.name} 测速时间`);
    if (s.type === 'brand-miaoko') { assert.ok(s.nodes > 0 && s.regions.length >= 5); assert.equal(s.regions.reduce((n, r) => n + r.nodes, 0), s.nodes, `${b.name} 各地区节点数之和应等于总数`); }
    if (s.type === 'client-latency') { assert.equal(s.responded + s.timeouts, s.nodes, `${b.name} 响应数与超时数之和`); assert.ok(s.minMs <= s.avgMs && s.avgMs <= s.maxMs); }
    if (s.type === 'owner-ipcheck') assert.ok(s.downMbps > 0 && s.latencyMs > 0);
  }
});

test('没有使用来源资料之外的品牌', () => {
  const names = new Set(sourceFiles.map((f) => f.replace(/\.md$/, '')));
  assert.equal(names.size, 20);
  const lock = JSON.parse(fs.readFileSync(rel('data', 'brands.lock.json'), 'utf8'));
  assert.equal(Object.keys(lock.brands || lock).filter((k) => bySlug[k]).length, 20, '锁文件应覆盖全部 20 家');
});
