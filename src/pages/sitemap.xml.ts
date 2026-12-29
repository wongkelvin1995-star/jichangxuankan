import { site, abs } from '../../site.config.mjs';
import { pages } from '../lib/registry.mjs';

export function GET() {
  // 只收录登记表里的规范页面：真实存在、返回 200、允许索引。预览模式不输出任何网址。
  const urls = site.isProd
    ? pages.map((p) => `  <url><loc>${abs(p.path)}</loc><lastmod>${p.updated}</lastmod></url>`).join('\n')
    : '  <!-- 预览模式不输出网址 -->';
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
