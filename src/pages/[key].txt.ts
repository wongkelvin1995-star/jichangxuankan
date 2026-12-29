// IndexNow 密钥文件：设置了 INDEXNOW_KEY 且为正式模式时，生成 /{key}.txt，内容就是密钥本身。
import { site } from '../../site.config.mjs';

export function getStaticPaths() {
  return site.isProd && /^[A-Za-z0-9-]{8,128}$/.test(site.indexNowKey) ? [{ params: { key: site.indexNowKey } }] : [];
}
export function GET() {
  return new Response(site.indexNowKey, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
