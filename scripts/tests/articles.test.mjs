// 选购札记（/reading/ 索引页 + 18 篇文章）的回归断言：
// 两个关键词落地页的词有落点、登记的关键词都写在页面里、没有无依据的概括词、articleview.mjs 的计算站得住。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { rel, cjkLen } from '../lib/html.mjs';
import { pageByPath, articles, topics } from '../../src/lib/registry.mjs';
import { brands, bySlug, monthOffers, offers, annualPacks, speedRecency, speedAgeDays, isRecent, refundGroups, trialGroups, takeWithTies, RECENT_DAYS, verifyRange } from '../../src/lib/data.mjs';
import { resetRows, stepRows, packRows, lineRows, entryPlan } from '../../src/lib/analysis.mjs';
import * as av from '../../src/lib/articleview.mjs';

const N = brands.length;
const PATHS = ['/reading/', ...articles.map((a) => a.path)];
const fileOf = (p) => (p === '/reading/' ? 'index.astro' : `${p.split('/')[2]}.astro`);
const src = Object.fromEntries(PATHS.map((p) => [p, fs.readFileSync(rel('src', 'pages', 'reading', fileOf(p)), 'utf8')]));
const norm = (s) => s.replace(/\s/g, '').toLowerCase();
// 标题在搜索结果里的显示宽度：汉字和全角标点算 2，其余算 1
const width = (s) => [...s].reduce((n, ch) => n + (/[\u2e80-\uffff]/.test(ch) ? 2 : 1), 0);
const h2s = (s) => [...s.matchAll(/<h2>([\s\S]*?)<\/h2>/g)].map((m) => m[1]);
const ledeOf = (s) => (s.match(/lede=\{`([^`]*)`\}/) || s.match(/lede="([^"]*)"/) || [])[1] || '';
const names = (list) => list.map((b) => b.name).sort();

test('选购札记一共 18 篇，每篇都有源文件，索引页标题里的篇数和实际一致', () => {
  assert.equal(articles.length, 18);
  const files = fs.readdirSync(rel('src', 'pages', 'reading')).filter((f) => f.endsWith('.astro')).sort();
  assert.deepEqual(files, PATHS.map(fileOf).sort());
  assert.ok(pageByPath['/reading/'].title.includes(`${articles.length} 篇`));
  assert.ok(pageByPath['/reading/'].teaser.includes(`${articles.length} 篇`));
});

test('19 个页面登记的关键词，在标题、H1、描述或页面源文件里都有原词落点', () => {
  for (const p of PATHS) {
    const pg = pageByPath[p];
    const hay = norm([pg.title, pg.h1, pg.description, src[p]].join(' '));
    for (const k of new Set([pg.primary, ...pg.keywords])) assert.ok(hay.includes(norm(k)), `${p} 登记了关键词「${k}」，页面里没有`);
    assert.ok(norm([pg.title, pg.h1, pg.description].join(' ')).includes(norm(pg.primary)), `${p} 的主关键词不在标题、H1、描述里`);
    assert.ok(norm(pg.title).includes(norm(pg.primary)) || norm(pg.h1).includes(norm(pg.primary)), `${p} 的主关键词不在标题或 H1 里`);
  }
});

test('标题不超过搜索结果的显示宽度，teaser 是一句不超过 20 个字的事实', () => {
  const seen = new Set();
  for (const p of PATHS) {
    const pg = pageByPath[p];
    assert.ok(cjkLen(`${pg.title} - 机场选刊`) <= 62, `${p} 标题偏长：${pg.title}`);
    assert.ok(width(`${pg.title} - 机场选刊`) <= 65, `${p} 标题显示宽度 ${width(`${pg.title} - 机场选刊`)}，超过 65`);
    assert.ok(pg.teaser, `${p} 缺少 teaser`);
    assert.ok([...pg.teaser.replace(/\s/g, '')].length <= 20, `${p} 的 teaser 超过 20 个字：${pg.teaser}`);
    assert.ok(!pg.description.includes(pg.teaser), `${p} 的 teaser 不应是描述里的原句`);
    assert.match(pg.teaser, /\d/, `${p} 的 teaser 应带一个具体的数`);
    assert.ok(!seen.has(pg.teaser), `teaser 重复：${pg.teaser}`);
    seen.add(pg.teaser);
    for (const k of ['title', 'h1', 'description', 'teaser']) assert.ok(!/undefined|NaN|null|\[object/.test(pg[k]), `${p} 的 ${k} 里有没算出来的数：${pg[k]}`);
  }
});

test('18 篇文章的标题各带一个本站算出来的数或本篇独有的说法，不写「保本月数」', () => {
  for (const a of articles) {
    assert.ok(!/保本/.test(a.title + a.h1 + a.description), `${a.path} 的标题、H1、描述不写「保本月数」`);
    assert.ok(/\d/.test(a.title) || /[八三四]/.test(a.title), `${a.path} 的标题里没有具体的数：${a.title}`);
  }
});

test('便宜机场落地页：标题、H1、描述、导语、H2 都有原词', () => {
  const p = '/reading/monthly-around-20/';
  const pg = pageByPath[p];
  for (const [where, text] of [['标题', pg.title], ['H1', pg.h1], ['描述', pg.description], ['导语', ledeOf(src[p])], ['H2', h2s(src[p]).join(' ')]]) {
    assert.ok(norm(text).includes('便宜机场'), `「便宜机场」不在${where}里`);
  }
  for (const [where, text] of [['标题', pg.title], ['H1', pg.h1], ['导语', ledeOf(src[p])]]) assert.ok(norm(text).includes('便宜机场推荐'), `「便宜机场推荐」不在${where}里`);
  assert.ok(h2s(src[p]).some((h) => /便宜到什么程度/.test(h)) && h2s(src[p]).some((h) => /代价/.test(h)), '要回答「便宜到什么程度」「代价是什么」');
  assert.ok(!/最便宜|最值|最划算/.test(src[p] + pg.title + pg.h1 + pg.description));
});

test('性价比机场落地页：标题、H1、描述、导语、H2 都有原词，全站的性价比定义写在这一页', () => {
  const p = '/reading/same-price-traffic/';
  const pg = pageByPath[p];
  for (const [where, text] of [['标题', pg.title], ['H1', pg.h1], ['描述', pg.description], ['导语', ledeOf(src[p])], ['H2', h2s(src[p]).join(' ')]]) {
    assert.ok(norm(text).includes('性价比机场'), `「性价比机场」不在${where}里`);
  }
  for (const [where, text] of [['标题', pg.title], ['H1', pg.h1], ['导语', ledeOf(src[p])]]) assert.ok(norm(text).includes('性价比机场推荐'), `「性价比机场推荐」不在${where}里`);
  assert.ok(h2s(src[p]).some((h) => /性价比怎么算/.test(h)));
  assert.ok(/id="define"/.test(src[p]) || /每 GB 多少钱/.test(src[p]), '性价比的定义要写在页面里');
  assert.ok(!/最便宜|最值|最划算/.test(src[p] + pg.title + pg.h1 + pg.description));
});

test('两个落地页不是同一篇：20 元以内的档位清单只在便宜机场页逐档列出', () => {
  const cheapSrc = src['/reading/monthly-around-20/'], valueSrc = src['/reading/same-price-traffic/'];
  assert.ok(/cheap\.under|under\.map/.test(cheapSrc));
  assert.ok(!/cheap\.under\.(map|forEach|filter)|cheap\.next|cheap\.firstUnder/.test(valueSrc), '性价比页不重复 20 元以内的清单，只写一句话链过去');
  assert.ok(valueSrc.includes('href="/reading/monthly-around-20/"') && cheapSrc.includes('/reading/same-price-traffic/'), '两页要互相链接');
  const a = h2s(cheapSrc).map(norm), b = h2s(valueSrc).map(norm);
  assert.deepEqual(a.filter((x) => b.includes(x)), []);
  for (const p of PATHS) {
    if (p === '/reading/monthly-around-20/') continue;
    assert.ok(!/cheap\.under\.(map|forEach|filter)|\{ ?under[,} ][^=]*= cheap/.test(src[p]), `${fileOf(p)} 不应再逐档列出 20 元以内的档位`);
  }
});

test('不写没有依据的概括词，也不承诺排名', () => {
  const banned = [/通常/, /普遍/, /一般/, /往往/, /绝大多数/, /多数/, /几乎都/, /众所周知/, /很可能/, /排名第[一二三]/, /前三/, /评分|得分/, /最便宜|最值得|最划算/, /没有被挑拣过/];
  for (const p of PATHS) {
    // 资料里的评估结论原文（“良好”“一般”“较差”）带着引号照录，不算本站的说法
    const text = src[p].replace(/“一般”/g, '');
    for (const re of banned) assert.ok(!re.test(text), `${fileOf(p)} 命中 ${re}`);
    for (const k of ['title', 'h1', 'description', 'teaser']) for (const re of banned) assert.ok(!re.test(pageByPath[p][k]), `${p} 的 ${k} 命中 ${re}`);
  }
});

test('稳定机场推荐：页面说明给不出稳定名单，不把它当成承诺', () => {
  const p = '/reading/evening-peak-evidence/';
  assert.ok(/名单/.test(ledeOf(src[p])) && /不列|没有|给不出/.test(ledeOf(src[p])), '导语要写明没有稳定名单');
  assert.ok(/不列稳定名单/.test(pageByPath[p].description));
  assert.ok(!/最稳定|稳定性排名/.test(src[p]));
});

test('索引页：看得见的列表和 ItemList 用同一份数组，小字用 teaser', () => {
  const s = src['/reading/'];
  assert.ok(/items: visible\.map\(\(a\) => \(\{ name: a\.title, path: a\.path \}\)\)/.test(s));
  assert.ok(!/\.description/.test(s), '索引页的条目小字不用 description');
  assert.ok(/a\.teaser/.test(s) && /t\.teaser/.test(s));
  assert.ok(s.indexOf("'/reading/monthly-around-20/'") > 0 && s.indexOf("'/reading/same-price-traffic/'") > 0, '两个落地页要放在最前面');
  for (const a of [...articles, ...topics]) assert.ok(a.title, `${a.path} 没有标题`);
  assert.deepEqual([...new Set(articles.map((a) => a.group))].sort(), ['付款周期', '流量用量', '测速读图', '预算'].sort());
});

test('countText：全数满足时不写成「N 家里 N 家」，后面不接「的」', () => {
  assert.equal(av.countText(N), `${N} 家都`);
  assert.equal(av.countText(3), `${N} 家里有 3 家`);
  for (const p of PATHS) assert.ok(!/countText\([^)]*(\([^)]*\))?[^)]*\)\}的/.test(src[p]), `${fileOf(p)} 里 countText 后面接了「的」`);
  assert.equal(av.shareText(5, 5, '延迟截图'), '5 份延迟截图都');
  assert.equal(av.shareText(6, 8, '批量测速'), '8 份批量测速里有 6 份');
  // 晚高峰一页的常见问题：两组「不在晚高峰」的份数可能等于总数，必须走 shareText
  const s = src['/reading/evening-peak-evidence/'];
  assert.ok(!/里有 \$\{g[12]\.length - g[12]Peak\.length\} 份/.test(s), 'evening-peak-evidence 的「N 份里有 M 份不在晚高峰」要用 shareText');
  assert.ok(/shareText\(g2\.length - g2Peak\.length, g2\.length/.test(s));
  const offPeak = (g, gp, noun) => `${av.shareText(g.length - gp.length, g.length, noun)}不在晚高峰`;
  for (const t of [offPeak(av.peak.g1, av.peak.g1Peak, '批量测速'), offPeak(av.peak.g2, av.peak.g2Peak, '延迟截图')]) assert.ok(!/(\d+) 份[^，。]*里有 \1 份/.test(t), `病句：${t}`);
});

test('延迟一页的常见问题只照录读数，不把一条记录说成「测速快但看视频缓冲」', () => {
  const s = src['/reading/latency-is-not-speed/'];
  assert.ok(!/正好有一条这样的记录/.test(s));
  assert.ok(/实际看视频时有没有缓冲，资料也未写/.test(s));
});

test('便宜机场：20 元以内只算常规档，限时档另列，并列的一并带上', () => {
  const c = av.cheap;
  assert.equal(c.under.length, monthOffers.filter((o) => o.price <= av.CHEAP_LINE).length);
  assert.equal(av.meta.cheapCount, c.under.length);
  for (const o of c.under) { assert.ok(o.price <= av.CHEAP_LINE); assert.ok(!o.limited, `${o.brand} ${o.plan} 是限时档`); }
  for (let i = 1; i < c.under.length; i++) assert.ok(c.under[i - 1].price < c.under[i].price || (c.under[i - 1].price === c.under[i].price && c.under[i - 1].gb >= c.under[i].gb), '按月付从低到高，同价流量多的在前');
  for (const o of c.limited) assert.ok(o.limited && o.price <= av.CHEAP_LINE);
  const min = Math.min(...monthOffers.map((o) => o.price));
  assert.equal(c.lowest[0].price, min);
  assert.equal(c.lowest.length, monthOffers.filter((o) => o.price === min).length, '月付最低并列时全部带上');
  for (const o of c.next) assert.ok(o.price > av.CHEAP_LINE && o.price <= av.NEXT_LINE);
  for (const o of c.firstOnly) { assert.ok(o.price > av.CHEAP_LINE && o.first <= av.CHEAP_LINE && o.coupon); }
  assert.equal(c.cost.noSpeed.length + c.cost.staleSpeed.length + c.cost.recentSpeed.length, c.cost.brands.length);
  assert.equal(c.cost.refundYes.length + c.cost.refundAsk.length + c.cost.refundNo.length, c.cost.brands.length);
  // 资料按档位区分线路的两家，入门档不在 20 元以内（页面上的说法以此为前提）
  for (const t of c.tiered) assert.ok(t.entry.price > av.CHEAP_LINE, `${t.b.name} 的入门档已在 20 元以内，页面说法要改`);
});

test('性价比：每 GB = 月付原价 ÷ 每月流量；取前三时并列不截断', () => {
  const v = av.value;
  assert.equal(v.offerCount, monthOffers.length);
  for (const o of monthOffers) assert.ok(Math.abs(o.perGb - o.price / o.gb) < 0.0006, `${o.brand} ${o.plan} 的每 GB 不是价格除以流量`);
  assert.equal(v.perGb.min, Math.min(...monthOffers.map((o) => o.perGb)));
  assert.equal(v.perGb.max, Math.max(...monthOffers.map((o) => o.perGb)));
  av.BUDGETS.forEach((x, i) => {
    const t = v.ranked[i];
    for (const r of t) assert.ok(r.price <= x);
    for (let k = 1; k < t.length; k++) assert.ok(t[k - 1].gb > t[k].gb || (t[k - 1].gb === t[k].gb && t[k - 1].price <= t[k].price), `¥${x} 一列没有按流量从多到少、同量按价格排`);
    const top = v.topGb[i];
    assert.ok(top.length >= Math.min(3, t.length));
    if (t.length > top.length) assert.ok(t[top.length].gb < top[top.length - 1].gb, `¥${x} 的并列在截断处被切开了`);
    const per = v.topPerGb[i];
    for (const o of per) assert.ok(o.price <= x);
    const rest = monthOffers.filter((o) => o.price <= x && !per.includes(o));
    for (const o of rest) assert.ok(o.perGb > per[per.length - 1].perGb, `¥${x} 每 GB 的并列在截断处被切开了`);
    assert.equal(v.none[i].length + t.length, N);
  });
  assert.equal(av.meta.budgetGb.max, v.ranked[0][0].gb);
  for (const g of v.sameGroups) { assert.ok(new Set(g.rows.map((r) => r.slug)).size >= 3); for (const r of g.rows) { assert.equal(r.price, g.price); assert.equal(r.gb, g.gb); } }
  assert.ok(v.perGbTop.length >= 10);
  // 「档位越高每 GB 越低」不是对每家都成立，页面只许写数出来的家数
  const t = v.trend;
  for (const r of t.falling) assert.ok(!t.rising.includes(r));
  for (const r of t.rising) assert.ok(r.cols[1].perGb > r.cols[0].perGb || r.cols[2].perGb > r.cols[1].perGb);
  assert.ok(t.falling.length + t.rising.length <= t.full.length);
  assert.ok(!/档位越高，每 GB 越低/.test(src['/reading/same-price-traffic/']));
  // 每 GB 最高的那一档要单独交代，不能不加说明地当成常规档的上限
  const hi = v.perGbHigh;
  assert.equal(hi.max, v.perGb.max);
  assert.equal(hi.offers.length + hi.restCount, v.offerCount);
  assert.ok(hi.restMax < hi.max);
  assert.equal(hi.restMax, Math.max(...monthOffers.filter((o) => o.perGb !== hi.max).map((o) => o.perGb)));
  for (const o of hi.offers) if (o.lineNote) assert.ok(norm(bySlug[o.slug].network.lineType).includes(norm(`${o.plan}为${o.lineNote}`)), `${o.brand} ${o.plan} 的线路标注不是资料原文`);
  const vs = src['/reading/same-price-traffic/'];
  assert.ok(/hi\.restMax/.test(ledeOf(vs)) && /hi\.restCount/.test(ledeOf(vs)), '导语里的每 GB 范围要交代最高那一档以外的上限');
  assert.ok(!/value\.perGb\.max/.test(vs), '性价比页不要直接把最高值当成范围上限');
  const teaser = pageByPath['/reading/same-price-traffic/'].teaser;
  assert.ok(teaser.includes(`${hi.restCount} 档`) && teaser.includes(`${hi.restMax} 元`) && !teaser.includes(`${hi.max} 元`));
});

test('takeWithTies：截断处并列的全部带上', () => {
  const list = [{ v: 1 }, { v: 2 }, { v: 2 }, { v: 2 }, { v: 3 }];
  assert.equal(takeWithTies(list, 2, (x) => x.v).length, 4);
  assert.equal(takeWithTies(list, 1, (x) => x.v).length, 1);
  assert.equal(takeWithTies(list, 9, (x) => x.v).length, 5);
});

test('复核清单：超过 90 天的家数和数据层一致', () => {
  const r = av.recheck;
  assert.equal(r.days, RECENT_DAYS);
  assert.equal(r.stale.length, speedRecency.stale.length);
  assert.equal(r.recent.length, speedRecency.recent.length);
  assert.equal(r.recent.length + r.stale.length, brands.filter((b) => b.speed.length).length);
  assert.equal(r.recent.length + r.stale.length + r.none.length, N);
  assert.equal(r.ages.length, r.recent.length + r.stale.length);
  for (const a of r.ages) { assert.equal(a.days, speedAgeDays(a.b)); assert.equal(a.recent, a.days <= RECENT_DAYS); assert.equal(a.recent, isRecent(a.b)); }
  assert.equal(r.ages.filter((a) => !a.recent).length, r.stale.length);
  const pg = pageByPath['/reading/plan-change-recheck/'];
  assert.ok(pg.title.includes(`${r.stale.length} 家`), '标题里的家数要等于数据层算出的家数');
  assert.ok(pg.teaser.includes(`${r.recent.length} 家`) && pg.teaser.includes(`${r.stale.length} 家`));
  // 页面不许再把家数写死
  assert.ok(!/[0-9]\s*家(品牌)?(的)?测速(记录)?(已经)?超过/.test(src['/reading/plan-change-recheck/']), '页面里的家数要从 recheck 取');
  assert.ok(/recheck\.stale|stale\.length/.test(src['/reading/plan-change-recheck/']));
});

test('退款与试用：三组加起来是全部品牌，试用有「资料未写」一组', () => {
  const g = av.refund.groups;
  assert.equal(g.yes.length + g.no.length + g.ask.length, N);
  assert.deepEqual([names(g.yes), names(g.no), names(g.ask)], [names(refundGroups.yes), names(refundGroups.no), names(refundGroups.ask)]);
  const t = av.refund.trial;
  assert.equal(t.no.length + t.ask.length + t.unknown.length, N);
  assert.deepEqual(names(t.unknown), names(trialGroups.unknown));
  assert.equal(av.refund.rows.length, N);
  const order = ['yes', 'no', 'ask'];
  for (let i = 1; i < av.refund.rows.length; i++) assert.ok(order.indexOf(av.refund.rows[i - 1].refundClass) <= order.indexOf(av.refund.rows[i].refundClass));
  const s = src['/reading/refund-and-trial/'];
  assert.ok(/REFUND_LABEL/.test(s) && /TRIAL_LABEL/.test(s) && /unknown/.test(s), '页面要用数据层的标签，并处理「资料未写」');
  const pg = pageByPath['/reading/refund-and-trial/'];
  assert.ok(pg.title.includes(`${g.yes.length} 家写明可退`) && pg.title.includes(`${g.no.length} 家写明不退`));
  const c = av.refund.cheapest;
  assert.ok(c.length >= 3);
  const prices = brands.map((b) => b.minMonth.price).sort((a, b) => a - b);
  assert.equal(c[c.length - 1].price, prices[2]);
  assert.equal(c.length, prices.filter((x) => x <= prices[2]).length);
});

test('优惠码：适用范围三组加起来是全部品牌，年付小包能不能用码三类不重不漏', () => {
  const c = av.coupon;
  assert.equal(c.all.length + c.cycle.length + c.entry.length, N);
  assert.equal(c.byDiscount.reduce((n, d) => n + d.count, 0), N);
  assert.equal(c.pack.excluded.length + c.pack.all.length + c.pack.outOfScope.length, c.pack.total);
  assert.equal(c.pack.cycleOnly.length + c.pack.onePlan.length, c.pack.outOfScope.length);
  assert.equal(c.pack.total, brands.filter((b) => b.plans.annualPack.length).length);
  for (let i = 1; i < c.entryRows.length; i++) assert.ok((c.entryRows[i - 1].exampleOff ?? Infinity) <= (c.entryRows[i].exampleOff ?? Infinity), '入门档用码后的表按用码后价格从低到高');
  assert.ok(/verifyRangeText/.test(src['/reading/coupon-fine-print/']), '优惠码页要写明资料核对的日期范围');
  assert.ok(pageByPath['/reading/coupon-fine-print/'].title.includes(`${c.all.length} 家全部常规档可用`));
  // 描述只许承诺页面上真有的内容：页面给的是核对日期的范围，不是逐家的日期
  const desc = pageByPath['/reading/coupon-fine-print/'].description;
  assert.ok(desc.includes(`资料核对于 ${verifyRange.min} 至 ${verifyRange.max}`) && !/各家这一项核对到哪一天/.test(desc));
});

test('优惠码的使用限制：三类不重不漏，续费、首月优惠、优惠码三篇用同一个家数', () => {
  const c = av.coupon;
  assert.equal(c.newOnly.length + c.otherLimit.length + c.unknownLimit.length, N);
  assert.equal(c.unknownLimit.length, c.rows.filter((r) => !r.limit).length, '「没有写限制」= 限制一栏为空');
  assert.equal(c.newOnly.length + c.otherLimit.length, c.rows.filter((r) => r.limit).length);
  for (const b of brands) {
    const k = av.couponLimitClass(b);
    if (k === 'none') assert.equal((b.coupon.limit || '').trim(), '', `${b.name} 写了限制却归在「没有写限制」`);
    if (k === 'other') assert.ok(b.coupon.limit && b.couponScope?.newOnly !== true);
  }
  assert.ok(c.otherLimit.some((r) => r.brand === '大佬云' && /一次性使用/.test(r.limit)), '大佬云写的是一次性使用，不算「没有写限制」');
  const r = av.renewal, f = av.firstOrder;
  assert.equal(r.unknown.length, c.unknownLimit.length, '续费一页「没有写限制」的家数要和优惠码一页相同');
  assert.equal(r.newOnly.length, c.newOnly.length);
  assert.equal(r.newOnly.length + r.otherLimit.length + r.unknown.length, N);
  assert.deepEqual([f.newOnly.length, f.otherLimit.length, f.noLimit.length], [r.newOnly.length, r.otherLimit.length, r.unknown.length]);
  assert.ok(!r.unknown.some((x) => x.brand === '大佬云') && r.otherLimit.every((x) => x.limit));
  assert.ok(/renewal\.otherLimit/.test(src['/reading/renewal-vs-first-order/']) && /limitClass === 'other'/.test(src['/reading/renewal-vs-first-order/']));
  assert.ok(/firstOrder\.otherLimit/.test(src['/reading/first-order-vs-yearly/']) && /firstOrder\.noLimit\.length/.test(src['/reading/first-order-vs-yearly/']));
  assert.ok(!/N - firstOrder\.newOnly\.length/.test(src['/reading/first-order-vs-yearly/']), '不能拿总数减去只限新用户的家数当成「资料未写」');
});

test('年付小包：100 元以内的按年付价从低到高，折算数对得上', () => {
  const a = av.annual;
  assert.equal(a.under.length + a.over.length, annualPacks.length);
  for (const x of a.under) { assert.ok(x.yearPrice <= av.PACK_LINE); assert.ok(Math.abs(x.perMonth - x.yearPrice / 12) < 0.006); assert.ok(Math.abs(x.months - x.yearPrice / x.entryMonth) < 0.006); }
  for (let i = 1; i < a.under.length; i++) assert.ok(a.under[i - 1].yearPrice <= a.under[i].yearPrice);
  assert.equal(a.brandsWith.length + a.none.length, N);
  assert.equal(av.meta.packCount, a.under.length);
});

test('年付小包的刷新方式：流量规则里点名小包的那半句也算，两篇文章用同一个口径', () => {
  const a = av.annual, f = av.forms;
  assert.equal(a.refresh.length + a.noRefresh.length, a.under.length);
  assert.equal(f.refresh.length + f.noRefresh.length, annualPacks.length);
  // 100 元以内的那几档，在两篇里归类相同
  assert.deepEqual(a.refresh.map((x) => x.slug + x.name), f.refresh.filter((x) => x.yearPrice <= av.PACK_LINE).map((x) => x.slug + x.name));
  for (const x of f.refresh) {
    assert.match(x.refresh.quote, /刷新|重置/);
    if (x.refresh.from === 'note') assert.ok((x.note || '').includes(x.refresh.quote), `${x.brand} ${x.name} 的刷新方式不是备注原文`);
    else {
      // 取自流量规则的，必须是规则原文里点名这一档的那半句
      assert.ok(bySlug[x.slug].rules.some((r) => r.includes(x.refresh.quote)), `${x.brand} ${x.name} 的刷新方式不是流量规则原文`);
      assert.ok([x.name, x.name.split('·').pop()].some((n) => x.refresh.quote.includes(n)), `${x.brand} 的这条规则没有点名 ${x.name}`);
    }
  }
  // 神行云的小包备注没写刷新，流量规则写了「年付特惠版从购买日起每 30 天自动刷新流量」，不能算进「没有单独写」
  const sx = f.refresh.find((x) => x.slug === 'shenxing');
  assert.ok(sx && sx.refresh.from === 'rule' && sx.refresh.text === '从购买日起每 30 天自动刷新流量');
  assert.ok(a.refresh.some((x) => x.slug === 'shenxing'));
  // 只有不点名套餐的通用规则的（如 Sogo云「每 30 天刷新流量」）不算写明了小包的刷新方式
  for (const x of f.noRefresh) assert.equal(av.packRefresh(x), null);
  assert.ok(f.noRefresh.some((x) => x.slug === 'sogo') && f.noRefresh.some((x) => x.slug === 'stardream') && f.noRefresh.some((x) => x.slug === 'lingmao'));
  // 页面：家数从这里取；剩下的档位不写「资料未写」，写「没有单独写小包的刷新方式，流量规则见品牌页」
  for (const p of ['/reading/annual-under-100/', '/reading/plan-forms-differences/']) {
    assert.ok(!/资料未写刷新方式|档资料未写。|小包资料未写/.test(src[p]), `${fileOf(p)} 还把没有单独写的小包说成「资料未写」`);
    assert.ok(src[p].includes('没有单独写小包的刷新方式，流量规则见品牌页'), `${fileOf(p)} 缺少统一的那句话`);
    assert.ok(!/\/刷新\|重置\//.test(src[p]) && !/annualPacks\.length - forms\.refresh\.length/.test(src[p]), `${fileOf(p)} 不要自己再数一遍`);
  }
  assert.equal((src['/reading/annual-under-100/'].match(/没有单独写小包的刷新方式，流量规则见品牌页/g) || []).length, 2, '年付小包一页正文和常见问题各一处');
});

test('首月优惠与续费：先试一个月多付的钱、第二年多付的钱都从价格算出', () => {
  for (const r of av.firstOrder.rows) {
    if (r.tryCost != null) assert.ok(Math.abs(r.tryCost - (r.mFirst + r.year - r.yearly)) < 0.011, `${r.brand} 先试一个月再年付的差额不对`);
  }
  assert.ok(av.firstOrder.tryCost.min <= av.firstOrder.tryCost.max);
  const rows = av.renewal.rows;
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].gap >= rows[i].gap, '续费表按第二年多付的金额从多到少');
  for (const r of rows) { assert.ok(r.gap >= 0); if (!r.yearCoupon) assert.equal(r.gap, 0); else assert.ok(Math.abs(r.gap - (r.year - r.yearly)) < 0.011); }
  assert.equal(av.renewal.maxGap[0].gap, Math.max(...rows.map((r) => r.gap)));
  assert.equal(rows.length + av.renewal.noYear.length, N);
  assert.ok(pageByPath['/reading/renewal-vs-first-order/'].title.includes(`${av.renewal.newOnly.length} 家`));
});

test('提前停用：第 6 个月停用多花的钱 = 年付价 − 6 个月月付', () => {
  const s = av.stopEarly;
  for (const r of s.rows) { assert.ok(Math.abs(r.stopCost - (r.year - r.month * av.STOP_AT)) < 0.011); assert.ok(Math.abs(r.ratio - r.year / r.month) < 0.006); }
  for (let i = 1; i < s.rows.length; i++) assert.ok(s.rows[i - 1].ratio <= s.rows[i].ratio);
  assert.equal(s.dist.reduce((n, d) => n + d.count, 0), s.rows.length);
  assert.ok(pageByPath['/reading/annual-stop-early/'].title.includes(`${s.rows.length} 档`));
  // 两年付、三年付：「资料提到的」和「价目表列出金额的」分开数（R2），后者是前者的一部分
  for (const b of s.longCyclePriced) assert.ok(s.longCycle.includes(b) && (b.cyclesOffered.includes('year2') || b.cyclesOffered.includes('year3')));
  assert.ok(s.longCyclePriced.length > 0 && s.longCyclePriced.length < s.longCycle.length);
  assert.ok(/stopEarly\.longCycle\.length/.test(src['/reading/annual-stop-early/']) && /stopEarly\.longCyclePriced\.length/.test(src['/reading/annual-stop-early/']));
});

test('升一档与临时超额：行数和数据层一致，并列的两种做法花费相同', () => {
  const u = av.upgrade;
  assert.equal(u.rows.length, stepRows.length);
  for (let i = 1; i < u.rows.length; i++) assert.ok(u.rows[i - 1].perGb <= u.rows[i].perGb);
  for (const r of u.rows) {
    assert.ok(r.evenGb > 0); assert.equal(r.evenOk, r.evenGb <= r.dGb);
    // 抵平用量按原始价格算：多付的钱 ÷ (低档月付 ÷ 低档流量)，向上取整；不许拿舍入后的每 GB 值来除
    const exact = (r.dPrice * r.lowerGb) / r.lowerPrice;
    assert.ok(r.evenGb >= exact - 1e-6 && r.evenGb < exact + 1, `${r.brand} ${r.lower}→${r.upper} 的抵平用量 ${r.evenGb} 和精确值 ${exact} 对不上`);
    assert.equal(r.evenOk, r.dPrice * r.lowerGb <= r.lowerPrice * r.dGb + 1e-9, `${r.brand} ${r.lower}→${r.upper} 抵不抵得平判断反了`);
  }
  const wt = u.rows.find((r) => r.brand === '唯兔云' && r.lower === '专业版' && r.upper === '至尊版');
  assert.ok(wt && wt.evenOk === false && wt.evenGb === 501, '唯兔云 专业版→至尊版：精确值 500.83 GB，超过多出来的 500 GB，用满也抵不平');
  assert.equal(u.notOk.length, u.rows.filter((r) => !r.evenOk).length);
  for (const r of u.closeCall) assert.ok(!r.evenOk && r.perGb === r.lowerPerGb);
  assert.ok(u.closeCall.includes(wt));
  assert.ok(/upgrade\.notOk/.test(src['/reading/one-more-gb/']) && /closeCall/.test(src['/reading/one-more-gb/']));
  assert.ok(u.cheaperThanBase + u.notOk.length <= u.rows.length);
  assert.equal(u.cheapest[0].perGb, u.perGb.min);
  assert.equal(u.priciest[0].perGb, u.perGb.max);
  assert.equal(av.meta.resetSteps, resetRows.length);
  assert.equal(av.meta.resetBrands, new Set(resetRows.map((r) => r.brand)).size);
  for (const r of resetRows) {
    assert.ok(r.maxResets >= 0);
    if (r.tie) assert.ok(Math.abs(r.resetPrice * r.tieResets - r.upgradeYear) < 0.011, `${r.brand} ${r.lower} 的并列次数算错了`);
  }
  const s = src['/reading/overage-vs-upgrade/'];
  assert.ok(/tieEveryMonth|r\.tie\b/.test(s), '页面要单独交代花费持平的情况');
  for (const p of av.overage.cheapPacks) assert.ok(p.gb <= av.SMALL_PACK_GB);
  assert.ok(av.overage.cheapPacks.length >= Math.min(5, av.overage.smallPackCount));
  // 「几次加起来超过流量包容量，都是重置包省」不成立（飞V 12 次合计 132 GB：重置 ¥300，流量包加一次重置 ¥214）
  assert.ok(!/几次加起来超过/.test(s) && !/GB，都是重置包省/.test(s));
});

test('不限时流量包：按每 GB 从低到高，分界用量对得上', () => {
  const n = av.noExpiry;
  assert.equal(n.rows.length, packRows.length);
  for (let i = 1; i < n.rows.length; i++) assert.ok(n.rows[i - 1].perGb <= n.rows[i].perGb);
  assert.equal(n.brandsWith.length + n.none.length, N);
  assert.equal(n.coupon.excluded.length + n.coupon.all.length + n.coupon.outOfScope.length, n.brandsWith.length);
  assert.equal(av.meta.noExpiryCount, n.rows.length);
  // 倍数、分界用量都按原始价格算，不拿舍入后的每 GB 值相除
  for (const r of n.rows) {
    const e = entryPlan(bySlug[r.slug]);
    const exact = (r.price / r.gb) / (e.prices.month / e.gb);
    assert.ok(Math.abs(r.times - exact) <= 0.005 + 1e-9, `${r.brand} ${r.name} 的倍数 ${r.times} 和精确值 ${exact} 对不上`);
    assert.equal(r.thresholdGb, Math.floor((e.prices.month * r.gb) / r.price + 1e-9), `${r.brand} ${r.name} 的分界用量不对`);
    // 分界用量的含义：每月用这么多，流量包的月均花费不高于入门月付；再多 1 GB 就高于
    assert.ok((r.thresholdGb * r.price) / r.gb <= e.prices.month + 1e-9 && ((r.thresholdGb + 1) * r.price) / r.gb > e.prices.month);
  }
  const pick = (brand, re) => n.rows.find((r) => r.brand === brand && re.test(r.name));
  assert.equal(pick('星岛梦', /1TB/).times, 3.6, '星岛梦 1TB 包：(600÷1000)÷(25÷150) = 3.6');
  assert.equal(pick('暮光加速', /轻量包/).times, 8.76, '暮光加速轻量包：(219÷150)÷(20÷120) = 8.76');
  assert.equal(pick('星岛梦', /100$/).times, 6);
  assert.deepEqual(av.meta.noExpiryTimes, { min: Math.min(...n.rows.map((r) => r.times)), max: Math.max(...n.rows.map((r) => r.times)) });
  assert.ok(pageByPath['/reading/no-expiry-packs/'].title.includes(`${n.times.min}–${n.times.max} 倍`));
  assert.ok(!/u \* ex\.perGb/.test(src['/reading/no-expiry-packs/']), '流量包月均花费用原价算');
});

test('套餐形态：设备数的三种写法不重不漏，带范围的不限单独写', () => {
  const f = av.forms;
  assert.equal(f.devicesPlain.length + f.devicesScoped.length + f.devicesSplit.length, N);
  assert.equal(f.devicesOther.length, 0);
  for (const x of f.devicesScoped) { assert.match(x.text, /(常规|周期)套餐不限/); assert.ok(!f.devicesPlain.includes(x.b) && !f.devicesSplit.includes(x.b)); assert.ok(x.others.length > 0 && x.silent); }
  assert.ok(f.devicesScoped.some((x) => x.name === '飞V'), '飞V 的原文是「常规周期套餐不限…」，不能归进不带范围的不限');
  for (const b of f.devicesPlain) assert.ok(!/(常规|周期)套餐/.test(b.client.devices), `${b.name} 的设备数带了套餐范围：${b.client.devices}`);
  const s = src['/reading/plan-forms-differences/'];
  assert.ok(/forms\.devicesPlain\.length/.test(s) && /forms\.devicesScoped/.test(s) && !/countText\(forms\.devicesUnlimited/.test(s));
});

test('倍率：带套餐范围的 1 倍单独成组', () => {
  const g = av.multiplier;
  assert.equal(g.plain.length + g.limited.length + g.none.length, N);
  for (const b of g.limited) assert.match(b.network.multiplier, /套餐/);
  for (const b of g.plain) assert.ok(!/套餐|部分|除/.test(b.network.multiplier), `${b.name} 的倍率说法带了条件：${b.network.multiplier}`);
  assert.ok(!/全节点 1 倍/.test(ledeOf(src['/reading/rate-multiplier-traffic/'])), '导语不能说 20 家都是全节点 1 倍');
});

test('晚高峰：算不算晚高峰只看测试时刻，两组加起来是全部批量测速', () => {
  const p = av.peak;
  assert.equal(p.g1Peak.length + p.g1Off.length, p.g1.length);
  for (const x of p.g1) { assert.ok(x.h != null && x.h >= 0 && x.h <= 23, `读不出 ${x.b.name} 的测试时刻`); assert.equal(av.isPeak(x.h), p.g1Peak.includes(x)); }
  assert.ok(av.isPeak(21) && !av.isPeak(14));
  const pg = pageByPath['/reading/evening-peak-evidence/'];
  assert.ok(pg.title.includes(`${p.g1.length} 份测速仅 ${p.g1Peak.length} 份`));
});

test('测速图读法：样本行抄自 REF-07，最高平均速度和登记的一致', () => {
  const ev = JSON.parse(fs.readFileSync(rel('data', 'speed-evidence-index.json'), 'utf8'));
  const r7 = ev.referenceCharts.find((r) => r.id === 'REF-07');
  const s = src['/reading/read-speed-chart/'];
  assert.ok(s.includes(`avg: '${r7.maxAvgSpeed}'`), '样本行里的最高平均速度要和 REF-07 登记的一致');
  assert.ok(pageByPath['/reading/read-speed-chart/'].teaser.includes(`${r7.rows} 行`));
  assert.ok(fs.existsSync(rel('materials', 'speed-charts', 'ref-07_20261109-2206_zhongshan-telecom_18rows.webp')), '样本图要在');
});

test('第三方样本 REF-07、REF-08：登记文字和两篇文章的转述照原图，不写「高倍中转」「7.5 倍」', () => {
  const ev = JSON.parse(fs.readFileSync(rel('data', 'speed-evidence-index.json'), 'utf8'));
  const r7 = ev.referenceCharts.find((r) => r.id === 'REF-07'), r8 = ev.referenceCharts.find((r) => r.id === 'REF-08');
  // REF-07 原图：18 行，直连 6 行（0.5 五行、0.7 一行）、优化或中转 6 行（1.5 五行、1.7 一行）、标 3.0 的 6 行；图上没有「高倍中转」，也不是每个地区三档
  assert.equal(r7.multipliers, '0.5、0.7、1.5、1.7、3.0');
  assert.ok(!/高倍中转|三档/.test(r7.multipliers + r7.identifiers));
  const n7 = [...r7.identifiers.split('；')[0].matchAll(/(\d+) 个(?:中转)?节点/g)].map((m) => +m[1]);
  assert.equal(n7.reduce((a, b) => a + b, 0), r7.rows, 'REF-07 登记的三组节点数加起来要等于行数');
  assert.ok(r7.identifiers.split('；')[1].includes(r7.maxAvgSpeed));
  // REF-08 原图：香港 5x 有 4 个节点，最低的是 35.49 MB/s（不是 38.40）；别处的 5x 低到 150.40 KB/s，1x 也有 6.38 MB/s 的
  const [hk, counter] = r8.identifiers.split('；');
  assert.match(hk, /^香港 5x 的 4 个节点 35\.49–67\.20 MB\/s，香港 1x 的 3 个节点 138\.20 KB\/s–5\.11 MB\/s$/);
  assert.ok(hk.includes(r8.maxAvgSpeed.replace(' MB/s', '')));
  assert.ok(/150\.40 KB\/s/.test(counter) && /6\.38 MB\/s/.test(counter), 'REF-08 的登记要带上同一张图里的反例');
  const m = src['/reading/rate-multiplier-traffic/'], c = src['/reading/read-speed-chart/'];
  for (const [name, s] of [['rate-multiplier-traffic.astro', m], ['read-speed-chart.astro', c]]) assert.ok(!/高倍中转|三档排列/.test(s), `${name} 还在用图上没有的叫法`);
  assert.ok(!/ratio8|最低读数是 1x 节点最高读数/.test(m), '倍率一页不能再拿香港两组读数相除，说成整张图的规律');
  assert.ok(/r8Counter/.test(m.split('---')[2]), '引 REF-08 的香港读数时，反例要一起引');
  assert.ok(!/北京时间/.test(c), '样本图上标的是 CST，页面照图写');
});

test('没有「是 0 家」这种写法；零家时换成 R1 定的说法', () => {
  for (const p of PATHS) assert.ok(!/是 0 [家档份]|有 0 [家档份]|的 0 [家档份]/.test(src[p]), `${fileOf(p)} 里有「0 家」式的句子`);
  assert.ok(src['/reading/monthly-around-20/'].includes('家都没有写明不退款'));
  assert.ok(src['/reading/refund-and-trial/'].includes('家都没有写明提供免费试用') && /机场免费试用这一项，\$\{N\} 家都没有写明提供/.test(src['/reading/refund-and-trial/']));
  assert.ok(src['/reading/one-more-gb/'].includes('家的资料都没有写明能不能叠加'));
  assert.ok(src['/reading/same-price-traffic/'].includes('没有出现预算高一档、每 GB 反而更高的情况'));
  // 这几句都是「全数没有」的写法，以数据确实是零为前提
  assert.equal(av.refund.trial.no.length + av.refund.trial.ask.length + av.refund.trial.unknown.length, N);
  // 份数由代码算出、当前是 0 的两处（延迟截图没有一份测在晚高峰）：零份时走单独的分支，不输出「有 0 份」「里 0 份」
  const peakLine = src['/reading/evening-peak-evidence/'], nightLine = src['/reading/latency-is-not-speed/'];
  assert.ok(!/晚高峰时段的有 \{g2Peak\.length\} 份/.test(peakLine) && /g2Peak\.length > 0 \?/.test(peakLine), 'evening-peak-evidence：延迟截图在晚高峰的份数为 0 时要换一种写法');
  assert.ok(!/延迟截图里 \{peak\.g2Peak\.length\} 份/.test(nightLine) && /peak\.g2Peak\.length > 0 \?/.test(nightLine) && /peak\.g1Peak\.length > 0 \?/.test(nightLine), 'latency-is-not-speed：晚上 8 点以后的份数为 0 时要换一种写法');
});

test('两个落地页互相交代清楚：性价比页如实说 ¥25 一列里有几档在便宜机场页，便宜机场页的「多付 5 元」表不再列每 GB', () => {
  const v = src['/reading/same-price-traffic/'], c = src['/reading/monthly-around-20/'];
  assert.ok(!/这里不重复。<\/p>/.test(v), '性价比页的矩阵里就有 20 元以内的档位，不能写「这里不重复」');
  assert.ok(/value\.ranked\[0\]\.filter\(\(r: any\) => r\.price <= CHEAP_LINE\)\.length/.test(v), '¥25 一列里 20 元以内的档数要由代码算');
  const inCol = av.value.ranked[0].filter((r) => r.price <= av.CHEAP_LINE);
  assert.ok(inCol.length > 0 && inCol.length <= av.cheap.under.length);
  for (const r of inCol) assert.ok(av.cheap.under.some((o) => o.slug === r.slug && o.plan === r.plan), `${r.brand} ${r.plan} 不在便宜机场页的清单里`);
  const nextTable = c.slice(c.indexOf('<h2>多付 5 元能多买多少</h2>'), c.indexOf('首单用码后，另有'));
  assert.ok(!/每 GB<\/th>|o\.perGb/.test(nextTable), '「多付 5 元」一表不再列每 GB，这一列在性价比页');
  assert.ok(/href="\/reading\/same-price-traffic\/"/.test(nextTable) && /以内”一列/.test(nextTable), '表下要链到性价比页的 ¥25 一列');
  // 便宜机场页的导语第二句直接给代价的数；「够不够用」这种各站都有的问答换成本站数据能答的
  assert.ok(/refundLede/.test(ledeOf(c)) && /speedLede/.test(ledeOf(c)));
  assert.ok(!/一个月够不够/.test(c) && /哪几档只能月付，哪几档退款要先问客服/.test(c));
  assert.ok(/一共看四个数：/.test(v) && !/围绕它再看三个数/.test(v));
  assert.ok(/<th rowspan=\{g\.rows\.length\} scope="rowgroup">/.test(v), '同价同量一表的组头要带 scope="rowgroup"');
  // 性价比页的导语不再用别处也在用的「同样每月 25 元」例子，换成本站算出的两个数
  assert.ok(!/同样每月 25 元/.test(ledeOf(v)) && /trend\.doubled\.length/.test(ledeOf(v)) && /value\.sameGroups\.length/.test(ledeOf(v)));
});

test('线路类型：原生 IP、家宽 IP 的问答分两处写、不相加，各家原话照录', () => {
  const t = av.lineTypes;
  assert.equal(t.ipNoteBrands.length, brands.filter((b) => (b.media?.ipNote || '').trim()).length);
  assert.equal(t.ipNotes.reduce((n, g) => n + g.brands.length, 0), t.ipNoteBrands.length);
  for (const g of t.ipNotes) for (const b of g.brands) assert.equal(b.media.ipNote.trim(), g.text);
  // 微风网络写的是「住宅 IP」，照原文引，不并进「原生」「家宽」
  const wf = t.ipNotes.find((g) => g.brands.some((b) => b.slug === 'weifeng'));
  assert.ok(wf && /住宅 IP/.test(wf.text) && !/原生|家宽/.test(wf.text) && wf.brands.length === 1);
  for (const x of t.ipPlans) {
    const p = [...x.b.plans.cycle, ...x.b.plans.annualPack, ...x.b.plans.unlimited, ...x.b.plans.dedicated].find((q) => q.name === x.plan);
    assert.ok(p, `${x.brand} 没有「${x.plan}」这一档`);
    if (x.clause) assert.ok(`${p.qualifier || ''}，${p.note || ''}`.includes(x.clause) && /原生|家宽|住宅/.test(x.clause), `${x.brand} ${x.plan} 引的不是原文`);
    else assert.match(p.name, /原生|家宽|住宅/);
  }
  // 无忧连接的周期档「顶级专线·钻石无忧链接」标了原生 IP，不能只数定制套餐
  assert.ok(t.ipPlans.some((x) => x.b.slug === 'wuyou' && x.b.plans.cycle.some((q) => q.name === x.plan)));
  assert.ok(t.ipPlanBrands.some((b) => t.ipNoteBrands.includes(b)), '两处有重复的品牌，页面以此为前提写「不能相加」');
  const s = src['/reading/line-types/'];
  assert.ok(/两个家数不能相加/.test(s) && !/ipPlanBrands\.length \+ ipNoteBrands\.length/.test(s));
});

test('描述不超过 160 半角宽，19 个页面的标题、描述互不相同；索引页页头有「本页更新」', () => {
  const titles = new Set(), descs = new Set();
  for (const p of PATHS) {
    const pg = pageByPath[p];
    assert.ok(width(pg.description) <= 160, `${p} 的描述半角宽 ${width(pg.description)}，超过 160：${pg.description}`);
    assert.ok(cjkLen(pg.description) >= 45 && cjkLen(pg.description) <= 130, `${p} 的描述 ${cjkLen(pg.description)} 字`);
    assert.ok(!titles.has(pg.title) && !descs.has(pg.description), `${p} 的标题或描述和别的页面重复`);
    titles.add(pg.title); descs.add(pg.description);
  }
  // 描述压短以后，「机场优惠」不能只剩在「机场优惠码」里：描述或正文里要有一处单独出现（D16）
  const cp = pageByPath['/reading/coupon-fine-print/'];
  assert.ok(/机场优惠(?!码)/.test(cp.description + src['/reading/coupon-fine-print/']), '优惠码一页登记了关键词「机场优惠」，描述和正文里都只剩「机场优惠码」');
  assert.ok(src['/reading/'].includes('<p class="small">本页更新 <time datetime={p.updated}>{p.updated}</time></p>'));
  // 晚高峰一页：时段按图上标的时间归类，资料未注明时区（R16）
  assert.ok(/按图上标的时间/.test(src['/reading/evening-peak-evidence/']) && /资料未注明时区/.test(src['/reading/evening-peak-evidence/']));
  // 纠错渠道还没开通，复核一文不把读者引到纠错说明（R9）
  assert.ok(!/#correction|纠错说明/.test(src['/reading/plan-change-recheck/']) && /以官网结算页为准/.test(src['/reading/plan-change-recheck/']));
});

test('线路类型：标 IPLC、IEPL 的家数取自各家线路说明', () => {
  // 口径和页面一致：线路类型加线路特点两行（lineRows 的 line），没有这两行的看分地区线路
  assert.equal(av.meta.iplc, lineRows.filter((r) => /IPLC/.test(r.line)).length);
  assert.equal(av.meta.iepl, lineRows.filter((r) => /IEPL/.test(r.line)).length);
  for (const r of lineRows) assert.ok(r.line, `${r.brand} 没有线路说明`);
  assert.ok(pageByPath['/reading/line-types/'].teaser.includes(`${av.meta.iplc} 家标了 IPLC`));
  const s = src['/reading/line-types/'];
  assert.ok(/不是一份专线机场推荐名单|不是.*名单/.test(ledeOf(s)));
});

test('价格类的表：排序依据写在表头旁边', () => {
  const need = {
    '/reading/monthly-around-20/': /按月付从低到高/,
    '/reading/same-price-traffic/': /从多到少|从低到高/,
    '/reading/annual-under-100/': /年付价从低到高/,
    '/reading/first-order-vs-yearly/': /从低到高/,
    '/reading/renewal-vs-first-order/': /从多到少/,
    '/reading/annual-stop-early/': /从低到高/,
    '/reading/one-more-gb/': /从低到高/,
    '/reading/no-expiry-packs/': /从低到高/,
    '/reading/coupon-fine-print/': /从低到高/,
  };
  for (const [p, re] of Object.entries(need)) assert.match(src[p], re, `${fileOf(p)} 的表没有写排序依据`);
});

test('手机上能读：长文字列用 w，没有内联的固定高度', () => {
  for (const p of PATHS) {
    assert.ok(!/style="[^"]*max-height/.test(src[p]), `${fileOf(p)} 还有内联 max-height，改用 .tbl.tall`);
    assert.ok(!/style="[^"]*(min-)?width:\s*\d+px/.test(src[p]), `${fileOf(p)} 有写死的像素宽度`);
  }
});

test('限时档不参与任何「最低」比较', () => {
  const limited = offers.filter((o) => o.limited);
  for (const o of limited) assert.ok(!monthOffers.includes(o), `${o.brand} ${o.plan} 是限时档，不应在常规月付档里`);
});
