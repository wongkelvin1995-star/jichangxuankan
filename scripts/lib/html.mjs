// 检查脚本共用的 HTML 读取工具。只解析本站自己生成的页面，用正则足够，不引入额外依赖。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const rel = (...p) => path.join(ROOT, ...p);

export function walk(dir, filter = () => true, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f, filter, out);
    else if (filter(f)) out.push(f);
  }
  return out;
}

/** dist 里的文件路径 → 站内 URL 路径 */
export function urlOf(dist, file) {
  const r = path.relative(dist, file).split(path.sep).join('/');
  if (r === 'index.html') return '/';
  if (r.endsWith('/index.html')) return '/' + r.slice(0, -'index.html'.length);
  return '/' + r;
}

export const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d));
export const strip = (html) => decode(html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
export const attr = (tag, name) => { const m = tag.match(new RegExp(`\\s${name}(?:=(?:"([^"]*)"|'([^']*)'|([^\\s>]+)))?(?=[\\s>/])`, 'i')); return m ? decode(m[1] ?? m[2] ?? m[3] ?? '') : null; };
export const first = (html, re) => { const m = html.match(re); return m ? m[1] : null; };

export function parse(html) {
  const head = first(html, /<head[^>]*>([\s\S]*?)<\/head>/i) || '';
  const main = first(html, /<main[^>]*>([\s\S]*?)<\/main>/i) || '';
  const metas = [...head.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
  const meta = (key) => { const t = metas.find((x) => attr(x, 'name') === key || attr(x, 'property') === key); return t ? attr(t, 'content') : null; };
  const linkTags = [...head.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);
  const canonical = linkTags.filter((t) => attr(t, 'rel') === 'canonical').map((t) => attr(t, 'href'));
  const titles = [...html.matchAll(/<title[^>]*>([\s\S]*?)<\/title>/gi)].map((m) => decode(m[1]).trim());
  const headings = [...html.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].map((m) => ({ level: +m[1], text: strip(m[2]) }));
  // 内嵌脚本里的模板字符串不是真实链接，先去掉脚本再找 <a>
  const noScript = html.replace(/<script[\s\S]*?<\/script>/gi, ' ');
  // 按位置判断链接在不在 <main> 和表格里（同样的链接文字可能在页面上出现多次，不能按字符串判断）
  const ranges = (re) => [...noScript.matchAll(re)].map((m) => [m.index, m.index + m[0].length]);
  const within = (rs, i) => rs.some(([s, e]) => i >= s && i < e);
  const mainRange = ranges(/<main[^>]*>[\s\S]*?<\/main>/gi), tableRange = ranges(/<table[\s\S]*?<\/table>/gi);
  const links = [...noScript.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map((m) => {
    const tag = '<a' + m[1] + '>';
    const img = m[2].match(/<img\b[^>]*>/i);
    const inMain = within(mainRange, m.index);
    return { href: attr(tag, 'href'), rel: attr(tag, 'rel') || '', target: attr(tag, 'target') || '', text: strip(m[2]) || (img ? attr(img[0], 'alt') || '' : ''), aria: attr(tag, 'aria-label') || '', inMain, inProse: inMain && !within(tableRange, m.index) };
  });
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => ({ src: attr(m[0], 'src'), alt: attr(m[0], 'alt'), width: attr(m[0], 'width'), height: attr(m[0], 'height'), loading: attr(m[0], 'loading') }));
  const ids = new Set([...html.matchAll(/\sid=(?:"([^"]+)"|([^\s>]+))/g)].map((m) => decode(m[1] ?? m[2])));
  const jsonld = [...html.matchAll(/<script[^>]*type="?application\/ld\+json"?[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => { try { return JSON.parse(m[1]); } catch (e) { return { __error: e.message }; } });
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].map((m) => ({ src: attr('<s' + m[1] + '>', 'src'), type: attr('<s' + m[1] + '>', 'type') || '', size: m[2].length }));
  const styles = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1].length);
  return {
    lang: first(html, /<html[^>]*\slang="?([^"\s>]+)/i), titles, description: meta('description'), robots: meta('robots'), canonical, meta, headings, links, imgs, ids, jsonld, scripts, styles,
    main, mainText: strip(main), text: strip(html), preload: linkTags.filter((t) => attr(t, 'rel') === 'preload'),
  };
}

/** 正文里的文字段落（段落、列表项、标题），用于相似度比较；表格和脚本不计 */
export function proseBlocks(mainHtml) {
  const noTable = mainHtml.replace(/<table[\s\S]*?<\/table>/gi, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<nav[\s\S]*?<\/nav>/gi, ' ').replace(/<aside[\s\S]*?<\/aside>/gi, ' ');
  return [...noTable.matchAll(/<(p|li|h[1-4]|summary|dd|figcaption)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => strip(m[2])).filter((t) => t.length >= 12);
}

/** 字符 n-gram 集合：去掉空白、标点和数字，避免价格数字不同掩盖句式相同 */
export const normalize = (s) => s.toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '').replace(/\d+(\.\d+)?/g, '#');
export function shingles(text, n = 8) {
  const t = normalize(text);
  const set = new Set();
  for (let i = 0; i + n <= t.length; i++) set.add(t.slice(i, i + n));
  return set;
}
export function overlap(a, b) {
  if (!a.size || !b.size) return { jaccard: 0, containment: 0, shared: 0 };
  let shared = 0;
  const [s, l] = a.size <= b.size ? [a, b] : [b, a];
  for (const x of s) if (l.has(x)) shared++;
  return { jaccard: shared / (a.size + b.size - shared), containment: shared / s.size, shared };
}
export const bigrams = (s) => { const t = normalize(s); const set = new Set(); for (let i = 0; i + 2 <= t.length; i++) set.add(t.slice(i, i + 2)); return set; };
export const cjkLen = (s) => [...s].length;
export const writeJson = (file, data) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8'); };
export const readJson = (file, fallback = null) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback);
