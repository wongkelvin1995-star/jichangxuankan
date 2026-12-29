// 抓取对照站点的公开页面文字，供原创性检查做跨站比对。只读取公开页面，不带任何个人信息。
// 用法：node scripts/fetch-competitors.mjs [--max 12]
// 抓不到的站点会如实记为“未完成检查”，不会被当成“没有重复”。
import fs from 'node:fs';
import path from 'node:path';
import { rel, strip, parse, writeJson, cjkLen } from './lib/html.mjs';
import { SITES } from './lib/sites.mjs';
const MAX = Number(process.argv[process.argv.indexOf('--max') + 1]) || 12;
const UA = 'Mozilla/5.0 (compatible; site-audit/1.0)';
const OUT = rel('data', 'competitors');

async function get(url, ms = 15000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,application/xml;q=0.9,*/*;q=0.5' }, redirect: 'follow', signal: ctl.signal });
    const body = await r.text();
    return { ok: r.ok, status: r.status, url: r.url, body };
  } catch (e) {
    return { ok: false, status: 0, url, error: e.name === 'AbortError' ? '超时' : (e.cause?.code || e.message) };
  } finally { clearTimeout(timer); }
}

async function crawl(host) {
  const dir = path.join(OUT, host);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const home = await get(`https://${host}/`);
  if (!home.ok) return { host, reachable: false, reason: home.error || `HTTP ${home.status}`, pages: 0 };
  if (cjkLen(strip(home.body)) < 200) return { host, reachable: false, reason: `首页可见文字不足 200 字（HTTP ${home.status}），可能是拦截页或空页`, pages: 0 };
  const origin = new URL(home.url).origin;
  const urls = new Set([origin + '/']);
  const sm = await get(origin + '/sitemap.xml');
  if (sm.ok) for (const m of sm.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) if (m[1].startsWith(origin) && !/\.(xml|jpg|png|webp)$/i.test(m[1])) urls.add(m[1]);
  for (const m of home.body.matchAll(/href="(\/[^"#?]*)"/g)) if (!/\.(css|js|png|jpg|webp|svg|ico|xml|txt)$/i.test(m[1])) urls.add(origin + m[1]);
  const list = [...urls].slice(0, MAX);
  const saved = [];
  for (const [i, u] of list.entries()) {
    const r = i === 0 ? home : await get(u);
    if (!r.ok) continue;
    const d = parse(r.body);
    const text = d.mainText.length > 200 ? d.mainText : d.text;
    const file = String(i).padStart(2, '0') + '.txt';
    fs.writeFileSync(path.join(dir, file), text, 'utf8');
    saved.push({ url: u, file, title: d.titles[0] || '', h1: d.headings.find((h) => h.level === 1)?.text || '', h2: d.headings.filter((h) => h.level === 2).length, chars: cjkLen(text), internalLinks: d.links.filter((a) => (a.href || '').startsWith('/')).length, schema: [...new Set(d.jsonld.flatMap((j) => (j['@graph'] || [j]).map((x) => x && x['@type'])).flat().filter(Boolean))], description: d.description || '' });
  }
  return { host, reachable: saved.length > 0, reason: saved.length ? '' : '页面都无法读取', pages: saved.length, sitemapUrls: sm.ok ? (sm.body.match(/<loc>/g) || []).length : null, list: saved };
}

const results = [];
for (const host of SITES) {
  const r = await crawl(host);
  results.push(r);
  console.log(r.reachable ? `✓ ${host}：读取 ${r.pages} 页${r.sitemapUrls != null ? `，站点地图 ${r.sitemapUrls} 个网址` : ''}` : `✗ ${host}：无法访问（${r.reason}）`);
}
writeJson(path.join(OUT, 'status.json'), { fetched: new Date().toISOString(), maxPagesPerSite: MAX, results });
console.log(`\n可访问 ${results.filter((r) => r.reachable).length} / ${results.length}，结果在 data/competitors/`);
