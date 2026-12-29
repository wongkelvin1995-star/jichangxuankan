// 性能预算检查（静态分析）：页面体积、图片体积、首屏图片、脚本与样式、会引起版面跳动的写法。
// 这是构建产物层面的检查，不是真实用户数据。实验室测量另记在 data/perf-lab.json，真实用户数据要等上线后才有。
// 用法：node scripts/check-perf.mjs
//   --dist <目录>   改查指定的构建目录（默认 dist）
//   --out <文件>    结果写到别处（默认 reports/.data/perf-static.json）
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ROOT, rel, walk, urlOf, parse, writeJson } from './lib/html.mjs';

const argv = process.argv.slice(2);
const arg = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const at = (p) => path.resolve(ROOT, p);
const dist = arg('--dist') ? at(arg('--dist')) : rel('dist');
const OUT = arg('--out') ? at(arg('--out')) : rel('reports', '.data', 'perf-static.json');
if (!fs.existsSync(dist)) { console.error(`没有 ${path.relative(ROOT, dist) || dist}，请先运行 npm run build`); process.exit(1); }
const BUDGET = { htmlGzipKb: 45, homeHtmlGzipKb: 60, inlineJsKb: 12, inlineCssKb: 30, heroKb: 80, imageKb: 90, lcpTransferKb: 140 };
const errors = [], warnings = [];
const kb = (n) => +(n / 1024).toFixed(1);
const gz = (buf) => zlib.gzipSync(buf).length;

const rows = walk(dist, (f) => f.endsWith('.html')).map((f) => {
  const buf = fs.readFileSync(f);
  const d = parse(buf.toString('utf8'));
  const u = urlOf(dist, f);
  const row = {
    url: u, rawKb: kb(buf.length), gzipKb: kb(gz(buf)),
    inlineJsKb: kb(d.scripts.filter((s) => !s.src && !/json/.test(s.type)).reduce((n, s) => n + s.size, 0)),
    inlineDataKb: kb(d.scripts.filter((s) => /json/.test(s.type)).reduce((n, s) => n + s.size, 0)),
    externalJs: d.scripts.filter((s) => s.src).map((s) => s.src),
    cssKb: kb(d.styles.reduce((n, s) => n + s, 0)),
    images: d.imgs.length, eagerImages: d.imgs.filter((i) => i.loading !== 'lazy').length,
    noSize: d.imgs.filter((i) => !i.width || !i.height).length,
    preload: d.preload.length,
    domNodes: (buf.toString('utf8').match(/<[a-z][^>]*>/gi) || []).length,
    webfonts: /@font-face|fonts\.googleapis|\.woff2?/.test(buf.toString('utf8')),
    thirdParty: [...buf.toString('utf8').matchAll(/<(?:script|link|img|iframe)\b[^>]*(?:src|href)="(https?:\/\/[^"]+)"/gi)].map((m) => m[1]).filter((x) => !/prod-sim\.example/.test(x)),
  };
  const lim = u === '/' ? BUDGET.homeHtmlGzipKb : BUDGET.htmlGzipKb;
  if (row.gzipKb > lim) warnings.push(`${u} 的 HTML 压缩后 ${row.gzipKb} KB，超过预算 ${lim} KB`);
  if (row.inlineJsKb > BUDGET.inlineJsKb) warnings.push(`${u} 的内联脚本 ${row.inlineJsKb} KB，超过预算 ${BUDGET.inlineJsKb} KB`);
  if (row.cssKb > BUDGET.inlineCssKb) warnings.push(`${u} 的内联样式 ${row.cssKb} KB，超过预算 ${BUDGET.inlineCssKb} KB`);
  if (row.noSize) errors.push(`${u} 有 ${row.noSize} 张图片没有宽高，会引起版面跳动`);
  if (row.webfonts) errors.push(`${u} 引用了网络字体`);
  if (row.thirdParty.length) errors.push(`${u} 加载了第三方资源：${row.thirdParty.slice(0, 3).join('、')}`);
  if (row.eagerImages > 2) warnings.push(`${u} 有 ${row.eagerImages} 张图片不是懒加载`);
  return row;
});

// 外部脚本文件
const jsFiles = walk(path.join(dist, '_astro'), (f) => f.endsWith('.js')).map((f) => ({ file: path.relative(dist, f).split(path.sep).join('/'), rawKb: kb(fs.statSync(f).size), gzipKb: kb(gz(fs.readFileSync(f))) }));
// 图片
const images = walk(path.join(dist, 'images')).map((f) => ({ file: '/' + path.relative(dist, f).split(path.sep).join('/'), kb: kb(fs.statSync(f).size) }));
for (const im of images) {
  const lim = /hero/.test(im.file) ? BUDGET.heroKb : BUDGET.imageKb;
  if (!/og-default/.test(im.file) && im.kb > lim) warnings.push(`${im.file} 体积 ${im.kb} KB，超过预算 ${lim} KB`);
}
const legacy = images.filter((i) => /\.(png|jpe?g)$/i.test(i.file) && !/og-default/.test(i.file));
if (legacy.length) warnings.push(`有 ${legacy.length} 张图片不是 WebP / AVIF：${legacy.slice(0, 3).map((i) => i.file).join('、')}`);

// 首页首屏需要的传输量：HTML + 首屏主图（AVIF，按屏幕宽度取其一）
const home = rows.find((r) => r.url === '/');
const img = (name) => images.find((i) => i.file.endsWith(name))?.kb ?? null;
const lcp = {
  desktop: { image: 'hero-1600.avif', imageKb: img('hero-1600.avif'), htmlGzipKb: home.gzipKb },
  mobile: { image: 'hero-m-780.avif', imageKb: img('hero-m-780.avif'), htmlGzipKb: home.gzipKb },
};
for (const [k, v] of Object.entries(lcp)) { v.totalKb = +(v.imageKb + v.htmlGzipKb).toFixed(1); if (v.totalKb > BUDGET.lcpTransferKb) warnings.push(`首页${k === 'mobile' ? '手机' : '桌面'}首屏传输 ${v.totalKb} KB，超过预算 ${BUDGET.lcpTransferKb} KB`); }
if (home.preload < 1) errors.push('首页没有预加载首屏主图');

const sum = (k) => +rows.reduce((n, r) => n + r[k], 0).toFixed(1);
const summary = {
  pages: rows.length, avgGzipKb: +(sum('gzipKb') / rows.length).toFixed(1), maxGzip: [...rows].sort((a, b) => b.gzipKb - a.gzipKb).slice(0, 5).map((r) => ({ url: r.url, gzipKb: r.gzipKb, rawKb: r.rawKb })),
  maxDom: [...rows].sort((a, b) => b.domNodes - a.domNodes).slice(0, 5).map((r) => ({ url: r.url, domNodes: r.domNodes })),
  cssKb: rows[0].cssKb, pagesWithScript: rows.filter((r) => r.inlineJsKb > 0 || r.externalJs.length).map((r) => r.url), jsFiles,
  imageCount: images.length, imageTotalKb: +images.reduce((n, i) => n + i.kb, 0).toFixed(1), largestImages: [...images].sort((a, b) => b.kb - a.kb).slice(0, 6),
  webfonts: rows.some((r) => r.webfonts), thirdPartyRequests: rows.reduce((n, r) => n + r.thirdParty.length, 0), lcp, budget: BUDGET,
};
writeJson(OUT, {
  generated: new Date().toISOString(),
  dist: path.relative(ROOT, dist).split(path.sep).join('/') || '.',
  kind: '构建产物静态检查：不是实验室测量，也不是真实用户数据',
  fieldData: '无真实用户数据（站点未上线）',
  summary, rows, images, errors, warnings,
});

console.log(`页面 ${summary.pages} 个｜HTML 压缩后平均 ${summary.avgGzipKb} KB，最大 ${summary.maxGzip[0].url} ${summary.maxGzip[0].gzipKb} KB｜内联样式 ${summary.cssKb} KB`);
console.log(`脚本：${summary.pagesWithScript.length} 个页面带脚本，外部脚本文件 ${jsFiles.length} 个${jsFiles.length ? `（最大 ${Math.max(...jsFiles.map((j) => j.gzipKb))} KB gzip）` : ''}｜网络字体：${summary.webfonts ? '有' : '无'}｜第三方请求：${summary.thirdPartyRequests}`);
console.log(`图片 ${summary.imageCount} 个，共 ${summary.imageTotalKb} KB｜首页首屏：桌面 ${lcp.desktop.totalKb} KB（主图 ${lcp.desktop.imageKb} KB），手机 ${lcp.mobile.totalKb} KB（主图 ${lcp.mobile.imageKb} KB）`);
console.log(`DOM 节点最多：${summary.maxDom.slice(0, 3).map((r) => `${r.url} ${r.domNodes}`).join('，')}`);
if (warnings.length) { console.log(`\n提醒 ${warnings.length} 条：`); warnings.forEach((w) => console.log('  · ' + w)); }
if (errors.length) { console.log(`\n错误 ${errors.length} 条：`); errors.forEach((e) => console.log('  ✗ ' + e)); process.exit(1); }
console.log('\n静态性能预算检查通过。这不是实测结果，也不是真实用户数据。');
