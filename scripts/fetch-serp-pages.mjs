// 读取 Bing 取样里「机场推荐」前排页面的公开 HTML，量出可比较的页面指标（标题、H1、字数、小标题、表格、结构化数据等）。
// 只量结构，不保存对方正文。用法：node scripts/fetch-serp-pages.mjs
import { rel, parse, strip, cjkLen, readJson, writeJson } from './lib/html.mjs';

const serp = readJson(rel('data', 'serp', 'bing-2026-12-22.json'), null);
if (!serp) { console.error('没有 Bing 取样文件 data/serp/bing-2026-12-22.json'); process.exit(1); }
const UA = 'Mozilla/5.0 (compatible; site-audit/1.0)';
const KEY = '机场推荐';
const rows = [];
for (const [i, [u, serpTitle]] of serp.queries[KEY].entries()) {
  const url = 'https://' + u;
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, redirect: 'follow', signal: ctl.signal });
    const html = await r.text();
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = parse(html);
    const text = d.mainText.length > 300 ? d.mainText : d.text;
    const types = [...new Set(d.jsonld.flatMap((j) => (j['@graph'] || [j]).map((x) => x && x['@type'])).flat().filter(Boolean))];
    const row = {
      pos: i + 1, url: u, host: new URL(url).host, https: true, status: r.status, serpTitle,
      title: d.titles[0] || '', titleLen: cjkLen(d.titles[0] || ''), h1: d.headings.filter((h) => h.level === 1).map((h) => h.text).slice(0, 2), h1Count: d.headings.filter((h) => h.level === 1).length,
      h2: d.headings.filter((h) => h.level === 2).length, h3: d.headings.filter((h) => h.level === 3).length,
      chars: cjkLen(text), tables: (html.match(/<table\b/gi) || []).length, tableRows: (html.match(/<tr\b/gi) || []).length,
      images: d.imgs.length, internalLinks: d.links.filter((a) => /^\/[^/]/.test(a.href || '') || (a.href || '').includes(new URL(url).host)).length,
      externalLinks: d.links.filter((a) => /^https?:/.test(a.href || '') && !(a.href || '').includes(new URL(url).host)).length,
      sponsoredLinks: d.links.filter((a) => /sponsored/.test(a.rel)).length, nofollowLinks: d.links.filter((a) => /nofollow/.test(a.rel)).length,
      schema: types, hasRatingSchema: types.some((t) => /Rating|Review/.test(t)), faqSchema: types.includes('FAQPage'), canonical: d.canonical || '',
      htmlKb: +(Buffer.byteLength(html) / 1024).toFixed(1), scripts: d.scripts.filter((s) => s.src).length,
      mentions: { 排行: (text.match(/排行|排名/g) || []).length, 测速: (text.match(/测速|实测/g) || []).length, 披露: /推广链接|返利|佣金|affiliate|利益披露|aff/i.test(text), 更新日期: (text.match(/20\d\d[-年./]\s?\d{1,2}[-月./]\s?\d{1,2}/) || [''])[0] },
      titleHasKeyword: (d.titles[0] || '').includes(KEY), h1HasKeyword: d.headings.some((h) => h.level === 1 && h.text.includes(KEY)), textServerRendered: cjkLen(strip(html)) > 800,
    };
    rows.push(row);
    console.log(`#${row.pos} ${row.host}：正文约 ${row.chars} 字｜H2 ${row.h2}｜表格 ${row.tables}（${row.tableRows} 行）｜结构化数据 ${row.schema.join('、') || '无'}｜标题含词 ${row.titleHasKeyword ? '是' : '否'}`);
  } catch (e) {
    rows.push({ pos: i + 1, url: u, serpTitle, error: e.name === 'AbortError' ? '超时' : e.message });
    console.log(`#${i + 1} ${u}：读取失败（${e.name === 'AbortError' ? '超时' : e.message}）`);
  } finally { clearTimeout(timer); }
}
writeJson(rel('data', 'serp', 'pages-jichangtuijian.json'), { fetched: new Date().toISOString(), keyword: KEY, source: 'data/serp/bing-2026-12-22.json', rows });
