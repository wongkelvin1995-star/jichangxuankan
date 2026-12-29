// 把素材图处理成网页用的尺寸与格式，输出到 public/images/。
// 源图放在 materials/（不公开），这里只产出压缩后的成品。
import sharp from 'sharp';
import { mkdirSync, existsSync, copyFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const UI = join(root, 'materials', 'ui');
const OUT = join(root, 'public', 'images');
const LOGO_DIRS = [
  process.env.LOGO_DIR,
  join(root, 'materials', 'logos'),
  'C:/Users/Asus/Desktop/20家 机场MD/LOGO',
  'C:/Users/Asus/Desktop/claude 博客/public/images/brands',
].filter(Boolean);

mkdirSync(join(OUT, 'art'), { recursive: true });
mkdirSync(join(OUT, 'brands'), { recursive: true });
mkdirSync(join(root, 'materials', 'logos'), { recursive: true });

const report = [];
async function emit(pipeline, name, { avif = 50, webp = 72 } = {}) {
  const a = join(OUT, 'art', name + '.avif');
  const w = join(OUT, 'art', name + '.webp');
  await pipeline.clone().avif({ quality: avif, effort: 6 }).toFile(a);
  await pipeline.clone().webp({ quality: webp, effort: 6 }).toFile(w);
  const meta = await sharp(w).metadata();
  report.push({ name, width: meta.width, height: meta.height, avif: statSync(a).size, webp: statSync(w).size });
}

// 首屏山水：桌面用整幅，手机裁右侧鹤与青绿山的部分
const hero = sharp(join(UI, 'hero-crane-landscape_2000x667.webp'));
await emit(hero.clone().resize({ width: 1600 }), 'hero-1600');
await emit(hero.clone().resize({ width: 1100 }), 'hero-1100');
await emit(hero.clone().extract({ left: 900, top: 0, width: 1100, height: 667 }).resize({ width: 780 }), 'hero-m-780');

// 四联图拆成四幅小景，分别作栏目题图
const panels = join(UI, 'panels-four-scenes_1860x846.webp');
const cells = { bamboo: [0, 0], pavilion: [930, 0], pine: [0, 423], study: [930, 423] };
for (const [name, [left, top]] of Object.entries(cells)) {
  const cut = sharp(panels).extract({ left: left + 2, top: top + 2, width: 926, height: 419 });
  await emit(cut.clone().resize({ width: 926 }), `scene-${name}-926`);
  await emit(cut.clone().resize({ width: 520 }), `scene-${name}-520`);
}

// 社交分享图 1200×630（JPEG，兼容性最好）
await hero.clone().resize({ width: 1200, height: 630, fit: 'cover', position: 'right' }).jpeg({ quality: 78, mozjpeg: true }).toFile(join(OUT, 'og-default.jpg'));

// 品牌标志：按 slug 归一命名
const LOGOS = {
  kuajie: 'kuajie-logo', wavenet: 'wavenet-logo', lingmao: 'lingmao-logo', muguang: 'muguang-logo', quanqiuyun: 'quanqiuyun-logo',
  shanyue: 'shanyue-logo', shenxing: 'shenxing-logo', tiziyun: 'tiziyun-logo', weifeng: 'weifeng-logo', weitu: 'weitu-logo',
  wuyou: 'wuyou-logo', stardream: 'stardream-logo', yinxingren: 'yinxingren-logo', firefly: 'firefly-logo', sogo: 'sogo-logo',
  dalaoyun: 'dalaoyun-logo', flyv: 'flyv-logo', flycat: 'flycat-logo', guangsu: 'guangsu-logo', lingdongyun: 'lingdongyun-star',
};
const logos = {};
for (const [slug, base] of Object.entries(LOGOS)) {
  const src = LOGO_DIRS.map((d) => join(d, base + '.webp')).find((p) => existsSync(p));
  if (!src) { logos[slug] = null; continue; }
  const keep = join(root, 'materials', 'logos', base + '.webp');
  if (src !== keep) copyFileSync(src, keep);
  const out = join(OUT, 'brands', slug + '.webp');
  await sharp(src).resize({ width: 128, height: 128, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 82 }).toFile(out);
  logos[slug] = { src: `/images/brands/${slug}.webp`, bytes: statSync(out).size };
}
writeFileSync(join(root, 'src', 'data', 'logos.json'), JSON.stringify(logos, null, 1) + '\n');
writeFileSync(join(root, 'src', 'data', 'art.json'), JSON.stringify(report, null, 1) + '\n');

console.table(report);
console.log('品牌标志：', Object.values(logos).filter(Boolean).length, '/ 20；缺失：', Object.entries(logos).filter(([, v]) => !v).map(([k]) => k).join('、') || '无');
