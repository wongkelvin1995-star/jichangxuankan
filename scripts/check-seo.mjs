// SEO 验收：逐页检查构建产物。dist 必检，按 site.config.mjs 的模式选检查方式：
//   预览模式（默认）按预览规则查（noindex、不出 canonical、robots 禁抓）；
//   SITE_MODE=production 构建出来的 dist 按正式规则查，域名用 PUBLIC_ORIGIN。
// 正式模式演练产物（dist-prod-sim，占位域名）存在时一并检查。
// 用法：node scripts/check-seo.mjs        出错时退出码为 1，结果写入 reports/.data/seo.json
//   --accept            把当前各页的正文指纹记为新的基线（data/page-fingerprints.json）
//   --dist <目录>       改查指定的构建目录（此时不查 dist-prod-sim）
//   --out <文件>        结果写到别处，不覆盖 reports/.data/seo.json
//   --baseline <文件>   指纹基线文件的位置
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, rel, walk, urlOf, parse, strip, cjkLen, writeJson, readJson, bigrams, overlap } from './lib/html.mjs';
import { pages, pageByPath } from '../src/lib/registry.mjs';
import { brands, daysBetween } from '../src/lib/data.mjs';
import { site } from '../site.config.mjs';

const argv = process.argv.slice(2);
const arg = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const ACCEPT = argv.includes('--accept');
const at = (p) => path.resolve(ROOT, p);
// 演练产物（scripts/build-prod-sim.mjs）固定用的占位域名
const SIM_ORIGIN = 'https://www.prod-sim.example';
// 用本地日期：toISOString 是 UTC，北京时间凌晨到早上 8 点之间会比本地日期少一天
const today = ((d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)(new Date());
const errors = [], warnings = [];
const err = (scope, url, msg) => errors.push({ scope, url, msg });
const warn = (scope, url, msg) => warnings.push({ scope, url, msg });
const MIN_TEXT = { home: 1500, topic: 900, article: 900, brand: 900, tool: 500, util: 300 };
const VAGUE = /^(点击这里|点这里|这里|更多|查看更多|了解更多|详情|链接|click here|here|more)$/i;
const BANNED_SCHEMA = /"@type":\s*"(AggregateRating|Rating|Review)"/;

// mode：'preview' 或 'prod'。origin：正式模式下 canonical、sitemap、robots 应该用的域名。sim：是否占位域名的演练产物。
function checkDist(dir, mode, { origin = '', sim = false } = {}) {
  const dist = at(dir);
  const scope = mode === 'prod' ? (sim ? '正式演练' : '正式') : '预览';
  const PROD_ORIGIN = origin;
  // 真实域名的正式产物：验证码和密钥留空时页面不会输出对应内容。Bing 也可以用 DNS 或文件验证，所以只提醒、不算错
  const needBing = sim || !!site.bingVerification;
  const needKey = sim || !!site.indexNowKey;
  if (mode === 'prod' && !needBing) warn(scope, '-', 'BING_VERIFICATION 为空，页面没有输出 msvalidate.01 验证标签；如果不是用 DNS 或文件方式验证，上线前要补上');
  if (mode === 'prod' && !needKey) warn(scope, '-', 'INDEXNOW_KEY 为空，没有生成 IndexNow 密钥文件，npm run indexnow 无法提交');
  const files = walk(dist, (f) => f.endsWith('.html'));
  const docs = new Map(files.map((f) => [urlOf(dist, f), { file: f, ...parse(fs.readFileSync(f, 'utf8')), bytes: fs.statSync(f).size }]));
  const exists = (u) => { const clean = u.split('#')[0].split('?')[0]; return docs.has(clean) || fs.existsSync(path.join(dist, clean)); };
  const inbound = new Map([...docs.keys()].map((u) => [u, new Set()]));
  const seen = { title: new Map(), desc: new Map(), h1: new Map() };
  const stat = { pages: docs.size, internalLinks: 0, externalLinks: 0, affiliateLinks: 0, images: 0, jsonld: 0, hashLinks: 0 };

  // 1. 登记表里的每个页面都必须有产物
  for (const p of pages) if (!docs.has(p.path)) err(scope, p.path, '登记的页面没有生成');
  // 产物里不应有登记表之外的可索引页面
  for (const u of docs.keys()) if (!pageByPath[u] && u !== '/404.html') err(scope, u, '产物里有未登记的页面');

  for (const [u, d] of docs) {
    const p = pageByPath[u];
    const is404 = u === '/404.html';
    // 2. 标题、描述、H1
    if (d.titles.length !== 1) err(scope, u, `<title> 数量为 ${d.titles.length}`);
    const title = d.titles[0] || '';
    if (p && !title.startsWith(p.title)) err(scope, u, '标题与登记表不一致');
    if (cjkLen(title) > 62) warn(scope, u, `标题偏长（${cjkLen(title)} 字），搜索结果里可能被截断`);
    if (cjkLen(title) < 10) err(scope, u, '标题过短');
    if (!d.description) err(scope, u, '缺少 description');
    else if (!is404) { const n = cjkLen(d.description); if (n < 45 || n > 130) warn(scope, u, `description 长度 ${n} 字，建议 45–130`); }
    const h1 = d.headings.filter((h) => h.level === 1);
    if (h1.length !== 1) err(scope, u, `H1 数量为 ${h1.length}`);
    if (p && h1[0] && h1[0].text !== p.h1) err(scope, u, `H1「${h1[0].text}」与登记表「${p.h1}」不一致`);
    let prev = 1;
    for (const h of d.headings) { if (h.level > prev + 1) { warn(scope, u, `标题层级从 H${prev} 跳到 H${h.level}：「${h.text.slice(0, 20)}」`); break; } prev = h.level; }
    if (d.lang !== 'zh-CN') err(scope, u, `html lang 为 ${d.lang}`);
    if (!is404) for (const [k, v] of [['title', title], ['desc', d.description], ['h1', h1[0]?.text]]) { if (!v) continue; if (seen[k].has(v)) err(scope, u, `${k} 与 ${seen[k].get(v)} 重复`); else seen[k].set(v, u); }

    // 3. robots 与 canonical
    if (mode === 'preview') {
      if (!/noindex/.test(d.robots || '')) err(scope, u, '预览模式必须 noindex');
      if (d.canonical.length) err(scope, u, '预览模式不应输出 canonical');
      if (d.meta('og:url')) err(scope, u, '预览模式不应输出 og:url');
    } else if (is404) {
      if (!/noindex/.test(d.robots || '')) err(scope, u, '404 页必须 noindex');
      if (d.canonical.length) err(scope, u, '404 页不应有 canonical');
    } else {
      if (/noindex/.test(d.robots || '')) err(scope, u, '正式模式下页面被 noindex');
      if (d.canonical.length !== 1) err(scope, u, `canonical 数量为 ${d.canonical.length}`);
      else if (d.canonical[0] !== PROD_ORIGIN + u) err(scope, u, `canonical 为 ${d.canonical[0]}`);
      if (d.meta('og:url') !== PROD_ORIGIN + u) err(scope, u, 'og:url 与 canonical 不一致');
      if (!d.meta('og:image')) err(scope, u, '缺少 og:image');
      if (needBing && !d.meta('msvalidate.01')) err(scope, u, '缺少 Bing 验证标签');
    }
    for (const k of ['og:title', 'og:description', 'og:type', 'og:site_name', 'twitter:card']) if (!d.meta(k)) err(scope, u, `缺少 ${k}`);
    const raw = fs.readFileSync(d.file, 'utf8');
    if (raw.includes('preview.invalid')) err(scope, u, '页面里出现了占位域名 preview.invalid');
    if (!sim && /https?:\/\/[^"'\s<]*prod-sim\.example/.test(raw)) err(scope, u, `${scope}产物里出现了演练域名`);

    // 4. 结构化数据
    if (!is404) {
      if (d.jsonld.length !== 1) err(scope, u, `JSON-LD 块数量为 ${d.jsonld.length}`);
      for (const j of d.jsonld) {
        if (j.__error) { err(scope, u, 'JSON-LD 解析失败：' + j.__error); continue; }
        stat.jsonld++;
        const types = (j['@graph'] || []).map((x) => x['@type']);
        for (const t of ['Organization', 'WebSite', 'WebPage']) if (!types.includes(t)) err(scope, u, `JSON-LD 缺少 ${t}`);
        if (u !== '/' && !types.includes('BreadcrumbList')) err(scope, u, 'JSON-LD 缺少 BreadcrumbList');
        if (p?.kind === 'article' && !types.includes('BlogPosting')) err(scope, u, '文章页缺少 BlogPosting');
        if (p?.kind === 'topic' && !types.includes('Article')) err(scope, u, '专题页缺少 Article');
        if (types.includes('FAQPage') && !/<details/.test(d.main)) err(scope, u, '有 FAQPage 标记但页面上没有可见的问答');
        const s = JSON.stringify(j);
        if (BANNED_SCHEMA.test(s)) err(scope, u, 'JSON-LD 里出现了评分或评价类型');
        if (mode === 'preview' && /"(url|@id|item)":"https?:/.test(s)) err(scope, u, '预览模式的 JSON-LD 里出现了绝对地址');
      }
    }

    // 5. 图片
    for (const img of d.imgs) {
      stat.images++;
      if (img.alt == null) err(scope, u, `图片缺少 alt：${img.src}`);
      if (!img.width || !img.height) err(scope, u, `图片缺少宽高：${img.src}`);
      if (img.src?.startsWith('/') && !exists(img.src)) err(scope, u, `图片文件不存在：${img.src}`);
    }

    // 6. 链接
    const anchorsTo = new Map();
    for (const a of d.links) {
      if (a.href == null) { err(scope, u, `<a> 没有 href：「${a.text.slice(0, 20)}」`); continue; }
      if (/^(mailto:|tel:)/.test(a.href)) continue;
      const label = a.text || a.aria;
      if (!label) err(scope, u, `链接没有可读文字：${a.href}`);
      else if (VAGUE.test(label.trim())) err(scope, u, `链接文字无意义：「${label}」→ ${a.href}`);
      if (/^https?:\/\//.test(a.href)) {
        stat.externalLinks++;
        const rels = a.rel.split(/\s+/);
        if (!rels.includes('nofollow') || !rels.includes('sponsored')) err(scope, u, `外链缺少 sponsored nofollow：${a.href}`);
        else stat.affiliateLinks++;
        if (a.target === '_blank' && !rels.includes('noopener')) err(scope, u, `新窗口外链缺少 noopener：${a.href}`);
        if (!/推广链接/.test(label)) err(scope, u, `推广链接没有标注：${a.href}`);
        continue;
      }
      // 带 = 的片段是工具页的状态参数（如 #a=x&b=y），不是锚点
      if (a.href.startsWith('#')) { stat.hashLinks++; if (a.href.length > 1 && !/[=&]/.test(a.href) && !d.ids.has(a.href.slice(1))) err(scope, u, `页内锚点不存在：${a.href}`); continue; }
      if (!a.href.startsWith('/')) { err(scope, u, `站内链接不是以 / 开头：${a.href}`); continue; }
      stat.internalLinks++;
      const [pathPart, hash] = a.href.split('#');
      if (!exists(pathPart)) { err(scope, u, `死链：${a.href}`); continue; }
      if (!/\.[a-z0-9]+$/i.test(pathPart) && !pathPart.endsWith('/')) err(scope, u, `站内链接缺少结尾斜杠：${a.href}`);
      const target = docs.get(pathPart);
      if (hash && target && !/[=&]/.test(hash) && !target.ids.has(decodeURIComponent(hash))) err(scope, u, `锚点在目标页不存在：${a.href}`);
      if (target && pathPart !== u) inbound.get(pathPart).add(u);
      // 表格里每行链接到品牌页属于正常的表格导航，只统计正文段落里的重复
      if (a.inProse && target && pathPart !== u) { const k = pathPart; (anchorsTo.get(k) || anchorsTo.set(k, []).get(k)).push(label); }
    }
    // 同一页正文里用完全相同的文字反复链接同一目标（机械内链）
    for (const [t, labels] of anchorsTo) { const c = {}; labels.forEach((l) => (c[l] = (c[l] || 0) + 1)); for (const [l, n] of Object.entries(c)) if (n >= 4) warn(scope, u, `正文里用同样的文字「${l.slice(0, 16)}」链接 ${t} 共 ${n} 次`); }

    // 7. 正文量与首屏 HTML
    if (p) { const n = cjkLen(d.mainText); if (n < MIN_TEXT[p.kind]) err(scope, u, `正文只有 ${n} 字，低于该类页面的下限 ${MIN_TEXT[p.kind]}`); d.textLen = n; }
    // 成品文字里的禁用写法。源码断言（sitewide.test.mjs）拦不住由数据拼出来的句子（「是 ${n} 家」而 n 恰好为 0），这里看生成后的正文。
    for (const [re, why] of [
      [/(?:是|有)\s*0\s*(?:家|档|份|条)/, '零的时候换一种写法（「N 家都没有写明…」）'],
      [/没有一家/, '改成写明家数的说法'],
      [/待站长补充/, '写给站长看的话不上页面'],
      [/undefined|NaN|\[object /, '模板里有没算出来的值'],
    ]) { const m = (d.mainText || '').match(re); if (m) err(scope, u, `正文里出现「${m[0]}」：${why}`); }
    if (p?.primary && p.kind !== 'brand') {
      const hay = (title + ' ' + (h1[0]?.text || '') + ' ' + d.description).replace(/\s/g, '').toLowerCase();
      const key = p.primary.replace(/\s/g, '').toLowerCase();
      const hit = hay.includes(key) || overlap(bigrams(key), bigrams(hay)).containment >= 0.6;
      if (!hit) warn(scope, u, `主关键词「${p.primary}」没有出现在标题、H1 或描述里`);
    }
  }
  // 首页核心内容必须在初始 HTML 里（不依赖脚本）
  const home = docs.get('/');
  if (home) {
    for (const b of brands) if (!home.mainText.includes(b.name)) err(scope, '/', `首页初始 HTML 里没有品牌「${b.name}」`);
    for (const id of ['intro', 'pick', 'brands', 'yearly', 'compare', 'checks', 'evidence', 'topics', 'reading', 'changes', 'faq', 'editor', 'source']) if (!home.ids.has(id)) err(scope, '/', `首页缺少模块 #${id}`);
  }

  // 8. 孤立页与点击深度
  for (const [u, from] of inbound) if (u !== '/' && u !== '/404.html' && from.size === 0) err(scope, u, '孤立页：没有任何站内链接指向它');
  const depth = new Map([['/', 0]]);
  const queue = ['/'];
  while (queue.length) {
    const cur = queue.shift();
    for (const a of docs.get(cur)?.links || []) {
      const t = (a.href || '').split('#')[0];
      if (t.startsWith('/') && docs.has(t) && !depth.has(t)) { depth.set(t, depth.get(cur) + 1); queue.push(t); }
    }
  }
  for (const p of pages) { const dd = depth.get(p.path); if (dd == null) err(scope, p.path, '从首页点不到这个页面'); else if (dd > 3) err(scope, p.path, `点击深度 ${dd}，超过 3`); }
  const depthDist = {}; for (const p of pages) { const dd = depth.get(p.path); depthDist[dd] = (depthDist[dd] || 0) + 1; }
  const inboundList = pages.map((p) => ({ path: p.path, kind: p.kind, inbound: inbound.get(p.path)?.size ?? 0, depth: depth.get(p.path) ?? null, textLen: docs.get(p.path)?.textLen ?? 0 }));
  for (const x of inboundList) if (x.path !== '/' && x.inbound < 3) warn(scope, x.path, `只有 ${x.inbound} 个页面链接到它`);

  // 9. robots.txt、sitemap.xml、rss.xml、IndexNow 密钥文件、_headers
  const read = (f) => (fs.existsSync(path.join(dist, f)) ? fs.readFileSync(path.join(dist, f), 'utf8') : null);
  const robots = read('robots.txt'), sitemap = read('sitemap.xml'), rss = read('rss.xml'), headers = read('_headers');
  if (!robots) err(scope, '/robots.txt', '缺少 robots.txt');
  if (!sitemap) err(scope, '/sitemap.xml', '缺少 sitemap.xml');
  if (!rss) err(scope, '/rss.xml', '缺少 rss.xml');
  if (!headers) err(scope, '/_headers', '缺少 _headers');
  const locs = sitemap ? [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]) : [];
  if (mode === 'preview') {
    if (robots && !/Disallow:\s*\/\s*$/m.test(robots)) err(scope, '/robots.txt', '预览模式必须 Disallow: /');
    if (locs.length) err(scope, '/sitemap.xml', '预览模式的站点地图不应包含网址');
    if (headers && !/X-Robots-Tag:\s*noindex/.test(headers)) err(scope, '/_headers', '预览模式缺少 X-Robots-Tag');
    if (rss && /<link>https?:/.test(rss)) err(scope, '/rss.xml', '预览模式的 RSS 里出现了绝对地址');
  } else {
    if (robots && (/Disallow:\s*\/\s*$/m.test(robots) || !robots.includes(`Sitemap: ${PROD_ORIGIN}/sitemap.xml`))) err(scope, '/robots.txt', '正式模式 robots 不正确');
    const want = new Set(pages.map((p) => PROD_ORIGIN + p.path));
    for (const l of locs) if (!want.has(l)) err(scope, '/sitemap.xml', `站点地图里有非规范地址：${l}`);
    for (const w of want) if (!locs.includes(w)) err(scope, '/sitemap.xml', `站点地图缺少：${w}`);
    if (new Set(locs).size !== locs.length) err(scope, '/sitemap.xml', '站点地图里有重复地址');
    if (locs.some((l) => /404/.test(l))) err(scope, '/sitemap.xml', '站点地图包含 404 页');
    const lastmods = sitemap ? [...sitemap.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]) : [];
    if (lastmods.length !== locs.length || lastmods.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d) || d > today)) err(scope, '/sitemap.xml', 'lastmod 缺失、格式错误或晚于今天');
    if (headers && /X-Robots-Tag/.test(headers)) err(scope, '/_headers', '正式模式不应有 X-Robots-Tag');
    const keyFiles = walk(dist, (f) => /^[A-Za-z0-9-]{8,128}\.txt$/.test(path.basename(f)) && path.basename(f) !== 'robots.txt');
    if (needKey) {
      if (keyFiles.length !== 1) err(scope, '/{key}.txt', `IndexNow 密钥文件数量为 ${keyFiles.length}`);
      else if (fs.readFileSync(keyFiles[0], 'utf8').trim() !== path.basename(keyFiles[0], '.txt')) err(scope, '/{key}.txt', 'IndexNow 密钥文件内容与文件名不一致');
    }
  }
  if (rss) { const items = (rss.match(/<item>/g) || []).length; const want = pages.filter((p) => p.kind === 'article' || p.kind === 'topic').length; if (items !== want) err(scope, '/rss.xml', `RSS 条目 ${items} 个，应为 ${want}`); }
  if (!fs.existsSync(path.join(dist, 'favicon.svg'))) err(scope, '/favicon.svg', '缺少 favicon');
  if (!fs.existsSync(path.join(dist, '404.html'))) err(scope, '/404.html', '缺少 404 页');

  return { result: { dir, mode, sim, origin, stat, depthDist, inboundList, sitemapUrls: locs.length }, docs };
}

// —— 关键词布局：一个关键词只归属一个页面 ——
const norm = (s) => s.replace(/\s/g, '').toLowerCase();
// 必须有归属页的分级关键词
const NEED = {
  'S+': ['机场推荐', '2027机场推荐', '机场推荐2027', '2026机场推荐', '2026-2027机场推荐'],
  S: ['VPN', 'VPN推荐', 'Clash', 'Clash机场', 'Clash机场推荐', 'Clash订阅', 'Shadowrocket', 'Shadowrocket机场', 'Shadowrocket机场推荐', '小火箭机场推荐'],
  A: ['稳定机场推荐', '便宜机场推荐', '性价比机场推荐', '好用机场推荐', '高端机场推荐', '优质机场推荐', '机场排行榜', '机场排名', '机场测评', '机场评分', '机场对比', '机场套餐', '机场价格', '机场订阅', 'VPN机场', '梯子推荐', '稳定梯子推荐', '科学上网工具'],
};
function checkKeywords() {
  const owner = new Map();
  const dup = [];
  for (const p of pages) for (const k of new Set([p.primary, ...(p.keywords || [])].filter(Boolean))) {
    const key = norm(k);
    if (owner.has(key)) dup.push({ keyword: k, a: owner.get(key), b: p.path }); else owner.set(key, p.path);
  }
  for (const d of dup) err('关键词', d.b, `关键词「${d.keyword}」同时归属 ${d.a} 和 ${d.b}`);
  const map = [];
  for (const [tier, list] of Object.entries(NEED)) for (const k of list) {
    const o = owner.get(norm(k));
    if (!o) err('关键词', '-', `${tier} 级关键词「${k}」没有对应页面`);
    map.push({ tier, keyword: k, path: o ?? null });
  }
  return { map, duplicates: dup, total: owner.size };
}

// —— 关键词落地：登记给某页的词，要真的写在那一页上 ——
// 范围：标题、H1、description，加上 H1 之后到「接着读」之前的正文。比较时去掉空白、不分大小写，要求连续出现。
// 目前只提醒不报错：清单写进 seo.json 的 keywordCoverage，逐条处理（写进页面，或从登记表删掉）之后再考虑升级为错误。
function checkKeywordCoverage(docs) {
  const tierOf = new Map(Object.entries(NEED).flatMap(([tier, list]) => list.map((k) => [norm(k), tier])));
  const missing = [];
  let total = 0;
  for (const p of pages) {
    const d = docs.get(p.path);
    if (!d) continue;
    const afterH1 = d.main.includes('</h1>') ? d.main.slice(d.main.indexOf('</h1>') + 5) : d.main;
    const bodyText = strip(afterH1.replace(/<aside[\s\S]*?<\/aside>/gi, ' '));
    const hay = norm([d.titles[0] || '', d.headings.find((h) => h.level === 1)?.text || '', d.description || '', bodyText].join(' '));
    const miss = [];
    for (const k of new Set([p.primary, ...(p.keywords || [])].filter(Boolean))) {
      total++;
      if (!hay.includes(norm(k))) { miss.push(k); missing.push({ path: p.path, keyword: k, tier: tierOf.get(norm(k)) ?? null }); }
    }
    if (miss.length) warn('关键词落地', p.path, `登记的关键词有 ${miss.length} 个没有写在本页的标题、H1、描述或正文里：${miss.map((k) => (tierOf.has(norm(k)) ? `${k}（${tierOf.get(norm(k))} 级）` : k)).join('、')}`);
  }
  return { total, missingCount: missing.length, missingTiered: missing.filter((m) => m.tier).length, missing };
}

// —— 页面日期：正文变了，登记表的 updated 要跟着改 ——
// 对每页的 title + description + 正文取指纹，和上次已接受的基线（data/page-fingerprints.json）比较。
// 指纹变了而 updated 没变：提醒。指纹和 updated 都变了：视为已处理，自动记入基线。基线不存在时只生成，不提醒。
// 确认某次改动不需要改日期（例如只调了全站共用的文案）时，运行 node scripts/check-seo.mjs --accept 把当前状态记为基线。
function checkFingerprints(docs, file) {
  const cur = {};
  for (const p of pages) {
    const d = docs.get(p.path);
    if (!d) continue;
    cur[p.path] = { hash: crypto.createHash('sha1').update([d.titles[0] || '', d.description || '', d.mainText].join('\n')).digest('hex').slice(0, 16), updated: p.updated };
  }
  const save = (pagesOut) => writeJson(file, { note: '各页 title + description + 正文的指纹基线，由 scripts/check-seo.mjs 维护。不要手改；接受当前状态用 --accept。', pages: pagesOut });
  const base = readJson(file);
  if (!base?.pages) { save(cur); return { file: path.relative(ROOT, file).split(path.sep).join('/'), baseline: 'created', changedWithoutDate: [] }; }
  const next = {}, changed = [];
  for (const [u, c] of Object.entries(cur)) {
    const b = base.pages[u];
    if (b && b.hash !== c.hash && b.updated === c.updated) {
      changed.push(u);
      warn('页面日期', u, `正文和上次记录的不一样，但登记表的 updated 还是 ${c.updated}。内容确实改了就更新日期；不需要改日期的，用 --accept 接受当前状态`);
      next[u] = ACCEPT ? c : b;
    } else next[u] = c;
  }
  if (JSON.stringify(next) !== JSON.stringify(base.pages)) save(next);
  return { file: path.relative(ROOT, file).split(path.sep).join('/'), baseline: ACCEPT ? 'accepted' : 'compared', changedWithoutDate: changed };
}

// —— 资料时效 ——
function checkFreshness() {
  const stale = brands.map((b) => ({ name: b.name, verified: b.verifiedDate, days: daysBetween(b.verifiedDate, today) })).filter((x) => x.days > 60);
  for (const s of stale) warn('资料时效', '-', `${s.name} 的资料核对于 ${s.verified}，已过 ${s.days} 天`);
  return stale;
}

const DIST = arg('--dist') || 'dist';
if (!fs.existsSync(at(DIST))) { console.error(`没有 ${DIST}，请先运行 npm run build`); process.exit(1); }
// dist 是哪种模式构建的，以 site.config.mjs 为准：和构建时读的是同一份环境变量与 .env
const main = checkDist(DIST, site.isProd ? 'prod' : 'preview', { origin: site.origin });
const results = [main.result];
if (!arg('--dist')) {
  if (fs.existsSync(rel('dist-prod-sim'))) results.push(checkDist('dist-prod-sim', 'prod', { origin: SIM_ORIGIN, sim: true }).result);
  else if (!site.isProd) warn('正式演练', '-', '没有 dist-prod-sim，正式模式下的 canonical / sitemap / robots 未检查（运行 npm run build:prod-sim）');
}
const keywords = checkKeywords();
const keywordCoverage = checkKeywordCoverage(main.docs);
const fingerprints = checkFingerprints(main.docs, arg('--baseline') ? at(arg('--baseline')) : rel('data', 'page-fingerprints.json'));
const stale = checkFreshness();

writeJson(arg('--out') ? at(arg('--out')) : rel('reports', '.data', 'seo.json'), { generated: new Date().toISOString(), today, siteMode: site.mode, results, keywords, keywordCoverage, fingerprints, stale, errors, warnings });
for (const r of results) console.log(`[${r.mode === 'prod' ? (r.sim ? '正式演练' : '正式') : '预览'}] ${r.stat.pages} 个 HTML｜站内链接 ${r.stat.internalLinks}｜推广外链 ${r.stat.affiliateLinks}｜图片 ${r.stat.images}｜JSON-LD ${r.stat.jsonld}｜站点地图网址 ${r.sitemapUrls}｜点击深度分布 ${JSON.stringify(r.depthDist)}`);
console.log(`关键词：${keywords.total} 个，重复归属 ${keywords.duplicates.length} 个｜没写在归属页上的 ${keywordCoverage.missingCount} 个（其中分级词 ${keywordCoverage.missingTiered} 个），清单见 seo.json 的 keywordCoverage`);
console.log(`页面指纹：${fingerprints.baseline === 'created' ? `基线不存在，已生成 ${fingerprints.file}` : `正文变了而 updated 没变的页面 ${fingerprints.changedWithoutDate.length} 个${ACCEPT ? '，已按 --accept 记入基线' : ''}`}`);
const show = (list, tag) => list.slice(0, 60).forEach((e) => console.log(`  ${tag} [${e.scope}] ${e.url}  ${e.msg}`));
if (warnings.length) { console.log(`\n提醒 ${warnings.length} 条：`); show(warnings, '·'); }
if (errors.length) { console.log(`\n错误 ${errors.length} 条：`); show(errors, '✗'); process.exit(1); }
console.log('\nSEO 检查通过：0 个错误。');
