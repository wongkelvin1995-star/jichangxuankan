// 内容层的防护：页面登记表、品牌编辑内容、禁止出现的说法。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { rel, walk, cjkLen } from '../lib/html.mjs';
import { pages, pageByPath, articles, topics, crumbs } from '../../src/lib/registry.mjs';
import { brands, bySlug } from '../../src/lib/data.mjs';
import { editorial } from '../../src/data/editorial.mjs';

const pageFiles = walk(rel('src', 'pages'), (f) => /\.(astro|ts)$/.test(f)).map((f) => path.relative(rel('src', 'pages'), f).split(path.sep).join('/'));
const sourceFor = (p) => {
  if (p.kind === 'brand') return 'plans/[slug].astro';
  if (p.path === '/') return 'index.astro';
  const s = p.path.replace(/^\/|\/$/g, '');
  return pageFiles.includes(`${s}.astro`) ? `${s}.astro` : `${s}/index.astro`;
};

test('页面数量：7 个功能与目录页 + 28 篇专题与文章 + 20 个品牌页 = 55', () => {
  const count = (k) => pages.filter((p) => p.kind === k).length;
  assert.equal(count('home') + count('tool'), 7);
  assert.equal(topics.length + articles.length, 28);
  assert.equal(count('brand'), 20);
  assert.equal(pages.filter((p) => p.kind !== 'util').length, 55);
});

test('每个登记的页面都有对应的源文件', () => {
  for (const p of pages) assert.ok(pageFiles.includes(sourceFor(p)), `${p.path} 缺少源文件 ${sourceFor(p)}`);
});

test('路径、标题、H1、描述互不重复，长度在合理范围', () => {
  for (const key of ['path', 'title', 'h1', 'description']) {
    const seen = new Map();
    for (const p of pages) { assert.ok(!seen.has(p[key]), `${key} 重复：${p.path} 与 ${seen.get(p[key])}`); seen.set(p[key], p.path); }
  }
  for (const p of pages) {
    assert.match(p.path, /^\/([a-z0-9-]+\/)*$/, `${p.path} 应为小写并以斜杠结尾`);
    assert.ok(cjkLen(p.title) >= 12 && cjkLen(p.title) <= 56, `${p.path} 标题长度 ${cjkLen(p.title)}`);
    assert.ok(cjkLen(p.description) >= 45 && cjkLen(p.description) <= 130, `${p.path} 描述长度 ${cjkLen(p.description)}`);
    assert.ok(p.intent, `${p.path} 缺少搜索意图`);
    assert.match(p.published, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(p.updated >= p.published, `${p.path} 的更新日期早于发布日期`);
    if (p.path !== '/') assert.ok(crumbs(p.path)[0].path === '/', `${p.path} 的面包屑回不到首页`);
  }
});

test('首页标题、H1 按指定格式，数量取自导入数据', () => {
  const home = pageByPath['/'];
  // 首页标题是站长写死的一句，不许改；品牌数变了这里会报错，届时要先问站长这句话怎么写
  assert.equal(home.title, '机场推荐 2026–2027｜20家机场套餐、价格与选购指南');
  assert.equal(home.title, `机场推荐 2026–2027｜${brands.length}家机场套餐、价格与选购指南`);
  assert.equal(home.h1, '2026–2027 年度机场推荐');
  assert.ok(home.description.includes(`${brands.length}家机场`));
});

test('一个关键词只归属一个页面', () => {
  const owner = new Map();
  for (const p of pages) for (const k of new Set([p.primary, ...(p.keywords || [])].filter(Boolean))) {
    const key = k.replace(/\s/g, '').toLowerCase();
    assert.ok(!owner.has(key), `关键词「${k}」同时出现在 ${owner.get(key)} 和 ${p.path}`);
    owner.set(key, p.path);
  }
});

test('十个独家选题都有对应页面', () => {
  for (const path of ['/reading/one-more-gb/', '/reading/annual-stop-early/', '/reading/same-price-traffic/', '/reading/first-order-vs-yearly/', '/reading/plan-forms-differences/', '/reading/evening-peak-evidence/', '/reading/overage-vs-upgrade/', '/vpn/devices/', '/reading/renewal-vs-first-order/', '/reading/plan-change-recheck/'])
    assert.ok(pageByPath[path], `缺少选题页 ${path}`);
});

test('品牌编辑内容：20 家齐全，引用的品牌和文章都存在', () => {
  assert.deepEqual(Object.keys(editorial).sort(), brands.map((b) => b.slug).sort());
  for (const [slug, e] of Object.entries(editorial)) {
    assert.ok(cjkLen(e.focus) >= 60, `${slug} 的看点过短`);
    assert.ok(e.fit.length >= 2 && e.unfit.length >= 2 && e.faq.length >= 2, `${slug} 的条目数量`);
    assert.equal(e.related.length, 2);
    for (const r of e.related) { assert.ok(bySlug[r], `${slug} 的相关品牌不存在：${r}`); assert.notEqual(r, slug); }
    for (const a of e.articles) assert.ok(pageByPath[a], `${slug} 的相关文章不存在：${a}`);
  }
});

test('品牌编辑内容里的金额都能在该品牌的价格资料里找到', () => {
  for (const [slug, e] of Object.entries(editorial)) {
    const b = bySlug[slug];
    const known = new Set((e.derived || []).map(Number));
    const add = (n) => { if (n != null && !Number.isNaN(+n)) known.add(+n); };
    for (const p of b.plans.cycle) Object.values(p.prices).forEach(add);
    b.plans.annualPack.forEach((p) => add(p.yearPrice));
    b.plans.unlimited.forEach((p) => add(p.price));
    b.plans.dedicated.forEach((p) => add(p.monthPrice));
    JSON.stringify(b).replace(/¥\s?(\d+(?:\.\d+)?)/g, (_, n) => add(n));
    const text = [e.focus, e.pick, ...e.fit, ...e.unfit, ...e.faq.flatMap((f) => [f.q, f.a])].join(' ');
    for (const m of text.matchAll(/¥\s?(\d+(?:\.\d+)?)/g)) {
      const n = +m[1];
      if (n < 5) continue;
      assert.ok(known.has(n), `${b.name} 的编辑内容里出现了资料中没有的金额 ¥${n}`);
    }
  }
});

test('不出现无依据的最高级说法、评分和虚构的用户评价', () => {
  const banned = [/全网最(快|稳|好|低|便宜)/, /排名第一/, /第一名的机场/, /最稳定的机场/, /最好的机场/, /用户评价[：:]/, /\d(\.\d)?\s*(分|星)（满分/, /好评率/, /零差评/, /永不(掉线|跑路)/, /100%\s*(稳定|可用|解锁)/, /跑路概率/];
  // 页面、组件、版式之外，还有给页面拼句子的文件：推荐顺序与编辑内容、登记表、src/lib 下的 *view.mjs / analysis.mjs / calc.mjs
  const views = walk(rel('src', 'lib'), (f) => /(?:view|analysis|calc)\.mjs$/.test(path.basename(f)));
  const files = [...walk(rel('src', 'pages'), (f) => f.endsWith('.astro')), rel('src', 'data', 'editorial.mjs'), rel('src', 'data', 'ranking.mjs'), rel('src', 'lib', 'registry.mjs'), ...views, ...walk(rel('src', 'components'), (f) => f.endsWith('.astro')), ...walk(rel('src', 'layouts'), (f) => f.endsWith('.astro'))];
  assert.ok(views.some((f) => path.basename(f) === 'homeview.mjs') && views.some((f) => path.basename(f) === 'brandview.mjs'), 'src/lib 下拼句子的 view 文件没有进扫描范围');
  const hit = [];
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8'), lines = text.split(/\r?\n/), name = path.relative(rel(), f).split(path.sep).join('/');
    for (const re of banned) {
      const at = lines.map((line, i) => (re.test(line) ? `${name}:${i + 1}  命中 ${re}  ${line.trim().slice(0, 120)}` : null)).filter(Boolean);
      // 逐行没命中、整份文件命中的，是跨行的写法，同样算
      hit.push(...(at.length ? at : re.test(text) ? [`${name}  命中 ${re}（跨行）`] : []));
    }
  }
  assert.equal(hit.length, 0, `命中禁用说法（${hit.length} 处）\n${hit.join('\n')}`);
});

test('源资料、素材与报告不在会被发布的目录里', () => {
  const pub = walk(rel('public'));
  assert.equal(pub.filter((f) => /\.md$/i.test(f)).length, 0, 'public 里不应有 Markdown 源资料');
  assert.equal(pub.filter((f) => /speed-charts|ref-0\d/.test(f)).length, 0, '第三方测速图不应进入 public');
  assert.ok(fs.existsSync(rel('sources', 'brands')) && fs.existsSync(rel('materials')));
});
