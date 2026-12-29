import { site, abs } from '../../site.config.mjs';
import { pages } from '../lib/registry.mjs';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const link = (p: string) => (site.isProd ? abs(p) : p);
// 登记表里的日期按北京时间零点换成 RFC 822 时间
const rfc822 = (d: string) => new Date(d + 'T00:00:00+08:00').toUTCString();

export function GET() {
  const list = pages
    .filter((p) => p.kind === 'article' || p.kind === 'topic')
    .sort((a, b) => (a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : a.path.localeCompare(b.path)));
  // 条目按更新日排序，时间也跟着走：改过的文章 pubDate 用更新日，没改过的用发布日
  const stamp = (p: { published: string; updated: string }) => (p.updated > p.published ? p.updated : p.published);
  const items = list
    .map((p) => `    <item>\n      <title>${esc(p.title)}</title>\n      <link>${link(p.path)}</link>\n      <guid isPermaLink="${site.isProd}">${link(p.path)}</guid>\n      <description>${esc(p.description)}</description>\n      <pubDate>${rfc822(stamp(p))}</pubDate>\n    </item>`)
    .join('\n');
  // lastBuildDate 取全部条目里最晚的更新日，不用构建时间：内容没变，重新构建后这份文件也不变
  const latest = list.map(stamp).sort().pop();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n  <channel>\n    <title>${esc(site.name)}</title>\n    <link>${link('/')}</link>\n    <atom:link href="${link('/rss.xml')}" rel="self" type="application/rss+xml" />\n    <description>${esc(site.name)}的原创文章与专题更新</description>\n    <language>zh-CN</language>\n${latest ? `    <lastBuildDate>${rfc822(latest)}</lastBuildDate>\n` : ''}${items}\n  </channel>\n</rss>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
}
