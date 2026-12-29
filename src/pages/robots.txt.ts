import { site, abs } from '../../site.config.mjs';

export function GET() {
  // 预览模式：整站禁抓。正式模式：全部放行并声明站点地图。
  // 预览环境真正起作用的是这里的 Disallow：遵守 robots 的爬虫不会去抓页面，也就读不到页面里的 noindex 和 _headers 里的 X-Robots-Tag，
  // 那两层只对不看 robots.txt 的抓取有用。预览地址要是被外部链接到，仍可能只以网址的形式被收录；要彻底避免，得给预览地址加访问控制。
  const body = site.isProd
    ? `User-agent: *\nAllow: /\n\nSitemap: ${abs('/sitemap.xml')}\n`
    : `# 预览环境，禁止抓取\nUser-agent: *\nDisallow: /\n`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
