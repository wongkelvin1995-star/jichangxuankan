// 全站防回归断言。只读 src/（和 scripts/indexnow.mjs）的源文件，不依赖 dist，改完页面随时能跑。
// 拦的是主代理定下的全站规则（见站规与 D8、D20、D27）：禁用说法、「评分」只留在 /method/ 那一节、
// 没有评分类结构化数据、外链只经 <Buy>、登记表不重复、首页标题不许改、推荐顺序不许改、页面不取构建当天日期，
// 以及第四轮的三条：不出现「待站长补充」、samples.astro 不写死「北京时间」、不出现「是 0 家」。
// 断言失败时信息里带 文件:行号 和那一行的内容。不要为了让它通过而放宽断言：改页面，或回到主代理重新定规则。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { rel, walk } from '../lib/html.mjs';
import { pages, pageByPath } from '../../src/lib/registry.mjs';
import { brands, bySlug } from '../../src/lib/data.mjs';
import { ranking } from '../../src/data/ranking.mjs';

const R = (f) => path.relative(rel(), f).split(path.sep).join('/');
const read = (f) => fs.readFileSync(f, 'utf8');
const code = (dir) => walk(rel('src', dir), (f) => /\.(astro|ts|mjs|js)$/.test(f));
const PAGE_FILES = code('pages'), COMPONENTS = code('components'), LAYOUTS = code('layouts'), LIBS = code('lib');
const DATA = [rel('src', 'data', 'ranking.mjs'), rel('src', 'data', 'editorial.mjs')];
// 给页面拼句子的计算文件：里面的字符串同样会出现在页面上。按文件名规则取（*view.mjs、analysis.mjs、calc.mjs），以后新加的 view 文件自动进扫描范围
const VIEWS = LIBS.filter((f) => /(?:view|analysis|calc)\.mjs$/.test(path.basename(f)));
/** 会变成页面文字的源文件：页面、组件、版式、推荐顺序与编辑内容，加上拼句子的计算文件 */
const COPY = [...PAGE_FILES, ...COMPONENTS, ...LAYOUTS, ...DATA, ...VIEWS];
const TEMPLATES = [...PAGE_FILES, ...COMPONENTS, ...LAYOUTS].filter((f) => f.endsWith('.astro'));
const METHOD = rel('src', 'pages', 'method.astro');
const BUY = rel('src', 'components', 'Buy.astro');

/** 逐行找命中，返回「文件:行号  内容」 */
const hits = (files, re) => files.flatMap((f) => read(f).split(/\r?\n/).map((line, i) => ({ line, i })).filter((x) => re.test(x.line)).map((x) => `${R(f)}:${x.i + 1}  ${x.line.trim().slice(0, 140)}`));
const none = (files, re, why) => { const h = hits(files, re); assert.equal(h.length, 0, `${why}（${h.length} 处）\n${h.join('\n')}`); };
/** 登记表里会输出到页面或搜索结果的字段 */
const regText = (p) => [p.title, p.h1, p.description, p.primary, p.intent, p.teaser, p.nav, ...(p.keywords || [])].filter(Boolean);

// —— 1. 禁用说法 ——
const BANNED_PHRASES = {
  得分: '「可核对项 n/7」不是评分，文案里不叫「得分」（站规 3、D8）',
  机场排名依据: '推荐顺序是编辑部指定的，没有「排名依据」（D8）',
  没有被挑拣过: '这句话没有办法证明',
  全网零重复: '原创性检查只比了指定站点，得不出这个结论',
  其实很普遍: '没有数据支撑的概括',
  没有一家: '改成由数据算出的家数；全数或零家时换一种写法（D27）',
};
for (const [phrase, why] of Object.entries(BANNED_PHRASES)) {
  test(`页面、组件、版式、推荐与编辑内容里不出现「${phrase}」`, () => {
    none(COPY, new RegExp(phrase), `不许出现「${phrase}」：${why}`);
  });
}

test('拼句子的计算文件都在扫描范围里（brandview、topicview、articleview、homeview、analysis、calc）', () => {
  const names = VIEWS.map((f) => path.basename(f));
  for (const f of ['brandview.mjs', 'topicview.mjs', 'articleview.mjs', 'homeview.mjs', 'analysis.mjs', 'calc.mjs']) assert.ok(names.includes(f), `src/lib/${f} 不在扫描范围里（文件被改名或删除了？现在扫的是：${names.join('、')}）`);
});

test(`登记表里不出现这些说法：${Object.keys(BANNED_PHRASES).join('、')}`, () => {
  // title、description、teaser 这些字段会直接出现在页面和搜索结果里，和页面正文用同一份禁用清单
  const bad = pages.flatMap((p) => regText(p).flatMap((t) => Object.keys(BANNED_PHRASES).filter((w) => t.includes(w)).map((w) => `${p.path} 的登记内容里有「${w}」：${t}`)));
  assert.equal(bad.length, 0, `登记表里有禁用说法（${bad.length} 处）\n${bad.join('\n')}`);
});

// —— 2. 「评分」只留在 /method/ 的「为什么本站不做机场评分」一节（D20） ——
test('「评分」只出现在 src/pages/method.astro，别的页面、组件、版式和数据文件里没有', () => {
  none(COPY.filter((f) => f !== METHOD), /评分/, '「评分」二字只允许出现在 /method/「不做机场评分」那一节；链到它的文字用 page(\'/method/\').h1');
});

test('/method/ 有「不做机场评分」这一节，页内的「评分」都在这一节里', () => {
  const text = read(METHOD);
  const h2s = [...text.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/g)];
  const at = h2s.findIndex((m) => m[1].includes('不做机场评分'));
  assert.ok(at >= 0, 'src/pages/method.astro 里没有含「不做机场评分」的 H2（D20：页内加一个 H2「为什么本站不做机场评分」）');
  const start = h2s[at].index, end = h2s[at + 1]?.index ?? text.length;
  const lineOf = (i) => text.slice(0, i).split(/\r?\n/).length;
  const outside = [...text.matchAll(/评分/g)].filter((m) => m.index < start || m.index >= end).map((m) => `src/pages/method.astro:${lineOf(m.index)}  ${text.split(/\r?\n/)[lineOf(m.index) - 1].trim().slice(0, 140)}`);
  assert.equal(outside.length, 0, `「评分」出现在「不做机场评分」一节之外（${outside.length} 处）\n${outside.join('\n')}`);
});

test('登记表里「评分」只登记在 /method/，且 /method/ 的 H1 不叫「评分」', () => {
  for (const p of pages) if (p.path !== '/method/') for (const t of regText(p)) assert.ok(!t.includes('评分'), `${p.path} 的登记内容里有「评分」：${t}`);
  const m = pageByPath['/method/'];
  assert.ok(m, '/method/ 没有登记');
  assert.ok(!m.h1.includes('评分'), `/method/ 的 H1 还是「${m.h1}」（D8、D20：改为「核实方法与七个可核对项」）`);
  assert.ok(!(m.nav || '').includes('评分'), `/method/ 的导航名里有「评分」：${m.nav}`);
});

// —— 3. 没有评分、评价类结构化数据（站规 3） ——
test('源码里没有 Rating / AggregateRating / Review 结构化数据', () => {
  const re = /AggregateRating|aggregateRating|ratingValue|reviewRating|reviewCount|ratingCount|bestRating|worstRating|itemprop\s*=\s*["']?(?:review|rating)|["'`](?:Review|Rating)["'`]/;
  none([...PAGE_FILES, ...COMPONENTS, ...LAYOUTS, ...LIBS, ...DATA], re, '不许输出评分或评价类结构化数据');
});

// —— 4. 外链只经 <Buy> 输出（站规 6），不加载外部资源（站规 7） ——
test('模板里没有手写的外链：href 不直接写 http(s) 地址', () => {
  none(TEMPLATES, /\bhref\s*=\s*\{?\s*["'`](?:https?:)?\/\//, '外链只能经 <Buy> 组件输出');
});

test('推广地址和官网地址不在 <Buy> 之外被拿去做链接', () => {
  none(TEMPLATES.filter((f) => f !== BUY), /affiliateUrl/, 'affiliateUrl 只能在 Buy.astro 里用');
  none(TEMPLATES, /href\s*=\s*\{[^}]*officialSite/, 'officialSite 不做成链接（资料里的官网地址只当文字显示）');
  none(TEMPLATES.filter((f) => f !== BUY), /<a\b[^>]*\b(?:target|rel)\s*=/, '带 target / rel 的链接只应由 <Buy> 输出');
  none(TEMPLATES, /window\.open\s*\(|location\.(?:href|assign|replace)\s*(?:=|\()\s*["'`](?:https?:)?\/\//, '脚本里不许跳到站外');
});

test('<Buy> 组件：推广链接带 sponsored nofollow noopener 和文字标注', () => {
  const t = read(BUY);
  assert.match(t, /href=\{b\.affiliateUrl\}/);
  assert.match(t, /rel="sponsored nofollow noopener"/);
  assert.ok(t.includes('推广链接'), 'Buy.astro 里没有「推广链接」的文字标注');
  assert.equal((t.match(/<a\b/g) || []).length, 1, 'Buy.astro 应该只输出一个链接');
});

test('模板不加载外部资源（脚本、样式、字体、图片）', () => {
  none(TEMPLATES, /<(?:script|iframe|img|link|source|video|audio|embed|object)\b[^>]*\b(?:src|href|srcset|data)\s*=\s*\{?\s*["'`](?:https?:)?\/\//, '不加外部资源');
  none(TEMPLATES, /@import\s+(?:url\()?\s*["'`]?(?:https?:)?\/\/|fonts\.googleapis|fonts\.gstatic/, '不加外部样式和网络字体');
});

// —— 5. 登记表：标题唯一、描述唯一、一个关键词只登记在一页 ——
const norm = (s) => String(s).replace(/\s/g, '').toLowerCase();
test('登记表里每页的 title 唯一、description 唯一（去掉空白、不分大小写后比较）', () => {
  for (const key of ['title', 'description']) {
    const seen = new Map();
    for (const p of pages) {
      assert.ok(p[key] && String(p[key]).trim(), `${p.path} 的 ${key} 是空的`);
      const k = norm(p[key]);
      assert.ok(!seen.has(k), `${key} 重复：${p.path} 与 ${seen.get(k)}（${p[key]}）`);
      seen.set(k, p.path);
    }
  }
});

test('一个关键词只登记在一页（去掉空白、不分大小写后比较），同一页里也不重复登记', () => {
  const owner = new Map();
  for (const p of pages) {
    const list = (p.keywords || []).map(norm);
    assert.equal(new Set(list).size, list.length, `${p.path} 的 keywords 里有重复：${(p.keywords || []).join('、')}`);
    for (const k of new Set([p.primary, ...(p.keywords || [])].filter(Boolean).map(norm))) {
      assert.ok(!owner.has(k), `关键词「${k}」同时登记在 ${owner.get(k)} 和 ${p.path}`);
      owner.set(k, p.path);
    }
  }
});

// D11：站长要加强的四个词各有唯一的归属页
test('「便宜机场」「性价比机场」四个词的归属页没有变', () => {
  const ownerOf = (k) => pages.find((p) => [p.primary, ...(p.keywords || [])].filter(Boolean).map(norm).includes(norm(k)))?.path;
  for (const k of ['便宜机场', '便宜机场推荐']) assert.equal(ownerOf(k), '/reading/monthly-around-20/', `「${k}」应登记在 /reading/monthly-around-20/`);
  for (const k of ['性价比机场', '性价比机场推荐']) assert.equal(ownerOf(k), '/reading/same-price-traffic/', `「${k}」应登记在 /reading/same-price-traffic/`);
});

// —— 6. 站长写死的两样东西：首页标题、推荐顺序 ——
test('首页 title 等于站长写死的那一句', () => {
  assert.equal(pageByPath['/'].title, '机场推荐 2026–2027｜20家机场套餐、价格与选购指南');
});

test('编辑部推荐顺序没有被改动（站规 5）', () => {
  const ORDER = ['灵动云', '暮光加速', '微风网络', '飞猫云', '大佬云', '飞V', '浪网', '隐形人', '梯子云', '无忧连接', 'Firefly', '全球云', '灵猫网络', '唯兔云', '神行云', '星岛梦'];
  assert.deepEqual(ranking.map((r) => bySlug[r.slug]?.name), ORDER);
  assert.deepEqual(brands.slice(0, ORDER.length).map((b) => b.name), ORDER);
  assert.equal(brands.length, 20);
});

// —— 7. 不写排名承诺；页面内容不随构建日期变 ——
test('不写任何搜索排名、收录的承诺', () => {
  const re = /(?:保证|承诺|确保|稳居)(?:上|进)?(?:必应|Bing|百度|谷歌|搜索结果)?(?:首页|前三|第一|排名|收录)|包(?:上首页|进前三)|(?:必应|Bing)\s*(?:首页)?\s*前三/i;
  none(COPY, re, '不许写排名承诺');
  for (const p of pages) for (const t of regText(p)) assert.ok(!re.test(t), `${p.path} 的登记内容里有排名承诺：${t}`);
});

test('页面、组件、版式和数据层不取构建当天的日期（D4：一律用 STATS_DATE）', () => {
  none([...PAGE_FILES, ...COMPONENTS, ...LAYOUTS, ...LIBS, ...DATA], /new Date\(\s*\)|Date\.now\(\)/, '不许用构建当天的日期算页面内容；用 data.mjs 的 STATS_DATE');
});

// —— 8. IndexNow：没有 --submit、不是正式模式、没有密钥，三种情况都不会发请求 ——
test('scripts/indexnow.mjs：发请求之前要先过 --submit、正式模式、有效密钥三道检查', () => {
  const t = read(rel('scripts', 'indexnow.mjs'));
  const calls = [...t.matchAll(/\bfetch\s*\(/g)];
  assert.equal(calls.length, 1, 'indexnow.mjs 里应该只有一处网络请求');
  const iFetch = calls[0].index;
  const guard = (re, name) => { const m = t.match(re); assert.ok(m, `indexnow.mjs 缺少检查：${name}`); assert.ok(m.index < iFetch, `indexnow.mjs 的检查「${name}」必须在发请求之前`); return m.index; };
  const g1 = guard(/if\s*\(\s*!args\.has\('--submit'\)\s*\)\s*\{[^}]*process\.exit\(0\)/, '没有 --submit 就退出');
  const g2 = guard(/if\s*\(\s*!site\.isProd\s*\)\s*\{[^}]*process\.exit\(1\)/, '预览模式禁止提交');
  const g3 = guard(/if\s*\(\s*!\/\^\[A-Za-z0-9-\]\{8,128\}\$\/\.test\(site\.indexNowKey\)\s*\)\s*\{[^}]*process\.exit\(1\)/, '密钥为空或无效就退出');
  assert.ok(g1 < g2 && g2 < g3, '三道检查的先后被改动了');
  // 只许提交到 IndexNow 的官方入口
  assert.deepEqual([...t.matchAll(/https?:\/\/[^\s'"`)]+/g)].map((m) => m[0]), ['https://api.indexnow.org/indexnow']);
});

// —— 9. 第四轮定下的三条（R1、R9、R16）：写给站长看的占位句、写死的时区、「是 0 家」 ——
test('页面、组件、版式和给页面拼句子的文件里不出现「待站长补充」（R9：写给站长看的话不上页面）', () => {
  // src/pages、src/components 是任务点名的范围；版式、推荐与编辑内容、*view.mjs 里的字符串同样会出现在页面上，一并扫
  none(COPY, /待站长补充/, '「待站长补充」是写给站长看的，不许出现在页面源文件里；没有的内容按读者能看懂的话写');
  const bad = pages.flatMap((p) => regText(p).filter((t) => /待站长补充/.test(t)).map((t) => `${p.path} 的登记内容：${t}`));
  assert.equal(bad.length, 0, `登记表里有「待站长补充」（${bad.length} 处）\n${bad.join('\n')}`);
});

test('src/pages/samples.astro 不写死「北京时间」（R16：时区按每条记录的资料写，资料没注明的不替它补）', () => {
  // 只看会输出到页面的部分：去掉 //、/* */、<!-- --> 注释之后，文件里不许再有这四个字。
  // 时区要从数据里取（记录自己的 time 字段写了才显示），不许写进表头、说明文字这类对整张表都生效的地方。
  const f = rel('src', 'pages', 'samples.astro');
  const kept = read(f).replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, '')).replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, '')).split(/\r?\n/).map((line) => line.replace(/^\s*\/\/.*$/, ''));
  const bad = kept.map((line, i) => ({ line, i })).filter((x) => /北京时间/.test(x.line)).map((x) => `${R(f)}:${x.i + 1}  ${x.line.trim().slice(0, 140)}`);
  assert.equal(bad.length, 0, `samples.astro 里写死了「北京时间」（${bad.length} 处）\n${bad.join('\n')}`);
});

test('全站源文件和登记表里不出现「是 0 家」（R1：零家时换一种写法，也不许改回「没有一家」）', () => {
  // 只拦得住写死的字面；由数据拼出来的句子（「是 ${n} 家」而 n 恰好为 0）要靠各 view 的测试和构建产物检查
  const re = /是\s*0\s*家/;
  // 全站源文件：src 下所有文本文件，连同数据（brands.json 等）和样式一起扫，不只是页面和组件
  const ALL_SRC = walk(rel('src'), (f) => /\.(astro|ts|mjs|js|json|md|css)$/.test(f));
  for (const f of [...COPY, ...LIBS]) assert.ok(ALL_SRC.includes(f), `${R(f)} 不在全站源文件的扫描范围里`);
  none(ALL_SRC, re, '不许写「是 0 家」：零家时换一种读得通的写法（并且不改回「没有一家」）');
  const bad = pages.flatMap((p) => regText(p).filter((t) => re.test(t)).map((t) => `${p.path} 的登记内容：${t}`));
  assert.equal(bad.length, 0, `登记表里有「是 0 家」（${bad.length} 处）\n${bad.join('\n')}`);
});
