// 把 20 份品牌 MD 解析成 src/data/brands.json。
// 用法：node scripts/import-brands.mjs [--from "<MD 目录>"]
//   带 --from 时先把该目录的 .md 复制到 sources/brands/（不在公开目录），再解析；
//   不带时直接解析 sources/brands/。品牌数据只认这一处来源。
import { readFileSync, writeFileSync, readdirSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(root, 'sources', 'brands');
const OUT = join(root, 'src', 'data', 'brands.json');
const LOCK = join(root, 'data', 'brands.lock.json');

export const SLUGS = {
  跨界: 'kuajie', 浪网: 'wavenet', 灵猫: 'lingmao', 暮光加速: 'muguang', 全球云: 'quanqiuyun',
  闪跃: 'shanyue', 神行云: 'shenxing', 梯子云: 'tiziyun', 微风网络: 'weifeng', 唯兔云: 'weitu',
  无忧: 'wuyou', 星岛梦: 'stardream', 隐形人: 'yinxingren', Firefly: 'firefly', Sogo云: 'sogo',
  大佬云: 'dalaoyun', 飞V: 'flyv', 飞猫云: 'flycat', 光速云: 'guangsu', 灵动云: 'lingdongyun',
};

const num = (s) => Number(String(s).replace(/,/g, ''));
const CYCLE_KEYS = { 月付: 'month', 季付: 'quarter', 半年付: 'half', 年付: 'year', 两年付: 'year2', 二年付: 'year2', 三年付: 'year3' };

function splitSections(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const secs = { head: [] };
  let cur = 'head';
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^([一二三四五六七八九十]+)、(.+)$/);
    if (m && /^-{5,}\s*$/.test(lines[i + 1] || '')) { cur = m[1]; secs[cur] = []; i++; continue; }
    secs[cur].push(lines[i]);
  }
  return secs;
}

/** 顶层 "- k：v" 与缩进子项。键最长 14 个字符，避免把整句话误切 */
function parseBullets(lines = []) {
  const out = [];
  for (const raw of lines) {
    const top = raw.match(/^- (.*)$/);
    const sub = raw.match(/^\s{2,}- (.*)$/);
    const numd = raw.match(/^\d+\.\s*(.*)$/);
    if (sub && out.length) { out[out.length - 1].sub.push(sub[1].trim()); continue; }
    const text = top ? top[1] : numd ? numd[1] : null;
    if (text == null) continue;
    const kv = text.match(/^(.{1,14}?)(?:：|:\s)(.*)$/);
    out.push(kv ? { k: kv[1].trim(), v: kv[2].trim(), sub: [] } : { k: null, v: text.trim(), sub: [] });
  }
  return out;
}
const get = (items, ...keys) => { for (const k of keys) { const f = items.find((i) => i.k === k); if (f) return f.v; } return ''; };

function parseTraffic(s) {
  const m = s.match(/([\d.]+)\s*(GB|TB)/);
  if (!m) return null;
  return Math.round(num(m[1]) * (m[2] === 'TB' ? 1000 : 1));
}
function parsePrices(s) {
  const p = {};
  for (const m of s.matchAll(/(月付|季付|半年付|两年付|二年付|三年付|年付)\s*¥\s*([\d.,]+)/g)) p[CYCLE_KEYS[m[1]]] = num(m[2]);
  if (!Object.keys(p).length) {
    const mo = s.match(/¥\s*([\d.,]+)\s*\/\s*月/); if (mo) p.month = num(mo[1]);
    const yr = s.match(/¥\s*([\d.,]+)\s*\/\s*年/); if (yr) p.year = num(yr[1]);
  }
  return p;
}
function splitName(item) {
  const i = item.indexOf('：');
  if (i < 0) return { rawName: item.trim(), rest: '' };
  return { rawName: item.slice(0, i).trim(), rest: item.slice(i + 1).trim() };
}
function nameParts(rawName) {
  const m = rawName.match(/^(.*?)（(.*)）$/);
  return m ? { name: m[1].trim(), qualifier: m[2].trim() } : { name: rawName, qualifier: '' };
}
const trailingNote = (s) => { const m = s.match(/（([^（）]*)）\s*$/); return m ? m[1] : ''; };
// 年付小包名称后面的括号有两种内容：线路说明（如「全 IPLC 专线」「IEPL」）和套餐的英文名（如「Breeze」）。
// 只有带线路词的才是线路限定词，写进 qualifier；其余的（多半是英文名）写进 nameNote，不能当成线路标注。
export const LINE_WORD = /IPLC|IEPL|专线|BGP|中转|直连/;

function parsePlans(lines) {
  const groups = parseBullets(lines);
  const plans = { cycle: [], annualPack: [], unlimited: [], dedicated: [], longNotes: [] };
  for (const g of groups) {
    const key = g.k || g.v;
    let kind = null;
    if (/^周期套餐/.test(key)) kind = 'cycle';
    else if (/^长周期/.test(key)) kind = 'long';
    else if (/^年付(小包|轻量)/.test(key)) kind = 'annualPack';
    else if (/^不限时/.test(key)) kind = 'unlimited';
    else if (/^独享/.test(key)) kind = 'dedicated';
    if (!kind) throw new Error('未识别的套餐分组：' + key);
    for (const item of g.sub) {
      const { rawName, rest } = splitName(item);
      const { name, qualifier } = nameParts(rawName);
      if (kind === 'long') {
        const prices = parsePrices(rest);
        if (rest && Object.keys(prices).length) {
          const target = plans.cycle.find((p) => p.name === name);
          if (!target) throw new Error('长周期价格找不到对应套餐：' + name);
          Object.assign(target.prices, prices);
        } else plans.longNotes.push(item.trim());
        continue;
      }
      if (kind === 'cycle') {
        plans.cycle.push({ name, qualifier, gb: parseTraffic(rest), prices: parsePrices(rest), note: trailingNote(rest) });
      } else if (kind === 'annualPack') {
        const isLine = LINE_WORD.test(qualifier);
        const pack = { name, qualifier: isLine ? qualifier : '', gb: parseTraffic(rest), yearPrice: parsePrices(rest).year ?? null, note: trailingNote(rest) };
        if (qualifier && !isLine) pack.nameNote = qualifier;
        plans.annualPack.push(pack);
      } else if (kind === 'unlimited') {
        const pm = rest.match(/¥\s*([\d.,]+)/);
        plans.unlimited.push({ name, qualifier, gb: parseTraffic(rest), price: pm ? num(pm[1]) : null, note: trailingNote(rest) });
      } else if (kind === 'dedicated') {
        const hasGb = /GB\s*\/\s*月/.test(rest);
        plans.dedicated.push({ name, qualifier, gb: hasGb ? parseTraffic(rest) : null, monthPrice: parsePrices(rest).month ?? null, note: trailingNote(rest) || rest.replace(/^.*?¥[\d.,]+\/月[，,]?\s*/, '') });
      }
    }
  }
  return plans;
}

const REGION = '香港|台湾|日本|新加坡|美国|马来西亚|欧洲|巴西|韩国';
function parseSpeed(lines = []) {
  const text = lines.join('\n').trim();
  if (!text || /^待观察实测中/.test(text)) return [];
  const blocks = [];
  let cur = null;
  for (const line of lines) {
    const h = line.match(/^【(.+?)】\s*(.*)$/);
    if (h) { cur = { label: h[1], header: h[2].trim(), lines: [] }; blocks.push(cur); continue; }
    if (cur) cur.lines.push(line);
  }
  return blocks.map((b) => {
    const body = b.lines.join('\n');
    const bullets = parseBullets(b.lines);
    if (/品牌方提供测速/.test(b.label)) {
      const regions = [...body.matchAll(new RegExp(`(${REGION})（(\\d+) 个节点）：平均速度中位数 ([\\d,.]+) MB/s（约 ([\\d,.]+) Mbps），TLS 延迟中位数 (\\d+) ms`, 'g'))]
        .map((m) => ({ region: m[1], nodes: num(m[2]), medianMBs: num(m[3]), medianMbps: num(m[4]), tlsMs: num(m[5]) }));
      return {
        type: 'brand-miaoko', time: b.header, tool: get(bullets, '测试工具'), line: get(bullets, '测试线路'),
        nodes: num((get(bullets, '测试节点').match(/共 (\d+) 个/) || [])[1] ?? NaN), regions,
        anomalies: get(bullets, '异常节点'),
      };
    }
    if (/宽带节点实测图/.test(b.label)) {
      const band = b.header.match(/(\d{2}:\d{2})[–-](\d{2}:\d{2})/);
      const core = body.match(/(?:可识别)?节点 (\d+) 个(?:｜覆盖 \d+ 个地区)?｜响应 (\d+) 个｜超时 (\d+) 个(?:（(.+?)）)?｜响应率 ([\d.]+)%/);
      const lat = body.match(/平均延迟 ([\d.]+) ms(?:（不含超时）)?｜最低 (\d+) ms(?:（.+?）)?｜最高 (\d+) ms/);
      const aux = body.match(/自动选择 (\d+) ms｜故障转移 (\d+) ms｜DIRECT (\d+) ms/);
      const rows = b.lines.filter((l) => /^\|/.test(l) && !/^\|\s*-/.test(l) && !/地区/.test(l)).map((l) => {
        const c = l.split('|').slice(1, -1).map((x) => x.trim());
        const ms = (x) => (/—/.test(x) ? null : num(x.replace(/\s*ms/, '')));
        return { region: c[0], nodes: num(c[1]), responded: num(c[2]), timeouts: num(c[3]), avgMs: ms(c[4]), minMs: ms(c[5]), maxMs: ms(c[6]) };
      });
      return {
        type: 'client-latency', time: b.header, date: (b.header.match(/^(.*?)(?:之间)?，/) || [])[1] || b.header,
        band: band ? `${band[1]}–${band[2]}` : '', source: get(bullets, '数据来源'), scope: get(bullets, '样本范围') || get(bullets, '统计口径'),
        nodes: core ? num(core[1]) : null, responded: core ? num(core[2]) : null, timeouts: core ? num(core[3]) : null,
        timeoutNodes: core?.[4] || '', responseRate: core ? num(core[5]) : null,
        avgMs: lat ? num(lat[1]) : null, minMs: lat ? num(lat[2]) : null, maxMs: lat ? num(lat[3]) : null,
        aux: aux ? { auto: num(aux[1]), fallback: num(aux[2]), direct: num(aux[3]) } : null, regions: rows,
      };
    }
    if (/站长实测/.test(b.label)) {
      const m = body.match(/下载 ([\d.]+) Mbps｜上传 ([\d.]+) Mbps｜延迟 ([\d.]+) ms｜抖动 ([\d.]+) ms/);
      const load = body.match(/满载延迟：下载 ([\d.]+) ms｜上传 ([\d.]+) ms/);
      return {
        type: 'owner-ipcheck', time: b.header, tool: get(bullets, '测试工具'), node: get(bullets, '测试节点'),
        downMbps: m ? num(m[1]) : null, upMbps: m ? num(m[2]) : null, latencyMs: m ? num(m[3]) : null, jitterMs: m ? num(m[4]) : null,
        loadedDownMs: load ? num(load[1]) : null, loadedUpMs: load ? num(load[2]) : null,
        quality: get(bullets, 'IPCheck 质量评估'), youtube: get(bullets, 'YouTube'), connectivity: get(bullets, '连通性'),
      };
    }
    return { type: 'other', label: b.label, time: b.header, text: body.trim() };
  });
}

function parseBrand(file) {
  const text = readFileSync(file, 'utf8');
  const key = basename(file, '.md');
  const slug = SLUGS[key];
  if (!slug) throw new Error('没有为该文件登记 slug：' + key);
  const s = splitSections(text);
  const headText = s.head.join('\n');
  const meta = headText.match(/资料核实：(.+?)（依据(.+?)，(\d{4}-\d{2}-\d{2}) 核对）｜更新日期：(\d{4}-\d{2}-\d{2})/);
  if (!meta) throw new Error(key + '：缺少资料核实行');
  const basic = parseBullets(s['一']);
  const lines2 = parseBullets(s['二']);
  const plans = parsePlans(s['三']);
  const rules = parseBullets(s['四']).map((i) => (i.k ? `${i.k}：${i.v}` : i.v));
  const client = parseBullets(s['五']);
  const media = parseBullets(s['六']);
  const coupon = parseBullets(s['七']);
  const support = parseBullets(s['八']);
  const speed = parseSpeed(s['十']);

  const regionLine = get(lines2, '节点地区');
  const nodeMatch = regionLine.match(/(\d+)\s*(\+?)\s*个节点/);
  const discountText = get(coupon, '折扣');
  const dm = discountText.match(/^([\d.]+)\s*折/);
  const name = get(basic, '中文名');
  // 「- 站长实测：ChatGPT 实际打开可正常使用」这种短句会被 parseBullets 切成 k='站长实测'、v=正文，
  // 只看 v 会把它漏掉，所以键本身是「品牌方检测 / 站长实测」时把键拼回去。
  const unlockTests = media.flatMap((i) => [i.k && /^(品牌方检测|站长实测)/.test(i.k) ? `${i.k}：${i.v}` : i.v, ...i.sub]).filter((t) => /^(品牌方检测|站长实测)/.test(t));

  return {
    slug, sourceFile: basename(file), name,
    nameEn: get(basic, '英文名', '英文品牌'), alias: get(basic, '别名'),
    founded: get(basic, '成立时间'), officialSite: get(basic, '官网'),
    affiliateUrl: get(basic, '推广链接'),
    verifiedDate: meta[3], updatedDate: meta[4], verifyBasis: meta[2], verifyScope: meta[1],
    network: {
      regionsText: regionLine, nodeCount: nodeMatch ? num(nodeMatch[1]) : null, nodeCountPlus: nodeMatch ? nodeMatch[2] === '+' : false,
      perRegion: get(lines2, '各地区节点数'), perRegionLines: lines2.find((i) => i.k === '各地区线路类型')?.sub ?? [],
      lineType: get(lines2, '线路类型') || (lines2.find((i) => /^线路类型/.test(i.k || ''))?.sub ?? []).join('；'),
      lineFeature: get(lines2, '线路特点'), protocol: get(lines2, '协议'), multiplier: get(lines2, '倍率'),
      extra: lines2.filter((i) => ['历史记录', '轻量B版节点'].includes(i.k)).map((i) => `${i.k}：${i.v}`),
    },
    plans, rules,
    client: {
      devices: get(client, '设备数'), systems: get(client, '支持系统'), thirdParty: get(client, '第三方客户端'),
      clash: get(client, '可导入 Clash'), subscription: get(client, '订阅链接获取'), other: get(client, '电视盒子、软路由等其他设备'),
      download: get(client, '下载渠道'),
    },
    media: {
      streaming: get(media, '流媒体'), ai: get(media, 'AI 工具'), social: get(media, '跨境 / 社交'),
      ipNote: media.filter((i) => !i.k && /IP$/.test(i.v) || (!i.k && /^(使用原生|全节点使用)/.test(i.v))).map((i) => i.v)[0] || '',
      unlockTests,
      unlockNotes: media.flatMap((i) => [i.v, ...i.sub]).filter((t) => /送中|没有给出结果/.test(t)),
    },
    coupon: {
      code: get(coupon, '优惠码'), discountText, discount: dm ? num(dm[1]) / 10 : null,
      applies: get(coupon, '适用套餐'), excludes: get(coupon, '不适用'), limit: get(coupon, '使用限制'),
    },
    support: {
      channels: get(support, '客服渠道'), hours: get(support, '客服时间'), refund: get(support, '退款'),
      trial: get(support, '试用'), payment: get(support, '付款方式'), paymentNote: get(support, '付款提示'),
    },
    speed,
    speedPending: !speed.length,
  };
}

function validate(b) {
  const errs = [];
  if (!b.name) errs.push('缺中文名');
  if (!/^https:\/\//.test(b.affiliateUrl)) errs.push('缺推广链接');
  if (!b.plans.cycle.length) errs.push('没有周期套餐');
  for (const p of b.plans.cycle) {
    if (!p.gb) errs.push(`周期套餐 ${p.name} 缺流量`);
    if (!(p.prices.month > 0)) errs.push(`周期套餐 ${p.name} 缺月付价`);
  }
  for (const p of b.plans.annualPack) if (!p.gb || !(p.yearPrice > 0)) errs.push(`年付小包 ${p.name} 数据不全`);
  for (const p of b.plans.unlimited) if (!p.gb || !(p.price > 0)) errs.push(`不限时包 ${p.name} 数据不全`);
  for (const p of b.plans.dedicated) if (!(p.monthPrice > 0)) errs.push(`定制线路 ${p.name} 缺价格`);
  if (!b.coupon.code) errs.push('缺优惠码');
  return errs;
}

/** 不致命但要让人看到的情况：同一组里有重名的档位（价格变更检测靠名称区分档位） */
export function warnings(b) {
  const out = [];
  const groups = { 周期套餐: b.plans.cycle, 年付小包: b.plans.annualPack, 不限时流量包: b.plans.unlimited, 定制线路: b.plans.dedicated };
  for (const [label, list] of Object.entries(groups)) {
    const seen = new Map();
    for (const p of list) seen.set(p.name, (seen.get(p.name) || 0) + 1);
    for (const [name, n] of seen) if (n > 1) out.push(`${label}里有 ${n} 档同名「${name}」${label === '不限时流量包' ? '，变更检测按「名称 + 流量」区分' : '，变更检测会互相覆盖，请在资料里改成不同的名称'}`);
  }
  return out;
}

export function importAll({ from } = {}) {
  mkdirSync(SRC, { recursive: true });
  if (from) {
    for (const f of readdirSync(from).filter((f) => f.endsWith('.md'))) copyFileSync(join(from, f), join(SRC, f));
  }
  const files = readdirSync(SRC).filter((f) => f.endsWith('.md')).sort();
  const brands = files.map((f) => parseBrand(join(SRC, f)));
  const problems = brands.flatMap((b) => validate(b).map((e) => `${b.name || b.sourceFile}：${e}`));
  if (problems.length) throw new Error('品牌数据校验失败：\n' + problems.join('\n'));
  const slugs = new Set(brands.map((b) => b.slug));
  if (slugs.size !== brands.length) throw new Error('slug 重复');
  return brands;
}

const sha = (s) => createHash('sha1').update(s).digest('hex').slice(0, 16);
function planFingerprint(b) {
  return sha(JSON.stringify([b.plans, b.coupon, b.rules, b.client, b.support, b.network]));
}
/**
 * 解析器改动前的指纹算法，只用来识别「解析器变了、来源资料没变」。
 * 2026-12-23：年付小包括号里的非线路内容从 qualifier 挪到了 nameNote。旧算法是把括号内容一律放在 qualifier。
 * 锁文件里没有来源资料哈希（src）的旧条目靠它判断；以后每次改解析器影响到指纹字段时，在这里补一条还原规则。
 */
function legacyFingerprints(b) {
  const plans = { ...b.plans, annualPack: b.plans.annualPack.map(({ nameNote, ...p }) => ({ ...p, qualifier: p.qualifier || nameNote || '' })) };
  return [sha(JSON.stringify([plans, b.coupon, b.rules, b.client, b.support, b.network]))];
}
/** 来源资料的哈希（去掉 BOM、统一换行）。来源没变而指纹变了，说明变的是解析器，不算资料变更 */
const sourceHash = (file) => sha(readFileSync(join(SRC, file), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'));
/** 本地日期。不用 toISOString：它按 UTC 取日期，北京时间早上 8 点前会得到前一天 */
const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// 每一档的价格单独记一份，下次导入时逐项对比，能说清是哪一档、从多少变成多少。
// 不限时流量包的键带上流量：有的品牌几档同名（唯兔云三档都叫「永久不限时」），只用名称会互相覆盖。
const unlimitedKey = (p) => `${p.name} ${p.gb}GB｜流量包`;
const legacyUnlimitedKey = (p) => `${p.name}｜流量包`; // 2026-12-23 之前的键
function priceMap(b) {
  const m = {};
  for (const p of b.plans.cycle) for (const [c, v] of Object.entries(p.prices)) m[`${p.name}｜${c}`] = v;
  for (const p of b.plans.annualPack) m[`${p.name}｜年付小包`] = p.yearPrice;
  for (const p of b.plans.unlimited) m[unlimitedKey(p)] = p.price;
  for (const p of b.plans.dedicated) m[`${p.name}｜定制月付`] = p.monthPrice;
  return m;
}
/**
 * 把旧锁文件里的价格表换成现在的键名，换键不算价格变化。
 * 旧键「名称｜流量包」只对应一档时，原价照搬到新键上继续比较；对应多档（同名被覆盖过）时旧值只剩一档的，
 * 没法逐档比较，这几档按现价记入，不报「新增 / 下架」。
 */
function migrateOldPrices(b, oldPrices) {
  const out = { ...oldPrices };
  const byLegacy = new Map();
  for (const p of b.plans.unlimited) byLegacy.set(legacyUnlimitedKey(p), [...(byLegacy.get(legacyUnlimitedKey(p)) || []), p]);
  for (const [legacy, list] of byLegacy) {
    if (!(legacy in out)) continue;
    if (list.some((p) => unlimitedKey(p) in out)) continue; // 已经是新键
    const oldValue = out[legacy];
    delete out[legacy];
    if (list.length === 1) out[unlimitedKey(list[0])] = oldValue;
    else for (const p of list) out[unlimitedKey(p)] = p.price;
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const i = process.argv.indexOf('--from');
  const brands = importAll({ from: i > 0 ? process.argv[i + 1] : undefined });
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(brands, null, 1) + '\n');

  // 变更检测：只有来源资料变了、并且指纹也变了的品牌才算「有真实改动」，供 lastmod 与 IndexNow 使用。
  // 解析器修复造成的指纹变化不算：来源资料哈希没变（或旧算法的指纹仍对得上）时，保留原来的 changedOn。
  const prev = existsSync(LOCK) ? JSON.parse(readFileSync(LOCK, 'utf8')) : {};
  const today = localDate();
  const next = {}; const changed = []; const priceChanges = []; const parserOnly = [];
  for (const b of brands) {
    const fp = planFingerprint(b);
    const src = sourceHash(b.sourceFile);
    const old = prev[b.slug];
    const prices = priceMap(b);
    const sourceSame = !!old && (old.fp === fp || (old.src ? old.src === src : legacyFingerprints(b).includes(old.fp)));
    if (old && old.prices && !sourceSame) {
      const oldPrices = migrateOldPrices(b, old.prices);
      for (const [k, v] of Object.entries(prices)) {
        if (!(k in oldPrices)) priceChanges.push(`${b.name}：新增 ${k} ¥${v}`);
        else if (oldPrices[k] !== v) priceChanges.push(`${b.name}：${k} ¥${oldPrices[k]} → ¥${v}`);
      }
      for (const k of Object.keys(oldPrices)) if (!(k in prices)) priceChanges.push(`${b.name}：下架 ${k}（原 ¥${oldPrices[k]}）`);
    }
    if (sourceSame) {
      // 来源没变：日期原样保留，只把指纹、来源哈希和价格表的键更新到当前解析器的写法
      next[b.slug] = { fp, changedOn: old.changedOn, source: old.source, src, prices };
      if (old.fp !== fp) parserOnly.push(b.name);
    } else {
      next[b.slug] = { fp, changedOn: old ? today : b.updatedDate, source: b.updatedDate, src, prices };
      if (old) changed.push(b.name);
    }
  }
  const removed = Object.keys(prev).filter((s) => !next[s]);
  writeFileSync(join(root, 'data', 'brands.changes.json'), JSON.stringify({ checked: today, changedBrands: changed, priceChanges, removedBrands: removed, parserOnly }, null, 1) + '\n');
  mkdirSync(dirname(LOCK), { recursive: true });
  writeFileSync(LOCK, JSON.stringify(next, null, 1) + '\n');

  const count = (k) => brands.reduce((n, b) => n + b.plans[k].length, 0);
  console.log(`已导入 ${brands.length} 家品牌`);
  console.log(`周期套餐 ${count('cycle')} 档｜年付小包 ${count('annualPack')} 档｜不限时流量包 ${count('unlimited')} 档｜独享/定制 ${count('dedicated')} 档`);
  console.log(`有测速资料 ${brands.filter((b) => !b.speedPending).length} 家｜待补 ${brands.filter((b) => b.speedPending).map((b) => b.name).join('、')}`);
  console.log(changed.length ? `本次有变化的品牌：${changed.join('、')}` : '与上次导入相比没有品牌资料变化');
  if (parserOnly.length) console.log(`解析方式有调整、来源资料没变（不算资料变化，日期不动）：${parserOnly.join('、')}`);
  if (priceChanges.length) console.log(`价格与档位变化 ${priceChanges.length} 处：\n  ` + priceChanges.join('\n  '));
  if (removed.length) console.log(`上次有、这次没有的品牌：${removed.join('、')}（对应页面需要决定保留、跳转还是下线）`);
  const warns = brands.flatMap((b) => warnings(b).map((w) => `${b.name}：${w}`));
  if (warns.length) console.log(`提示 ${warns.length} 条：\n  ` + warns.join('\n  '));
}
