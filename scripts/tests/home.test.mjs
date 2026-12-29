// 首页、品牌目录、核实方法、关于本站四页的防回归断言。只读 src/ 的源文件和计算模块，不依赖 dist。
// 一半查源文件里不许再出现的说法和必须保留的结构，一半拿 data.mjs 的原始数据重算 src/lib/homeview.mjs 的结果。
// 断言失败先改页面或 homeview；不要为了通过而放宽断言。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { rel } from '../lib/html.mjs';
import { brands, bySlug, featured, monthOffers, annualPacks, checkScore, checkItems, couponApplies, firstOrderPrice, CYCLES, stats, speedGroups, speedRecency, yuan } from '../../src/lib/data.mjs';
import { pageByPath } from '../../src/lib/registry.mjs';
import { ranking } from '../../src/data/ranking.mjs';
import { regularPlans } from '../../src/lib/brandview.mjs';
import * as H from '../../src/lib/homeview.mjs';

const N = brands.length;
const read = (...p) => fs.readFileSync(rel('src', ...p), 'utf8');
const home = read('pages', 'index.astro');
const plans = read('pages', 'plans', 'index.astro');
const method = read('pages', 'method.astro');
const about = read('pages', 'about.astro');
const at = (s, needle) => { const i = s.indexOf(needle); assert.ok(i >= 0, `源文件里找不到：${needle}`); return i; };
const cjk = (s) => (s.match(/[\u4e00-\u9fff]/g) || []).length;
const norm = (s) => String(s).replace(/\s/g, '').toLowerCase();

// ———————————————————————————— 源文件：不许再出现的说法 ————————————————————————————
test('首页源文件里没有「评分」「得分」「资料同样完整」「自动排序」这类说法', () => {
  for (const re of [/评分/, /得分/, /资料同样完整/, /同样完整/, /自动排序/, /自动变化/, /没有被挑拣过/, /全量对照表/, /排名依据/]) assert.ok(!re.test(home), `src/pages/index.astro 里有 ${re}`);
});

test('四个页面的文案里没有没数据支撑的概括词，也不再用「核对至」的旧写法', () => {
  const vague = [/往往/, /基本都/, /通常/, /一般/, /普遍/, /绝大多数/, /几乎都/, /几乎总是/];
  for (const [name, text] of [['index.astro', home], ['plans/index.astro', plans], ['method.astro', method], ['about.astro', about]]) {
    for (const re of vague) assert.ok(!re.test(text), `${name} 里有 ${re}`);
    assert.ok(!/latestVerify|资料核对至/.test(text), `${name} 还在用 stats.latestVerify / 「资料核对至」，应改用 verifyRangeText`);
  }
});

test('首页不写死统计数字：家数、档数从 homeview 取', () => {
  // 正文里出现「20 家」「16 家」这类写死的数，资料一变就会错
  const body = home.slice(home.indexOf('<Base'), home.indexOf('<script>'));
  assert.ok(!/[^{}\d]\b(20|16|14|6) 家/.test(body), '首页模板里有写死的家数');
});

// ———————————————————————————— 源文件：必须保留的结构 ————————————————————————————
test('首页模块顺序：首屏 → 推荐排行 → 可核对项矩阵 → 首年与次年 → 测速覆盖 → 按预算挑 → 其余，被检查脚本和别的页面用到的 id 都在', () => {
  // 本站自己算的四块（rank、checks、yearly、evidence）排在「按预算挑」「便宜 / 性价比」这类各站都有的模块前面
  const ids = ['intro', 'rank', 'checks', 'yearly', 'evidence', 'pick', 'filter', 'value', 'brands', 'compare', 'topics', 'reading', 'changes', 'editor', 'source'];
  const pos = ids.map((id) => at(home, `id="${id}"`));
  for (let i = 1; i < ids.length; i++) assert.ok(pos[i] > pos[i - 1], `#${ids[i]} 应排在 #${ids[i - 1]} 之后`);
  at(home, '<Faq items={faq} />');
  at(home, '<h1>{h1Head}<span class="nw">{h1Tail}</span></h1>');
});

test('首页 #reading：链接文字用各篇的 H1，不带 teaser，不和 /reading/ 索引页逐字相同', () => {
  const sec = home.slice(at(home, 'id="reading"'), at(home, 'id="changes"'));
  at(sec, '<a href={a.path}>{a.h1}</a>');
  assert.ok(!/\{a\.title\}/.test(sec), '#reading 里又用了 a.title，和 /reading/ 索引页的链接文字逐字相同');
  assert.ok(!/a\.teaser/.test(sec), '#reading 里又输出了 teaser，和 /reading/ 索引页的小字逐字相同');
  // /reading/ 索引页用的是 title；这几篇的 H1 必须和 title 不同，否则换了字段也还是同一句话
  const list = home.match(/const reading = \[([^\]]+)\]/)[1].match(/'[^']+'/g).map((s) => s.slice(1, -1));
  assert.ok(list.length >= 4);
  for (const path of list) { const a = pageByPath[path]; assert.ok(a, `${path} 没有登记`); assert.notEqual(a.h1, a.title, `${path} 的 H1 和标题相同`); }
});

test('首页两张限高的长表：表题里写了表内可以滑动；FAQ 不写死位次', () => {
  const checks = home.slice(at(home, 'id="checks"'), at(home, 'id="yearly"'));
  assert.match(checks, /<caption>[^<]*表内可上下滑动[^<]*<\/caption>/);
  const pick = home.slice(at(home, 'id="pick"'), at(home, 'id="value"'));
  assert.match(pick, /<caption>[^<]*表内可上下滑动[^<]*<\/caption>/);
  assert.ok(!/第 \d+ 到第 \d+ 位/.test(home), '首页源文件里有写死的位次区间');
  at(home, '对照上面的<a href="#checks">核对表</a>逐项看');
});

test('首页排行：站规 5 的说明句、披露入口、主推卡的序号和结构', () => {
  const rank = home.slice(at(home, 'id="rank"'), at(home, 'id="checks"'));
  at(rank, '按本站推荐顺序排列，这是编辑部的排法，不是测速名次，可能受合作关系影响');
  // 披露入口：说明句旁边写明有推广合作和佣金，并链到完整说明
  const sub = rank.slice(at(rank, '<p class="sub">'), at(rank, 'class="card feature"'));
  at(sub, '推广合作');
  at(sub, '佣金');
  at(sub, '<a href="/about/#disclosure">利益披露</a>');
  at(rank, '<span class="no" aria-hidden="true">1</span>');
  at(rank, '<ol class="ranklist" role="list" start="2">');
  // 第 9 位起放在 <details> 里：默认展开，文字都在初始 HTML 里，只有窄屏由内联脚本收起
  at(rank, '<details id="rank-more" open>');
  at(rank, '<ol class="ranklist" role="list" start={rankMore[0].rank}>');
  assert.match(home, /const rankTop = ranked\.slice\(1, RANK_OPEN\);\s*const rankMore = ranked\.slice\(RANK_OPEN\);/, '两段排行合起来应正好是第 2 位到最后一位，不重不漏');
  assert.equal((rank.match(/class="small meta-line"/g) || []).length, 3, '主推卡和两段列表各有一行 .meta-line');
  // 每项一个 <span>，两项之间输出一个真实的空格。间距在版面上靠 flex 的 gap，空格不占位；
  // 但去掉标签以后（阅读模式、复制粘贴、按文本取摘要），没有这个空格「首单用码 ¥16」和「8 折码」会连成「¥168 折码」
  assert.equal((rank.match(/rankMeta\((F|b)\)\.map\(\(m, i\) => <>\{i > 0 && ' '\}<span>\{m\.text\}<\/span><\/>\)/g) || []).length, 3, '.meta-line 里每项一个 <span>，两项之间有一个空格');
  assert.ok(!/rankMeta\((F|b)\)\.map\(\(m\) => <span>/.test(rank), '.meta-line 又写回了紧挨着的 <span>');
  // 名次数字对读屏隐藏（aria-hidden），标题里另有只给读屏听的「第 N 位」，两处不会重复朗读
  at(rank, '<h3><span class="sr-only">第 {F.rank} 位，主推：</span><a href={F.url}>{F.name}</a></h3>');
  assert.equal((rank.match(/<h3><span class="sr-only">第 \{b\.rank\} 位：<\/span><a href=\{b\.url\}>\{b\.name\}<\/a>\{' '\}<span class="tag">/g) || []).length, 2, '两段列表的标题里都要有读屏可见的名次，品牌名和标签之间有空格');
  assert.equal((rank.match(/<span class="no" aria-hidden="true">/g) || []).length, 3, '可见的名次数字保留 aria-hidden');
  assert.match(read('styles', 'global.css'), /\.sr-only \{[^}]*position: absolute;[^}]*clip: rect\(0, 0, 0, 0\);[^}]*\}/, 'global.css 里要有 .sr-only');
  assert.ok(!/\.sr-only \{[^}]*display: none/.test(read('styles', 'global.css')), '.sr-only 不能用 display:none，读屏会读不到');
  assert.equal((rank.match(/\{b\.rankInfo\.why\}/g) || []).length, 2, '两段列表都要输出理由');
  assert.equal((rank.match(/\{b\.rankInfo\.watch\}/g) || []).length, 2, '两段列表都要输出「留意」');
  // 主推卡：说明和 .facts 在表格前，留意和按钮在表格后（桌面分栏靠这个顺序）
  const card = rank.slice(at(rank, 'class="card feature"'), at(rank, '<ol class="ranklist"'));
  const order = ['{F.rankInfo.why}', '<dl class="facts">', '<div class="tbl">', '{F.rankInfo.watch}', '<Buy b={F} />'].map((x) => at(card, x));
  for (let i = 1; i < order.length; i++) assert.ok(order[i] > order[i - 1], '主推卡里的顺序被改了');
  // 主推卡的表：流量一列只写数字，单位写在表题里。带上「GB」这一列会宽 27px 左右，320px 的屏上年付一列就被切到卡片外面
  at(card, '<td class="n">{t.gb}</td>');
  assert.match(card, /<caption>[^<]*每月多少 GB[^<]*<\/caption>/);
  // 排行一节末尾有一条到 /2027/ 的链接，文字取对方现在的 H1
  at(rank, `<a href="/2027/">{page('/2027/').h1}</a>`);
});

test('首页可核对项矩阵：标题、不按这张表排的说明、表格的类', () => {
  const sec = home.slice(at(home, 'id="checks"'), at(home, 'id="yearly"'));
  at(sec, '<h2>每家资料有几项能核对</h2>');
  at(sec, '推荐顺序不按这张表排');
  assert.match(sec, /<div class="tbl tall low dense"[ >]/);
  at(sec, 'href="#rank"');
  // 「合计」是第二列，紧跟品牌：表头和每一行都是 品牌 → 合计 → 七项
  at(sec, '<thead><tr><th>品牌</th><th class="n">合计</th>{checkCols.map((c) => <th title={c.label}>{c.short}</th>)}</tr></thead>');
  at(sec, '</a></th><td class="n">{score.ok}/{score.total}</td>{items.map((i: any) => <td class="c">');
  // 简称的全称写在表下，不只放在 title 里（手机上没有悬停）
  at(sec, '{c.short}＝{c.label}');
});

test('checkCols：首页核对表的七个简称和 checkItems 一一对应，不改 checkItems 的名称', () => {
  const items = checkItems(brands[0]);
  assert.deepEqual(Object.keys(H.CHECK_SHORT), items.map((c) => c.key), '简称的键和顺序要与 checkItems 一致');
  assert.deepEqual(H.checkCols.map((c) => [c.key, c.label]), items.map((c) => [c.key, c.label]));
  assert.deepEqual(H.checkCols.map((c) => c.short), ['月付档', '退款写明', '节点数确切', '码全覆盖', '有测速', '有带宽', `${H.speedFacts.days} 天内`]);
  // 简称是给窄表头用的：不超过 5 个字，互不相同，而且确实比全称短
  assert.equal(new Set(H.checkCols.map((c) => c.short)).size, items.length);
  for (const c of H.checkCols) assert.ok([...c.short].length <= 5 && c.short.length < c.label.length, `「${c.short}」不比「${c.label}」短`);
  // 「N 天内」里的天数和全称里写的是同一个数
  assert.ok(items.find((c) => c.key === 'recent').label.includes(`${H.speedFacts.days} 天内`));
  // 全称仍是 /method/ 和品牌页用的那一套，没有被换成简称
  assert.ok(items.every((c) => !Object.values(H.CHECK_SHORT).includes(c.label)));
});

test('首页模板里没有内联 style：三处都收成了 global.css 里的类', () => {
  const body = home.slice(home.indexOf('<Base'));
  assert.ok(!/\sstyle=/.test(body), 'src/pages/index.astro 的模板里又出现了内联 style');
  assert.ok(!/const (BOX|COLS) =/.test(home), '首页前置脚本里还留着拼内联样式的常量');
  const css = read('styles', 'global.css');
  assert.equal((home.match(/<div class="tbl tall low[ "]/g) || []).length, 2, '核对表和筛选表都用 .tbl.tall.low');
  assert.match(css, /\.tbl\.tall\.low \{ max-height: min\(60vh, 440px\); \}/);
  assert.equal((home.match(/<div class="fields tight">/g) || []).length, 2, '筛选和并排比较的表单都用 .fields.tight');
  assert.match(css, /\.fields\.tight \{ grid-template-columns: repeat\(auto-fit, minmax\(110px, 1fr\)\); \}/);
  at(home, '<summary class="fold-sum">');
  assert.match(css, /\.fold-sum \{ cursor: pointer; font-weight: 600; padding: 10px 0; \}/);
});

test('首页筛选表：列序是 品牌 / 每月流量 / 一次实付 / 每 GB / 折合每月 / 套餐，静态行、脚本行、空结果行三处一致', () => {
  const heads = [...home.slice(at(home, '<table id="offer-table">'), at(home, 'id="offer-data"')).match(/<thead>.*<\/thead>/)[0].matchAll(/<th[^>]*>([^<]+)<\/th>/g)].map((m) => m[1]);
  assert.deepEqual(heads, ['品牌', '每月流量', '一次实付', '每 GB', '折合每月', '套餐']);
  // 静态行：服务端按 offersByPrice 输出
  at(home, '<tr><th><a href={o.url}>{o.brand}</a></th><td class="n">{o.gb} GB</td><td class="n">{yuan(o.price)}</td><td class="n">{o.perGb} 元</td><td class="n">{yuan(o.perMonth)}</td><td class="t">{o.plan}</td></tr>');
  // 脚本行：r = [slug, brand, plan, cycle, price, gb, perMonth, perGb, limited]，列序和静态行相同
  at(home, 'const rowsJson = offers.map((o) => [o.slug, o.brand, o.plan, o.cycle, o.price, o.gb, o.perMonth, o.perGb, o.limited ? 1 : 0]);');
  at(home, '`<tr><th><a href="/plans/${r[0]}/">${r[1]}</a></th><td class="n">${r[5]} GB</td><td class="n">${yuan(r[4])}</td><td class="n">${r[7]} 元</td><td class="n">${yuan(r[6])}</td><td class="t">${r[2]}</td></tr>`');
  at(home, `'<tr><td colspan="${heads.length}">没有符合条件的套餐，放宽预算或流量试试。</td></tr>'`);
  // 排序和筛选的逻辑没有跟着列序改
  at(home, "let rows = data.filter((r) => r[3] === cycle && !r[8]);");
  at(home, "rows.sort((a, b) => (sort === 'gb' ? b[5] - a[5] : sort === 'pergb' ? a[4] * b[5] - b[4] * a[5] : 0) || tie(a, b));");
  at(home, "const tie = (a: any[], b: any[]) => a[4] - b[4] || b[5] - a[5] || String(a[1]).localeCompare(String(b[1]), 'zh');");
});

test('首页按预算的卡片：卡里只留一行短说明，「可核对项最多」的对照句在卡片组下面写全', () => {
  const pick = home.slice(at(home, 'id="pick"'), at(home, 'id="filter"'));
  const card = pick.slice(at(pick, '{budgetPicks.map((k) => {'), at(pick, '{pickOthers.length > 0 &&'));
  at(card, '<div class="card">');
  assert.ok(!/checkOther/.test(card),'「可核对项最多」的对照句又写回了卡片里（手机上两列排，每行只放得下八九个字）');
  const below = pick.slice(at(pick, '{pickOthers.length > 0 &&'));
  at(below, '同一条件下，资料可核对项最多的是另一档');
  at(below, '{k.h}是{k.checkOther.map(pickLine(k.unit)).join');
  // 对照句写全：品牌、档名、价格、流量、可核对项都带上，「可核对」三个字不省。
  // 品牌和档名之间有「的」（不连成「隐形人白银纪元」）；价格前写明是月付还是年付，单位取卡片自己的 unit
  at(home, 'const pickLine = (unit: string) => (t: any) => `${t.brand}的${t.plan}（${unit}付 ${yuan(t.price)}、每月 ${t.gb} GB，可核对 ${t.check.ok}/${t.check.total}）`;');
  assert.ok(!/\.map\(pickLine\)/.test(home), 'pickLine 要先传卡片的 unit（月 / 年）再用');
  for (const k of H.budgetPicks) assert.ok(['月', '年'].includes(k.unit), `${k.key} 的 unit 是「${k.unit}」，拼不成「月付」「年付」`);
  // 年付那张卡的候选是年付小包，价格是一年的钱；其余是月付套餐
  for (const k of H.budgetPicks) for (const o of [...k.lead, ...k.checkOther]) {
    const pack = annualPacks.find((a) => a.slug === o.slug && a.name === o.plan && a.yearPrice === o.price);
    assert.equal(k.unit === '年', !!pack && !monthOffers.some((m) => m.slug === o.slug && m.plan === o.plan && m.price === o.price), `${k.key}：${o.brand}${o.plan} 的价格单位和卡片的 unit 对不上`);
  }
  // 导语不再写「四个起点」「最后一张」这类要看完卡片才懂的说法
  assert.ok(!/四个起点|最后一张/.test(pick));
  at(pick, '下面 {budgetPicks.length} 张卡各按一个条件算出一档');
});

test('首页 #changes：标题和小字说的是「资料或页面内容」，指向它的链接文字同步', () => {
  const sec = home.slice(at(home, 'id="changes"'), at(home, '<Faq items={faq} />'));
  at(sec, '<h2>最近的更新记录</h2>');
  at(sec, '只有资料或页面内容发生实际变化时才会新增记录和修改页面日期。');
  for (const [name, text] of [['index.astro', home], ['method.astro', method], ['about.astro', about]]) assert.ok(!/资料变更记录/.test(text), `${name} 里还有旧的说法「资料变更记录」`);
  at(method, '<a href="/#changes">更新记录</a>');
  at(about, '<a href="/#changes">更新记录</a>');
});

test('首页指向 /shadowrocket/ 的链接文字取对方的 H1；页脚 /vpn/、/shadowrocket/ 两条带关键词，导航不变', () => {
  at(home, "['/shadowrocket/', page('/shadowrocket/').h1]");
  assert.ok(!/'小火箭怎么用'/.test(home), '首页又写死了 /shadowrocket/ 的链接文字');
  assert.ok(pageByPath['/shadowrocket/'].h1.includes('Shadowrocket'));
  const base = read('layouts', 'Base.astro');
  at(base, "['/vpn/', 'VPN 推荐']");
  at(base, "['/shadowrocket/', 'Shadowrocket 小火箭']");
  // 导航仍用登记表的短名（手机上窄）
  at(base, "const top = ['/', '/plans/', '/compare/', '/calculator/', '/samples/', '/vpn/', '/clash/', '/shadowrocket/', '/reading/'].map((x) => pageByPath[x]);");
  assert.equal(pageByPath['/vpn/'].nav, 'VPN');
  assert.equal(pageByPath['/shadowrocket/'].nav, '小火箭');
});

test('/about/、/method/ 页头有「本页更新」，日期取登记表', () => {
  for (const [name, text] of [['about.astro', about], ['method.astro', method]]) {
    const head = text.slice(at(text, '<header class="page-head">'), at(text, '</header>'));
    assert.match(head, /<p class="lead">[\s\S]*<\/p>\s*<p class="small">本页更新 <time datetime=\{p\.updated\}>\{p\.updated\}<\/time><\/p>/, `${name} 的页头导语之后要有「本页更新」`);
    assert.ok(!/\d{4}-\d\d-\d\d/.test(head), `${name} 的页头里手写了日期`);
  }
});

test('首页的品牌入口是 .chips 列表，按预算和专题卡片用 .grid.m2', () => {
  const sec = home.slice(at(home, 'id="brands"'), at(home, 'id="compare"'));
  at(sec, '<ul class="chips">');
  assert.ok(!/brandcard/.test(home), '首页不再用 20 张品牌卡片');
  assert.equal((home.match(/class="grid g4 m2"/g) || []).length, 2);
  // D24：#value 不再逐档列表
  const value = home.slice(at(home, 'id="value"'), at(home, 'id="brands"'));
  assert.ok(!/<table/.test(value), '#value 里不放表格');
});

test('首页四个带关键词的入口都在，日期取登记表的 updated', () => {
  at(home, "page('/reading/monthly-around-20/')");
  at(home, '<a href={cheapPage.path}>便宜机场推荐');
  at(home, "page('/reading/same-price-traffic/')");
  at(home, '<a href={valuePage.path}>性价比机场推荐');
  assert.match(home, /href: '\/vpn\/', text: 'VPN 推荐'/);
  assert.match(home, /href: '\/clash\/airports\/', text: 'Clash 机场推荐'/);
  at(home, '<time datetime={p.updated}>{p.updated}</time>');
  at(home, '{verifyRangeText}');
  at(home, '{verifyBasisText}');
});

test('登记表：首页标题不变，描述不超过 80 个汉字并写了本站自己的东西，登记的词都落在页面上', () => {
  const p = pageByPath['/'];
  assert.equal(p.title, '机场推荐 2026–2027｜20家机场套餐、价格与选购指南');
  assert.equal(p.h1, '2026–2027 年度机场推荐');
  assert.ok(cjk(p.description) <= 80, `首页描述有 ${cjk(p.description)} 个汉字`);
  for (const w of ['机场推荐', `${N}家机场`, '能核对几项', '首单用码价', '测速记录']) assert.ok(p.description.includes(w), `首页描述里没有「${w}」`);
  const text = norm(p.title + p.h1 + p.description + home);
  for (const k of p.keywords) assert.ok(text.includes(norm(k)), `首页登记的关键词「${k}」没有落在标题、描述或页面源文件里`);
  const body = norm(plans + pageByPath['/plans/'].title + pageByPath['/plans/'].description);
  for (const k of pageByPath['/plans/'].keywords) assert.ok(body.includes(norm(k)), `/plans/ 登记的关键词「${k}」没有落地`);
  const calc = pageByPath['/calculator/'];
  for (const k of calc.keywords) assert.ok(norm(calc.title + calc.h1 + calc.description).includes(norm(k)), `/calculator/ 登记的关键词「${k}」没有落在标题或描述里`);
});

test('/plans/：首列是品牌名，列和首页不同，有推荐顺序说明和不带外链的披露', () => {
  at(plans, '<thead><tr><th>品牌</th>');
  for (const h of ['月付起价', '档位数', '付款周期', '优惠码范围', '可核对', '最近测速']) at(plans, `>${h}</th>`);
  at(plans, '<th><a href={b.url}>{b.name}</a></th>');
  at(plans, '按本站<a href="/#rank">推荐顺序</a>排列，这是编辑部的排法，不是测速名次，可能受合作关系影响');
  assert.match(plans, /<Disclosure (short )?hasLinks=\{false\} \/>/);
  at(plans, 'a.qualifier || a.nameNote');
  at(plans, '{verifyRangeText}');
  at(plans, 'data-k=');
});

test('/method/：标题、三个被链着的 id、D20 的那个 H2，七项名称取自 checkItems', () => {
  const m = pageByPath['/method/'];
  assert.equal(m.h1, '核实方法与七个可核对项');
  assert.deepEqual(m.keywords, ['机场评分']);
  for (const id of ['checks', 'evidence', 'order']) at(method, `<section id="${id}">`);
  at(method, '<h2>为什么本站不做机场评分</h2>');
  at(method, 'checkItems(brands[0])');
  // 判定标准的键和 checkItems 的键一一对应；名称不在页面里手写
  const keys = checkItems(brands[0]).map((c) => c.key);
  for (const k of keys) assert.match(method, new RegExp(`\\n  ${k}: [\`']`), `method.astro 的 criteria 缺少 ${k}`);
  // 「有测速资料」这种短名称会和正文里的普通句子撞上，只查 8 个字以上的
  for (const c of checkItems(brands[0]).filter((x) => x.label.length >= 8)) assert.ok(!method.includes(c.label), `method.astro 手写了可核对项的名称「${c.label}」，应从 checkItems 取`);
  at(method, '只说可以申请、没写条件的算需问客服');
  // data.mjs 的 refundClass：只写「特殊商品不支持退款」的不算明确不退。判定文字要写出这一条，并且和数据对得上
  at(method, '特殊商品不支持退款');
  for (const b of brands.filter((x) => /特殊商品/.test(x.support.refund || ''))) assert.equal(checkItems(b).find((c) => c.key === 'refund').ok, false, `${b.name} 的退款写的是特殊商品不退，这一项不该算满足`);
  at(method, '统计基准日 ${STATS_DATE}');
  at(method, '按起始日算');
  at(method, '{verifyBasisText}；{verifyRangeText}');
});

test('/about/：核实依据用统一的那句话；纠错渠道没开通就对读者照实说，不留写给站长的占位句，不编联系方式', () => {
  at(about, '{verifyBasisText}');
  at(about, '{verifyRangeText}');
  at(about, "{site.contact ? <>联系方式：{site.contact}</> : '纠错渠道还没有开通，开通后会写在这里。'}");
  assert.ok(!/待站长补充|待补充/.test(about), 'about.astro 里还有写给站长的占位句');
  // 页面文字里不出现「站长」对读者喊话的句子：这一节只有「告诉我们」和上面那句回退
  const corr = about.slice(at(about, 'id="correction"'), at(about, 'id="use"'));
  assert.ok(!/站长/.test(corr.replace(/\{\/\*[\s\S]*?\*\/\}/g, '')), '#correction 一节的页面文字里出现了「站长」');
  at(about, 'id="correction"');
  at(about, 'id="disclosure"');
  assert.ok(!/@[a-z0-9-]+\.[a-z]{2,}/i.test(about), 'about.astro 里出现了像邮箱的字符串');
});

// ———————————————————————————— homeview：拿原始数据重算 ————————————————————————————
test('rankMeta：五项各是什么，和资料对得上', () => {
  for (const b of brands) {
    const m = H.rankMeta(b);
    const by = Object.fromEntries(m.map((x) => [x.key, x.text]));
    const cs = checkScore(b);
    assert.equal(by.check, `可核对 ${cs.ok}/${cs.total}`, b.name);
    assert.equal(by.speed, b.speed.length ? '测速：有' : '测速：暂无', b.name);
    const year = String(b.founded || '').match(/\d{4}/)?.[0];
    assert.equal(by.founded, year ? `${year} 年成立` : '成立时间资料未写', b.name);
    assert.deepEqual(m.map((x) => x.key), b.coupon?.code ? ['check', 'first', 'coupon', 'speed', 'founded'] : ['check', 'first', 'speed', 'founded'], b.name);
    // 每项都是一个不换行的 span，太长会在 320px 的屏上撑出横向滚动
    for (const x of m) assert.ok([...x.text].length <= 18, `${b.name} 的小字「${x.text}」超过 18 个字`);
  }
});

test('排行的事实行去掉标签后：各项之间有空格，「首单用码 ¥N」后面不会紧跟着下一项的数字', () => {
  // 页面按 rankMeta 的顺序每项输出一个 <span>，两项之间一个空格（上面有对模板的断言）。这里按同样的办法拼出去标签后的文本再读回来
  for (const b of H.ranked) {
    const m = H.rankMeta(b);
    const plain = m.map((x) => x.text).join(' ');
    const first = H.firstOrderInfo(b);
    if (first.price != null) {
      const got = plain.match(/首单\S*用码 ¥(\d+(?:\.\d+)?)(.?)/);
      assert.ok(got, `${b.name}：${plain}`);
      assert.equal(+got[1], first.price, `${b.name} 的首单用码价从纯文本里读出来是 ¥${got[1]}，应是 ¥${first.price}`);
      assert.ok(!/\d/.test(got[2]), `${b.name}：「首单用码 ¥${got[1]}」后面紧跟着数字`);
      assert.equal(got[2], ' ', `${b.name}：「首单用码 ¥${got[1]}」后面应是空格`);
    }
    // 反过来验证这条断言确实拦得住旧写法：不加分隔符时，至少主推品牌会被读错
    if (b.rank === 1 && first.price != null) assert.notEqual(+m.map((x) => x.text).join('').match(/用码 ¥(\d+(?:\.\d+)?)/)[1], first.price, '不加空格也读得对，这条测试已经拦不住旧写法，需要重写');
    // 每一项自己的文字首尾没有空白：分隔只由模板里那一个空格负责
    for (const x of m) assert.equal(x.text, x.text.trim(), `${b.name}「${x.text}」首尾有空白`);
  }
});

test('主推理由：长周期那半句写给用过一段时间的人，和「留意」里的预付建议不相抵；首页 FAQ 同一个口径', () => {
  const r = ranking[0];
  assert.equal(r.tag, '六种周期明码标价', '主推的标签没有换');
  at(r.why, '用过一段时间、想续长周期的人能直接看到金额');
  at(r.why, '20 家里价目表列到三年付的只有它和梯子云');
  at(r.watch, '第一次买先月付或季付，不建议直接年付及以上');
  const faqLine = home.split(/\r?\n/).find((l) => l.includes('q: `为什么主推${F.name}？`'));
  assert.ok(faqLine, '首页 FAQ 里找不到「为什么主推」');
  at(faqLine, '用过一段时间、想续长周期的人能直接看到金额');
  at(faqLine, '第一次买仍建议先月付或季付');
  at(faqLine, '${ff.year3Brands.length} 家：${names(ff.year3Brands)}');
});

test('rankMeta：第 2 位起没有测速资料的品牌，小字行写明「测速：暂无」（ranking.mjs 的 watch 不再重复这件事）', () => {
  for (const r of ranking.slice(1)) {
    const b = bySlug[r.slug];
    if (b.speed.length) continue;
    assert.ok(H.rankMeta(b).some((x) => x.text === '测速：暂无'), b.name);
    assert.ok(!/测速/.test(r.watch), `${b.name} 的 watch 又写了测速`);
  }
});

test('couponScopeText：档数按常规档逐档重算；只管入门档的品牌 watch 里不再重复优惠码范围', () => {
  for (const b of brands) {
    const reg = regularPlans(b);
    const covered = reg.filter((p) => Object.keys(CYCLES).some((c) => p.prices[c] && couponApplies(b, p.name, c)));
    const t = H.couponScopeText(b);
    if (covered.length === reg.length) assert.ok(t.includes(`全部 ${reg.length} 档`), `${b.name}：${t}`);
    else if (covered.length === 1 && covered[0].name === b.minMonth.plan) assert.ok(t.includes('只管入门档'), `${b.name}：${t}`);
    else assert.ok(t.includes(`${reg.length} 档里管 ${covered.length} 档`), `${b.name}：${t}`);
    const excluded = b.couponScope?.cycles ? b.cyclesOffered.filter((c) => !b.couponScope.cycles.includes(c)) : [];
    assert.equal(/除外/.test(t), excluded.length > 0, `${b.name}：${t}`);
    for (const c of excluded) assert.ok(t.includes(CYCLES[c].label), `${b.name}：${t} 没写 ${CYCLES[c].label}`);
    if (b.rankInfo && b.rank > 1 && covered.length < reg.length) assert.ok(!/折码(资料)?只/.test(b.rankInfo.watch), `${b.name} 的 watch 又写了优惠码范围，和首页小字行重复`);
  }
});

test('firstOrderInfo：入门档首单用码价，月付用不了码的写明是哪个周期', () => {
  for (const b of brands) {
    const f = H.firstOrderInfo(b);
    const e = regularPlans(b).find((p) => p.name === b.minMonth.plan);
    if (couponApplies(b, e.name, 'month')) {
      assert.equal(f.cycle, 'month', b.name);
      assert.equal(f.price, firstOrderPrice(b, e.name, 'month'), b.name);
      assert.equal(f.text, `首单用码 ${yuan(f.price)}`, b.name);
    } else if (f.cycle) {
      assert.ok(couponApplies(b, e.name, f.cycle), b.name);
      assert.ok(f.text.includes(CYCLES[f.cycle].label), `${b.name}：${f.text}`);
      assert.equal(f.price, firstOrderPrice(b, e.name, f.cycle), b.name);
      assert.ok(f.price < e.prices[f.cycle], b.name);
    }
  }
});

test('budgetPicks：条件内流量最多（或每 GB 最低）的一档，并列全带上；可核对项最多的另列', () => {
  const pools = {
    m20: monthOffers.filter((o) => o.price <= 20), m25: monthOffers.filter((o) => o.price <= 25),
    y100: annualPacks.filter((a) => a.yearPrice <= 100).map((a) => ({ slug: a.slug, plan: a.name, price: a.yearPrice, gb: a.gb })),
    big: monthOffers.filter((o) => o.gb >= 1000),
  };
  assert.deepEqual(H.budgetPicks.map((k) => k.key), Object.keys(pools).filter((k) => pools[k].length));
  for (const k of H.budgetPicks) {
    const pool = pools[k.key];
    assert.equal(k.pool, pool.length, k.key);
    const best = k.by === 'gb' ? Math.max(...pool.map((o) => o.gb)) : Math.min(...pool.map((o) => o.price / o.gb));
    const want = pool.filter((o) => (k.by === 'gb' ? o.gb : o.price / o.gb) === best);
    assert.deepEqual(k.lead.map((o) => `${o.slug}|${o.plan}`).sort(), want.map((o) => `${o.slug}|${o.plan}`).sort(), k.key);
    const maxCheck = Math.max(...pool.map((o) => checkScore(bySlug[o.slug]).ok));
    assert.ok(k.byCheck.length >= 1 && k.byCheck.every((o) => o.check.ok === maxCheck), k.key);
    assert.equal(k.byCheck.length, new Set(pool.filter((o) => checkScore(bySlug[o.slug]).ok === maxCheck).map((o) => o.slug)).size, `${k.key}：可核对项并列的品牌要全带上`);
    for (const o of k.checkOther) assert.ok(!k.lead.some((l) => l.slug === o.slug && l.plan === o.plan), k.key);
  }
});

test('featuredFacts：主推品牌的周期、档数、同价对照和可核对项', () => {
  const f = H.featuredFacts;
  assert.equal(f.F.slug, featured.slug);
  assert.equal(f.F.slug, ranking[0].slug);
  assert.equal(f.cycles.length, featured.cyclesOffered.length);
  assert.deepEqual(f.year3Brands.map((b) => b.slug), brands.filter((b) => b.cyclesOffered.includes('year3')).map((b) => b.slug));
  assert.equal(f.tiers.length, featured.plans.cycle.filter((p) => !p.limited).length);
  assert.deepEqual(f.check, checkScore(featured));
  assert.equal(f.missing.length, f.check.total - f.check.ok);
  assert.deepEqual(f.samePrice.map((x) => x.name), brands.filter((b) => b.minMonth.price === featured.minMonth.price).map((b) => b.name));
  if (f.year) assert.equal(f.year.first, firstOrderPrice(featured, f.entry.name, 'year'));
});

test('unrankedRows / fullCheck / checkRange', () => {
  assert.equal(H.ranked.length, ranking.length);
  assert.equal(H.unrankedRows.length, N - ranking.length);
  for (const r of H.unrankedRows) { assert.deepEqual(r.check, checkScore(bySlug[r.b.slug])); assert.equal(r.hasSpeed, r.b.speed.length > 0); }
  const scores = brands.map((b) => checkScore(b).ok);
  assert.deepEqual([H.checkRange.min, H.checkRange.max], [Math.min(...scores), Math.max(...scores)]);
  assert.deepEqual(H.fullCheck.map((b) => b.name), brands.filter((b) => checkScore(b).ok === checkScore(b).total).map((b) => b.name));
});

test('renewalFacts / valueFacts / yearlyFacts / speedFacts / faqFacts：各组家数加起来对得上总数', () => {
  const r = H.renewalFacts;
  assert.equal(r.newOnly + r.otherLimit.length + r.unknown, N, '优惠码限制三类加起来应是全部品牌');
  assert.equal(r.withYear + r.noYear.length, N);
  assert.equal(r.gapCount + r.zeroGap.length, r.withYear);
  assert.ok(r.gap.min > 0 && r.gap.min <= r.gap.max);
  assert.ok(r.maxGap.every((x) => x.gap === r.gap.max));

  const v = H.valueFacts;
  assert.equal(v.cheapCount, monthOffers.filter((o) => o.price <= v.cheapLine).length);
  const cheapGb = monthOffers.filter((o) => o.price <= v.cheapLine).map((o) => o.gb);
  assert.deepEqual([v.cheapGb.min, v.cheapGb.max], [Math.min(...cheapGb), Math.max(...cheapGb)]);
  assert.equal(v.offerCount, monthOffers.length);
  const sorted = [...monthOffers].sort((a, b) => a.perGb - b.perGb);
  const top = sorted.filter((o) => o.perGb <= sorted[9].perGb);
  assert.equal(v.topCount, top.length);
  assert.equal(v.topMinPrice, Math.min(...top.map((o) => o.price)));
  assert.equal(v.topUnderCheap, top.filter((o) => o.price <= v.cheapLine).length);
  const perBrand = brands.map((b) => Math.max(0, ...monthOffers.filter((o) => o.slug === b.slug && o.price <= v.budget).map((o) => o.gb))).filter((g) => g > 0);
  assert.equal(v.budgetBrands, perBrand.length);
  assert.deepEqual([v.budgetGb.min, v.budgetGb.max], [Math.min(...perBrand), Math.max(...perBrand)]);

  const y = H.yearlyFacts;
  const ratios = brands.flatMap((b) => regularPlans(b).filter((p) => p.prices.month && p.prices.year).map((p) => p.prices.year / p.prices.month));
  assert.equal(y.rows, ratios.length);
  assert.equal(y.over10, ratios.filter((x) => x > 10).length);

  const s = H.speedFacts;
  assert.equal(s.withSpeed, stats.withSpeed);
  assert.equal(s.withSpeed + s.none.length, N);
  assert.equal(s.recent.length + s.stale, s.withSpeed);
  assert.equal(s.byBrand + s.byOwner, s.withSpeed, '品牌方提供和站长提供的家数加起来应等于有测速资料的家数（目前没有两边都有的）');
  assert.deepEqual([s.miaoko, s.latency, s.ipcheck], [speedGroups.miaoko.length, speedGroups.latency.length, speedGroups.ipcheck.length]);
  assert.deepEqual(s.recent.map((b) => b.name), speedRecency.recent.map((b) => b.name));
  // 三种口径的家数相加比有测速资料的家数多，多出来的正好是「不止一种口径都有记录」的品牌多算的次数；页面上要点名
  const kinds = (b) => new Set(b.speed.map((x) => x.type)).size;
  assert.deepEqual(s.multi.map((b) => b.name), brands.filter((b) => kinds(b) > 1).map((b) => b.name));
  assert.equal(s.miaoko + s.latency + s.ipcheck - s.withSpeed, s.multiExtra);
  assert.equal(s.multiExtra, s.multi.reduce((n, b) => n + kinds(b) - 1, 0));
  if (s.multi.length) {
    for (const b of s.multi) assert.ok(s.multiText.includes(b.name), `multiText 里没有 ${b.name}`);
    assert.equal(/两种口径/.test(s.multiText), s.multi.every((b) => kinds(b) === 2), '「两种口径」只在这些品牌都正好有两种时才能写');
  } else assert.equal(s.multiText, '');
  at(home, '{sp.multiText && `（${sp.multiText}，每种口径里都算一家）`}');
  at(method, '{sp.multiText && `${sp.multiText}，每种口径里都算一家，所以三组相加比有测速资料的 ${stats.withSpeed} 家多 ${sp.multiExtra} 家。`}');

  const q = H.faqFacts;
  assert.equal(q.packTotal, annualPacks.length);
  assert.equal(q.packLine, annualPacks.filter((a) => a.qualifier).length);
  assert.equal(q.subNeedSupport, brands.filter((b) => /联系客服/.test(b.client.subscription)).length);
});

test('offersByPrice：筛选表默认顺序是价格从低到高，同价流量多的在前，不按推荐顺序决胜', () => {
  assert.equal(H.offersByPrice.length, monthOffers.length);
  for (let i = 1; i < H.offersByPrice.length; i++) {
    const a = H.offersByPrice[i - 1], b = H.offersByPrice[i];
    assert.ok(a.price < b.price || (a.price === b.price && a.gb >= b.gb), `${a.brand}${a.plan} 与 ${b.brand}${b.plan} 的先后不对`);
  }
});
