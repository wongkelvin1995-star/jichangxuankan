// 全站唯一的站点配置入口。改域名、站名、上线模式都只改 .env（或环境变量），不改代码。
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));

function readEnvFile() {
  const file = join(root, '.env');
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#')) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

const fileEnv = readEnvFile();
const env = (k, d = '') => (process.env[k] ?? fileEnv[k] ?? d).trim();

const mode = env('SITE_MODE', 'preview') === 'production' ? 'production' : 'preview';
const origin = env('PUBLIC_ORIGIN').replace(/\/+$/, '');

if (mode === 'production') {
  if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/i.test(origin)) {
    throw new Error('SITE_MODE=production 时必须设置 PUBLIC_ORIGIN，例如 https://www.example.com（https、无路径、无尾斜杠）');
  }
}

export const site = {
  /** 站名。域名和品牌名确定前是占位，改 .env 的 SITE_NAME 即可全站替换 */
  name: env('SITE_NAME', '机场选刊'),
  /** 正式域名（含 https，不含尾斜杠）。预览模式下为空，不会写进 canonical / sitemap / OG */
  origin,
  /** preview：全站 noindex、robots 禁抓、不出 canonical 和 sitemap；production：正式可索引 */
  mode,
  isProd: mode === 'production',
  bingVerification: env('BING_VERIFICATION'),
  indexNowKey: env('INDEXNOW_KEY'),
  /** 编辑署名。真实署名确定前用占位 */
  editor: env('SITE_EDITOR', '编辑部'),
  contact: env('SITE_CONTACT'),
  lang: 'zh-CN',
};

/** 把站内路径变成绝对地址；预览模式没有正式域名，返回空串 */
export function abs(path = '/') {
  if (!site.isProd) return '';
  return site.origin + (path.startsWith('/') ? path : '/' + path);
}
