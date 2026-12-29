import { defineConfig } from 'astro/config';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { site } from './site.config.mjs';

// 构建完成后写出 Cloudflare Pages 的 _headers：静态资源长缓存、基础安全头。
// 预览模式另加 X-Robots-Tag: noindex。预览地址不被收录，真正起作用的是 robots.txt 的 Disallow: /：
// 守规矩的爬虫被它挡在外面，抓不到页面，也就读不到这个响应头和页面里的 noindex meta。
// 所以 noindex（响应头和 meta）只是第二层，在 robots.txt 失效或被忽略时才起作用，不是并列的两重保证。
// Disallow 也挡不住别处链接带来的“只有网址”的收录；预览地址不要对外贴。
// 以后要改成放开抓取、只靠 noindex，得连同 scripts/check-seo.mjs 里的预览检查一起改。
const cloudflareHeaders = {
  name: 'cloudflare-headers',
  hooks: {
    'astro:build:done': ({ dir }) => {
      const lines = [
        '/*',
        '  X-Content-Type-Options: nosniff',
        '  Referrer-Policy: strict-origin-when-cross-origin',
        '  X-Frame-Options: SAMEORIGIN',
        ...(site.isProd ? [] : ['  X-Robots-Tag: noindex, nofollow']),
        '',
        // 图片文件名不带内容指纹，换图后要能更新，所以不标 immutable，缓存 30 天并允许后台刷新
        '/images/*',
        '  Cache-Control: public, max-age=2592000, stale-while-revalidate=86400',
        '',
        '/_astro/*',
        '  Cache-Control: public, max-age=31536000, immutable',
        '',
        '/favicon.svg',
        '  Cache-Control: public, max-age=604800',
        '',
      ];
      writeFileSync(fileURLToPath(new URL('_headers', dir)), lines.join('\n'), 'utf8');
    },
  },
};

export default defineConfig({
  // 预览模式没有正式域名，用保留域名占位；页面里不会输出它（见 site.config.mjs 的 abs）
  site: site.isProd ? site.origin : 'https://preview.invalid',
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory', inlineStylesheets: 'always' },
  compressHTML: true,
  devToolbar: { enabled: false },
  integrations: [cloudflareHeaders],
});
