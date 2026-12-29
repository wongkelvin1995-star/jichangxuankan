// IndexNow：找出内容真正变化的页面，生成提交清单；只有在正式模式、带密钥、且明确加了 --submit 时才会向搜索引擎提交。
// 用法：
//   node scripts/indexnow.mjs            只生成清单（默认，不发任何请求）
//   node scripts/indexnow.mjs --accept   把当前内容记为基线（首次上线提交完成后使用）
//   node scripts/indexnow.mjs --submit   正式模式下提交变化的网址，成功后更新基线
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { rel, parse, readJson, writeJson } from './lib/html.mjs';
import { site, abs } from '../site.config.mjs';
import { pages } from '../src/lib/registry.mjs';

const args = new Set(process.argv.slice(2));
const dist = rel('dist');
const STATE = rel('data', 'indexnow-state.json');
if (!fs.existsSync(dist)) { console.error('没有 dist，请先运行 npm run build'); process.exit(1); }

// 只对正文文字取指纹：改样式、改脚本不算内容变化，不会触发提交
const now = {};
for (const p of pages) {
  const f = path.join(dist, p.path, 'index.html');
  if (!fs.existsSync(f)) continue;
  const d = parse(fs.readFileSync(f, 'utf8'));
  now[p.path] = crypto.createHash('sha256').update(d.titles[0] + '\n' + d.description + '\n' + d.mainText).digest('hex').slice(0, 16);
}
const prev = readJson(STATE, { hashes: {} }).hashes;
const added = Object.keys(now).filter((u) => !prev[u]);
const changed = Object.keys(now).filter((u) => prev[u] && prev[u] !== now[u]);
const removed = Object.keys(prev).filter((u) => !now[u]);
const list = [...added, ...changed];
writeJson(rel('reports', '.data', 'indexnow.json'), { generated: new Date().toISOString(), mode: site.mode, hasKey: !!site.indexNowKey, baseline: Object.keys(prev).length, added, changed, removed, wouldSubmit: site.isProd ? list.map((u) => abs(u)) : [] });
console.log(`基线 ${Object.keys(prev).length} 页｜新增 ${added.length}｜内容变化 ${changed.length}｜已移除 ${removed.length}`);
if (changed.length) console.log('内容变化：\n  ' + changed.join('\n  '));
if (removed.length) console.log('已移除（需要确认是否设置 301 或返回 410）：\n  ' + removed.join('\n  '));

if (args.has('--accept')) { writeJson(STATE, { accepted: new Date().toISOString(), hashes: now }); console.log('已把当前内容记为基线。'); process.exit(0); }
if (!args.has('--submit')) { console.log(site.isProd ? '未加 --submit，没有提交。' : '当前是预览模式：只生成清单，不会提交。'); process.exit(0); }

if (!site.isProd) { console.error('预览模式禁止提交 IndexNow。'); process.exit(1); }
if (!/^[A-Za-z0-9-]{8,128}$/.test(site.indexNowKey)) { console.error('没有设置有效的 INDEXNOW_KEY。'); process.exit(1); }
if (!list.length) { console.log('没有需要提交的网址。'); process.exit(0); }
const host = new URL(site.origin).host;
const body = { host, key: site.indexNowKey, keyLocation: abs(`/${site.indexNowKey}.txt`), urlList: list.map((u) => abs(u)) };
const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) });
console.log(`IndexNow 返回 HTTP ${r.status}（200 或 202 表示已接收，不代表已收录）`);
if (r.status === 200 || r.status === 202) writeJson(STATE, { accepted: new Date().toISOString(), hashes: now });
else process.exit(1);
