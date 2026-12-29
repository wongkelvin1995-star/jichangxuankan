// 原创性检查：站内页面互相比、标题互相比、搜索意图互相比、与外部站点抽样比。
// 用法：node scripts/check-originality.mjs    结果写入 reports/.data/originality.json
//   --dist <目录>   改查指定的构建目录（默认 dist）
//   --out <文件>    结果写到别处（默认 reports/.data/originality.json）
// 外部站点的文字来自 scripts/fetch-competitors.mjs 抓好的本地缓存（data/competitors/），本脚本自己不联网。
// 抓不到的站点记为“未完成比对”，不算通过；这份检查只覆盖指定的站点，得不出“全网没有重复”的结论。
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, rel, walk, urlOf, parse, shingles, overlap, strip, cjkLen, writeJson, readJson } from './lib/html.mjs';
import { pages } from '../src/lib/registry.mjs';
import { brands } from '../src/lib/data.mjs';
import { SITES } from './lib/sites.mjs';

const argv = process.argv.slice(2);
const arg = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const at = (p) => path.resolve(ROOT, p);
const dist = arg('--dist') ? at(arg('--dist')) : rel('dist');
const OUT = arg('--out') ? at(arg('--out')) : rel('reports', '.data', 'originality.json');
if (!fs.existsSync(dist)) { console.error(`没有 ${path.relative(ROOT, dist) || dist}，请先运行 npm run build`); process.exit(1); }
const errors = [], warnings = [];
const N_INTERNAL = 8, N_EXTERNAL = 10;
// 判定线（去掉模板句之后，较短一方的重合比例）
const LIMIT = { article: { fail: 0.30, warn: 0.18 }, brand: { fail: 0.45, warn: 0.30 }, cross: { fail: 0.15, warn: 0.08 } };
// 其余判定用到的数。数值和以前写在各处的一样，集中到这里是为了原样写进 originality.json，报告引用时不必另抄一份
const TH = {
  templateShare: 0.25, templateMin: 3, // 模板句：同类页面里这么大比例（且不少于这么多页）都出现的片段
  titleNear: 0.4, titleFail: 0.6, // 站内标题近似：记录线、判错线（二字片段 Jaccard）
  intentNear: 0.5, intentFail: 0.85, // 主关键词相近：记录线、判错线
  orderSame: 5, homeTitleNear: 0.4, // 字面之外：推荐顺序连续同序几位起提醒；首页标题相似度多少起提醒
  crossBrandFail: 0.35, crossBrandWarn: 0.2, // 跨站品牌页
  thinOwn: 60, thinChars: 500, // 内容单薄：去模板后自己的片段不到这么多个，或不含 aside 的正文不到这么多字
};
const group = (k) => (k === 'brand' ? 'brand' : 'article');
const r3 = (n) => +n.toFixed(3);

// 正文口径：<main> 里的段落、列表项、小标题；表格、导航、脚本不计。
// <aside> 里的文字算正文：品牌页的利益披露、文末的“接着读”都包在 aside 里，读者和搜索引擎照样读得到，
// 不能因为换了一层标签就让模板占比变小。另算一份不含 aside 的数字，只作对照。
function blocksOf(mainHtml, { aside = true } = {}) {
  let h = mainHtml.replace(/<table[\s\S]*?<\/table>/gi, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<nav[\s\S]*?<\/nav>/gi, ' ');
  if (!aside) h = h.replace(/<aside[\s\S]*?<\/aside>/gi, ' ');
  return [...h.matchAll(/<(p|li|h[1-4]|summary|dd|figcaption)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => strip(m[2])).filter((t) => t.length >= 12);
}
const PROSE_SCOPE = '<main> 里的段落、列表项、小标题，含 <aside>（利益披露、接着读）；表格、导航、脚本不计';
// 含表格的口径：只作参考，不参与任何判定（阈值和 verdict 仍按上面的正文口径算）。
// 在正文口径之外，把 <main> 里每张表的表题和每一行（一行的单元格文字用空格连起来）也算进去。
// 表格文字接在正文后面，所以这个口径的片段集合包含正文口径的全部片段，两个数可以直接对照。
function tableBlocksOf(mainHtml) {
  const h = mainHtml.replace(/<script[\s\S]*?<\/script>/gi, ' ');
  const out = [];
  for (const t of h.matchAll(/<table[\s\S]*?<\/table>/gi)) {
    for (const m of t[0].matchAll(/<(caption|tr)\b[^>]*>([\s\S]*?)<\/\1>/gi)) { const s = strip(m[2]); if (s) out.push(s); }
  }
  return out;
}
const TABLE_SCOPE = '正文口径的全部文字，加上 <main> 里每张表的表题和每一行的单元格文字；导航、脚本不计。只作参考，不参与判定';

// —— 读取本站页面 ——
const docs = pages.filter((p) => p.kind !== 'util').map((p) => {
  const file = path.join(dist, p.path, 'index.html');
  const d = parse(fs.readFileSync(file, 'utf8'));
  const blocks = blocksOf(d.main), text = blocks.join('\n');
  const noAside = blocksOf(d.main, { aside: false });
  const tableBlocks = tableBlocksOf(d.main);
  return { p, blocks, text, sh: shingles(text, N_INTERNAL), shX: shingles(text, N_EXTERNAL), chars: cjkLen(blocks.join('')), shNoAside: shingles(noAside.join('\n'), N_INTERNAL), charsNoAside: cjkLen(noAside.join('')), shT: shingles([...blocks, ...tableBlocks].join('\n'), N_INTERNAL), tables: (d.main.match(/<table\b/gi) || []).length, tableChars: cjkLen(tableBlocks.join('')) };
});

// —— 1. 站内相似度 ——
// 模板句：同类页面里有四分之一以上都出现的片段（如口径说明、固定的小标题、利益披露），比较前先剔除
const byKind = {};
for (const d of docs) (byKind[group(d.p.kind)] ||= []).push(d);
function markTemplate(list, shKey, ownKey, shareKey) {
  const df = new Map();
  for (const d of list) for (const s of d[shKey]) df.set(s, (df.get(s) || 0) + 1);
  const cut = Math.max(TH.templateMin, Math.ceil(list.length * TH.templateShare));
  for (const d of list) {
    d[ownKey] = new Set([...d[shKey]].filter((s) => df.get(s) < cut));
    d[shareKey] = d[shKey].size ? 1 - d[ownKey].size / d[shKey].size : 0;
  }
}
for (const list of Object.values(byKind)) {
  markTemplate(list, 'sh', 'own', 'templateShare');
  markTemplate(list, 'shNoAside', 'ownNoAside', 'templateShareNoAside');
}
const pairs = [];
for (let i = 0; i < docs.length; i++) for (let j = i + 1; j < docs.length; j++) {
  const a = docs[i], b = docs[j];
  const raw = overlap(a.sh, b.sh), own = overlap(a.own, b.own);
  if (raw.containment < 0.05 && own.containment < 0.05) continue;
  pairs.push({ a: a.p.path, b: b.p.path, kinds: `${a.p.kind}/${b.p.kind}`, raw: r3(raw.containment), own: r3(own.containment), jaccard: r3(own.jaccard), lim: a.p.kind === 'brand' && b.p.kind === 'brand' ? 'brand' : 'article' });
}
pairs.sort((x, y) => y.own - x.own);
for (const p of pairs) {
  const L = LIMIT[p.lim];
  if (p.own >= L.fail) errors.push({ type: '站内重复', msg: `${p.a} 与 ${p.b} 去模板后重合 ${(p.own * 100).toFixed(1)}%，超过 ${L.fail * 100}%` });
  else if (p.own >= L.warn) warnings.push({ type: '站内相似', msg: `${p.a} 与 ${p.b} 去模板后重合 ${(p.own * 100).toFixed(1)}%` });
}
// 内容单薄按不含 aside 的正文判断：披露和“接着读”不能拿来凑字数
const thin = docs.filter((d) => cjkLen([...d.ownNoAside].join('')) / N_INTERNAL < TH.thinOwn || d.charsNoAside < TH.thinChars).map((d) => ({ path: d.p.path, chars: d.charsNoAside }));
for (const t of thin) errors.push({ type: '内容单薄', msg: `${t.path} 的正文段落只有 ${t.chars} 字` });
const avgShare = (key) => Object.fromEntries(Object.entries(byKind).map(([k, l]) => [k, r3(l.reduce((n, d) => n + d[key], 0) / l.length)]));

// 单独报出的两个数字 ①：品牌页去掉共用模板后的两两相似度（全部 C(20,2) 对，不设下限过滤）
const brandDocs = docs.filter((d) => d.p.kind === 'brand');
const bpAll = [];
for (let i = 0; i < brandDocs.length; i++) for (let j = i + 1; j < brandDocs.length; j++) {
  const a = brandDocs[i], b = brandDocs[j];
  const raw = overlap(a.sh, b.sh), own = overlap(a.own, b.own);
  bpAll.push({ a: a.p.path, b: b.p.path, raw: r3(raw.containment), own: r3(own.containment), jaccard: r3(own.jaccard) });
}
bpAll.sort((x, y) => y.own - x.own);
const mid = (v) => (v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : 0);
const ownVals = bpAll.map((x) => x.own).sort((x, y) => x - y), rawVals = bpAll.map((x) => x.raw).sort((x, y) => x - y);
const brandPairs = {
  pages: brandDocs.length, pairs: bpAll.length,
  max: ownVals.at(-1) ?? 0, median: r3(mid(ownVals)), avg: r3(ownVals.reduce((n, x) => n + x, 0) / (ownVals.length || 1)),
  rawMax: rawVals.at(-1) ?? 0, rawMedian: r3(mid(rawVals)),
  atWarn: bpAll.filter((x) => x.own >= LIMIT.brand.warn).length, atFail: bpAll.filter((x) => x.own >= LIMIT.brand.fail).length,
  limits: LIMIT.brand, top: bpAll.slice(0, 10),
  // 只作对照、不参与判定的三项：不去模板就达到两条线的对数，和不去模板重合最高的几对（判定看的是去模板后的 own）
  rawAtWarn: bpAll.filter((x) => x.raw >= LIMIT.brand.warn).length, rawAtFail: bpAll.filter((x) => x.raw >= LIMIT.brand.fail).length,
  rawTop: [...bpAll].sort((x, y) => y.raw - x.raw).slice(0, 10),
};
// 参考数字（不参与判定）：品牌页两两「含表格文字」的重合。
// 同价位对照表、套餐表这类表格在品牌页之间会整行相同，正文口径量不到，这里单独量出来。
// 模板句的剔除办法和正文口径一样（四分之一以上品牌页都出现的片段），所以在 5 个以上品牌页重复的表格行会被当成模板剔掉：
// 这部分重复要看 rawMax / rawMedian（不去模板）和 templateShare（模板占比），不要只看 max。
markTemplate(brandDocs, 'shT', 'ownT', 'templateShareT');
const bptAll = [];
for (let i = 0; i < brandDocs.length; i++) for (let j = i + 1; j < brandDocs.length; j++) {
  const a = brandDocs[i], b = brandDocs[j];
  const raw = overlap(a.shT, b.shT), own = overlap(a.ownT, b.ownT);
  bptAll.push({ a: a.p.path, b: b.p.path, raw: r3(raw.containment), own: r3(own.containment), jaccard: r3(own.jaccard) });
}
const sortedVals = (list, key) => list.map((x) => x[key]).sort((x, y) => x - y);
const ownT = sortedVals(bptAll, 'own'), rawT = sortedVals(bptAll, 'raw');
const shareT = brandDocs.map((d) => d.templateShareT), tblChars = brandDocs.map((d) => d.tableChars).sort((x, y) => x - y);
const brandPairsWithTables = {
  scope: TABLE_SCOPE, usedInVerdict: false,
  pages: brandDocs.length, pairs: bptAll.length,
  // max / median / avg 是去模板后的数，和 brandPairs 的同名字段一一对应；rawMax / rawMedian 是不去模板的
  max: ownT.at(-1) ?? 0, median: r3(mid(ownT)), avg: r3(ownT.reduce((n, x) => n + x, 0) / (ownT.length || 1)),
  rawMax: rawT.at(-1) ?? 0, rawMedian: r3(mid(rawT)),
  // 假如拿品牌页的判定线去量这个口径，会有几对过线。只是对照，不计入 errors / warnings
  refAtWarn: bptAll.filter((x) => x.own >= LIMIT.brand.warn).length, refAtFail: bptAll.filter((x) => x.own >= LIMIT.brand.fail).length,
  refRawAtWarn: bptAll.filter((x) => x.raw >= LIMIT.brand.warn).length, refRawAtFail: bptAll.filter((x) => x.raw >= LIMIT.brand.fail).length,
  limits: LIMIT.brand,
  templateShare: brandDocs.length ? { avg: r3(shareT.reduce((n, x) => n + x, 0) / shareT.length), min: r3(Math.min(...shareT)), max: r3(Math.max(...shareT)) } : null,
  tablesPerPage: brandDocs.length ? { min: Math.min(...brandDocs.map((d) => d.tables)), max: Math.max(...brandDocs.map((d) => d.tables)) } : null,
  tableChars: brandDocs.length ? { min: tblChars[0], median: Math.round(mid(tblChars)), max: tblChars.at(-1) } : null,
  top: [...bptAll].sort((x, y) => y.own - x.own).slice(0, 10),
  rawTop: [...bptAll].sort((x, y) => y.raw - x.raw).slice(0, 10),
};
// 单独报出的两个数字 ②：首页对 /plans/（两页都是 20 家的总览，最容易写成同一页）
const homeDoc = docs.find((d) => d.p.path === '/'), plansDoc = docs.find((d) => d.p.path === '/plans/');
const homeVsPlans = homeDoc && plansDoc ? (() => {
  const raw = overlap(homeDoc.sh, plansDoc.sh), own = overlap(homeDoc.own, plansDoc.own);
  return { a: '/', b: '/plans/', raw: r3(raw.containment), own: r3(own.containment), jaccard: r3(own.jaccard), shared: own.shared, shorter: homeDoc.own.size <= plansDoc.own.size ? '/' : '/plans/', charsHome: homeDoc.chars, charsPlans: plansDoc.chars, tableCharsHome: homeDoc.tableChars, tableCharsPlans: plansDoc.tableChars, limits: LIMIT.article };
})() : null;

const internal = {
  pages: docs.length,
  comparedPairs: (docs.length * (docs.length - 1)) / 2,
  proseScope: PROSE_SCOPE,
  top: pairs.slice(0, 25),
  maxOwn: pairs[0]?.own ?? 0,
  maxByKind: { article: pairs.find((p) => p.lim === 'article')?.own ?? 0, brand: pairs.find((p) => p.lim === 'brand')?.own ?? 0 },
  // templateShare 是把 aside 算进正文的口径（正式口径）；templateShareNoAside 只作对照
  templateShare: avgShare('templateShare'),
  templateShareNoAside: avgShare('templateShareNoAside'),
  brandTemplateRange: brandDocs.length ? { min: r3(Math.min(...brandDocs.map((d) => d.templateShare))), max: r3(Math.max(...brandDocs.map((d) => d.templateShare))) } : null,
  brandPairs, brandPairsWithTables, homeVsPlans,
  proseChars: docs.map((d) => ({ path: d.p.path, kind: d.p.kind, chars: d.chars, tableChars: d.tableChars, templateShare: r3(d.templateShare), templateShareNoAside: r3(d.templateShareNoAside) })),
};

// —— 2. 标题与 H1 的重复 / 近似 ——
const grams = (s) => { const t = s.toLowerCase().replace(/[\s\p{P}\p{S}]/gu, ''); const set = new Set(); for (let i = 0; i + 2 <= t.length; i++) set.add(t.slice(i, i + 2)); return set; };
const titlePairs = [];
const all = pages.filter((p) => p.kind !== 'util');
let exactTitle = 0, exactH1 = 0;
for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
  const a = all[i], b = all[j];
  if (a.title === b.title) { exactTitle++; errors.push({ type: '标题重复', msg: `${a.path} 与 ${b.path} 标题相同` }); }
  if (a.h1 === b.h1) { exactH1++; errors.push({ type: 'H1 重复', msg: `${a.path} 与 ${b.path} H1 相同` }); }
  // 品牌页标题共用同一个句式，只是品牌名和价格不同，属于有意为之，不计入近似
  if (a.kind === 'brand' && b.kind === 'brand') continue;
  const j2 = overlap(grams(a.title), grams(b.title)).jaccard;
  if (j2 >= TH.titleNear) titlePairs.push({ a: a.path, b: b.path, ta: a.title, tb: b.title, jaccard: r3(j2) });
}
titlePairs.sort((x, y) => y.jaccard - x.jaccard);
for (const t of titlePairs) if (t.jaccard >= TH.titleFail) errors.push({ type: '标题近似', msg: `${t.a} 与 ${t.b} 标题相似度 ${t.jaccard}` });
const brandTitles = all.filter((p) => p.kind === 'brand').map((p) => p.title);
const titles = { exactDuplicates: exactTitle, exactH1Duplicates: exactH1, near: titlePairs.slice(0, 15), nearCount: titlePairs.length, brandTitlePattern: brandTitles[0], brandTitlesUnique: new Set(brandTitles).size === brandTitles.length };

// —— 3. 搜索意图重叠 ——
const intentPairs = [];
let sharedKeywordPairs = 0;
for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
  const a = all[i], b = all[j];
  if (a.kind === 'brand' || b.kind === 'brand' || !a.primary || !b.primary) continue;
  const ka = new Set([a.primary, ...a.keywords].map((k) => k.toLowerCase().replace(/\s/g, ''))), kb = new Set([b.primary, ...b.keywords].map((k) => k.toLowerCase().replace(/\s/g, '')));
  const same = [...ka].filter((k) => kb.has(k));
  const prim = overlap(grams(a.primary), grams(b.primary)).jaccard;
  if (same.length) { sharedKeywordPairs++; errors.push({ type: '意图重叠', msg: `${a.path} 与 ${b.path} 共用关键词：${same.join('、')}` }); }
  if (prim >= TH.intentNear) intentPairs.push({ a: a.path, b: b.path, pa: a.primary, pb: b.primary, similarity: r3(prim), ia: a.intent, ib: b.intent });
}
intentPairs.sort((x, y) => y.similarity - x.similarity);
for (const t of intentPairs) if (t.similarity >= TH.intentFail) errors.push({ type: '意图重叠', msg: `${t.a}「${t.pa}」与 ${t.b}「${t.pb}」主关键词几乎相同` });

// —— 4. 跨站抽样 ——
function corpusFromTxt(dir) { return walk(dir, (f) => f.endsWith('.txt')).map((f) => { const text = fs.readFileSync(f, 'utf8'); return { name: path.basename(f), text, sh: shingles(text, N_EXTERNAL) }; }); }
function corpusFromHtml(dir) { return walk(dir, (f) => f.endsWith('.html')).map((f) => { const d = parse(fs.readFileSync(f, 'utf8')); const text = d.mainText.length > 200 ? d.mainText : d.text; return { name: urlOf(dir, f), text, title: d.titles[0] || '', sh: shingles(text, N_EXTERNAL) }; }); }

// 字面之外的两项相似：推荐顺序、首页标题。字面重合低不等于不同质，这两项单独量。
// 推荐顺序：看对方每个页面里，本站推荐顺序的前几位品牌名（含英文名、别名）第一次出现的先后，
// 从第 1 位起连续同序的有几位；取该站最长的一页。品牌名在别处先被提到会让这个数偏小，所以它是下限。
const ranked = brands.filter((b) => b.rankInfo);
const aliasesOf = (b) => [...new Set([b.name, ...String(b.nameEn || '').split(/[\/（）()]/), b.alias].map((s) => String(s || '').trim().toLowerCase()).filter((s) => s.length >= 2))];
const rankAliases = ranked.map(aliasesOf);
function orderPrefix(text) {
  const t = text.toLowerCase();
  let k = 0, last = -1;
  for (const names of rankAliases) {
    const ps = names.map((a) => t.indexOf(a)).filter((i) => i >= 0);
    if (!ps.length) break;
    const p = Math.min(...ps);
    if (p <= last) break;
    last = p; k++;
  }
  return k;
}
const homeTitle = pages.find((p) => p.path === '/')?.title || '';
// 题目相近：本站文章、专题的标题，在对方页面标题里有没有二字片段相似度不低于 0.35 的。只看字面，换了说法的同题查不出来
const TITLE_TWIN = 0.35;
const editorialPages = pages.filter((p) => p.kind === 'article' || p.kind === 'topic');
function titleTwins(theirTitles) {
  const theirs = [...new Set(theirTitles.filter(Boolean))].map((t) => ({ t, g: grams(t) }));
  const out = [];
  for (const p of editorialPages) {
    const g = grams(p.title);
    let best = null;
    for (const x of theirs) { const j = overlap(g, x.g).jaccard; if (j >= TITLE_TWIN && (!best || j > best.jaccard)) best = { path: p.path, title: p.title, theirs: x.t, jaccard: r3(j) }; }
    if (best) out.push(best);
  }
  return out.sort((a, b) => b.jaccard - a.jaccard);
}
function beyondText(label, kind, corpus, theirHomeTitle, theirTitles) {
  let best = { prefix: 0, page: null };
  for (const c of corpus) { const k = orderPrefix(c.text || ''); if (k > best.prefix) best = { prefix: k, page: c.name }; }
  const twins = titleTwins(theirTitles);
  return { label, kind, orderPrefix: best.prefix, orderPage: best.page, rankedCount: ranked.length, homeTitle: theirHomeTitle || null, titleJaccard: theirHomeTitle ? r3(overlap(grams(homeTitle), grams(theirHomeTitle)).jaccard) : null, theirTitles: new Set(theirTitles.filter(Boolean)).size, titleTwinCount: twins.length, titleTwins: twins.slice(0, 12) };
}
const beyond = [];
function compare(label, kind, corpus) {
  const union = new Set();
  for (const c of corpus) for (const s of c.sh) union.add(s);
  const rows = docs.map((d) => {
    let shared = 0; const hits = [];
    for (const s of d.shX) if (union.has(s)) { shared++; if (hits.length < 400) hits.push(s); }
    return { path: d.p.path, kind: d.p.kind, containment: d.shX.size ? +(shared / d.shX.size).toFixed(4) : 0, shared, sample: hits };
  }).sort((a, b) => b.containment - a.containment);
  // 找出重合片段在本站原文里的样子，便于人工判断是事实字段还是抄写
  const snippets = [];
  for (const r of rows.slice(0, 3)) {
    if (r.containment < 0.03) continue;
    const d = docs.find((x) => x.p.path === r.path);
    const hit = new Set(r.sample);
    for (const b of d.blocks) { const sb = shingles(b, N_EXTERNAL); if (!sb.size) continue; let n = 0; for (const s of sb) if (hit.has(s)) n++; if (n / sb.size >= 0.6 && snippets.length < 6) snippets.push({ path: r.path, text: b.slice(0, 90) }); }
  }
  const by = (k) => rows.filter((r) => (k === 'brand' ? r.kind === 'brand' : r.kind !== 'brand'));
  const max = (l) => (l.length ? l[0].containment : 0);
  const avg = (l) => (l.length ? +(l.reduce((n, r) => n + r.containment, 0) / l.length).toFixed(4) : 0);
  return { label, kind, pagesInCorpus: corpus.length, maxEditorial: max(by('other')), avgEditorial: avg(by('other')), maxBrand: max(by('brand')), avgBrand: avg(by('brand')), top: rows.slice(0, 8).map(({ sample, ...r }) => r), snippets };
}
const reasonText = (r) => (/ENOTFOUND/i.test(r) ? '域名解析失败（ENOTFOUND）' : /超时|timeout|ETIMEDOUT/i.test(r) ? '线上抓取超时' : r);
const status = readJson(rel('data', 'competitors', 'status.json'), { results: [] });
// 本机上的兄弟站点构建产物（同一位站长的其他站，素材同源，最容易撞内容）
const siblingRoot = path.resolve(rel(), '..');
const siblings = fs.readdirSync(siblingRoot).filter((name) => name !== path.basename(rel()) && fs.existsSync(path.join(siblingRoot, name, 'dist')));
const cross = [];
for (const host of SITES) {
  const st = status.results.find((r) => r.host === host);
  const dir = rel('data', 'competitors', host);
  const corpus = fs.existsSync(dir) ? corpusFromTxt(dir) : [];
  if (!st || !st.reachable || !corpus.length) {
    // 线上版本没有比到。本机有同名的构建产物时另行比对，但那不是线上版本，不能互相替代
    cross.push({ label: host, kind: 'remote', checked: false, status: '未完成比对', reason: reasonText(st ? st.reason || '无法访问' : '没有运行抓取脚本'), sitemapUrls: null, localStandIn: siblings.includes(host) });
    continue;
  }
  cross.push({ ...compare(host, 'remote', corpus), checked: true, status: '已比对', sitemapUrls: st.sitemapUrls, coverage: st.sitemapUrls ? +(corpus.length / st.sitemapUrls).toFixed(2) : null });
  const b = beyondText(host, 'remote', corpus, st.list?.[0]?.title, (st.list || []).map((x) => x.title));
  beyond.push({ ...b, orderPage: st.list?.find((x) => x.file === b.orderPage)?.url || b.orderPage });
}
for (const name of siblings) {
  const corpus = corpusFromHtml(path.join(siblingRoot, name, 'dist'));
  if (!corpus.length) continue;
  cross.push({ ...compare(`本机构建产物：${name}`, 'local', corpus), checked: true, status: '已比对（本机构建产物，不是线上版本）' });
  // 首页取路径最短的那个 index.html（有的站把几种构建放在 dist 的子目录里）
  const home = corpus.filter((c) => c.name.endsWith('/')).sort((a, b) => a.name.length - b.name.length)[0];
  beyond.push(beyondText(`本机构建产物：${name}`, 'local', corpus, home?.title, corpus.map((c) => c.title)));
}
beyond.sort((x, y) => y.orderPrefix - x.orderPrefix || (y.titleJaccard ?? 0) - (x.titleJaccard ?? 0));
// 对照对象分两种，计数时分开写：线上抓到的指定站点（remote）和本机的构建产物（local，不是线上版本）。
// 没抓到的指定站点不在 beyond 里，提醒里要写明它们不在统计内
const beyondRemote = beyond.filter((x) => x.kind === 'remote'), beyondLocal = beyond.filter((x) => x.kind === 'local');
const notCompared = SITES.length - beyondRemote.length;
const splitCount = (list) => `已比对的 ${beyondRemote.length} 个指定站点里 ${list.filter((x) => x.kind === 'remote').length} 个${beyondLocal.length ? `、本机构建产物 ${beyondLocal.length} 个里 ${list.filter((x) => x.kind === 'local').length} 个` : ''}`;
const notComparedNote = notCompared > 0 ? `另有 ${notCompared} 个指定站点未完成比对，不在统计内。` : '';
const sameOrderSites = beyond.filter((x) => x.orderPrefix >= TH.orderSame);
if (sameOrderSites.length) warnings.push({ type: '顺序相同', msg: `本站推荐顺序的前几位，与${splitCount(sameOrderSites)}连续同序 ${TH.orderSame} 位以上：${sameOrderSites.map((x) => `${x.label} 前 ${x.orderPrefix} 位`).join('、')}。${notComparedNote}顺序由站长指定，这里只如实记录；字面重合低不代表读者看到的名单不同` });
const nearTitleSites = beyond.filter((x) => (x.titleJaccard ?? 0) >= TH.homeTitleNear);
if (nearTitleSites.length) warnings.push({ type: '首页标题相近', msg: `首页标题与${splitCount(nearTitleSites)}的首页标题相似度不低于 ${TH.homeTitleNear}：${nearTitleSites.map((x) => `${x.label} ${x.titleJaccard}`).join('、')}。${notComparedNote}首页标题是站长写死的，这里只如实记录` });
// 来源资料本身：衡量页面正文在多大程度上是照抄资料原文
const mdCorpus = walk(rel('sources', 'brands'), (f) => f.endsWith('.md')).map((f) => ({ name: path.basename(f), sh: shingles(strip(fs.readFileSync(f, 'utf8').replace(/[|#*>`-]/g, ' ')), N_EXTERNAL) }));
const source = compare('来源资料（20 份品牌 MD）', 'source', mdCorpus);

for (const c of cross.filter((x) => x.checked)) {
  if (c.maxEditorial >= LIMIT.cross.fail) errors.push({ type: '跨站重复', msg: `与 ${c.label} 比较，${c.top.find((t) => t.kind !== 'brand')?.path} 的正文重合 ${(c.maxEditorial * 100).toFixed(1)}%` });
  else if (c.maxEditorial >= LIMIT.cross.warn) warnings.push({ type: '跨站相似', msg: `与 ${c.label} 比较，文章与专题页最高重合 ${(c.maxEditorial * 100).toFixed(1)}%` });
  if (c.maxBrand >= TH.crossBrandFail) errors.push({ type: '跨站重复', msg: `与 ${c.label} 比较，品牌页最高重合 ${(c.maxBrand * 100).toFixed(1)}%（${c.top.find((t) => t.kind === 'brand')?.path}）` });
  else if (c.maxBrand >= TH.crossBrandWarn) warnings.push({ type: '跨站相似', msg: `与 ${c.label} 比较，品牌页最高重合 ${(c.maxBrand * 100).toFixed(1)}%（${c.top.find((t) => t.kind === 'brand')?.path}），多为同源资料里的事实字段` });
}
const unchecked = cross.filter((c) => !c.checked);
for (const u of unchecked) warnings.push({ type: '未完成比对', msg: `${u.label}：${u.reason}。这个站点的线上版本没有比对，不能视为没有重复${u.localStandIn ? '（本机有它的构建产物，已另行比对，但那不是线上版本）' : ''}` });

const verdict = errors.length ? '未通过' : unchecked.length ? `部分完成（${unchecked.length} 个站点未完成比对）` : '已比对的范围内通过';
writeJson(OUT, {
  generated: new Date().toISOString(),
  dist: path.relative(ROOT, dist).split(path.sep).join('/') || '.',
  verdict,
  // 这份检查的边界，报告里要原样说明
  scope: { sites: SITES.length, checkedSites: cross.filter((c) => c.kind === 'remote' && c.checked).length, uncheckedSites: unchecked.map((u) => ({ label: u.label, reason: u.reason, localStandIn: u.localStandIn })), localBuilds: cross.filter((c) => c.kind === 'local' && c.checked).length, note: `只比了指定的 ${SITES.length} 个站点里比到的 ${cross.filter((c) => c.kind === 'remote' && c.checked).length} 个，加本机兄弟站点的构建产物 ${cross.filter((c) => c.kind === 'local' && c.checked).length} 个（不是它们的线上版本）；只比字面重合，不是全网查重，也不做语义判断` },
  limits: LIMIT, thresholds: TH, shingle: { internal: N_INTERNAL, external: N_EXTERNAL }, internal, titles, intent: { near: intentPairs.slice(0, 15), nearCount: intentPairs.length, sharedKeywordPairs }, cross, source,
  // 字面之外：推荐顺序与首页标题和别站有多像（orderPrefix 是下限，算法见脚本注释）
  beyondText: { rankedCount: ranked.length, homeTitle, titleTwinThreshold: TITLE_TWIN, editorialPages: editorialPages.length, sites: beyond },
  fetched: status.fetched || null, errors, warnings,
});

const pc = (n, d = 1) => (n * 100).toFixed(d) + '%';
console.log(`站内：${internal.pages} 个页面，两两比较 ${internal.comparedPairs} 对。去模板后最高重合：文章与专题 ${pc(internal.maxByKind.article)}，品牌页之间 ${pc(internal.maxByKind.brand)}`);
console.log(`模板句占比（aside 算正文）：文章与专题 ${pc(internal.templateShare.article)}，品牌页 ${pc(internal.templateShare.brand)}｜对照（不含 aside）：文章与专题 ${pc(internal.templateShareNoAside.article)}，品牌页 ${pc(internal.templateShareNoAside.brand)}`);
console.log(`品牌页两两相似度（去共用模板后，${brandPairs.pairs} 对）：最高 ${pc(brandPairs.max)}（${brandPairs.top[0]?.a} 与 ${brandPairs.top[0]?.b}），中位数 ${pc(brandPairs.median)}，平均 ${pc(brandPairs.avg)}；达到提醒线 ${pc(LIMIT.brand.warn, 0)} 的 ${brandPairs.atWarn} 对，达到判错线 ${pc(LIMIT.brand.fail, 0)} 的 ${brandPairs.atFail} 对`);
console.log(`参考（不参与判定）：品牌页两两含表格文字的重合，去模板后最高 ${pc(brandPairsWithTables.max)}（${brandPairsWithTables.top[0]?.a} 与 ${brandPairsWithTables.top[0]?.b}）、中位数 ${pc(brandPairsWithTables.median)}；不去模板最高 ${pc(brandPairsWithTables.rawMax)}（${brandPairsWithTables.rawTop[0]?.a} 与 ${brandPairsWithTables.rawTop[0]?.b}）、中位数 ${pc(brandPairsWithTables.rawMedian)}；含表格后模板句平均占 ${pc(brandPairsWithTables.templateShare?.avg ?? 0)}。正文口径（不计表格）对应的数：去模板后最高 ${pc(brandPairs.max)}、不去模板最高 ${pc(brandPairs.rawMax)}`);
if (homeVsPlans) console.log(`首页对 /plans/：原始重合 ${pc(homeVsPlans.raw)}，去模板后 ${pc(homeVsPlans.own)}（提醒线 ${pc(LIMIT.article.warn, 0)}，判错线 ${pc(LIMIT.article.fail, 0)}）`);
console.log(`标题：完全重复 ${exactTitle} 组，近似（≥${TH.titleNear}）${titlePairs.length} 组；主关键词相近（≥${TH.intentNear}）${intentPairs.length} 组`);
for (const c of cross) console.log(c.checked ? `跨站 ${c.label}：比对 ${c.pagesInCorpus} 页${c.sitemapUrls ? `（站点地图 ${c.sitemapUrls} 个网址）` : ''}｜文章与专题最高 ${pc(c.maxEditorial)}、平均 ${pc(c.avgEditorial, 2)}｜品牌页最高 ${pc(c.maxBrand)}、平均 ${pc(c.avgBrand, 2)}` : `跨站 ${c.label}：未完成比对（${c.reason}）`);
console.log(`来源资料：文章与专题最高 ${pc(source.maxEditorial)}｜品牌页最高 ${pc(source.maxBrand)}、平均 ${pc(source.avgBrand, 2)}`);
console.log(`字面之外：推荐顺序前 ${ranked.length} 位里，与各对照对象从第 1 位起连续同序的位数：${beyond.map((x) => `${x.label} ${x.orderPrefix}`).join('、') || '（没有可比的对象）'}`);
console.log(`首页标题相似度（二字片段 Jaccard）：${beyond.filter((x) => x.titleJaccard != null).map((x) => `${x.label} ${x.titleJaccard}`).join('、') || '（没有可比的对象）'}`);
console.log(`题目相近（本站 ${editorialPages.length} 篇文章与专题里，标题与对方某页标题相似度 ≥ ${TITLE_TWIN} 的篇数）：${beyond.map((x) => `${x.label} ${x.titleTwinCount}`).join('、') || '（没有可比的对象）'}`);
if (warnings.length) { console.log(`\n提醒 ${warnings.length} 条：`); warnings.slice(0, 40).forEach((w) => console.log(`  · [${w.type}] ${w.msg}`)); }
if (errors.length) { console.log(`\n错误 ${errors.length} 条：`); errors.slice(0, 40).forEach((e) => console.log(`  ✗ [${e.type}] ${e.msg}`)); }
console.log(`\n结论：${verdict}。范围：${SITES.length} 个指定站点里 ${SITES.length - unchecked.length} 个完成比对${unchecked.length ? `，${unchecked.map((u) => u.label).join('、')} 未完成比对` : ''}；不是全网查重。`);
process.exit(errors.length ? 1 : 0);
