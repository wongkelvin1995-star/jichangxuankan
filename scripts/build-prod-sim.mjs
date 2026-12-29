// 正式模式演练：用一个保留域名（.example，永远无法解析）构建到 dist-prod-sim，
// 只用来检查 canonical、sitemap、robots、结构化数据在正式模式下是否正确。产物不得部署。
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = {
  ...process.env,
  SITE_MODE: 'production',
  PUBLIC_ORIGIN: 'https://www.prod-sim.example',
  INDEXNOW_KEY: process.env.INDEXNOW_KEY || 'prodsim0000000000000000000000key',
  BING_VERIFICATION: process.env.BING_VERIFICATION || 'PRODSIM-PLACEHOLDER',
};
const astro = path.join(root, 'node_modules', 'astro', 'bin', 'astro.mjs');
const r = spawnSync(process.execPath, [astro, 'build', '--outDir', 'dist-prod-sim'], { cwd: root, env, stdio: 'inherit' });
if (r.status === 0) console.log('\n正式模式演练产物：dist-prod-sim（域名为占位符，禁止部署）');
process.exit(r.status ?? 1);
