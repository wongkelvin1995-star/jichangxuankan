// 品牌页计算（src/lib/brandview.mjs）的断言。数字都能在 sources/brands 的资料里对上。
// 重点覆盖五家：灵动云（没有测速）、浪网（最低月付最高）、神行云（最低月付最低）、唯兔云（有限时档）、光速云（资料最少）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { rel, cjkLen } from '../lib/html.mjs';
import { brands, bySlug, checkScore, STATS_DATE } from '../../src/lib/data.mjs';
import { pages } from '../../src/lib/registry.mjs';
import {
  regularPlans, limitedPlans, textWidth, couponCoverage, planSummary, brandMeta, priceStandingNote, samePricePeers, PRICE_BAND,
  ladderTwins, firstVsSecondYear, upgradeSteps, cycleRatios, speedSummary, noSpeedNote, checkDetail, protocolsOf, regionsBeyondFive,
  rareFacts, RARE_MAX, cycleResetKnown, unlockRecords, todoList, detailOrder, zh, zhGap, zhJoin, groupTierDiffs, nextinNote,
  peersHeading, yearlySummary, yearlyHeading, rulesNote, unlockNotSpeed, lineSummaryLong, LINE_CARD_MAX,
} from '../../src/lib/brandview.mjs';
import { cheap } from '../../src/lib/articleview.mjs';
import { longestCycle } from '../../src/lib/topicview.mjs';
import { upgrade as articleUpgrade, noExpiry as articleNoExpiry } from '../../src/lib/articleview.mjs';
import { packRows, entryPlan } from '../../src/lib/analysis.mjs';
import { annualPacks } from '../../src/lib/data.mjs';

const byName = Object.fromEntries(brands.map((b) => [b.name, b]));
const B = (name) => { const b = byName[name]; assert.ok(b, `没有这个品牌：${name}`); return b; };
const ld = B('灵动云'), lw = B('浪网'), sx = B('神行云'), wt = B('唯兔云'), gs = B('光速云');
const names = (list) => list.map((x) => x.name).sort();
const keys = (list) => list.map((x) => x.key);

test('常规档与限时档：只有唯兔云有限时档', () => {
  assert.equal(regularPlans(wt).length, 4);
  assert.deepEqual(limitedPlans(wt).map((p) => [p.name, p.gb, p.prices.month]), [['节假日限时', 100, 14.9]]);
  for (const b of brands) if (b !== wt) assert.equal(limitedPlans(b).length, 0, b.name);
  assert.equal(regularPlans(ld).length, 4);
  assert.equal(regularPlans(B('无忧连接')).length, 5);
  assert.equal(regularPlans(B('灵猫网络')).length, 2);
});

test('textWidth：汉字和全角标点算 2，其余算 1', () => {
  assert.equal(textWidth('abc 12'), 6);
  assert.equal(textWidth('月付 ¥20 起'), 11);
  assert.equal(textWidth('（，。）'), 8);
});

test('zh / zhGap / zhJoin：拉丁字母或数字与汉字相接处补一个空格，各段内部不动', () => {
  assert.equal(zhGap('和', 'Firefly'), ' ');
  assert.equal(zhGap('飞V', '有'), ' ');
  assert.equal(zhGap('和', '飞猫云'), '');
  assert.equal(zhGap('Lite', '（'), '', '全角标点前不补');
  assert.equal(zhGap('', 'Lite'), '');
  assert.equal(zhGap('月付 ', 'Lite'), '', '已经有空格就不再补');
  assert.equal(zhJoin('从', 'Small', '到', 'Big', '，每月多付'), '从 Small 到 Big，每月多付');
  assert.equal(zhJoin('飞V', '共', null, false, '', ' 4 档'), '飞V 共 4 档');
  const b = { name: 'Firefly' }, plan = 'Lite';
  assert.equal(zh`${b.name}的${plan}给 ${150} GB`, 'Firefly 的 Lite 给 150 GB');
  assert.equal(zh`${'超量150G'}月付 ${'¥25'}`, '超量150G 月付 ¥25', '名字内部不拆');
  assert.equal(zh`${'灵动云'}的${'拂风'}给 ${100} GB`, '灵动云的拂风给 100 GB', '全是汉字时不变');
  // 用在页面上的几处
  // 描述开头的「××机场」是登记的关键词，原样连写；后面的句子照常补空格
  assert.match(brandMeta(B('Firefly')).description, /^Firefly机场共 4 档周期套餐.*优惠码 \S+ /);
  assert.match(brandMeta(B('飞V')).description, /^飞V机场共 4 档周期套餐/);
  assert.equal(checkDetail(B('Firefly')).find((c) => c.key === 'month').detail, 'Lite 月付 ¥25');
  assert.equal(checkDetail(B('星岛梦')).find((c) => c.key === 'month').detail, '超量150G 月付 ¥25');
  // 登记的关键词不能被拆开
  assert.ok(brandMeta(B('Firefly')).title.startsWith('Firefly机场怎么样：') && brandMeta(B('Firefly')).h1.startsWith('Firefly机场：'));
  const src = fs.readFileSync(rel('src', 'pages', 'plans', '[slug].astro'), 'utf8');
  // 模板里正文句子不再直接把品牌名、档名和汉字拼在一起（H2 里的登记关键词除外）
  for (const bad of ['拿{b.name}和', '算{b.name}的', '{b.name}的{b.minMonth.plan}给', '和<a href={t.url}>{t.name}</a>有', '以${entry.name}为例', '高于${r.lower}自身']) assert.ok(!src.includes(bad) || src.includes('zh`' + bad) || /zh`[^`]*$/.test(src.slice(0, src.indexOf(bad)).split('\n').at(-1)), bad);
});

test('优惠码管几档', () => {
  assert.deepEqual([couponCoverage(ld).k, couponCoverage(ld).n, couponCoverage(ld).short], [4, 4, '管 4/4 档']);
  assert.deepEqual([couponCoverage(lw).k, couponCoverage(lw).n], [4, 4]);
  // 唯兔云：4 档常规档都能用，限时档不计入
  assert.deepEqual([couponCoverage(wt).k, couponCoverage(wt).n, couponCoverage(wt).discount], [4, 4, '9 折']);
  assert.equal(couponCoverage(sx).discount, '7 折');
  // 光速云：只有极速A版，且年付不能用
  const g = couponCoverage(gs);
  assert.deepEqual([g.k, g.n, g.plans, g.excludedCycles, g.short], [1, 4, ['极速A版'], ['year'], '管 1/4 档（年付除外）']);
  assert.equal(g.uncovered.length, 3);
  // 飞猫云：四档都能用，但月付不行
  const f = couponCoverage(B('飞猫云'));
  assert.deepEqual([f.k, f.n, f.excludedCycles, f.short], [4, 4, ['month'], '管 4/4 档（月付除外）']);
  assert.deepEqual([couponCoverage(B('无忧连接')).k, couponCoverage(B('无忧连接')).n], [1, 5]);
  // 只能用一次按含义算：「一次性使用」「限用一次」「首单专享」都是。浪网写的是「新用户首单专享」，也算
  assert.deepEqual(names(brands.filter((b) => couponCoverage(b).once)), ['大佬云', '浪网', '隐形人', '飞V']);
  assert.deepEqual(names(brands.filter((b) => couponCoverage(b).firstOrder)), ['浪网', '飞V']);
  assert.equal(lw.coupon.limit, '新用户首单专享');
  for (const b of brands) if (couponCoverage(b).firstOrder) assert.ok(couponCoverage(b).once, b.name);
  for (const b of brands) { const c = couponCoverage(b); assert.ok(c.k >= 1 && c.k <= c.n && c.n === regularPlans(b).length, b.name); }
});

test('套餐构成的一句话', () => {
  assert.equal(planSummary(ld), '4 档周期套餐、1 个年付小包、3 个不限时流量包、1 档定制线路');
  assert.equal(planSummary(wt), '4 档周期套餐、1 档限时、2 个年付小包、3 个不限时流量包');
  assert.equal(planSummary(sx), '4 档周期套餐、1 个年付小包、3 个不限时流量包');
  assert.equal(planSummary(B('跨界云')), '4 档周期套餐、1 个年付小包');
});

test('brandMeta：标题、描述、关键词', () => {
  assert.equal(brandMeta(ld).title, '灵动云机场怎么样：4 档套餐月付 ¥20 起，价格与优惠码');
  assert.equal(brandMeta(ld).h1, '灵动云机场：套餐、价格与使用条件');
  assert.equal(brandMeta(ld).description, '灵动云机场共 4 档周期套餐，月付 ¥20 起（100 GB），年付小包 ¥99/年；优惠码 ld888 8 折，管 4/4 档；7 项资料可核对 3 项，暂无测速资料。');
  assert.equal(brandMeta(gs).title, '光速云机场怎么样：4 档套餐月付 ¥25 起，价格与优惠码');
  assert.match(brandMeta(gs).description, /优惠码 AMM 8 折，管 1\/4 档（年付除外）；7 项资料可核对 1 项，暂无测速资料。$/, '「管 k/n 档」和年付除外写在描述里');
  // 档数只数常规档：唯兔云另有 1 档限时，标题写 4 档；无忧连接 5 档、微风网络 3 档、灵猫网络 2 档
  assert.equal(brandMeta(wt).title, '唯兔云机场怎么样：4 档套餐月付 ¥19.9 起，价格与优惠码');
  assert.deepEqual(['无忧连接', '微风网络', '灵猫网络'].map((n) => brandMeta(B(n)).title.match(/：(\d+) 档套餐/)[1]), ['5', '3', '2']);
  assert.match(brandMeta(wt).description, /^唯兔云机场共 4 档周期套餐（另有 1 档限时），月付 ¥19\.9 起（150 GB），年付小包 ¥79\.9\/年；/);
  assert.match(brandMeta(sx).title, /月付 ¥19\.88 起/);
  assert.match(brandMeta(lw).description, /月付 ¥30 起（150 GB），年付小包 ¥119\/年；.*附 1 条测速记录。$/);
  for (const b of brands) {
    const m = brandMeta(b);
    const cs = checkScore(b);
    assert.ok(!/测评/.test(m.title + m.h1 + m.description), `${b.name} 标题、H1、描述不写「测评」`);
    const cov = couponCoverage(b);
    // D21 的句式：n 是常规周期套餐档数；「管 k/n 档」「可核对 n 项」是站内说法，只写在描述和正文里
    assert.ok(b.coupon.code, `${b.name} 没有优惠码时标题要换成「价格与付款周期」，这条断言也要跟着改`);
    assert.equal(m.title, `${b.name}机场怎么样：${regularPlans(b).length} 档套餐月付 ¥${b.minMonth.price} 起，价格与优惠码`, b.name);
    assert.ok(m.title.startsWith(`${b.name}机场怎么样：`), b.name);
    assert.ok(!/可核对|管 \d+\/\d+ 档|[（(]/.test(m.title) && m.description.includes(`${cs.total} 项资料可核对 ${cs.ok} 项`) && m.description.includes(cov.short), b.name);
    assert.ok(cjkLen(m.title) >= 12 && cjkLen(m.title) <= 40, `${b.name} 标题 ${cjkLen(m.title)} 字`);
    // 年付价取到的是年付小包时要写明，不能紧跟在周期套餐后面只写「最低年付」
    assert.ok(!/最低年付/.test(m.description), b.name);
    // R5：描述以主关键词「××机场」开头，品牌名和「机场」之间不加空格
    assert.ok(m.description.startsWith(`${b.name}机场共 ${regularPlans(b).length} 档周期套餐`), `${b.name} 描述开头`);
    if (b.minYear) assert.ok(m.description.includes(b.minYear.kind === 'annualPack' ? `年付小包 ¥${b.minYear.price}/年` : `年付 ¥${b.minYear.price} 起`), b.name);
    assert.ok(cjkLen(m.description) >= 45 && cjkLen(m.description) <= 130, `${b.name} 描述 ${cjkLen(m.description)} 字`);
    assert.ok(textWidth(m.description) <= 160, `${b.name} 描述半角宽 ${textWidth(m.description)}`);
    assert.ok(!/[（(][^）)]*[（(]/.test(m.description), `${b.name} 描述里括号嵌套`);
    // 有没有测速，描述结尾和关键词都要跟着变
    assert.equal(/暂无测速资料。$/.test(m.description), b.speed.length === 0, b.name);
    assert.equal(m.description.includes(`附 ${b.speed.length} 条测速记录`), b.speed.length > 0, b.name);
    assert.equal(m.keywords.includes(`${b.name}测评`), b.speed.length > 0, `${b.name}「测评」只登记给有测速记录的品牌`);
    for (const k of ['机场', '优惠码', '套餐', '怎么样']) assert.ok(m.keywords.includes(b.name + k), `${b.name}${k}`);
    assert.equal(m.primary, `${b.name}机场`);
  }
  const metas = brands.map(brandMeta);
  assert.equal(new Set(metas.map((m) => m.title)).size, brands.length);
  assert.equal(new Set(metas.map((m) => m.description)).size, brands.length);
  // 去掉品牌名和优惠码以后，描述也不能全都一样（不能只差一个品牌名）
  const shape = new Set(brands.map((b) => brandMeta(b).description.replaceAll(b.name, '').replace(b.coupon.code, '')));
  assert.ok(shape.size >= 16, `去掉品牌名后只有 ${shape.size} 种描述`);
});

test('registry 的品牌页条目用的就是 brandMeta', () => {
  for (const b of brands) {
    const p = pages.find((x) => x.path === b.url);
    const m = brandMeta(b);
    assert.deepEqual([p.title, p.h1, p.description, p.primary, p.keywords], [m.title, m.h1, m.description, m.primary, m.keywords], b.name);
  }
});

test('登记的品牌关键词在页面模板里都有落点', () => {
  const src = fs.readFileSync(rel('src', 'pages', 'plans', '[slug].astro'), 'utf8');
  assert.match(src, /<h2>\{b\.name\}套餐/, '「××套餐」在套餐表的 H2');
  assert.match(src, /<h2>\{b\.name\}优惠码/, '「××优惠码」在优惠码一节的 H2');
  assert.match(src, /<h2>\{b\.name\}怎么样/, '「××怎么样」在可核对项一节的 H2');
  assert.match(src, /\{b\.name\}测评能引用的实测读数/, '「××测评」在测速一节的正文');
  // D2：试用一格的标签直接用 TRIAL_LABEL（unknown 显示「资料未写」），不另写一套
  assert.match(src, /const trialTag = TRIAL_LABEL\[trial\];/);
  assert.ok(!src.includes("'资料未见试用说明'"));
  // 测速一节只给有测速记录的品牌输出，所以「××测评」不会出现在没有测速的品牌页上
  for (const b of brands) assert.equal(detailOrder(b).includes('speed'), b.speed.length > 0, b.name);
});

test('品牌页模板：只显示核对日期，链接文字取对方页面现在的 H1，按钮文字补空格', () => {
  const src = fs.readFileSync(rel('src', 'pages', 'plans', '[slug].astro'), 'utf8');
  // D22：changedOn 是本站导入资料的日期，不在页面上显示，模板也不再直接读锁文件
  assert.ok(!/changedOn|brands\.lock\.json|资料变更/.test(src));
  assert.match(src, /<span>资料核对于 <time datetime=\{b\.verifiedDate\}>\{b\.verifiedDate\}<\/time><\/span>/);
  // /clients/ 不提供下载；别的页面改过标题，链接文字一律用 h(path)
  assert.ok(!/客户端下载/.test(src));
  for (const path of ['/clients/', '/clash/', '/clash/airports/', '/shadowrocket/airports/', '/reading/one-more-gb/', '/reading/same-price-traffic/', '/reading/monthly-around-20/', '/reading/annual-stop-early/', '/reading/renewal-vs-first-order/', '/reading/coupon-fine-print/', '/reading/line-types/', '/reading/rate-multiplier-traffic/', '/reading/refund-and-trial/', '/samples/', '/plans/']) {
    assert.ok(src.includes(`{h('${path}')}`), `${path} 的链接文字没有用 h('${path}')`);
    assert.ok(pages.some((p) => p.path === path), path);
  }
  // 整页链接（不带 # 的站内固定地址）后面不再跟写死的文字；带 # 的小节链接和带品牌名的工具链接除外。
  // 唯一的例外是到 /2027/ 的那一条：链接文字要用这一页登记的关键词「2027 机场推荐」（D11），不是它的 H1
  const fixed = [...src.matchAll(/<a href="(\/[^"#]*)">([^<{][^<]*)<\/a>/g)].map((m) => `${m[1]} ${m[2]}`);
  assert.deepEqual(fixed, ['/2027/ 2027 机场推荐'], `写死的链接文字：${fixed.join('；')}`);
  assert.ok(pages.find((p) => p.path === '/2027/').keywords.some((k) => k.replace(/\s/g, '') === '2027机场推荐') || pages.find((p) => p.path === '/2027/').primary.replace(/\s/g, '') === '2027机场推荐', '「2027 机场推荐」不再登记在 /2027/，链接文字要跟着改');
  // 月付不超过 20 元的品牌多一条到「便宜机场」一文的链接，名单用文章自己的那份结果
  assert.match(src, /const inCheap = cheap\.cost\.brands\.some\(/);
  assert.match(src, /\{inCheap && <>　<a href="\/reading\/monthly-around-20\/">/);
  // 升档一节：舍入后相同的两组换一种说法，两种说法都落到「用满也抵不平」
  assert.match(src, /r\.closeCall/);
  assert.equal((src.match(/用满也抵不平。`/g) || []).length, 2);
  // 按钮文字：品牌名和汉字相接处补空格，rel 不变
  const buy = fs.readFileSync(rel('src', 'components', 'Buy.astro'), 'utf8');
  assert.match(buy, /label \?\? zh`去\$\{b\.name\}官网看结算价`/);
  assert.match(buy, /rel="sponsored nofollow noopener"/);
  assert.deepEqual(['Firefly', '飞V', 'Sogo云', '灵动云'].map((n) => zh`去${n}官网看结算价`), ['去 Firefly 官网看结算价', '去飞V 官网看结算价', '去 Sogo云官网看结算价', '去灵动云官网看结算价']);
});

test('最低月付口径：神行云按常规档最低，要带上唯兔云的限时档', () => {
  assert.equal(priceStandingNote(sx), '按常规档算，唯兔云另有 ¥14.9 的限时档');
  for (const b of brands) if (b !== sx) assert.equal(priceStandingNote(b), '', b.name);
});

test('同价位对照：相差 ¥1 以内，没有就取最接近的一组', () => {
  assert.equal(PRICE_BAND, 1);
  // 灵动云 ¥20：同价位另有 6 家，入门档流量 5 家更多、1 家相同
  const a = samePricePeers(ld);
  assert.equal(a.basis, 'band');
  assert.deepEqual(names(a.rows), ['全球云', '唯兔云', '大佬云', '暮光加速', '灵动云', '神行云', '跨界云']);
  assert.deepEqual([a.peerCount, a.more.length, a.same.length, a.less.length], [6, 5, 1, 0]);
  assert.deepEqual(a.top.map((r) => [r.name, r.gb, r.price]), [['唯兔云', 150, 19.9]]);
  assert.equal(a.same[0].name, '神行云');
  const self = a.rows.find((r) => r.self);
  assert.deepEqual([self.name, self.gb, self.price, self.cycles, self.cycleText, self.checkOk, self.checkTotal], ['灵动云', 100, 20, 6, '月、季、半年、年、两年、三年', 3, 7]);
  assert.equal(a.rows.filter((r) => r.self).length, 1);
  // 按流量从多到少排
  for (let i = 1; i < a.rows.length; i++) assert.ok(a.rows[i - 1].gb >= a.rows[i].gb);
  // 唯兔云那一行要带上限时档；大佬云的入门档只有月付
  assert.equal(a.rows.find((r) => r.name === '唯兔云').limitedNote, '另有限时档 ¥14.9／100 GB');
  assert.deepEqual([a.rows.find((r) => r.name === '大佬云').cycles, a.rows.find((r) => r.name === '大佬云').cycleText], [1, '月']);
  assert.equal(a.rows.find((r) => r.name === '全球云').couponText, '8 折，管 1/4 档');

  // 浪网 ¥30：¥1 以内没有别家，取最接近的 ¥25 那一组（10 家）
  const w = samePricePeers(lw);
  assert.deepEqual([w.basis, w.peerCount, w.prices], ['nearest', 10, [25]]);
  assert.deepEqual([w.more.length, w.same.length, w.less.length], [3, 6, 1]);
  assert.deepEqual(w.top.map((r) => r.name), ['微风网络']);
  assert.ok(w.rows.every((r) => r.self || r.price === 25));

  // 神行云 ¥19.88：同价位 6 家，没有一家流量更少
  const s = samePricePeers(sx);
  assert.deepEqual([s.basis, s.peerCount, s.more.length, s.same.length, s.less.length], ['band', 6, 5, 1, 0]);
  // 唯兔云 ¥19.9：同价位 6 家的入门档流量都比它少
  const t = samePricePeers(wt);
  assert.deepEqual([t.peerCount, t.more.length, t.same.length, t.less.length, t.top.length], [6, 0, 0, 6, 0]);
  // 光速云 ¥25：¥24–¥25 共 11 家，只有微风网络给得更多
  const g = samePricePeers(gs);
  assert.deepEqual([g.peerCount, g.prices, g.more.map((r) => r.name)], [11, [24, 25], ['微风网络']]);
  assert.deepEqual([g.rows.find((r) => r.self).checkOk, g.rows.find((r) => r.self).couponText], [1, '8 折，管 1/4 档（年付除外）']);
  for (const b of brands) {
    const p = samePricePeers(b);
    assert.ok(p.peerCount >= 1 && p.more.length + p.same.length + p.less.length === p.peerCount, b.name);
    for (const r of p.rows) assert.equal(r.dGb, r.gb - b.minMonth.gb);
  }
});

test('同价位对照的表：只列流量和本品牌不同的几家，流量相同的进名单，并列不拆（R3、D6）', () => {
  for (const b of brands) {
    const p = samePricePeers(b);
    // 表里是本品牌一行加流量不同的几家；流量相同的几家一家不落地进 same
    assert.deepEqual(p.diffRows.filter((r) => !r.self).map((r) => r.slug).sort(), [...p.more, ...p.less].map((r) => r.slug).sort(), b.name);
    assert.equal(p.diffRows.filter((r) => r.self).length, 1, b.name);
    assert.equal(p.diffRows.length + p.same.length, p.rows.length, `${b.name} 表里的行加名单里的家数要等于同价位全部`);
    assert.ok(p.same.every((r) => r.gb === b.minMonth.gb) && p.diffRows.every((r) => r.self || r.gb !== b.minMonth.gb), b.name);
    // 并列不拆：同一个流量数的几家，要么都在表里，要么都在名单里
    for (const r of p.rows.filter((x) => !x.self)) assert.equal(p.diffRows.includes(r), r.gb !== b.minMonth.gb, `${b.name} ${r.name}`);
    // 表仍按流量从多到少、月付从低到高排
    for (let i = 1; i < p.diffRows.length; i++) assert.ok(p.diffRows[i - 1].gb > p.diffRows[i].gb || (p.diffRows[i - 1].gb === p.diffRows[i].gb && p.diffRows[i - 1].price <= p.diffRows[i].price), b.name);
  }
  // 飞V：同为 150 GB 的 6 家进名单，表里是 3 家更多、2 家更少
  const fv = samePricePeers(B('飞V'));
  assert.deepEqual([names(fv.same), fv.diffRows.filter((r) => !r.self).map((r) => r.name)], [['Firefly', 'Sogo云', '星岛梦', '灵猫网络', '闪跃', '飞猫云'].sort(), ['微风网络', '光速云', '无忧连接', '隐形人', '梯子云']]);
  // 唯兔云的限时档写在「月付」那一格下面，不放在首列（FE-06）；limited 是那一格用的数
  assert.deepEqual(samePricePeers(ld).rows.find((r) => r.name === '唯兔云').limited, { month: 14.9, gb: 100 });
  for (const b of brands) for (const r of samePricePeers(b).rows) assert.equal(!!r.limited, r.slug === wt.slug, `${b.name} ${r.name}`);
  const src = fs.readFileSync(rel('src', 'pages', 'plans', '[slug].astro'), 'utf8');
  assert.ok(!/<th>[^\n]*limitedNote[^\n]*<\/th>/.test(src), '首列里不再放限时档的小字');
  assert.match(src, /<td class="n">\{yuan\(r\.price\)\}\{r\.limited && <small>/);
  assert.match(src, /\{peers\.diffRows\.map\(/);
  // R2：「付款周期」只数这一档列了金额的；资料另外提到、没有列金额的两年付、三年付在同一格注明，
  // 用的是 /2027/、/compare/、/plans/ 那一份结果（topicview 的 longestCycle），五家：飞V、飞猫云、全球云、唯兔云、星岛梦
  const noted = (b) => [['两年付', /[两二]年付/, 'year2'], ['三年付', /三年付/, 'year3']].filter(([, re, c]) => !b.cyclesOffered.includes(c) && b.plans.longNotes.some((t) => re.test(t))).map(([label]) => label);
  assert.deepEqual(names(brands.filter((b) => noted(b).length)), ['全球云', '唯兔云', '星岛梦', '飞V', '飞猫云'].sort());
  for (const b of brands) for (const r of samePricePeers(b).rows) {
    assert.deepEqual(r.notedCycles, noted(bySlug[r.slug]), `${b.name} ${r.name}`);
    assert.deepEqual(r.notedCycles, longestCycle(bySlug[r.slug]).noted, `${b.name} ${r.name}`);
    // 没有列金额的周期不能混进种数里
    assert.equal(r.cycles, Object.values(bySlug[r.slug].plans.cycle.find((p) => p.name === r.plan).prices).filter(Boolean).length, `${b.name} ${r.name}`);
  }
  assert.deepEqual(samePricePeers(ld).rows.find((r) => r.name === '全球云').notedCycles, ['两年付', '三年付']);
  assert.deepEqual(samePricePeers(ld).rows.find((r) => r.self).notedCycles, [], '灵动云的两年付、三年付列了金额，不算「另写」');
  assert.match(src, /\{r\.cycles\} 种：\{r\.cycleText\}\{r\.notedCycles\.length > 0 && <small><br \/>资料另写\{r\.notedCycles\.join\('、'\)\}，未列金额<\/small>\}/);
  assert.ok(src.includes('付款周期只数这一档列了金额的；'), '表题要写明付款周期的口径');
});

test('同价位对照、年付折算两节的 H2：带品牌名和本品牌的数，20 页互不相同', () => {
  const ph = brands.map(peersHeading), yh = brands.map(yearlyHeading);
  assert.equal(new Set(ph).size, brands.length, '同价位对照的 H2 有重复');
  assert.equal(new Set(yh).size, brands.length, '年付折算的 H2 有重复');
  assert.equal(new Set([...ph, ...yh]).size, brands.length * 2);
  for (const b of brands) {
    const p = samePricePeers(b), h1 = peersHeading(b), h2 = yearlyHeading(b);
    assert.ok(h1.startsWith(b.name) && h1.includes(`月付 ¥${b.minMonth.price} 给 ${b.minMonth.gb} GB：`) && h1.includes(b.minMonth.plan), h1);
    assert.ok(h1.includes(p.basis === 'band' ? `同价位 ${p.peerCount} 家` : `月付最接近的 ${p.peerCount} 家`), h1);
    for (const [list, word] of [[p.more, '更多'], [p.same, '一样'], [p.less, '更少']]) if (list.length && list.length < p.peerCount) assert.ok(h1.includes(`${list.length} 家${word}`), h1);
    assert.ok(h2.startsWith(b.name) && /年付折算：.+年付 ¥[\d.]+，相当于 [\d.]+ 个月的月付$/.test(h2), h2);
  }
  assert.equal(peersHeading(ld), '灵动云的拂风月付 ¥20 给 100 GB：同价位 6 家里 5 家更多、1 家一样');
  assert.equal(peersHeading(B('飞V')), '飞V 的入门方案月付 ¥25 给 150 GB：同价位 11 家里 3 家更多、6 家一样、2 家更少');
  assert.equal(peersHeading(wt), '唯兔云的普通版月付 ¥19.9 给 150 GB：同价位 6 家都给得更少');
  assert.equal(peersHeading(lw), '浪网的入门月付 ¥30 给 150 GB：月付最接近的 10 家里 3 家更多、6 家一样、1 家更少');
  assert.equal(peersHeading(B('Firefly')), 'Firefly 的 Lite 月付 ¥25 给 150 GB：同价位 11 家里 3 家更多、6 家一样、2 家更少');
  assert.equal(yearlyHeading(lw), '浪网年付折算：入门年付 ¥306，相当于 10.2 个月的月付');
  assert.equal(yearlyHeading(ld), '灵动云年付折算：拂风年付 ¥204，相当于 10.2 个月的月付');
  // 大佬云的入门档只有月付价，举例用有年付价的档里月付最低的一档
  assert.match(yearlyHeading(B('大佬云')), /^大佬云年付折算：凌云·基础版年付 ¥[\d.]+，相当于 9\.49 个月的月付$/);
  const src = fs.readFileSync(rel('src', 'pages', 'plans', '[slug].astro'), 'utf8');
  assert.match(src, /<h2>\{peersHeading\(b\)\}<\/h2>/);
  assert.match(src, /<h2>\{yearlyHeading\(b\)\}<\/h2>/);
});

test('同价同量的档位：只列数据相同的档和不同的字段', () => {
  // 暮光加速和全球云四档的流量、月付完全相同
  const m = ladderTwins(B('暮光加速'));
  assert.deepEqual(m.twins.map((t) => [t.name, t.shared.length, t.all]), [['全球云', 4, true], ['灵动云', 2, false]]);
  // 基础版和灵动云拂风从月付到年付都是 ¥20/57/108/204，流量 120 GB 对 100 GB
  assert.deepEqual(m.twins[1].rows, [{ mine: '基础版', theirs: '拂风', gb: 120, theirGb: 100, month: 20, cycles: ['month', 'quarter', 'half', 'year'] }]);
  assert.deepEqual([m.twins[0].rows, m.near], [[], []]);
  assert.deepEqual(m.twins[0].shared[0], { gb: 120, month: 20, mine: '基础版', theirs: '入门方案' });
  const diff = Object.fromEntries(m.diffs.map((d) => [d.field, d]));
  assert.deepEqual([diff['入门档年付'].self, diff['入门档年付'].peers[0]], ['¥204（基础版）', '¥192（入门方案）']);
  assert.deepEqual([diff['可核对项'].self, diff['可核对项'].peers], ['6/7', ['2/7', '3/7']]);
  assert.ok(!('节点数' in diff), '三家节点数都是 60，不列');
  // R2：付款周期一行只列有金额的周期；全球云的资料另写了两年付、三年付但没有列金额，在同一格注明
  assert.deepEqual([diff['付款周期'].self, diff['付款周期'].peers], ['月、季、半年、年', ['月、季、半年、年；资料另写两年付、三年付，未列金额', '月、季、半年、年、两年、三年']]);
  assert.equal(ladderTwins(B('灵猫网络')).diffs.find((d) => d.field === '付款周期').peers[0], '月、季、半年、年；资料另写两年付、三年付，未列金额', '飞猫云');
  for (const d of m.diffs) assert.ok(d.peers.some((v) => v !== d.self), d.field);
  // 灵动云只有破晓、凌霄两档和别家相同
  const l = ladderTwins(ld);
  assert.deepEqual(l.twins.map((t) => [t.name, t.shared.map((s) => s.mine)]), [['暮光加速', ['破晓', '凌霄']], ['全球云', ['破晓', '凌霄']]]);
  // 飞猫云和 Firefly 四档相同
  assert.deepEqual(ladderTwins(B('Firefly')).twins.map((t) => [t.name, t.shared.length]), [['飞猫云', 4], ['灵猫网络', 2]]);
  for (const b of [lw, sx, wt, gs]) assert.deepEqual(ladderTwins(b), { twins: [], diffs: [], gbDiffs: [], near: [] }, b.name);
  // FA-3：不在 shared 里、每月流量相同而月付不同的档要单独交代。灵动云驭浪 300 GB ¥50，暮光加速、全球云同流量是 ¥40
  assert.deepEqual(l.gbDiffs.map((d) => [d.mine, d.gb, d.month, d.groups.map((g) => [g.month, g.peers.map((o) => `${o.name}:${o.plan}`)])]), [['驭浪', 300, 50, [[40, ['暮光加速:标准版', '全球云:进阶方案']]]]]);
  // 反过来，暮光加速、全球云页上是 ¥40 对灵动云驭浪 ¥50；暮光加速和全球云之间四档全同，没有这一条
  assert.deepEqual(m.gbDiffs.map((d) => [d.mine, d.month, d.groups.map((g) => [g.month, g.peers.map((o) => `${o.name}:${o.plan}`)])]), [['标准版', 40, [[50, ['灵动云:驭浪']]]]]);
  assert.deepEqual(ladderTwins(B('全球云')).gbDiffs.map((d) => [d.mine, d.month, d.groups[0].month, d.groups[0].peers[0].name]), [['进阶方案', 40, 50, '灵动云']]);
  for (const b of brands) {
    const t = ladderTwins(b);
    if (!t.twins.length) assert.deepEqual(t.gbDiffs, [], b.name);
    for (const d of t.gbDiffs) {
      const mine = regularPlans(b).find((p) => p.name === d.mine);
      assert.deepEqual([mine.gb, mine.prices.month], [d.gb, d.month], `${b.name} ${d.mine}`);
      for (const g of d.groups) for (const o of g.peers) {
        const q = regularPlans(bySlug[o.slug]).find((p) => p.name === o.plan);
        assert.ok(t.twins.some((x) => x.slug === o.slug && !x.shared.some((s) => s.mine === d.mine)), `${b.name} ${d.mine} 对 ${o.name}`);
        assert.ok(q.gb === d.gb && q.prices.month === g.month && g.month !== d.month, `${b.name} ${d.mine} 对 ${o.name} ${o.plan}`);
      }
    }
    // 没漏：twins 里每一家、本品牌每一个不在 shared 里的档，只要对方有同流量不同月付的档，就在 gbDiffs 里
    for (const x of t.twins) for (const p of regularPlans(b)) {
      if (x.shared.some((s) => s.mine === p.name)) continue;
      const q = regularPlans(bySlug[x.slug]).find((y) => y.gb === p.gb && y.prices.month !== p.prices.month);
      assert.equal(!!q, t.gbDiffs.some((d) => d.mine === p.name && d.groups.some((g) => g.peers.some((o) => o.slug === x.slug))), `${b.name} ${p.name} 对 ${x.name}`);
    }
  }
  const tpl = fs.readFileSync(rel('src', 'pages', 'plans', '[slug].astro'), 'utf8');
  assert.ok(!tpl.includes('资料里不一样的项目'), '表题不再暗示已经列全');
  assert.match(tpl, /资料里不一样的几项（逐档价格见各自的套餐表）<\/caption>/);
  assert.match(tpl, /每月流量相同、月付不同的有 \{twin\.gbDiffs\.length\} 档：/);
  // 闪跃：四档流量和飞猫云、Firefly 相同，前三档月付各低 ¥1，最高档低 ¥16（两家情况相同，并成一条）
  const sy = ladderTwins(B('闪跃'));
  assert.deepEqual([sy.twins.length, sy.near.length, sy.near[0].kind, sy.near[0].peers.map((p) => p.name)], [0, 1, 'gb', ['飞猫云', 'Firefly']]);
  assert.deepEqual(sy.near[0].tiers.map((t) => [t.gb, t.month, t.d]), [[150, 24, -1], [300, 44, -1], [600, 84, -1], [1000, 134, -16]]);
  assert.deepEqual(groupTierDiffs(sy.near[0].tiers), [{ gbs: [150, 300, 600], d: -1 }, { gbs: [1000], d: -16 }]);
  // 反过来在飞猫云页上是各高 ¥1、最高档高 ¥16
  const fc = ladderTwins(B('飞猫云')).near.find((n) => n.kind === 'gb');
  assert.deepEqual([fc.peers.map((p) => p.name), fc.tiers.map((t) => t.d)], [['闪跃'], [1, 1, 1, 16]]);
  // 飞V 和梯子云：三档各周期价格相同、流量不同
  const fv = ladderTwins(B('飞V'));
  assert.deepEqual([fv.twins.length, fv.near.length, fv.near[0].kind, fv.near[0].peers.map((p) => p.name)], [0, 1, 'row', ['梯子云']]);
  assert.deepEqual(fv.near[0].tiers.map((t) => [t.mine, t.gb, t.theirGb, t.month]), [['入门方案', 150, 125, 25], ['高端方案', 800, 750, 110], ['商业方案', 1800, 1600, 190]]);
  assert.deepEqual(ladderTwins(B('梯子云')).near[0].tiers.map((t) => [t.gb, t.theirGb]), [[125, 150], [750, 800], [1600, 1800]]);
  // 无忧连接和飞猫云、Firefly 各有两档价格行相同；Firefly 没有半年付，所以是两条
  assert.deepEqual(ladderTwins(B('无忧连接')).near.map((n) => [n.kind, n.peers.map((p) => p.name), n.tiers.length, n.tiers[0].cycles.length]), [['row', ['飞猫云'], 2, 4], ['row', ['Firefly'], 2, 3]]);
  for (const b of brands) {
    const t = ladderTwins(b);
    for (const n of t.near) {
      assert.ok(n.peers.length >= 1 && n.peers.every((p) => p.slug !== b.slug && !t.twins.some((x) => x.slug === p.slug)), b.name);
      if (n.kind === 'gb') assert.ok(n.tiers.length === regularPlans(b).length && n.tiers.some((x) => x.d !== 0), b.name);
      if (n.kind === 'row') {
        assert.ok(n.tiers.length >= 2, b.name);
        // 页面只写第一档的付款周期，所以同一条里各档的周期必须一样；价格逐周期核对
        for (const r of n.tiers) {
          assert.deepEqual(r.cycles, n.tiers[0].cycles, b.name);
          assert.notEqual(r.gb, r.theirGb);
          const mine = regularPlans(b).find((p) => p.name === r.mine);
          for (const o of n.peers) assert.ok(regularPlans(bySlug[o.slug]).some((q) => q.gb === r.theirGb && r.cycles.every((c) => q.prices[c] === mine.prices[c])), `${b.name} ${r.mine} 对 ${o.name}`);
        }
      }
      // 对称：对方页面上也有指回来的一条
      for (const o of n.peers) assert.ok(ladderTwins(bySlug[o.slug]).near.some((x) => x.kind === n.kind && x.peers.some((p) => p.slug === b.slug)), `${b.name} 与 ${o.name} 不对称`);
    }
    for (const x of t.twins) for (const r of x.rows) assert.ok(!x.shared.some((s) => s.mine === r.mine) && r.gb !== r.theirGb, b.name);
  }
  for (const b of brands) for (const t of ladderTwins(b).twins) assert.ok(t.url.startsWith('/plans/') && t.slug !== b.slug);
});

test('首年用码对次年原价', () => {
  const l = firstVsSecondYear(ld);
  assert.deepEqual([l.status, l.renew, l.code, l.discount], ['ok', 'unknown', 'ld888', '8 折']);
  assert.deepEqual(l.rows[0], { plan: '拂风', gb: 100, year: 204, applies: true, first: 163.2, saved: 40.8 });
  assert.equal(l.rows.length, 4);
  // 浪网：入门年付 ¥306，用码 ¥244.8
  const w = firstVsSecondYear(lw);
  assert.deepEqual([w.status, w.renew, w.rows[0].year, w.rows[0].first, w.rows[0].saved], ['ok', 'once', 306, 244.8, 61.2]);
  for (const b of brands) assert.equal(firstVsSecondYear(b).renew === 'once', couponCoverage(b).once, `${b.name} 两处「只能用一次」口径一致`);
  // 神行云 7 折
  const s = firstVsSecondYear(sx);
  assert.deepEqual([s.rows[0].plan, s.rows[0].year, s.rows[0].first, s.rows[0].saved], ['神行·性价比包', 190.88, 133.62, 57.26]);
  // 唯兔云 9 折，限时档不在表里
  const t = firstVsSecondYear(wt);
  assert.deepEqual([t.rows.length, t.rows[0].year, t.rows[0].first, t.rows[0].saved], [4, 191.9, 172.71, 19.19]);
  assert.ok(!t.rows.some((r) => r.plan === '节假日限时'));
  // 光速云：优惠码不能用于年付，一档都省不了
  const g = firstVsSecondYear(gs);
  assert.deepEqual([g.status, g.usable.length, g.rows.every((r) => !r.applies && r.saved === 0)], ['cycle-excluded', 0, true]);
  // 梯子云：只有初阶一档能用
  const z = firstVsSecondYear(B('梯子云'));
  assert.deepEqual([z.usable.length, z.rows.length, z.usable[0].year, z.usable[0].first], [1, 4, 255, 204]);
  // 大佬云：两档只有月付价，优惠码只能用一次
  const d = firstVsSecondYear(B('大佬云'));
  assert.deepEqual([d.renew, d.noYearPlans, d.rows.length], ['once', ['初云·福利版', '初云·进阶版'], 2]);
  for (const b of brands) for (const r of firstVsSecondYear(b).rows) assert.ok(r.first <= r.year && Math.abs(r.year - r.first - r.saved) < 0.006, `${b.name} ${r.plan}`);
});

test('升一档每多 1 GB 多少钱', () => {
  const l = upgradeSteps(ld);
  assert.deepEqual(l.rows.map((r) => [r.lower, r.upper, r.dPrice, r.dGb, r.perGb]), [['拂风', '驭浪', 30, 200, 0.15], ['驭浪', '破晓', 50, 400, 0.125], ['破晓', '凌霄', 80, 800, 0.1]]);
  assert.deepEqual([l.cheapest.map((r) => r.upper), l.aboveOwn.length], [['凌霄'], 0]);
  const w = upgradeSteps(lw);
  assert.deepEqual(w.rows.map((r) => r.perGb), [0.16, 0.125, 0.067]);
  assert.equal(w.cheapest[0].upper, '商业');
  assert.deepEqual(upgradeSteps(sx).rows.map((r) => r.perGb), [0.1, 0.093, 0.082]);
  // 唯兔云：限时档不参与；普通版升进阶版每 GB 0.2 元，高于普通版自身的 0.133 元。
  // 专业版升至尊版按原价是 60÷500 = 0.12 元，专业版自身 59.9÷500 = 0.1198 元：舍入后同为 0.12，按原价仍高于自身（D25）
  const t = upgradeSteps(wt);
  assert.equal(t.rows.length, 3);
  assert.ok(!t.rows.some((r) => r.lower === '节假日限时' || r.upper === '节假日限时'));
  assert.deepEqual(t.aboveOwn.map((r) => [r.lower, r.upper, r.perGb, r.lowerPerGb, r.closeCall]), [['普通版', '进阶版', 0.2, 0.133, false], ['专业版', '至尊版', 0.12, 0.12, true]]);
  // 大佬云 初云·福利版→初云·进阶版：5.01÷30 = 0.167 元，对 19.99÷120 = 0.1666 元，同样是舍入后相同、按原价高于自身
  assert.deepEqual(upgradeSteps(B('大佬云')).aboveOwn.map((r) => [r.lower, r.upper, r.dPrice, r.dGb, r.perGb, r.lowerPerGb, r.closeCall]), [['初云·福利版', '初云·进阶版', 5.01, 30, 0.167, 0.167, true]]);
  // 全站只有这两组是舍入后相同的
  assert.deepEqual(brands.flatMap((b) => upgradeSteps(b).rows.filter((r) => r.closeCall).map((r) => `${b.name} ${r.lower}→${r.upper}`)).sort(), ['唯兔云 专业版→至尊版', '大佬云 初云·福利版→初云·进阶版'].sort());
  // 和 /reading/one-more-gb/ 同一口径：品牌页的 aboveOwn 就是那一页的「用满也抵不平」，逐组相同
  const stepKey = (r) => `${r.slug}|${r.lower}|${r.upper}`;
  assert.deepEqual(brands.flatMap((b) => upgradeSteps(b).aboveOwn.map(stepKey)).sort(), articleUpgrade.notOk.map(stepKey).sort());
  assert.deepEqual(brands.flatMap((b) => upgradeSteps(b).rows.filter((r) => r.closeCall).map(stepKey)).sort(), articleUpgrade.closeCall.map(stepKey).sort());
  assert.equal(articleUpgrade.notOk.length, 11);
  // 光速云：最后一步 0.189 元，高于量子B版自身的 0.12 元
  const g = upgradeSteps(gs);
  assert.deepEqual([g.rows.map((r) => r.perGb), g.aboveOwn.map((r) => r.upper), g.cheapest[0].upper], [[0.09, 0.113, 0.189], ['无界A版'], '流光C版']);
  // 微风网络两步的每 GB 加价相同，并列都列出
  assert.equal(upgradeSteps(B('微风网络')).cheapest.length, 2);
  assert.equal(upgradeSteps(B('灵猫网络')).rows.length, 1);
  // 无忧连接的专线档不和普通档比，所以是 3 步不是 4 步
  assert.equal(upgradeSteps(B('无忧连接')).rows.length, 3);
  // 没列入的那一档要说得出原因：舒心链接流量不比它少、月付更低
  assert.deepEqual(upgradeSteps(B('无忧连接')).skipped, [{ plan: '顶级专线·钻石无忧链接', gb: 150, month: 79, bigger: { plan: '舒心链接', gb: 160, month: 25 } }]);
  for (const b of brands) if (b.name !== '无忧连接') assert.deepEqual(upgradeSteps(b).skipped, [], b.name);
  for (const b of brands) {
    const u = upgradeSteps(b);
    assert.ok(u.rows.length >= 1 && u.rows.length <= regularPlans(b).length - 1, b.name);
    assert.equal(new Set(u.rows.flatMap((r) => [r.lower, r.upper])).size + u.skipped.length, regularPlans(b).length, `${b.name} 每一档要么在某一步里，要么在 skipped 里`);
    for (const r of u.rows) {
      // 按原始价格比，不拿舍入后的两个每 GB 值相比
      assert.equal(r.aboveOwn, r.dPrice / r.dGb > r.lowerPrice / r.lowerGb + 1e-12, `${b.name} ${r.lower}→${r.upper}`);
      assert.equal(r.closeCall, r.aboveOwn && r.perGb === r.lowerPerGb);
      // 舍入值不同的时候，两种比法的结论必须一致
      if (r.perGb !== r.lowerPerGb) assert.equal(r.aboveOwn, r.perGb > r.lowerPerGb, `${b.name} ${r.lower}→${r.upper}`);
    }
    assert.ok(u.cheapest.every((r) => r.perGb === Math.min(...u.rows.map((x) => x.perGb))), b.name);
  }
});

test('各付款周期相当于几个月月付：各档相同时并成一句', () => {
  const l = cycleRatios(ld);
  assert.equal(l.uniform, true);
  assert.deepEqual(l.uniformRatios, { quarter: 2.85, half: 5.4, year: 10.2, year2: 19.2, year3: 27 });
  assert.deepEqual(l.yearBreakEven[0], { plan: '拂风', ratio: 10.2, months: 11 });
  assert.deepEqual(cycleRatios(lw).uniformRatios, { quarter: 2.85, half: 5.4, year: 10.2 });
  assert.deepEqual(cycleRatios(B('全球云')).uniformRatios, { quarter: 2.7, half: 5.1, year: 9.6 });
  assert.deepEqual(names(brands.filter((b) => cycleRatios(b).uniform)), ['全球云', '暮光加速', '梯子云', '浪网', '灵动云', '隐形人', '飞V']);
  // 神行云、唯兔云、光速云各档不同，要列表
  for (const b of [sx, wt, gs]) assert.equal(cycleRatios(b).uniform, false, b.name);
  assert.deepEqual(cycleRatios(gs).rows.map((r) => r.ratios.year), [7.16, 7.32, 9.81, 7.23]);
  assert.deepEqual(cycleRatios(gs).yearBreakEven.map((r) => r.months), [8, 8, 10, 8]);
  assert.deepEqual(cycleRatios(wt).rows.map((r) => r.ratios.year), [9.64, 9.6, 9.15, 9.6]);
  assert.equal(cycleRatios(wt).rows.length, 4);
  // 星岛梦四档季付：3.0 / 2.9 / 2.79 / 2.85
  assert.deepEqual(cycleRatios(B('星岛梦')).rows.map((r) => r.ratios.quarter), [3, 2.9, 2.79, 2.85]);
  // 跨界云：四档年付都是 9.6 个月，只有轻云有季付价。不算 uniform，但也只写一句话
  const k = cycleRatios(B('跨界云'));
  assert.deepEqual([k.uniform, k.compact, k.sparse], [false, true, [{ cycle: 'quarter', plans: ['轻云 Lite'], value: 2.7 }]]);
  assert.deepEqual(names(brands.filter((b) => cycleRatios(b).compact)), ['跨界云']);
  for (const b of brands) { const c = cycleRatios(b); assert.ok(!(c.uniform && c.compact), b.name); if (c.compact) assert.equal(c.yearBreakEven.length, regularPlans(b).length, b.name); }
  // 大佬云四档里只有两档有年付价，页面要写「有年付价的 2 档」
  assert.deepEqual([cycleRatios(B('大佬云')).yearBreakEven.map((r) => [r.plan, r.ratio, r.months]), cycleRatios(B('大佬云')).compact], [[['凌云·基础版', 9.49, 10], ['御云·高级版', 9.53, 10]], false]);
  // 大佬云两档只有月付
  assert.deepEqual(cycleRatios(B('大佬云')).monthOnly, ['初云·福利版', '初云·进阶版']);
  // Sogo云顶配版年付相当于 11.67 个月，要用满 12 个月
  assert.deepEqual(cycleRatios(B('Sogo云')).yearBreakEven.at(-1), { plan: '顶配版', ratio: 11.67, months: 12 });
});

test('年付折算：举例用入门档，最低最高按原价的比值比，舍入后相同的并列（R4、D25、D6）', () => {
  const raw = (b, plan) => { const p = regularPlans(b).find((x) => x.name === plan); return p.prices.year / p.prices.month; };
  for (const b of brands) {
    const y = yearlySummary(b);
    const withYear = regularPlans(b).filter((p) => p.prices.year);
    assert.deepEqual([y.count, y.total], [withYear.length, regularPlans(b).length], b.name);
    assert.ok(y.example && y.lo && y.hi, `${b.name} 没有年付价时页面要走「资料没有年付价」，这条断言也要跟着改`);
    // 举例的档：入门档有年付价就是入门档
    const entry = regularPlans(b).find((p) => p.name === b.minMonth.plan);
    assert.equal(y.example.isEntry, !!entry.prices.year, b.name);
    if (entry.prices.year) assert.deepEqual([y.example.plan, y.example.month, y.example.year], [entry.name, entry.prices.month, entry.prices.year], b.name);
    const ex = regularPlans(b).find((p) => p.name === y.example.plan);
    assert.deepEqual(y.example.cycles.map((c) => c.cycle), ['quarter', 'half', 'year', 'year2', 'year3'].filter((c) => ex.prices[c]), b.name);
    for (const c of y.example.cycles) {
      assert.equal(c.price, ex.prices[c.cycle]);
      assert.ok(Math.abs(c.saved - (c.span * ex.prices.month - c.price)) < 0.006 && Math.abs(c.ratio - c.price / ex.prices.month) <= 0.005 + 1e-9, `${b.name} ${c.label}`);
    }
    // 最低、最高：按原价的比值找，舍入后相同的几档都在里面，一档不多一档不少
    const raws = withYear.map((p) => p.prices.year / p.prices.month);
    const lo = Math.min(...raws), hi = Math.max(...raws);
    const r2 = (n) => Math.round(n * 100) / 100;
    assert.deepEqual([...y.lo.plans].sort(), withYear.filter((p) => r2(p.prices.year / p.prices.month) === r2(lo)).map((p) => p.name).sort(), `${b.name} 最低`);
    assert.deepEqual([...y.hi.plans].sort(), withYear.filter((p) => r2(p.prices.year / p.prices.month) === r2(hi)).map((p) => p.name).sort(), `${b.name} 最高`);
    assert.ok(Math.abs(raw(b, y.lo.plans[0]) - lo) < 1e-12 && Math.abs(raw(b, y.hi.plans.at(-1)) - hi) < 1e-12, `${b.name} 并列里按原价从低到高排`);
    for (const g of [y.lo, y.hi]) {
      assert.equal(g.exact, g.plans.every((p) => Math.abs(raw(b, p) - raw(b, g.plans[0])) < 1e-9), b.name);
      // 并列的几档「用满几个月」必须相同，页面只写一个数；按原价算
      assert.equal(g.months.length, 1, `${b.name} 并列的几档用满月数不同：${g.months}`);
      for (const p of g.plans) assert.equal(Math.floor(raw(b, p) + 1e-9) + 1, g.months[0], `${b.name} ${p}`);
    }
    assert.equal(y.allSame, y.lo.ratio === y.hi.ratio);
    assert.equal(y.allExact, hi - lo < 1e-9);
    // cycleRatios 的「用满几个月」也按原价算，和这里一致
    for (const r of cycleRatios(b).yearBreakEven) assert.equal(r.months, Math.floor(raw(b, r.plan) + 1e-9) + 1, `${b.name} ${r.plan}`);
    // 折算全相同的品牌（uniform / compact），页面只举例不列最低最高，所以这里必须真的全相同
    const c = cycleRatios(b);
    if (c.uniform || c.compact) assert.ok(y.allExact && y.count === y.total, b.name);
  }
  // FA-5 点名的几页。无忧连接：按原价最低的是随心链接（739÷77），四档舍入后都是 9.6，并列写出
  const wy = yearlySummary(B('无忧连接'));
  assert.deepEqual([wy.lo.plans, wy.lo.ratio, wy.lo.exact, wy.lo.months], [['随心链接', '忘忧链接', '舒心链接', '省心链接'], 9.6, false, [10]]);
  assert.deepEqual([wy.hi.plans, wy.hi.ratio, wy.hi.months], [['顶级专线·钻石无忧链接'], 10.13, [11]]);
  // 神行云：按原价最低的是基础包（238.88÷24.88），不是性价比包
  const sy = yearlySummary(sx);
  assert.deepEqual([sy.lo.plans, sy.lo.ratio, sy.lo.exact], [['神行·基础包', '神行·性价比包'], 9.6, false]);
  assert.deepEqual([sy.hi.plans, sy.hi.ratio], [['神行·进阶包'], 9.62]);
  // 真并列的四页：最高的几档按原价也完全相同
  assert.deepEqual([yearlySummary(B('微风网络')).hi.plans, yearlySummary(B('微风网络')).hi.exact], [['乘风', '破风'], true]);
  assert.deepEqual([yearlySummary(B('飞猫云')).hi.plans, yearlySummary(B('飞猫云')).hi.exact], [['星耀版', '星环版', '银河版'], true]);
  assert.deepEqual([yearlySummary(B('Firefly')).hi.plans, yearlySummary(B('Firefly')).hi.exact], [['Lite', 'Plus', 'Blaze'], true]);
  assert.deepEqual([yearlySummary(B('星岛梦')).lo.plans, yearlySummary(B('星岛梦')).lo.exact], [['超量150G', '进阶300G'], true]);
  // 举例：浪网入门月付 ¥30，季付 ¥85.5 少 ¥4.5，半年付 ¥162 少 ¥18，年付 ¥306 少 ¥54
  assert.deepEqual(yearlySummary(lw).example.cycles.map((c) => [c.label, c.price, c.span, c.ratio, c.saved]), [['季付', 85.5, 3, 2.85, 4.5], ['半年付', 162, 6, 5.4, 18], ['年付', 306, 12, 10.2, 54]]);
  // 灵动云拂风：两年付、三年付也换算出来（FE-14）
  assert.deepEqual(yearlySummary(ld).example.cycles.slice(-2).map((c) => [c.label, c.price, c.ratio, c.saved]), [['两年付', 384, 19.2, 96], ['三年付', 540, 27, 180]]);
  assert.deepEqual([yearlySummary(B('大佬云')).example.isEntry, yearlySummary(B('大佬云')).example.plan], [false, '凌云·基础版']);
  const src = fs.readFileSync(rel('src', 'pages', 'plans', '[slug].astro'), 'utf8');
  // 模板不再拿舍入后的 ratio 用 reduce 找最低最高，也不再有不带品牌名的 H2
  assert.ok(!/\.reduce\(\(m: any, x: any\) => \(!m \|\| x\.ratio/.test(src) && !src.includes('`年付折算：${beWho}'));
});

test('流量规则的节首说明：照录资料，速度类说法标明是品牌的说法（FA-4）', () => {
  assert.equal(rulesNote(ld), '以下是品牌资料原文；不限速是品牌的说法，本站没有测过。');
  assert.equal(rulesNote(B('灵猫网络')), '以下是品牌资料原文；不限速、带宽上限是品牌的说法，本站没有测过。');
  assert.equal(rulesNote(B('飞猫云')), '以下是品牌资料原文；不降速、带宽上限是品牌的说法，本站没有测过。');
  assert.equal(rulesNote(B('大佬云')), '以下是品牌资料原文；不限速、带宽上限是品牌的说法，本站没有测过。');
  assert.equal(rulesNote(B('飞V')), '以下是品牌资料原文。', '飞V 的流量规则里没有速度类说法');
  for (const b of brands) {
    const all = b.rules.join('；');
    assert.equal(/本站没有测过/.test(rulesNote(b)), /不限速|不降速|bps|带宽/i.test(all), b.name);
    for (const w of ['不限速', '不降速']) assert.equal(rulesNote(b).includes(w), all.includes(w), `${b.name} ${w}`);
  }
  const src = fs.readFileSync(rel('src', 'pages', 'plans', '[slug].astro'), 'utf8');
  assert.match(src, /<h2>流量规则<\/h2>\s*<p class="sub">\{rulesNote\(b\)\}<\/p>/);
  // 条目照录资料，不在渲染时给条目补字
  assert.match(src, /\{b\.rules\.map\(\(r: string\) => <li>\{r\}<\/li>\)\}/);
});

test('品牌页模板的几处写法：页头分隔、线路卡、长周期说明、披露、连通性检测说明', () => {
  const src = fs.readFileSync(rel('src', 'pages', 'plans', '[slug].astro'), 'utf8');
  // VE-M1：页头 .meta-line 的各项之间有真实的空格，纯文本不会连成一串
  const meta = src.match(/<p class="meta meta-line">(.*)<\/p>/)[1];
  assert.equal((meta.match(/<span>/g) || []).length, 4);
  assert.equal((meta.match(/<\/span>\{' '\}/g) || []).length, 3, '.meta-line 每两项之间输出一个空格');
  assert.ok(!/<\/span>\s*<span>/.test(meta) && !/<\/span>\}/.test(meta), '.meta-line 里还有紧挨着的两项');
  // R11：线路说明超过约 20 个汉字宽时，卡里只留节点数并指到 #network
  assert.equal(LINE_CARD_MAX, 40);
  assert.deepEqual(names(brands.filter(lineSummaryLong)), ['全球云', '光速云', '唯兔云', '无忧连接', '梯子云', '浪网', '灵动云', '飞V'].sort());
  for (const b of brands) assert.equal(lineSummaryLong(b), textWidth(b.lineSummary) > 40, b.name);
  assert.match(src, /\{lineSummaryLong\(b\) \? <>线路见下方「<a href="#network">线路与协议<\/a>」。<\/> : b\.lineSummary\}/);
  // 卡里不放全文的品牌，全文在「线路与协议」一节里有：要么是「线路类型」一行，要么是逐地区的「各地区线路」
  for (const b of brands.filter(lineSummaryLong)) assert.ok(b.lineSummaryFrom === 'lineType' || b.network.perRegionLines.length > 0, b.name);
  assert.match(src, /b\.lineSummaryFrom === 'lineType' && <tr><th>线路类型<\/th><td>\{b\.lineSummary\}<\/td><\/tr>/);
  // FE-16：长周期说明在表下面的 p.small 里，不在 tfoot；周期套餐表首列最小宽度单独设，仍用 .wrapth 保留换行
  assert.ok(!/<tfoot/.test(src));
  assert.match(src, /<\/table><\/div>\s*\{b\.plans\.longNotes\.length > 0 && <p class="small">长周期说明（资料原文）：/);
  assert.match(src, /<table class="wrapth cyc">/);
  assert.match(src, /<style is:global>\s*#plans \.cyc tbody th \{ min-width: 5em; \}\s*<\/style>/);
  // R6：品牌页的表都按表注写明的依据排，披露用 ownOrder 的写法
  assert.match(src, /<aside aria-label="利益披露"><Disclosure short ownOrder \/><\/aside>/);
  const dis = fs.readFileSync(rel('src', 'components', 'Disclosure.astro'), 'utf8');
  assert.match(dis, /ownOrder = false/);
  assert.ok(dis.includes('首页、品牌目录和各专题页的品牌先后是<a href="/#rank">编辑部推荐顺序</a>，可能受合作关系影响；本页的表按表注写明的依据排。'));
  assert.ok(dis.includes('本站各页的品牌先后是<a href="/#rank">编辑部推荐顺序</a>，不是测速名次，可能受合作关系影响。'), '有推荐顺序表的页面仍用原来那一句');
  const art = fs.readFileSync(rel('src', 'layouts', 'Article.astro'), 'utf8');
  assert.match(art, /<Disclosure short hasLinks=\{hasLinks\} ownOrder=\{!hasRankTable\} brandTables=\{hasBrandTable\} \/>/);
  // 没有逐家列品牌的表的页面（客户端教程、读图说明等），披露里不写「本页的表按表注写明的依据排」：那些表列的不是品牌，也没有排序的表注
  assert.match(dis, /brandTables = true/, '品牌页不传这个参数，默认按有品牌表处理');
  assert.ok(dis.includes('首页、品牌目录和各专题页的品牌先后是<a href="/#rank">编辑部推荐顺序</a>，可能受合作关系影响。</>'));
  assert.match(art, /const hasBrandTable = tables\.some\(/);
  assert.match(art, /const hasRankTable = tables\.some\(inRankOrder\);/);
  // FA-9：只有「有站长实测、又没有测速记录」的品牌输出连通性检测的说明，目前只有灵动云
  assert.deepEqual(names(brands.filter(unlockNotSpeed)), ['灵动云']);
  for (const n of ['飞V', '浪网', '隐形人']) assert.ok(B(n).media.unlockTests.some((t) => /^站长实测/.test(t)) && !unlockNotSpeed(B(n)), `${n} 有测速记录，不输出这句`);
  assert.match(src, /\{unlockNotSpeed\(b\) && <p>\{zh`以下是连通性检测，只说明当时能打开，不是测速；\$\{b\.name\}目前没有测速记录。`\}<\/p>\}/);
  // VD-seo-M1：便宜机场一文里的 7 家品牌页各多一条回链
  assert.deepEqual(names(cheap.cost.brands), ['全球云', '唯兔云', '大佬云', '暮光加速', '灵动云', '神行云', '跨界云']);
});

test('测速概况与没有测速时的说明', () => {
  assert.deepEqual([speedSummary(ld).count, speedSummary(ld).items, speedSummary(ld).recent], [0, [], false]);
  // 2026-12-30：灵动云资料导语里关于测速的说法经站长确认删去，这一条不再单独说明，六家没有测速的品牌用同一句
  for (const b of [ld, sx, gs]) assert.equal(noSpeedNote(b), '没有测速记录，本站也不借用别家的数据。先买一个月，在自己常用的时段试。');
  assert.equal(noSpeedNote(lw), '');
  assert.deepEqual(names(brands.filter((b) => !b.speed.length)), ['Sogo云', '光速云', '全球云', '星岛梦', '灵动云', '神行云']);
  const w = speedSummary(lw);
  assert.deepEqual([w.count, w.items[0].label, w.items[0].anchor, w.items[0].dateText, w.ageDays, w.recent, w.asOf], [1, '站长单节点测速', 'g3', '2026-11-10', 43, true, STATS_DATE]);
  const t = speedSummary(wt);
  assert.deepEqual([t.items[0].label, t.items[0].anchor, t.latestText, t.ageDays, t.recent], ['品牌方批量测速', 'g1', '2026-05-02', 235, false]);
  // 区间日期原样显示，延迟截图没有带宽读数
  const m = speedSummary(B('暮光加速'));
  assert.deepEqual([m.items[0].label, m.items[0].anchor, m.items[0].dateText, m.items[0].hasBandwidth, m.ageDays], ['客户端节点延迟截图', 'g2', '2026-11-30 至 12-02 之间', false, 23]);
  assert.deepEqual(speedSummary(B('飞V')).items.map((i) => i.type), ['client-latency', 'owner-ipcheck']);
  // 一句话读数：照录记录里的数
  assert.equal(w.items[0].headline, '只测了一个节点（香港节点），下载 218.92 Mbps，上传 3.47 Mbps，延迟 112.75 ms');
  assert.equal(t.items[0].headline, '63 个节点，各地区平均速度中位数最低 11 MB/s（马来西亚），最高 377 MB/s（日本），品牌方提供，本站未复测');
  assert.equal(m.items[0].headline, '60 个节点里 60 个有响应，平均延迟 71.8 ms，没有带宽读数');
  for (const b of brands) for (const s of b.speed) {
    if (s.type !== 'brand-miaoko') continue;
    const vals = s.regions.map((r) => r.medianMBs);
    const h = speedSummary(b).items[b.speed.indexOf(s)].headline;
    assert.ok(h.includes(`最低 ${Math.min(...vals)} MB/s`) && h.includes(`最高 ${Math.max(...vals)} MB/s`), b.name);
  }
});

test('七个可核对项逐项说明', () => {
  for (const b of brands) {
    const d = checkDetail(b);
    assert.equal(d.length, 7, b.name);
    assert.equal(d.filter((c) => c.ok).length, checkScore(b).ok, b.name);
    for (const c of d) assert.ok(c.label && c.detail, `${b.name} ${c.key}`);
  }
  const of = (b) => Object.fromEntries(checkDetail(b).map((c) => [c.key, c]));
  assert.deepEqual([of(ld).month.detail, of(ld).speed.ok, of(ld).speed.detail], ['拂风月付 ¥20', false, '没有测速记录']);
  assert.deepEqual([of(sx).nodes.ok, of(sx).nodes.detail], [false, '资料写的是 50+ 个']);
  assert.equal(of(gs).coupon.detail, 'AMM 8 折，管 1/4 档（年付除外），不含流光C版、量子B版、无界A版');
  assert.deepEqual([of(wt).recent.ok, of(wt).recent.detail], [false, `最近一次 2026-05-02，距统计基准日 ${STATS_DATE} 235 天`]);
  assert.equal(of(lw).bandwidth.detail, '站长单节点测速有带宽读数');
  assert.deepEqual([of(B('暮光加速')).bandwidth.ok, of(B('暮光加速')).bandwidth.detail], [false, '现有记录只有延迟读数']);
  assert.deepEqual([checkScore(ld).ok, checkScore(lw).ok, checkScore(sx).ok, checkScore(wt).ok, checkScore(gs).ok], [3, 6, 2, 5, 1]);
});

test('协议与节点地区', () => {
  assert.deepEqual(protocolsOf(B('无忧连接')), ['VLESS', 'Trojan', 'Hysteria2']);
  assert.deepEqual(protocolsOf(sx), ['VLESS'], '神行云的协议写在「线路特点」里');
  assert.deepEqual(protocolsOf(ld), ['Shadowsocks']);
  assert.deepEqual(regionsBeyondFive(wt), ['马来西亚', '欧洲']);
  assert.equal(regionsBeyondFive(gs).length, 7);
  assert.deepEqual(regionsBeyondFive(ld), []);
  for (const b of brands) assert.ok(protocolsOf(b).length >= 1, `${b.name} 没取到协议`);
});

test('少见之处：只收 20 家里不超过 3 家满足的事实，家数算对', () => {
  assert.equal(RARE_MAX, 3);
  for (const b of brands) {
    for (const f of rareFacts(b)) {
      assert.ok(f.count >= 1 && f.count <= RARE_MAX && f.total === 20, `${b.name} ${f.key}`);
      assert.equal(f.others.length, f.count - 1, `${b.name} ${f.key}`);
      assert.equal(f.only, f.count === 1);
      // 对称：我说另外几家也有，那几家的清单里也得有这一条，并且把我算进去
      for (const o of f.others) {
        const g = rareFacts(bySlug[o.slug]).find((x) => x.key === f.key);
        assert.ok(g && g.others.some((x) => x.slug === b.slug), `${b.name} ${f.key} 与 ${o.name} 不对称`);
      }
      assert.ok(!/最好|最稳|最快|更好|更值|唯一/.test(f.text), `${b.name} ${f.text}`);
      assert.equal(f.text, f.own ? `${f.label}（${f.own}）` : f.label);
      // 同一组的判定条件必须逐字相同：家数后面点名的「另外几家」满足的得是同一句话。
      // 各家自己的数字、档名、原文只能放在 own 里（bare 的条目不接家数，不受这条限制）
      if (!f.bare) for (const o of f.others) assert.equal(rareFacts(bySlug[o.slug]).find((x) => x.key === f.key).label, f.label, `${b.name} 与 ${o.name} 的「${f.key}」说的不是同一件事`);
    }
  }
  const has = (b, key) => rareFacts(b).find((f) => f.key === key);
  assert.deepEqual(names(has(ld, 'long-price').others), ['梯子云']);
  assert.equal(has(lw, 'max-gb').label, '商业档每月 2000 GB，20 家的周期套餐里没有更大的单档');
  assert.equal(rareFacts(lw).length, 1);
  assert.deepEqual([has(sx, 'screenshot').count, names(has(sx, 'screenshot').others)], [2, ['无忧连接']]);
  assert.deepEqual(names(has(sx, 'hours-missing').others), ['飞猫云']);
  assert.equal(has(wt, 'limited').only, true);
  assert.deepEqual([has(wt, 'limited').label, has(wt, 'limited').own, has(wt, 'limited').text], ['有限时开放的档位', '节假日限时，月付 ¥14.9', '有限时开放的档位（节假日限时，月付 ¥14.9）']);
  // 光速云的码不能用于年付，飞猫云的码不能用于月付，是两件事，各自只有一家
  assert.deepEqual([has(gs, 'coupon-cycle:year').only, has(gs, 'coupon-cycle:year').text], [true, '优惠码不能用于年付']);
  assert.deepEqual([has(B('飞猫云'), 'coupon-cycle:month').only, has(B('飞猫云'), 'coupon-cycle:month').text], [true, '优惠码不能用于月付']);
  assert.ok(!has(gs, 'coupon-cycle') && !has(B('飞猫云'), 'coupon-cycle'));
  // 只写了约数的三家：判定条件不带数字，各家写的数放在括号里（光速云 60+，另两家 50+）
  assert.deepEqual(names(has(gs, 'node-plus').others), ['星岛梦', '神行云']);
  assert.deepEqual([has(gs, 'node-plus').label, has(gs, 'node-plus').own, has(sx, 'node-plus').own, has(B('星岛梦'), 'node-plus').own], ['节点总数只写了约数，没有确切数字', '这家写的是 60+', '这家写的是 50+', '这家写的是 50+']);
  // 只能用一次的有 4 家（含浪网的「首单专享」），超过 3 家，不算少见
  for (const b of brands) assert.ok(!has(b, 'coupon-once'), b.name);
  assert.equal(has(B('隐形人'), 'check-all').only, true);
  assert.equal(has(B('无忧连接'), 'proto:Hysteria2').only, true);
  assert.equal(has(B('飞V'), 'region-lines').only, true);
  assert.equal(has(B('梯子云'), 'trial-unknown').only, true);
  // 多数品牌都有的事实不算少见
  assert.ok(!has(ld, 'proto:Shadowsocks') && !has(lw, 'discount:0.8') && !has(ld, 'plans:4'));
});

test('周期套餐的重置规则有没有写：只有神行云没写', () => {
  assert.deepEqual(names(brands.filter((b) => !cycleResetKnown(b))), ['神行云']);
});

test('检测记录：没写日期的站长实测要标出来', () => {
  const u = unlockRecords(ld);
  assert.deepEqual(u.filter((x) => x.undated).map((x) => x.text), ['站长实测：ChatGPT 实际打开可正常使用']);
  assert.ok(u.length >= 2 && !u[0].undated);
  for (const b of brands) if (b !== ld) assert.equal(unlockRecords(b).filter((x) => x.undated).length, 0, b.name);
  assert.equal(unlockRecords(B('Firefly')).length, B('Firefly').media.unlockTests.length + B('Firefly').media.unlockNotes.length);
});

test('下单前核对：按各家资料生成，缺的关键项要列出来', () => {
  assert.deepEqual(keys(todoList(ld)), ['refund-ask', 'no-speed', 'nextin', 'payment']);
  assert.deepEqual(keys(todoList(lw)), ['coupon-once', 'refund-ask']);
  assert.deepEqual(keys(todoList(sx)), ['coupon-new', 'refund-ask', 'no-speed', 'node-plus', 'reset-unknown', 'nextin', 'hours-missing']);
  assert.deepEqual(keys(todoList(wt)), ['coupon-new', 'limited', 'refund-ask', 'stale-speed']);
  assert.deepEqual(keys(todoList(gs)), ['coupon-plans', 'coupon-cycles', 'coupon-new', 'refund-ask', 'no-speed', 'node-plus']);
  const text = (b, key) => todoList(b).find((t) => t.key === key)?.text;
  assert.equal(text(wt, 'limited'), '「节假日限时」是限时开放的档位，资料没有写开放时间，月付 ¥14.9 不能当常规价。');
  assert.equal(text(gs, 'coupon-cycles'), '优惠码不能用于年付。');
  // R20：其余档不能用码是本站按「适用套餐」一栏推出来的，句子里写明出处，不写成资料的原话
  assert.equal(text(B('全球云'), 'coupon-plans'), '优惠码 qq88：资料的适用套餐一栏只列了「入门方案」，本站按进阶方案、高端方案、商业方案不能用码计算，下单前在结算页确认。');
  assert.equal(text(gs, 'coupon-plans'), '优惠码 AMM：资料的适用套餐一栏只列了「极速A版」，本站按流光C版、量子B版、无界A版不能用码计算，下单前在结算页确认。');
  assert.deepEqual(names(brands.filter((b) => text(b, 'coupon-plans'))), ['Sogo云', '光速云', '全球云', '无忧连接', '星岛梦', '梯子云']);
  for (const b of brands) { const t = text(b, 'coupon-plans'); if (t) { assert.ok(!/没有折扣/.test(t) && t.includes('资料的适用套餐一栏只列了') && t.includes('下单前在结算页确认'), b.name); for (const p of couponCoverage(b).plans) assert.ok(b.coupon.applies.includes(p.split('·').pop()), `${b.name} 的「适用套餐」原文里没有 ${p}`); } }
  // 只能用在第一单的（浪网、飞V）和只能用一次的（大佬云、隐形人）提醒不一样
  assert.equal(text(lw, 'coupon-once'), '优惠码只能用在第一单（资料原文「新用户首单专享」），第一单买哪一档、选哪种付款周期先想好，续费按原价算。');
  assert.match(text(B('飞V'), 'coupon-once'), /^优惠码只能用在第一单（资料原文「新用户首单专享，每个账号限用一次」）/);
  assert.equal(text(B('大佬云'), 'coupon-once'), '优惠码只能用一次（资料原文「一次性使用」），用在哪一单先想好。');
  assert.match(text(B('隐形人'), 'coupon-once'), /^优惠码只能用一次（资料原文「新用户限用一次」）/);
  // Nextin：照资料的说法写 iOS，不扩大成 iPhone 和 iPad，也不替资料补「登录」
  assert.equal(nextinNote(ld), 'iOS（Nextin 客户端，具体获取方式联系客服）');
  assert.equal(nextinNote(B('微风网络')), 'iOS 15 及以上（iOS 通过 Nextin 登录）');
  assert.equal(nextinNote(sx), 'iOS（通过 Nextin）');
  assert.equal(nextinNote(lw), '');
  assert.deepEqual(names(brands.filter((b) => nextinNote(b))), ['大佬云', '微风网络', '灵动云', '神行云']);
  assert.equal(text(ld, 'nextin'), 'iOS 要用 Nextin（资料原文「iOS（Nextin 客户端，具体获取方式联系客服）」），先确认自己能装上。');
  for (const b of brands) { const t = text(b, 'nextin'); assert.equal(!!t, /Nextin/.test(b.client.systems), b.name); if (t) assert.ok(!/iPhone|iPad|登录，/.test(t.replace(nextinNote(b), '')) && b.client.systems.includes(nextinNote(b)), b.name); }
  assert.equal(text(wt, 'stale-speed'), `最近一次测速是 2026-05-02，距统计基准日 ${STATS_DATE} 已有 235 天，超过 90 天。`);
  assert.equal(text(B('梯子云'), 'trial-unknown'), '资料未见试用说明，能不能试用要自己问客服。');
  assert.match(text(B('梯子云'), 'node-history'), /60\+ 个.*50 个/);
  assert.equal(text(B('微风网络'), 'refund-no'), '资料写明不支持退款，第一次购买先选月付。');
  for (const b of brands) {
    const list = todoList(b);
    assert.ok(list.length >= 1, `${b.name} 没有任何核对项`);
    // 没有测速一节的品牌，#speed 锚点挂在「没有测速记录」这一条上
    assert.equal(list.filter((t) => t.anchor === 'speed').length, b.speed.length ? 0 : 1, b.name);
    assert.equal(new Set(keys(list)).size, list.length, b.name);
  }
});

test('D25：analysis.mjs 的 packRows 用原始价格算倍数和分界用量', () => {
  assert.equal(packRows.length, 45);
  for (const r of packRows) {
    const e = entryPlan(bySlug[r.slug]);
    const exact = (r.price / r.gb) / (e.prices.month / e.gb);
    assert.ok(Math.abs(r.times - exact) <= 0.005 + 1e-9, `${r.brand} ${r.name} 的倍数 ${r.times} 和精确值 ${exact} 对不上`);
    // 分界用量：用到这么多 GB 时流量包的月均花费不高于入门档月付，再多 1 GB 就高于
    assert.ok((r.thresholdGb * r.price) / r.gb <= e.prices.month + 1e-9 && ((r.thresholdGb + 1) * r.price) / r.gb > e.prices.month + 1e-9, `${r.brand} ${r.name} 的分界用量 ${r.thresholdGb}`);
    const ap = annualPacks.filter((a) => a.slug === r.slug).sort((a, c) => a.yearPrice - c.yearPrice)[0];
    if (!ap) { assert.equal(r.annualThresholdGb, null, r.brand); continue; }
    const perMonth = ap.yearPrice / 12;
    assert.ok((r.annualThresholdGb * r.price) / r.gb <= perMonth + 1e-9 && ((r.annualThresholdGb + 1) * r.price) / r.gb > perMonth + 1e-9, `${r.brand} ${r.name} 和年付小包比的分界用量 ${r.annualThresholdGb}`);
  }
  const pick = (brand, re) => packRows.find((r) => r.brand === brand && re.test(r.name));
  assert.equal(pick('星岛梦', /1TB/).times, 3.6, '(600÷1000)÷(25÷150) = 3.6，舍入值相除会得到 3.59');
  assert.equal(pick('暮光加速', /轻量包/).times, 8.76, '(219÷150)÷(20÷120) = 8.76，舍入值相除会得到 8.74');
  // articleview.mjs 的 noExpiry.rows 自己重算过一遍，两边必须逐行相同
  for (const r of articleNoExpiry.rows) {
    const p = packRows.find((x) => x.slug === r.slug && x.name === r.name && x.gb === r.gb && x.price === r.price);
    assert.deepEqual([p.times, p.thresholdGb, p.annualThresholdGb], [r.times, r.thresholdGb, r.annualThresholdGb], `${r.brand} ${r.name}`);
  }
});

test('资料类小节的先后：按各家资料排，没有测速就没有测速一节', () => {
  const base = ['client', 'coupon', 'media', 'network', 'rules', 'support'];
  for (const b of brands) {
    const o = detailOrder(b);
    assert.deepEqual([...o].sort(), b.speed.length ? [...base, 'speed'].sort() : base, b.name);
  }
  assert.equal(detailOrder(B('无忧连接'))[0], 'network', 'Hysteria2 所在的线路一节排最前');
  assert.equal(detailOrder(B('飞V'))[0], 'speed');
  assert.equal(detailOrder(lw)[0], 'speed');
  assert.equal(detailOrder(wt)[0], 'network');
  assert.equal(detailOrder(gs)[0], 'coupon');
  assert.equal(detailOrder(B('暮光加速'))[0], 'support', '写明支持退款的排最前');
  assert.equal(detailOrder(B('Firefly'))[0], 'media');
  // 20 家至少排出 8 种不同的顺序
  assert.ok(new Set(brands.map((b) => detailOrder(b).join('>'))).size >= 8);
});
