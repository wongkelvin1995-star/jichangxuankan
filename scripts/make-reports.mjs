// 生成 reports/ 下的九份报告。所有数字都取自检查脚本的输出、数据文件和构建产物，这里不手写任何结果。
// 用法：node scripts/make-reports.mjs（先跑完 build、check:seo、check:originality、check:perf）
//   --out-dir <目录>    报告写到哪里（默认 reports）
//   --dist <目录>       读哪个构建目录（默认 dist）
//   --data-dir <目录>   检查数据（seo.json 等）从哪里读（默认 reports/.data）
//   --lab <文件>        实验室测量结果从哪里读（默认 data/perf-lab.json；给了 --data-dir 且那里有 perf-lab.json 时读那一份）
// 写报告的规矩：
//   1. 没有数据就写「无数据」「未取样」「未完成比对」「未测量」，不估算、不补预期值。
//   2. 不写任何搜索排名、收录的结果或承诺。站点没上线，这些数据一条都没有。
//   3. 检查数据比构建产物旧，或者查的不是同一个目录，要在报告里标出来。
//      正式演练构建（dist-prod-sim）比当前构建产物旧时，它的检查结果同样不算数。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, rel, walk, urlOf, readJson, parse, strip, attr } from './lib/html.mjs';
import { site } from '../site.config.mjs';
import { pages, pageByPath, articles, topics } from '../src/lib/registry.mjs';
import { brands, stats, featured, checkItems, checkScore, refundClass, trialClass, latestSpeedDateText, yuan, STATS_DATE, RECENT_DAYS, verifyRange, verifyBasisText, refundGroups, trialGroups, speedRecency, REFUND_LABEL, TRIAL_LABEL } from '../src/lib/data.mjs';
import { RANK_UPDATED } from '../src/data/ranking.mjs';
import { editorial } from '../src/data/editorial.mjs';
import { SITES } from './lib/sites.mjs';

const argv = process.argv.slice(2);
const arg = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const at = (p) => path.resolve(ROOT, p);
const OUT_DIR = arg('--out-dir') ? at(arg('--out-dir')) : rel('reports');
const DIST = arg('--dist') ? at(arg('--dist')) : rel('dist');
const DATA_DIR = arg('--data-dir') ? at(arg('--data-dir')) : rel('reports', '.data');
const shown = (p) => { const r = path.relative(ROOT, p).split(path.sep).join('/'); return r && !r.startsWith('..') ? r : p; };
if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.error(`没有构建产物 ${shown(DIST)}，请先运行 npm run build`); process.exit(1); }

const dataFile = (name) => path.join(DATA_DIR, name);
const D = (name) => readJson(dataFile(name), null);
const seo = D('seo.json'), orig = D('originality.json'), perf = D('perf-static.json'), inow = D('indexnow.json'), ui = D('ui-audit.json');
// 实验室测量：--lab 指定的文件优先；给了 --data-dir 且那里有 perf-lab.json 就读那一份；否则读默认位置
const LAB_FILE = arg('--lab') ? at(arg('--lab')) : arg('--data-dir') && fs.existsSync(path.join(DATA_DIR, 'perf-lab.json')) ? path.join(DATA_DIR, 'perf-lab.json') : rel('data', 'perf-lab.json');
const lab = readJson(LAB_FILE, null);
const serpPages = readJson(rel('data', 'serp', 'pages-jichangtuijian.json'), null);
const comp = readJson(rel('data', 'competitors', 'status.json'), { results: [] });
const fixes = readJson(rel('data', 'fix-log.json'), { fixes: [] }).fixes;
const ranking = readJson(rel('data', 'ranking-log.json'), { entries: [] }).entries;
const changes = readJson(rel('data', 'brands.changes.json'), null);
if (!seo || !orig || !perf) { console.error(`缺少检查数据（${shown(DATA_DIR)}）：请先运行 check:seo、check:originality、check:perf`); process.exit(1); }

// —— 小工具 ——
const today = new Date().toLocaleDateString('sv'); // 本地日期，格式 YYYY-MM-DD
const pct = (n, d = 1) => (n == null || Number.isNaN(n) ? '—' : (n * 100).toFixed(d) + '%');
const esc = (s) => String(s ?? '').replace(/\|/g, '｜').replace(/\n/g, ' ');
const table = (head, rows) => (rows.length ? ['| ' + head.join(' | ') + ' |', '|' + head.map(() => '---').join('|') + '|', ...rows.map((r) => '| ' + r.map(esc).join(' | ') + ' |')].join('\n') : '（无）');
const msg = (w) => (typeof w === 'string' ? w : [w.scope && `[${w.scope}]`, w.mode && `[${w.mode}]`, w.type && `[${w.type}]`, w.url, w.msg].filter(Boolean).join(' '));
const norm = (k) => String(k).replace(/\s/g, '').toLowerCase();
const fmtTime = (d) => (d ? `${d.toLocaleDateString('sv')} ${d.toLocaleTimeString('sv').slice(0, 5)}` : '—');
const median = (list) => { const v = list.filter((x) => x != null).sort((a, b) => a - b); return v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : Math.round((v[v.length / 2 - 1] + v[v.length / 2]) / 2)) : null; };
const listOr = (list, empty = '无') => (list.length ? list.join('、') : empty);
// 报告里“九个监测词”“四个词”这类中文数目都从清单长度算，清单变了字跟着变。
// 只用在量词前面（“×个”“×份”），所以 2 写“两”；超过十的直接写阿拉伯数字
const CN_NUM = ['零', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十'];
const cn = (n) => CN_NUM[n] ?? String(n);
// 正文里提到 HTML 标签时包成行内代码，不然 Markdown 渲染时会被当成真的标签吃掉
const codeTags = (s) => String(s ?? '').replace(/<\/?[a-z][a-z0-9]*>/gi, (m) => '`' + m + '`');
// 百分比的差，写成“多 / 少 x 个百分点”
const ppDiff = (from, to) => { const d = (to - from) * 100; return Math.abs(d) < 0.05 ? '一样' : `${d > 0 ? '多' : '少'} ${Math.abs(d).toFixed(1)} 个百分点`; };
const DOCS_TODO = '../docs/资料待确认清单.md';
const todoLink = `[docs/资料待确认清单.md](${DOCS_TODO})`;

// —— 数据新不新、查的是不是同一个目录 ——
const distTime = fs.statSync(path.join(DIST, 'index.html')).mtime;
const timeOf = (name, json, key = 'generated') => (json?.[key] ? new Date(json[key]) : fs.existsSync(dataFile(name)) ? fs.statSync(dataFile(name)).mtime : null);
const T = { seo: timeOf('seo.json', seo), orig: timeOf('originality.json', orig), perf: timeOf('perf-static.json', perf), ui: ui ? timeOf('ui-audit.json', ui) : null, lab: lab?.measured ? new Date(lab.measured) : null, inow: inow ? timeOf('indexnow.json', inow) : null };
// 检查脚本都在构建之后跑，时间早于构建产物就说明是上一版页面的数据（留 60 秒余量）
const isStale = (t) => !!t && t.getTime() < distTime.getTime() - 60000;
const staleTag = (t) => (t == null ? '没有数据' : isStale(t) ? `**早于当前构建产物（${fmtTime(distTime)}），是改动之前的数据，要重跑**` : '晚于当前构建产物');
const sameDir = (d) => !d || path.resolve(ROOT, d) === DIST;
const dirNotes = [
  !sameDir(seo.results?.[0]?.dir) && `seo.json 检查的是 ${shown(path.resolve(ROOT, seo.results[0].dir))}`,
  !sameDir(orig.dist) && `originality.json 检查的是 ${orig.dist}`,
  !sameDir(perf.dist) && `perf-static.json 检查的是 ${perf.dist}`,
].filter(Boolean);
// seo.json 的结果：第一条是被检查的主构建（预览或正式），带 sim 的是占位域名的正式演练构建
const mainRes = seo.results[0];
const simRes = seo.results.find((r, i) => i > 0 && (r.sim || r.mode !== 'preview')) || null;
// 演练构建要和主构建是同一版页面才算数。check:seo 只要目录在就会查它，所以这里另外比时间：
//   old     演练构建早于当前构建产物（改了页面只重跑 build、没重跑 build:prod-sim）
//   gone    seo.json 里有它的结果，但目录现在不在了
//   recheck 演练构建是在 SEO 检查之后才重新生成的，seo.json 里查的是上一份
const simIndex = simRes ? path.join(path.resolve(ROOT, simRes.dir), 'index.html') : null;
const simTime = simIndex && fs.existsSync(simIndex) ? fs.statSync(simIndex).mtime : null;
const simState = !simRes ? 'none' : !simTime ? 'gone' : isStale(simTime) ? 'old' : T.seo && T.seo.getTime() < simTime.getTime() - 60000 ? 'recheck' : 'ok';
const simOK = simState === 'ok';
const simBad = simRes && !simOK;
const SIM_REDO = { old: '要重跑 `npm run build:prod-sim`，再跑 `npm run check:seo`', gone: '要重跑 `npm run build:prod-sim`，再跑 `npm run check:seo`', recheck: '要重跑 `npm run check:seo`' }[simState] || '';
const SIM_WHY = { old: `演练构建生成于 ${fmtTime(simTime)}，早于当前构建产物（${fmtTime(distTime)}），是改动之前的`, gone: `seo.json 里有演练构建的结果，但 ${simRes?.dir} 现在不存在`, recheck: `演练构建生成于 ${fmtTime(simTime)}，晚于这次的 SEO 检查（${fmtTime(T.seo)}），seo.json 里查的是上一份演练构建` }[simState] || '';
const SIM_OLD = { old: '改动之前的结果', gone: '目录已不存在的那份演练构建的结果', recheck: '上一份演练构建的结果' }[simState] || '';
const SIM_SHORT = { old: '演练构建是改动之前的', gone: '演练构建的目录现在不存在', recheck: '演练构建在 SEO 检查之后换过' }[simState] || '';
/** 演练构建栏里的数字：不算数时在后面标出来 */
const simVal = (v) => (!simRes ? '未检查' : simOK ? v : `${v}（${SIM_OLD}，不算数）`);
const dataLines = [
  `数据来源与时间（构建产物 ${shown(DIST)} 生成于 ${fmtTime(distTime)}）：`,
  `- SEO 检查 seo.json：${fmtTime(T.seo)}，${staleTag(T.seo)}`,
  `- 正式演练构建 ${simRes ? simRes.dir : 'dist-prod-sim'}：${!simRes ? '这次的 seo.json 里没有它的检查结果' : simOK ? `生成于 ${fmtTime(simTime)}，晚于当前构建产物` : `**${SIM_WHY}，${SIM_REDO}**`}`,
  `- 原创性检查 originality.json：${fmtTime(T.orig)}，${staleTag(T.orig)}`,
  `- 静态性能检查 perf-static.json：${fmtTime(T.perf)}，${staleTag(T.perf)}`,
  `- 界面检查 ui-audit.json：${ui ? `${fmtTime(T.ui)}，${staleTag(T.ui)}` : '没有数据（未运行 scripts/audit-ui.mjs）'}`,
  `- 实验室测量 ${shown(LAB_FILE)}：${lab ? `${fmtTime(T.lab)}，${staleTag(T.lab)}` : '没有数据（未运行 scripts/measure-lab.mjs）'}`,
  ...(dirNotes.length ? [`- **注意：${dirNotes.join('；')}，和这次读取的构建目录不是同一个，下面的数字可能对不上。**`] : []),
].join('\n');
const anyStale = [T.seo, T.orig, T.perf].some(isStale) || simBad;

// —— 测试结果现跑现取 ——
const t = spawnSync(process.execPath, ['--test', 'scripts/tests/'], { cwd: rel(), encoding: 'utf8' });
const tOut = `${t.stdout || ''}\n${t.stderr || ''}`;
const tn = (k) => { const m = tOut.match(new RegExp(`ℹ ${k} (\\d+)`)); return m ? Number(m[1]) : null; };
const tests = { total: tn('tests'), pass: tn('pass'), fail: tn('fail'), failing: [...new Set([...tOut.matchAll(/^✖ (.+?) \(\d+(?:\.\d+)?ms\)\s*$/gm)].map((m) => m[1]))] };
const testsText = tests.total == null ? '没有取到测试结果（测试命令没有正常输出）' : `自动测试 ${tests.total} 项，通过 ${tests.pass} 项，失败 ${tests.fail} 项`;
const testsOk = tests.total != null && tests.total > 0 && tests.fail === 0;

const head = (title, lines = []) => `# ${title}\n\n生成时间：${today}｜统计基准日：${STATS_DATE}｜站点模式：${site.isProd ? '正式' : '预览（noindex，未上线）'}｜站名：${site.name}（占位，可用 SITE_NAME 修改）\n${lines.map((l) => '\n' + l).join('')}\n\n${dataLines}\n`;
const out = {};
const main = pages.filter((p) => p.kind !== 'util');
const kindName = { home: '首页', tool: '功能与目录页', topic: '专题页', article: '文章', brand: '品牌页', util: '辅助页' };
const byKind = (k) => pages.filter((p) => p.kind === k);
const N = stats.brandCount;

const mainIsPreview = mainRes.mode === 'preview';
const errOf = (re) => seo.errors.filter((e) => re.test(msg(e)));
const kc = seo.keywordCoverage || null;
const fp = seo.fingerprints || null;
const missSet = new Set((kc?.missing || []).map((m) => `${m.path}\n${norm(m.keyword)}`));
const landed = (p, k) => (!kc ? '数据里没有这一项' : !p ? '—' : missSet.has(`${p}\n${norm(k)}`) ? '**没有**' : '有');

// —— 关键词归属与监测词 ——
const owner = new Map();
for (const p of pages) for (const k of [p.primary, ...(p.keywords || [])].filter(Boolean)) if (!owner.has(norm(k))) owner.set(norm(k), p.path);
const own = (k) => owner.get(norm(k)) || '缺';
// 监测词分三组，来源分开标注
const CORE = ['机场推荐', '2027机场推荐', '机场推荐2027', 'VPN', 'VPN推荐', 'Clash', 'Clash机场', 'Shadowrocket', 'Shadowrocket机场'];
const BOOST = ['便宜机场', '便宜机场推荐', '性价比机场', '性价比机场推荐'];
const SINGLE = ['VPN', 'Clash', 'Shadowrocket'];
const INSTEAD = ['VPN推荐', 'Clash机场', 'Shadowrocket机场'];
// 建议同时追踪的长尾：只列登记表里确实有归属页的
const LONGTAIL = ['Clash怎么用', 'Clash订阅', 'Shadowrocket怎么用', '小火箭订阅', 'VPN和机场的区别'].filter((k) => owner.has(norm(k)));
const WATCH = [...CORE.map((k) => ({ k, group: 'core' })), ...BOOST.map((k) => ({ k, group: 'boost' })), ...LONGTAIL.map((k) => ({ k, group: 'tail' }))];
// 必应取样：data/serp/ 下所有 bing-日期.json，同一个词取最近一次。以后补了取样文件，这里自动跟上
const serpDir = rel('data', 'serp');
const serpSamples = (fs.existsSync(serpDir) ? fs.readdirSync(serpDir) : []).filter((f) => /^bing-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().map((f) => ({ file: f, ...readJson(path.join(serpDir, f), {}) }));
const sampleOf = (k) => {
  for (const s of [...serpSamples].reverse()) { const q = Object.keys(s.queries || {}).find((x) => norm(x) === norm(k)); if (q && s.queries[q].length) return { date: s.sampled || s.file.slice(5, 15), list: s.queries[q], file: s.file }; }
  return null;
};
// 一次取样看了前几条：取各词取样条数里最大的那个
const SERP_N = Math.max(0, ...WATCH.map((w) => sampleOf(w.k)?.list.length || 0));
const UNSAMPLED = '**未取样，需人工补取样**';
// 站长点名要加强的词和原有监测词没取样，要人工补；本站自己建议的长尾只标「未取样」
const unsampledText = (w) => (w.group === 'tail' ? '未取样' : UNSAMPLED);
const CORE_NAME = `原有${cn(CORE.length)}个监测词`, BOOST_NAME = `站长指定加强的${cn(BOOST.length)}个词`, SINGLE_NAME = `${SINGLE.join('、')} ${cn(SINGLE.length)}个单词`;
const sourceOf = (w) => (w.group === 'core' ? CORE_NAME : w.group === 'boost' ? '站长指定加强' : '本站建议同时追踪的长尾');
const unsampled = WATCH.filter((w) => !sampleOf(w.k));
// 加强词、长尾词各有哪些没取样。全都没取样时写“都没有”，不把同一串词再抄一遍
const boostUnsampled = BOOST.filter((k) => !sampleOf(k)), tailUnsampled = LONGTAIL.filter((k) => !sampleOf(k));
const BOOST_SAMPLE_LINE = !boostUnsampled.length ? `${BOOST_NAME}（${BOOST.join('、')}）都已取样`
  : boostUnsampled.length === BOOST.length ? `${BOOST_NAME}（${BOOST.join('、')}）**一个都还没有必应取样**`
    : `${BOOST_NAME}里，${boostUnsampled.join('、')} **还没有必应取样**，${BOOST.filter((k) => sampleOf(k)).join('、')} 已取样`;
// 结果页类型：按取样到的标题用词粗分，不读对方正文。标题没命中时再看网址：
// 域名里含查询词本身（vpn、clash、shadowrocket 这类拉丁字母词）、路径又只是首页、语言目录或下载目录的，是产品或客户端自己的官网，归「下载、官网、教程」
const TOOL_WORDS = ['下载', 'download', '官网', '官方', '教程', '说明', '知识库', '指南', '入门', '客户端', '安装', '配置'];
const LIST_WORDS = ['推荐', '排行', '榜', '对比', '评测', '清单'];
const TOOL_RE = new RegExp(TOOL_WORDS.join('|'), 'i'), LIST_RE = new RegExp(LIST_WORDS.join('|'));
const HOME_PATH = /^(?:\/(?:zh|cn|en|zh[-_](?:cn|tw|hk|hans|hant)))?(?:\/(?:downloads?|dl)(?:\.html?)?)?\/?$/i;
const productSite = (url, query) => {
  const word = (String(query).match(/[a-z]{3,}/i) || [])[0];
  if (!word) return false;
  const [host, ...rest] = String(url).replace(/^https?:\/\//i, '').split('/');
  return host.toLowerCase().includes(word.toLowerCase()) && HOME_PATH.test('/' + rest.join('/'));
};
const kindOfResult = ([url = '', title = ''], query = '') => (/机场|梯子/.test(title) ? 'air' : /VPN/i.test(title) && LIST_RE.test(title) ? 'vpn' : TOOL_RE.test(title) || productSite(url, query) ? 'tool' : 'other');
const serpKinds = (k) => { const s = sampleOf(k); if (!s) return null; const c = { air: 0, vpn: 0, tool: 0, other: 0, n: s.list.length, date: s.date, list: s.list }; for (const r of s.list) c[kindOfResult(r, k)]++; return c; };
const hostOf = (u) => String(u).split('/')[0];
// 几个单词（VPN、Clash、Shadowrocket）的取样里机场类页面是不是都很少：全都取过样、且每个词标题带「机场」的不超过 2 条，才下“进前三不现实”的判断
const singlesSampled = SINGLE.map((k) => ({ k, c: serpKinds(k) })).filter((x) => x.c);
const singlesUnrealAll = singlesSampled.length === SINGLE.length && singlesSampled.every((x) => x.c.air <= 2);

// —— 推荐顺序模型、主推品牌、七项可核对项 ——
const F = featured;
const ranked = brands.filter((b) => b.rankInfo), unrankedBrands = brands.filter((b) => !b.rankInfo);
const withAffiliate = brands.filter((b) => b.affiliateUrl);
const withOfficial = brands.filter((b) => b.officialSite);
const ORDER_MODEL = `品牌先后用的是编辑部推荐顺序（${RANK_UPDATED} 排定）：由站长指定，不是测速名次，也不是打分结果；${withAffiliate.length === N ? `${N} 家都有推广链接` : `${N} 家里 ${withAffiliate.length} 家有推广链接`}，顺序可能受合作关系影响，页面上已披露。前 ${ranked.length} 位逐家写了一条理由和一条要留意的事${unrankedBrands.length ? `，其后 ${unrankedBrands.length} 家（${unrankedBrands.map((b) => b.name).join('、')}）没有逐家写理由，彼此按最低月付从低到高排` : ''}`;
const fItems = checkItems(F), fScore = checkScore(F);
// 可核对项一共几项，由数据层的清单长度决定
const ITEMS_N = fScore.total, ITEMS_NAME = `${cn(ITEMS_N)}个可核对项`;
const F_LINE = `主推（推荐顺序第一位）是${F.name}：${ITEMS_NAME}满足 ${fScore.ok} / ${fScore.total}（满足的：${listOr(fItems.filter((c) => c.ok).map((c) => c.label))}；不满足的：${listOr(fItems.filter((c) => !c.ok).map((c) => c.label))}），${F.speed.length ? `有 ${F.speed.length} 条测速记录` : '**没有测速资料**'}`;
const itemLabels = checkItems(brands[0]).map((c) => c.label);
// 「是哪几家」一律写出名字：满足的不超过一半就列满足的，超过一半就列不满足的那几家
const itemRows = itemLabels.map((label, i) => { const okList = brands.filter((b) => checkItems(b)[i].ok), noList = brands.filter((b) => !checkItems(b)[i].ok); return [label, `${okList.length} / ${N}`, okList.length === N ? '全部' : !okList.length ? '没有' : okList.length <= N / 2 ? okList.map((b) => b.name).join('、') : `除 ${noList.map((b) => b.name).join('、')} 之外的 ${okList.length} 家`]; });
const scoreDist = {}; for (const b of brands) { const k = checkScore(b).ok; scoreDist[k] = (scoreDist[k] || 0) + 1; }

// —— 待站长确认的清单：只数条目，不抄内容 ——
const todoFile = rel('docs', '资料待确认清单.md');
const todo = fs.existsSync(todoFile) ? fs.readFileSync(todoFile, 'utf8').split(/^## /m).slice(1).map((sec) => ({ title: sec.split(/\r?\n/)[0].trim(), items: (sec.match(/^(?:\d+\.|-) /gm) || []).length })) : null;
const TODO_LINE = todo ? `待站长确认的问题都在 ${todoLink}：${todo.map((s) => `${s.title} ${s.items} 条`).join('；')}。` : `待站长确认的问题清单 ${todoLink} 不存在，需要重新整理。`;

// —— 构建产物里现读的东西 ——
const distDocs = walk(DIST, (f) => f.endsWith('.html')).map((f) => { const html = fs.readFileSync(f, 'utf8'); return { url: urlOf(DIST, f), html, d: parse(html) }; });
const textOf = (u) => { const x = distDocs.find((y) => y.url === u); return x ? strip(x.html.replace(/<head[\s\S]*?<\/head>/i, ' ')) : ''; };
const docOf = (u) => distDocs.find((x) => x.url === u)?.d || null;
const homeDoc = docOf('/');
const typesOf = (d) => [...new Set(d.jsonld.flatMap((j) => (j['@graph'] || [j]).map((x) => x && x['@type'])).flat().filter(Boolean))];
const homeSchema = typesOf(homeDoc);
const homeH2 = homeDoc.headings.filter((h) => h.level === 2).length;
const allSchema = [...new Set(distDocs.flatMap((x) => typesOf(x.d)))];
const ratingSchema = allSchema.filter((x) => /Rating|Review/.test(x));
/** 指向某页的站内链接：多少个页面链过来、其中链接文字带某个词的有多少、正文之外（页头页脚）带这个词的入口覆盖多少页 */
const inlinks = (target, kw) => {
  let fromPages = 0, withKw = 0, chrome = 0;
  for (const { url, d } of distDocs) {
    if (url === target || url === '/404.html') continue;
    const ls = d.links.filter((a) => (a.href || '').split('#')[0] === target);
    if (ls.length) fromPages++;
    if (ls.some((a) => norm(a.text).includes(norm(kw)))) withKw++;
    if (ls.some((a) => !a.inMain && norm(a.text).includes(norm(kw)))) chrome++;
  }
  return { fromPages, withKw, chrome };
};
const otherPages = distDocs.filter((x) => x.url !== '/404.html').length - 1;
const uncheckedSites = orig.cross.filter((c) => !c.checked);
const checkedSites = orig.cross.filter((c) => c.checked);
const uncheckedRemote = uncheckedSites.filter((u) => SITES.includes(u.label));
// 对照对象分两种，报告里计数时分开写：线上抓到的指定站点，和本机的构建产物（不是线上版本）。没比到的指定站点不在任何统计里
const checkedRemoteN = checkedSites.filter((c) => c.kind === 'remote').length, checkedLocalN = checkedSites.filter((c) => c.kind === 'local').length;
const SCOPE_TEXT = `指定的 ${SITES.length} 个站点里比到的 ${checkedRemoteN} 个${checkedLocalN ? `，加本机兄弟站点的构建产物 ${checkedLocalN} 个（不是它们的线上版本）` : ''}`;
const btSites = orig.beyondText?.sites || [];
const btRemote = btSites.filter((s) => s.kind === 'remote'), btLocal = btSites.filter((s) => s.kind === 'local');
const splitCount = (pred) => `已比对的 ${btRemote.length} 个指定站点里 ${btRemote.filter(pred).length} 个${btLocal.length ? `、本机构建产物 ${btLocal.length} 个里 ${btLocal.filter(pred).length} 个` : ''}`;
const NOT_CMP = uncheckedRemote.length ? `另有 ${uncheckedRemote.length} 个指定站点未完成比对，不在统计内` : '';
const UNCHECKED_LINE = uncheckedSites.length ? `${uncheckedSites.map((u) => `${u.label}（${u.reason}${u.localStandIn ? '；本机有它的构建产物，另行比对，但那不是线上版本' : ''}）`).join('、')}未完成比对` : '';
const labOK = !!lab && Object.values(lab.pass).every(Boolean);
const labStale = isStale(T.lab);
// 点击或键入触发了、但浏览器没有报告事件耗时的测量组（旧版数据没有这一项，记为 null）
const labNoEvent = lab && Array.isArray(lab.interactionsNoEvent) ? lab.interactionsNoEvent : null;
const labNoReading = (labNoEvent || []).filter((x) => x.noReading);
const labInteract = lab ? `${lab.pass.interaction ? '达标' : '未达标'}${labNoReading.length ? `（其中 ${labNoReading.length} 组的点击或键入没有读数）` : ''}` : '';
const FIELD = '无真实用户数据，仅实验室测量';
const uiS = ui?.summary || null;
const len = (x) => (Array.isArray(x) ? x.length : x ?? 0);
const uiNewMissing = uiS ? ['scrollNoFocus', 'pinnedTablesMobile', 'tallestRowsMobile', 'inlineLinksMobile', 'mobileHeights'].filter((k) => uiS[k] === undefined) : [];
// 界面检查用的视口宽度从数据里取（没有数据时这些行本来就不输出）
const vw = (k) => ui?.views?.[k]?.width ?? '—';
// 原创性检查的各条线：originality.json 的 thresholds 里有就用它；旧版数据没有这个字段，用旧版脚本当时的值
const OT = { templateShare: 0.25, templateMin: 3, titleNear: 0.4, intentNear: 0.5, orderSame: 5, homeTitleNear: 0.4, crossBrandFail: 0.35, crossBrandWarn: 0.2, thinOwn: 60, thinChars: 500, ...(orig.thresholds || {}) };

// —— 首页、标题、披露、页面日期现在是什么样：全部从构建产物里读，不在这里写死 ——
const homeX = distDocs.find((x) => x.url === '/');
// 首页模块顺序：<main> 里带 id 的 <section>，按出现先后；模块里带 id 的工具区（class 含 tool）记在所在模块后面
const homeModules = (() => {
  const secs = [];
  for (const m of homeDoc.main.matchAll(/<(section|div|form)\b[^>]*>/gi)) {
    const id = attr(m[0], 'id');
    if (!id) continue;
    if (m[1].toLowerCase() === 'section') secs.push({ id, at: m.index, tools: [] });
    else if (secs.length && /\btool\b/.test(attr(m[0], 'class') || '')) secs.at(-1).tools.push(id);
  }
  const h2s = [...homeDoc.main.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)].map((m) => ({ at: m.index, text: strip(m[1]) }));
  return secs.map((s, i) => ({ ...s, h2: h2s.find((h) => h.at > s.at && h.at < (secs[i + 1]?.at ?? Infinity))?.text || null }));
})();
const HOME_ORDER_LINE = homeModules.length
  ? `首页模块顺序（按构建产物里带 id 的区块先后，共 ${homeModules.length} 个）：${homeModules.map((s) => `#${s.id}${s.tools.length ? `（含工具区 ${s.tools.map((t) => '#' + t).join('、')}）` : ''}`).join(' → ')}。各模块的小标题依次是：${homeModules.map((s) => s.h2 || '（没有 H2）').join(' / ')}`
  : '**首页的构建产物里没有读到带 id 的模块，要查**';
// 首页排行里折叠起来的那一段：包着排行列表的 <details>，以及按视口宽度去掉 open 的内联脚本
const rankFold = (() => {
  for (const m of homeDoc.main.matchAll(/<details\b[^>]*>[\s\S]*?<\/details>/gi)) {
    const tag = m[0].match(/<details\b[^>]*>/i)[0], id = attr(tag, 'id');
    const ol = m[0].match(/<ol\b[^>]*>/i);
    if (!id || !ol || !/ranklist/.test(attr(ol[0], 'class') || '')) continue;
    const start = Number(attr(ol[0], 'start')) || null, count = (m[0].match(/<li\b/gi) || []).length;
    const script = [...(homeX?.html || '').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((s) => s[1]).find((s) => s.includes(`'${id}'`) || s.includes(`"${id}"`) || s.includes(`#${id}`));
    const px = script && /removeAttribute\(\s*['"]open['"]\s*\)/.test(script) ? Number((script.match(/max-width:\s*(\d+)px/) || [])[1]) || null : null;
    return { id, openInHtml: attr(tag, 'open') != null, from: start, to: start != null ? start + count - 1 : null, count, px };
  }
  return null;
})();
const foldRange = rankFold ? (rankFold.from != null ? `第 ${rankFold.from} 到 ${rankFold.to} 位（${rankFold.count} 家）` : `${rankFold.count} 家`) : '';
const RANK_FOLD_LINE = !rankFold ? '首页推荐排行没有折叠的部分（构建产物里没有找到包着排行列表的 `<details>`）'
  : `首页推荐排行的${foldRange}放在 \`<details id="${rankFold.id}">\` 里。初始 HTML ${rankFold.openInHtml ? '带 open，这几家的理由和链接都在页面里' : '**不带 open，初始就是收起的**'}；${rankFold.px ? `页面里的内联脚本在视口宽度不超过 ${rankFold.px}px 时去掉 open，所以手机上默认收起、点一下展开，更宽的屏幕默认展开` : '**没有找到按视口宽度收起它的脚本**'}`;
// 手机上的页面高度：有折叠时要同时有收起和展开两个数。数只取自 ui-audit.json，没有就写未测。
// 字段约定（scripts/audit-ui.mjs 的 summary.mobileHeights[网址]）：w375 / w320 是载入后的默认状态（窄屏默认收起），
// w375Expanded / w320Expanded 是把 <main> 里的 <details> 全部展开之后的高度。
const mobileH = uiS?.mobileHeights || null;
const screensOf = (h, view) => (h != null && ui?.views?.[view]?.height ? `约 ${(h / ui.views[view].height).toFixed(1)} 屏` : '');
const pxText = (h, view) => { const s = screensOf(h, view); return `${h} 像素${s ? `（${s}）` : ''}`; };
// 载入后的默认状态算不算“收起”：页面里要有按视口宽度收起的脚本，而且这个视口不比脚本的界限宽
const foldedAt = (view) => !!rankFold?.px && typeof ui?.views?.[view]?.width === 'number' && ui.views[view].width <= rankFold.px;
const heightPair = (h, key, view) => {
  const loaded = h?.[key], expanded = h?.[`${key}Expanded`];
  if (!rankFold) return loaded != null ? `${vw(view)} 宽 ${pxText(loaded, view)}` : `${vw(view)} 宽未测`;
  return `${vw(view)} 宽：${foldedAt(view) ? '收起（载入后的默认状态）' : '载入后的默认状态 '}${loaded != null ? pxText(loaded, view) : '**未测**'}，展开 ${expanded != null ? pxText(expanded, view) : '**未测**'}`;
};
const homeH = mobileH?.['/'] || null;
// 括号里不再套括号：“第 9 到 16 位这 8 家”
const foldPlain = rankFold ? (rankFold.from != null ? `第 ${rankFold.from} 到 ${rankFold.to} 位这 ${rankFold.count} 家` : `折叠起来的 ${rankFold.count} 家`) : '';
const BOTH_UNMEASURED = rankFold ? '收起 **未测**，展开 **未测**' : '**未测**';
const HOME_HEIGHT_LINE = `首页在手机上的高度${rankFold ? `（${foldPlain}收起、展开各一个数）` : ''}：${!uiS ? `${BOTH_UNMEASURED}（没有 ui-audit.json）`
  : !homeH ? `${BOTH_UNMEASURED}（这份 ui-audit.json 里没有首页的高度）`
    : `${heightPair(homeH, 'w375', 'mobile')}；${heightPair(homeH, 'w320', 'small')}${rankFold && homeH.w375Expanded == null && homeH.w320Expanded == null ? '。这份 ui-audit.json 只量了载入后的默认状态，没有量展开之后的高度，要用补了这一项的 `scripts/audit-ui.mjs` 重跑' : ''}${isStale(T.ui) ? `（**数据早于当前构建${rankFold ? '，量的时候首页是不是已经有这段折叠，这份数据看不出来' : ''}，要重跑**）` : ''}`}`;
// <title> 带不带站名
const titleOf = (x) => x.d.titles[0] || '';
const withSiteName = distDocs.filter((x) => titleOf(x).endsWith(site.name)), noSiteName = distDocs.filter((x) => !titleOf(x).endsWith(site.name));
const homeTitleBuilt = homeDoc.titles[0] || '', homeHasSuffix = homeTitleBuilt.endsWith(site.name);
const TITLE_LINE = `首页的 \`<title>\` 是“${homeTitleBuilt}”：${homeHasSuffix ? '**后面接了站名**' : '不带站名后缀'}，${homeTitleBuilt === pageByPath['/'].title ? '和登记表里站长写死的那一句一字不差' : `**和登记表里的首页标题（${pageByPath['/'].title}）不一样，要查**`}。构建产物的 ${distDocs.length} 个 HTML 里，\`<title>\` 以站名“${site.name}”结尾的 ${withSiteName.length} 个${noSiteName.length ? `，不带的 ${noSiteName.length} 个（${noSiteName.map((x) => x.url).slice(0, 6).join('、')}${noSiteName.length > 6 ? ' 等' : ''}）` : ''}`;
// 利益披露段：现在有几种写法、各在多少页。文字原样取自构建产物，组件改了这里跟着变
const disclosures = (() => {
  const by = new Map();
  let pagesWith = 0;
  for (const x of distDocs) {
    const ms = [...x.html.matchAll(/<p\b[^>]*class="[^"]*\bdisclosure\b[^"]*"[^>]*>([\s\S]*?)<\/p>/gi)];
    if (ms.length) pagesWith++;
    for (const t of new Set(ms.map((m) => strip(m[1]).replace(/\s+/g, '')))) { if (!by.has(t)) by.set(t, []); by.get(t).push(x.url); }
  }
  return { pagesWith, variants: [...by.entries()].map(([text, urls]) => ({ text, urls })).sort((a, b) => b.urls.length - a.urls.length) };
})();
const kindCount = (urls) => { const c = {}; for (const u of urls) { const k = kindName[pageByPath[u]?.kind] || '其他'; c[k] = (c[k] || 0) + 1; } return Object.entries(c).map(([k, n]) => `${k} ${n}`).join('、'); };
const homeDisclosed = /推广合作|佣金/.test(homeDoc.mainText), homeToDisclosure = homeDoc.links.some((a) => a.inMain && /^\/about\/#disclosure$/.test(a.href || ''));
const noDisclosure = distDocs.filter((x) => pageByPath[x.url] && pageByPath[x.url].kind !== 'util' && !/<p\b[^>]*class="[^"]*\bdisclosure\b/.test(x.html)).map((x) => x.url);
// 没有披露段的页面上有没有推广外链；全站页脚里那一句披露（写到推广或佣金，并链到 /about/#disclosure）覆盖多少页
const sponsoredOn = (u) => (docOf(u)?.links || []).filter((a) => /\bsponsored\b/.test(a.rel || '')).length;
const noDisclosureWithAff = noDisclosure.filter((u) => sponsoredOn(u) > 0);
const footerOf = (html) => [...html.matchAll(/<footer\b[\s\S]*?<\/footer>/gi)].map((m) => m[0]).at(-1) || '';
const footDisclosed = distDocs.filter((x) => { const f = footerOf(x.html); return /推广|佣金/.test(strip(f)) && /href="\/about\/#disclosure"/.test(f); }).map((x) => x.url);
const DISCLOSURE_LINES = [
  `利益披露段（\`class="disclosure"\`）出现在 ${disclosures.pagesWith} / ${distDocs.length} 个页面，共 ${disclosures.variants.length} 种写法（文字原样取自构建产物，最后一句是链接文字）：`,
  ...disclosures.variants.map((v) => `  - ${v.urls.length} 页（${kindCount(v.urls)}）：“${v.text}”`),
  `  - 主体页面里没有这一段的 ${noDisclosure.length} 个${noDisclosure.length ? `：${noDisclosure.join('、')}。这几页里带推广外链的：${noDisclosureWithAff.length ? noDisclosureWithAff.map((u) => `${u}（${sponsoredOn(u)} 条）`).join('、') : '没有'}` : ''}。首页${noDisclosure.includes('/') ? `不用这一段，正文里${homeDisclosed ? '有' : '**没有**'}写到推广合作或佣金的句子，${homeToDisclosure ? '并链到 /about/#disclosure' : '**没有链到 /about/#disclosure**'}` : '也用了这一段'}`,
  `  - 页脚另有一句全站通用的披露（写到推广或佣金，并链到 /about/#disclosure）：${footDisclosed.length} / ${distDocs.length} 个页面的页脚里有${footDisclosed.length < distDocs.length ? `，**没有的：${distDocs.filter((x) => !footDisclosed.includes(x.url)).map((x) => x.url).slice(0, 8).join('、')}**` : ''}`,
];
// 页面上的日期：登记表 updated 的取值，以及正文里看不看得到
const updatedDist = (() => { const c = {}; for (const p of main) c[p.updated] = (c[p.updated] || 0) + 1; return Object.entries(c).sort((a, b) => (a[0] < b[0] ? 1 : -1)); })();
const showsDate = (p, date) => { const d = docOf(p.path); return !!d && !!date && (d.mainText.includes(date) || d.main.includes(`datetime="${date}"`)); };
const nonBrandMain = main.filter((p) => p.kind !== 'brand'), brandMain = main.filter((p) => p.kind === 'brand');
const noUpdatedShown = nonBrandMain.filter((p) => !showsDate(p, p.updated)).map((p) => p.path);
const brandOf = (p) => brands.find((b) => b.url === p.path);
const DATE_LINE = `页面日期：登记表里主体页面的更新日期是 ${updatedDist.map(([d, n]) => `${d}（${n} 页）`).join('、')}。下面数的是正文（\`<main>\`）里有没有出现那个日期（文字或 \`<time datetime>\`），不核对它旁边写的是什么字：${nonBrandMain.length} 个非品牌页里，正文里出现本页登记的更新日期的 ${nonBrandMain.length - noUpdatedShown.length} 个${noUpdatedShown.length ? `，**没有出现的：${noUpdatedShown.join('、')}**` : ''}；${brandMain.length} 个品牌页里，正文里出现资料核对日的 ${brandMain.filter((p) => showsDate(p, brandOf(p)?.verifiedDate)).length} 个，出现登记表更新日期的 ${brandMain.filter((p) => showsDate(p, p.updated)).length} 个`;
// /about/ 纠错一节现在的最后一句（联系方式为空时页面写什么，从构建产物里读）
const aboutCorrection = (() => {
  const d = docOf('/about/');
  const sec = d && (d.main.match(/<section\b[^>]*\bid="correction"[^>]*>([\s\S]*?)<\/section>/i) || [])[1];
  const ps = sec ? [...sec.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => strip(m[1])) : [];
  return ps.at(-1) || null;
})();
// 周期套餐里的限时档数（页面上“78 档 / 79 档”两个数差在这里）；推广外链不合规的条数
const limitedN = brands.reduce((n, b) => n + b.plans.cycle.filter((p) => p.limited).length, 0);
const badAffAll = errOf(/sponsored|noopener|推广链接没有标注/).length;
// 写给站长看的占位句不该出现在页面上
const ownerNotes = distDocs.filter((x) => /待站长补充|待补充/.test(strip(x.html))).map((x) => x.url);

// ───────────────────────── 1. seo-audit ─────────────────────────
{
  const orphan = errOf(/孤立页/).length, dead = errOf(/死链/).length, badAnchor = errOf(/锚点/).length, noSlash = errOf(/缺少结尾斜杠/).length, badAff = errOf(/sponsored|noopener|推广链接没有标注/).length;
  const depthMax = Math.max(...Object.keys(mainRes.depthDist).map(Number));
  const uiProblems = uiS ? len(uiS.overflow.small) + len(uiS.overflow.mobile) + len(uiS.overflow.desktop) + len(uiS.offscreen.small) + len(uiS.offscreen.mobile) + len(uiS.offscreen.desktop) + len(uiS.consoleErrors) + len(uiS.failed) : null;
  const rows = [
    ['网站架构', `登记 ${pages.length} 个页面（主体 ${main.length} 个 + 辅助页 ${byKind('util').length} 个），构建产物 ${mainRes.stat.pages} 个 HTML（含 404）。点击深度分布 ${JSON.stringify(mainRes.depthDist)}，最深 ${depthMax} 层；孤立页 ${orphan} 个`, orphan || depthMax > 3 ? '有问题' : '通过'],
    ['页面 SEO', `检查了${mainIsPreview ? '预览构建' : '正式构建'}${!simRes ? '；**正式演练构建这次没有检查**' : simOK ? '和占位域名的正式演练构建' : `；**正式演练构建的结果不算数**（${SIM_WHY}）`}：标题、描述、H1、标题层级、canonical、OG、结构化数据、图片属性。错误 ${seo.errors.length} 个，提醒 ${seo.warnings.length} 条${simBad ? '（其中来自演练构建的那部分是旧结果）' : ''}`, seo.errors.length ? '未通过' : seo.warnings.length ? '通过（有提醒）' : '通过'],
    ['关键词落地', kc ? `登记的 ${kc.total} 个关键词里，${kc.missingCount} 个没有以原词写在归属页的标题、H1、描述或正文里，其中分级词（S+、S、A）${kc.missingTiered} 个。清单见 keyword-map.md` : '这份 seo.json 里没有关键词落地的数据，要用现在的 check:seo 重跑', kc ? (kc.missingCount ? `有 ${kc.missingCount} 个没落地` : '通过') : '未检查'],
    ['页面日期', fp ? (fp.baseline === 'created' ? `正文指纹基线（${shown(path.resolve(ROOT, fp.file))}）这次才建立，所以这次查不出“内容改了而更新日期没动”的页面；下次检查起才有对比` : `对比正文指纹基线：正文变了而登记表 updated 没变的页面 ${fp.changedWithoutDate.length} 个${fp.changedWithoutDate.length ? `（${fp.changedWithoutDate.join('、')}）` : ''}`) : '这份 seo.json 里没有页面指纹的数据，要用现在的 check:seo 重跑', fp ? (fp.baseline === 'created' ? '未能对比' : fp.changedWithoutDate.length ? '有页面要改日期' : '通过') : '未检查'],
    ['原创性与差异化', `站内两两比较 ${orig.internal.comparedPairs} 对；${SITES.length} 个指定站点里 ${SITES.length - uncheckedRemote.length} 个完成比对${uncheckedRemote.length ? `，${uncheckedRemote.map((u) => u.label).join('、')} 未完成比对` : ''}。错误 ${orig.errors.length} 个，提醒 ${orig.warnings.length} 条。只比字面，不是全网查重`, orig.verdict],
    ['品牌数据与内容防护', `${testsText}。覆盖：品牌数与来源文件一致、统计数字由数据算出、优惠码范围里的套餐名真实存在、编辑内容里的金额都能在资料里找到、禁用说法与全站防回归断言${tests.failing.length ? `。失败的断言：${tests.failing.join('；')}` : ''}`, testsOk ? '通过' : '未通过'],
    ['内部链接', `站内链接 ${mainRes.stat.internalLinks} 条：死链 ${dead} 条，锚点对不上 ${badAnchor} 条，缺结尾斜杠 ${noSlash} 条；带锚点的链接 ${mainRes.stat.hashLinks} 条。推广外链 ${mainRes.stat.affiliateLinks} 条，属性或标注不合规的 ${badAff} 条`, dead + badAnchor + noSlash + badAff ? '有问题' : '通过'],
    ['性能', `静态预算：错误 ${perf.errors.length}、提醒 ${perf.warnings.length}。${lab ? `实验室测量 ${lab.rows.length} 组（${fmtTime(T.lab)}${labStale ? '，**早于当前构建，页面改动后没有重测**' : ''}）：LCP ${lab.pass.lcp ? '达标' : '未达标'}、CLS ${lab.pass.cls ? '达标' : '未达标'}、交互 ${labInteract}` : '实验室测量未运行'}。${FIELD}`, !lab ? '实验室未测；无真实用户数据' : labStale ? '实验室数据过期，要重测；无真实用户数据' : labOK ? `实验室达标${labNoReading.length ? `（${labNoReading.length} 组交互没有读数）` : ''}；无真实用户数据` : '实验室有未达标项；无真实用户数据'],
    ['手机与桌面界面', uiS ? `无界面 Chrome 逐页检查 ${uiS.pages} 个页面，视口 ${Object.values(ui.views).map((v) => `${v.width}×${v.height}`).join('、')}${isStale(T.ui) ? '（**数据早于当前构建，要重跑**）' : ''}：横向溢出 ${len(uiS.overflow.small) + len(uiS.overflow.mobile) + len(uiS.overflow.desktop)} 页次，超出视口的元素 ${len(uiS.offscreen.small) + len(uiS.offscreen.mobile) + len(uiS.offscreen.desktop)} 页次，脚本报错 ${len(uiS.consoleErrors)} 页，打不开 ${len(uiS.failed)} 页。明细见下` : '没有 ui-audit.json，这一项未检查', !uiS ? '未检查' : isStale(T.ui) ? '数据过期，要重跑' : uiProblems ? '有问题' : '通过'],
    ['模拟正式环境', !simRes ? '**这次没有检查正式演练构建**（seo.json 里只有一个构建目录的结果）。canonical、sitemap、robots 在正式模式下是否正确，要运行 npm run build:prod-sim 后再跑 check:seo' : simOK ? `占位域名构建（${simRes.dir}，生成于 ${fmtTime(simTime)}）：站点地图 ${simRes.sitemapUrls} 个网址，canonical、OG、robots、IndexNow 密钥文件按正式规则检查，问题计入上面的错误数。${mainIsPreview ? `预览构建的站点地图网址 ${mainRes.sitemapUrls} 个（应为 0）` : ''}` : `**${SIM_WHY}。**seo.json 里关于它的结果（站点地图 ${simRes.sitemapUrls} 个网址等）不代表现在的页面，canonical、sitemap、robots 在正式模式下是否正确等于没有检查。${SIM_REDO}`, !simRes ? '未检查' : simState === 'recheck' ? '演练构建换过，要重跑检查' : simState === 'gone' ? '演练构建不在了，要重跑' : simBad ? '演练构建过期，要重跑' : seo.errors.length ? '见错误清单' : '通过'],
  ];
  const uiRows = uiS ? [
    ['检查的页面', uiS.pages], ['视口', Object.entries(ui.views).map(([k, v]) => `${k} ${v.width}×${v.height}`).join('，')],
    ['横向溢出的页面', `${vw('small')} 宽 ${len(uiS.overflow.small)}，${vw('mobile')} 宽 ${len(uiS.overflow.mobile)}，桌面 ${len(uiS.overflow.desktop)}`],
    ['有元素超出视口的页面', `${vw('small')} 宽 ${len(uiS.offscreen.small)}，${vw('mobile')} 宽 ${len(uiS.offscreen.mobile)}，桌面 ${len(uiS.offscreen.desktop)}`],
    [`点击目标过小（${vw('mobile')} 宽）`, `${len(uiS.smallTargets.mobile)} 个页面${uiS.smallTargetTotalMobile !== undefined ? `，共 ${uiS.smallTargetTotalMobile} 处` : ''}`],
    [`字号过小（${vw('mobile')} 宽）`, `${len(uiS.tinyText.mobile)} 个页面`],
    [`表格（${vw('mobile')} 宽）`, `${uiS.tablesMobile} 张，其中要横向滚动的 ${uiS.scrollTablesMobile} 张；没包滚动容器的：${vw('small')} 宽 ${len(uiS.tablesNoWrap.small)} 页，${vw('mobile')} 宽 ${len(uiS.tablesNoWrap.mobile)} 页`],
    ['可滚动但键盘聚焦不到、或没有名称的表格（scrollNoFocus）', uiS.scrollNoFocus ? `${vw('small')} 宽 ${len(uiS.scrollNoFocus.small)} 页，${vw('mobile')} 宽 ${len(uiS.scrollNoFocus.mobile)} 页，桌面 ${len(uiS.scrollNoFocus.desktop)} 页` : '这份数据里没有'],
    [`首列吸附的表格（pinnedTablesMobile，${vw('mobile')} 宽）`, uiS.pinnedTablesMobile ?? '这份数据里没有'],
    [`表格里最高的一行（tallestRowsMobile，${vw('mobile')} 宽，像素）`, uiS.tallestRowsMobile ? uiS.tallestRowsMobile.map((r) => `${r.url} ${r.h}`).join('，') : '这份数据里没有'],
    [`正文行内链接数（inlineLinksMobile，${vw('mobile')} 宽，全站合计）`, uiS.inlineLinksMobile ?? '这份数据里没有'],
    ['页面在手机上的总高度（mobileHeights，像素；载入后的默认状态）', mobileH ? Object.entries(mobileH).map(([u, h]) => `${u}：${vw('mobile')} 宽 ${h.w375 ?? '未测'}${h.w375 != null ? `（${screensOf(h.w375, 'mobile')}）` : ''}，${vw('small')} 宽 ${h.w320 ?? '未测'}`).join('；') : '这份数据里没有：未测'],
    ['首页折叠部分收起与展开的高度', HOME_HEIGHT_LINE.replace(/^[^：]*：/, '')],
    ['标题层级跳级 / H1 不是一个 / 图片缺属性或打不开', `${len(uiS.headingJumps)} / ${len(uiS.multiH1)} / ${len(uiS.imgNoSize) + len(uiS.imgNoAlt) + len(uiS.imgBroken)} 页`],
  ] : [];
  out['seo-audit.md'] = head('全站 SEO 验收报告', ['这份报告汇总各检查脚本这一次的实际结果，每个数字都来自脚本输出。**站点尚未上线，这里没有任何搜索排名或收录数据，也不对排名作任何预测。**', anyStale ? '**有检查数据早于当前构建产物（见下面的时间），下面的结论要重跑检查后才算数。**' : '']) + `
## 各项检查的实际结果

${table(['检查项', '实际检查内容与结果', '结论'], rows)}

## 页面数量

${table(['类型', '数量'], [...['home', 'tool', 'topic', 'article', 'brand'].map((k) => [kindName[k], byKind(k).length]), ['主体页面合计', main.length], ['辅助页', byKind('util').length], ['构建产物里的 HTML（含 404）', mainRes.stat.pages]])}

主体页面 ${main.length} 个 = 功能与目录页 ${byKind('home').length + byKind('tool').length} 个（含首页）+ 专题与文章 ${topics.length + articles.length} 个 + 品牌页 ${byKind('brand').length} 个。

## 构建检查结果

${table(['项目', mainIsPreview ? '预览构建' : '正式构建', `正式演练构建（占位域名）${simBad ? '：结果不算数' : ''}`], [
    ['HTML 文件', mainRes.stat.pages, simVal(simRes?.stat.pages)], ['站内链接', mainRes.stat.internalLinks, simVal(simRes?.stat.internalLinks)], ['推广外链', mainRes.stat.affiliateLinks, simVal(simRes?.stat.affiliateLinks)],
    ['图片', mainRes.stat.images, simVal(simRes?.stat.images)], ['JSON-LD 区块', mainRes.stat.jsonld, simVal(simRes?.stat.jsonld)], ['站点地图网址', mainRes.sitemapUrls, simVal(simRes?.sitemapUrls)],
  ])}
${simBad ? `\n**${SIM_WHY}。右栏的数字不代表现在的页面，${SIM_REDO}。**\n` : ''}
${mainIsPreview ? '预览构建的规则：每页 noindex、不输出 canonical、robots.txt 全站禁止抓取、站点地图不含网址。' : '这次检查的 dist 是正式模式构建的。'}**用真实域名做的正式构建${site.isProd ? '就是这次检查的 dist' : '还没有做过，也就没有检查过'}**；占位域名的演练构建只能说明规则写对了，不能代替它。上线前要对真实构建再跑一次 \`npm run check:seo\`，BING_VERIFICATION、INDEXNOW_KEY 留空时脚本会提醒。

## 结构化数据

构建产物里出现的类型：${allSchema.join('、') || '无'}。评分或评价类（Rating、AggregateRating、Review）：${ratingSchema.length ? `**出现了 ${ratingSchema.join('、')}，要删掉**` : '没有'}。本站不打分、不给星级，「可核对项 n/${ITEMS_N}」是资料能核对几项，不是评分。

## 手机与桌面界面

${uiS ? table(['项目', '结果'], uiRows) : `没有 ui-audit.json，手机与桌面界面这一项**未测**。先启动预览，再运行 \`node scripts/audit-ui.mjs\`。\n\n- ${HOME_HEIGHT_LINE}。`}
${uiS && uiNewMissing.length ? `\n这份 ui-audit.json 是旧版脚本生成的，缺少 ${uiNewMissing.join('、')}，要用现在的 \`scripts/audit-ui.mjs\` 重跑。\n` : ''}${uiS && isStale(T.ui) ? '\n**这份界面数据早于当前构建产物。页面改过之后没有重新检查，上表只代表改动之前的页面。**\n' : ''}
## 现在的站点是什么样（报告里的说法以此为准）

下面几条里，模块顺序、标题、折叠、披露文字、页面日期都是从这次的构建产物（${shown(DIST)}）里读出来的，页面改了这里跟着变。

- ${ORDER_MODEL}。
- ${F_LINE}。
- ${ITEMS_NAME}按统计基准日 ${STATS_DATE} 计算（其中“最近一次测速在 ${RECENT_DAYS} 天内”不随构建日期变化）。逐项统计见 brand-coverage.md。
- ${HOME_ORDER_LINE}。
- ${RANK_FOLD_LINE}。${HOME_HEIGHT_LINE}。
- ${TITLE_LINE}。
- ${DISCLOSURE_LINES.join('\n')}
- ${DATE_LINE}。
- 写给站长看的占位句（“待站长补充”“待补充”）在构建产物里出现的页面：${ownerNotes.length} 个${ownerNotes.length ? `（**${ownerNotes.join('、')}，上线前要改掉**）` : ''}。
- ${TODO_LINE}

## 检查脚本覆盖的项目

- 登记的页面是否都生成了；标题、描述、H1 是否与登记表一致、是否重复。
- 标题层级是否跳级；\`lang\`、favicon 是否齐全。（viewport 不在 check:seo 的检查里，由 \`scripts/audit-ui.mjs\` 逐页记录。）
- canonical、OG、robots 是否符合当前模式；有没有把占位域名或临时域名写进预览构建。
- JSON-LD 类型；**不允许出现评分或评价类结构化数据**；FAQPage 必须有页面上可见的问答。
- 图片的 alt、宽高。
- 链接：死链、缺少结尾斜杠、锚点不存在、推广链接属性与标注、含糊的链接文字、正文里重复的同词链接。
- 每类页面的最少正文字数；主关键词是否出现在标题、H1、描述里；登记的关键词是否以原词写在归属页上（只提醒）。
- 首页必备模块和 ${N} 个品牌名是否都在初始 HTML 里。
- 孤立页、点击深度、robots.txt、sitemap.xml、rss.xml、_headers、IndexNow 密钥文件。
- 关键词归属是否唯一，S+、S、A 三级关键词是否都有对应页面。
- 正文指纹：内容变了而登记表的更新日期没变的页面（只提醒）。
- 资料是否超过 60 天未核对（当前 ${seo.stale.length} 家）。

## 当前的错误与提醒

错误：${seo.errors.length} 个。${seo.errors.length ? '\n\n' + seo.errors.slice(0, 60).map((e) => '- ' + msg(e)).join('\n') : ''}

提醒：${seo.warnings.length} 条。${seo.warnings.length ? '\n\n' + seo.warnings.slice(0, 60).map((e) => '- ' + msg(e)).join('\n') : ''}

## 自动测试

${testsText}。${tests.failing.length ? `失败的断言：\n\n${tests.failing.map((x) => '- ' + x).join('\n')}` : ''}

## 建站过程中记录的修复（${fixes.length} 项）

来自 \`data/fix-log.json\`，只记实际发生过的修复。

${table(['类别', '怎么发现的', '问题', '修复'], fixes.map((f) => [f.area, f.found, f.problem, f.fix]))}

## 这份验收不能说明什么

- 没有上线，Bing 没有抓取过任何页面，**排名、收录、展现、点击全部没有数据**。
- 检查的是构建产物，不是线上响应。HTTPS、www 跳转、缓存头要在绑定域名后再验一次。
- 结构化数据只做了类型与字段检查，没有经过 Bing 的标记验证工具（需要可公开访问的网址）。
- 用真实域名的正式构建没有检查过（见上）。
- 原创性只比了字面，范围是指定站点；推荐顺序、首页标题这类字面之外的相似见 content-originality.md。
`;
}

// ───────────────────────── 2. keyword-map ─────────────────────────
{
  const tierRows = seo.keywords.map.map((k) => [k.tier, k.keyword, k.path || '缺', k.path ? pageByPath[k.path].title : '', landed(k.path, k.keyword)]);
  const watchRows = WATCH.map((w) => { const p = owner.get(norm(w.k)); const s = sampleOf(w.k); return [w.k, sourceOf(w), s ? `${s.date} 取样` : unsampledText(w), p || '缺', p ? pageByPath[p].h1 : '', landed(p, w.k), p ? pageByPath[p].intent : '']; });
  // 登记表的 keywords 里含主关键词本身；“次要关键词”一列不再把它重复列一遍
  const secondary = (p) => (p.keywords || []).filter((k) => norm(k) !== norm(p.primary || '')).join('、') || '—';
  const pageRows = main.filter((p) => p.kind !== 'brand').map((p) => [p.path, kindName[p.kind], p.primary, secondary(p), p.intent]);
  const brandPages = byKind('brand');
  const brandRows = brandPages.map((p) => [p.path, p.primary, secondary(p)]);
  // 品牌页登记了哪些「品牌名 + 后缀」的词，各有多少页
  const suffix = {};
  for (const p of brandPages) { const b = brands.find((x) => x.url === p.path); for (const k of new Set([p.primary, ...(p.keywords || [])].filter(Boolean))) { const s = b && k.startsWith(b.name) ? k.slice(b.name.length) || '（品牌名本身）' : '其他'; suffix[s] = (suffix[s] || 0) + 1; } }
  const reviewPages = brandPages.filter((p) => (p.keywords || []).some((k) => /测评$/.test(k)));
  const missRows = (kc?.missing || []).map((m) => [m.path, m.keyword, m.tier || '—']);
  const home = pageByPath['/'];
  const methodNoScore = (docOf(own('机场评分'))?.headings || []).find((h) => h.level === 2 && /不做机场评分/.test(h.text))?.text || null;
  out['keyword-map.md'] = head('关键词与页面对应表', [`共 ${seo.keywords.total} 个关键词，重复归属 ${seo.keywords.duplicates.length} 个。规则：一个关键词只归一个页面，由 \`npm run test\` 和 \`npm run check:seo\` 强制。${kc ? `登记了但没有以原词写在归属页上的有 ${kc.missingCount} 个（分级词 ${kc.missingTiered} 个），清单在本页末尾。` : ''}`, '**关键词是布局依据，不是排名结果。站点未上线，没有任何关键词的排名数据。**']) + `
## 监测词的着陆页（共 ${WATCH.length} 个，来源分开标）

站长的目标是必应首页前三：主打「机场推荐、VPN、Clash」，重点加强「机场推荐、便宜机场、性价比机场」。下表只说明每个词由哪一页承接、取没取过样，不代表任何排名。

${table(['关键词', '来源', '必应结果取样', '着陆页', '页面 H1', '原词是否写在该页', '这个页面回答什么'], watchRows)}

- **${CORE_NAME}**${CORE.every((k) => sampleOf(k)) ? '都做过必应结果取样' : `里 ${CORE.filter((k) => sampleOf(k)).length} 个做过必应结果取样，没做的：${CORE.filter((k) => !sampleOf(k)).join('、')}`}（看的是别人谁排在前面，不是本站的排名）。
- ${BOOST_SAMPLE_LINE}${boostUnsampled.length ? `。这些词的结果页是什么类型、由文章承接对不对路，现在没有依据判断，需人工补取样` : ''}。归属：便宜两个词在 ${own('便宜机场推荐')}，性价比两个词在 ${own('性价比机场推荐')}。
- **${SINGLE_NAME}**见 ranking-tracker.md 的说明${singlesUnrealAll ? `：按现有取样，这${cn(SINGLE.length)}个单词进前三不现实，建议同时追踪「${INSTEAD.join('」「')}」等词${LONGTAIL.length ? `，以及长尾「${LONGTAIL.join('」「')}」` : ''}` : ''}。长尾词的排名不能当成这${cn(SINGLE.length)}个单词的排名。

## S+、S、A 三级关键词

${table(['级别', '关键词', '归属页面', '页面标题', '原词是否写在该页'], tierRows)}

## 相近关键词怎么分工

机场推荐这一组词最容易互相抢。分工如下（括号里是登记表现在的归属，写「缺」的是登记表里已经没有这个词）：

- **首页**（${own('机场推荐')}）承接「机场推荐」本身。首页登记的词：${[home.primary, ...(home.keywords || [])].filter((k, i, a) => a.indexOf(k) === i).join('、')}。首页的品牌先后是编辑部推荐顺序，不是打分排出来的名次。
- **带年份的词**：2027 的两个词归 ${own('2027机场推荐')}（${pageByPath['/2027/']?.intent || ''}），2026 归 ${own('2026机场推荐')}（${pageByPath['/2026/']?.intent || ''}）。
- **带条件的词**各归一篇文章，每篇只回答一个条件下的问题：稳定 → ${own('稳定机场推荐')}；便宜（「便宜机场」「便宜机场推荐」）→ ${own('便宜机场推荐')}；性价比（「性价比机场」「性价比机场推荐」）→ ${own('性价比机场推荐')}；高端与优质 → ${own('高端机场推荐')}。便宜、性价比这两组词首页不登记，由这两篇文章承接；首页和页头页脚到它们的入口数见 internal-links.md。
- **工具类的词**：「机场套餐」→ ${own('机场套餐')}，「机场价格」→ ${own('机场价格')}，「机场对比」→ ${own('机场对比')}，「机场测评」→ ${own('机场测评')}，「机场订阅」→ ${own('机场订阅')}。
- **「机场评分」**→ ${own('机场评分')}。本站不做评分，这个词只用来承接搜它的人。${methodNoScore ? `这一页有小节「${methodNoScore}」说明为什么不打分。` : '**这一页现在没有标题带“不做机场评分”的小节，要补。**'}
- **VPN、Clash、Shadowrocket** 各有一个主页，下面另有子页：单词归主页（${own('VPN')}、${own('Clash')}、${own('Shadowrocket')}），「VPN推荐」归 ${own('VPN推荐')}，“××机场”“××机场推荐”归子页（${own('Clash机场')}、${own('Shadowrocket机场')}）。

主关键词相近的页面对（字面相似度 ≥ ${OT.intentNear}，共 ${orig.intent.nearCount ?? orig.intent.near.length} 组）。相近不等于重复，但每一组都要人工确认两页回答的不是同一个问题：

${table(['页面一', '主关键词', '页面二', '主关键词', '字面相似度'], orig.intent.near.map((n) => [n.a, n.pa, n.b, n.pb, n.similarity]))}

## 每个页面的关键词与搜索意图

${table(['页面', '类型', '主关键词', '次要关键词', '搜索意图'], pageRows)}

## 品牌页

品牌页承接“品牌名 + 后缀”这类品牌词。登记情况：${Object.entries(suffix).map(([s, n]) => `${s} ${n} 页`).join('，')}。「××测评」只登记给有测速记录的品牌：现在登记了 ${reviewPages.length} 页，有测速资料的品牌是 ${stats.withSpeed} 家。品牌页标题句式示例：${brandPages[0]?.title || '—'}（${new Set(brandPages.map((p) => p.title)).size} 个标题互不相同）。

${table(['页面', '主关键词', '次要关键词'], brandRows)}

## 登记了但没有写在归属页上的关键词

${kc ? (missRows.length ? `检查范围：标题、H1、描述，加上 H1 之后的正文；去掉空白、不分大小写，要求原词连续出现。共 ${kc.missingCount} 个。处理办法只有两种：写进页面，或从登记表删掉（分级词在 check:seo 的必备名单里，只能写进页面）。\n\n${table(['页面', '关键词', '级别'], missRows)}` : `登记的 ${kc.total} 个关键词都以原词出现在各自的归属页上。`) : '这份 seo.json 里没有这项数据，要用现在的 `npm run check:seo` 重跑。'}

## 说明

- 关键词是布局依据，不是排名结果。站点未上线，没有任何关键词的排名数据。
- 长尾词分散在文章的次要关键词里，上线后以 Bing 网站管理员工具里实际出现的查询词为准再调整。
`;
}

// ───────────────────────── 3. content-originality ─────────────────────────
{
  const I = orig.internal, L = orig.limits, BP = I.brandPairs || null, HP = I.homeVsPlans || null, BT = orig.beyondText || null;
  // 含表格的参考口径（旧版 originality.json 没有）。判定只用正文口径，这里只把两个口径的数并排写出来
  const BPT = I.brandPairsWithTables || null;
  const tplCut = BP ? Math.max(OT.templateMin, Math.ceil(BP.pages * OT.templateShare)) : null;
  const pairOf = (p) => (p ? `${p.a} 与 ${p.b}` : '—');
  const rawTopProse = BP?.rawTop?.[0] || null;
  // 品牌页按正文口径数出来的字数（每页），用来和表格里的字数对照
  const brandProseRows = (I.proseChars || []).filter((x) => x.kind === 'brand');
  const brandProse = brandProseRows.map((x) => x.chars).sort((a, b) => a - b);
  // 20 个品牌页合计，表格里的字占多大比例（两边都是去掉标签后的字符数，含数字和标点，所以只说“约”）
  const sumOf = (k) => brandProseRows.reduce((n, x) => n + (x[k] || 0), 0);
  const tableShare = brandProseRows.length && brandProseRows.every((x) => x.tableChars != null) && sumOf('chars') + sumOf('tableChars') > 0 ? sumOf('tableChars') / (sumOf('chars') + sumOf('tableChars')) : null;
  const twoScopes = !BP ? '这份 originality.json 是旧版脚本生成的，没有品牌页两两的数字，要重跑 `npm run check:originality`。'
    : !BPT ? `这份 originality.json 里没有含表格的数（旧版脚本生成）：含表格的重合**未测**，要重跑 \`npm run check:originality\`。现在只有正文口径（表格不计）的数：不去模板最高 ${pct(BP.rawMax)}、中位数 ${pct(BP.rawMedian)}；去模板后最高 ${pct(BP.max)}、中位数 ${pct(BP.median)}。`
      : `上面两组数字，以及站内重合的提醒线、判错线，用的都是**正文口径**：${codeTags(I.proseScope)}。品牌页每页有 ${BPT.tablesPerPage.min === BPT.tablesPerPage.max ? BPT.tablesPerPage.min : `${BPT.tablesPerPage.min} 到 ${BPT.tablesPerPage.max}`} 张表，表里的文字每页 ${BPT.tableChars.min} 到 ${BPT.tableChars.max} 字（中位数 ${BPT.tableChars.median} 字），正文口径一个字都没有算${brandProse.length ? `；同一批页面按正文口径数出来的是每页 ${brandProse[0]} 到 ${brandProse.at(-1)} 字` : ''}${tableShare != null ? `。${BPT.pages} 个品牌页合起来，表格里的字约占 ${pct(tableShare, 0)}，这一部分正文口径量不到` : ''}。

另算了一个**含表格的口径**：${codeTags(BPT.scope)}。它不改判定线，也不改结论的算法。${BPT.pages} 个品牌页两两共 ${BPT.pairs} 对，两个口径各是多少：

${table(['品牌页两两', '正文口径（不计表格，用于判定）', '含表格（只作参考）', '差多少'], [
        ['不去模板：最高', `${pct(BP.rawMax)}${rawTopProse ? `（${pairOf(rawTopProse)}）` : ''}`, `${pct(BPT.rawMax)}（${pairOf(BPT.rawTop[0])}）`, ppDiff(BP.rawMax, BPT.rawMax)],
        ['不去模板：中位数', pct(BP.rawMedian), pct(BPT.rawMedian), ppDiff(BP.rawMedian, BPT.rawMedian)],
        ['模板句平均占比', pct(I.templateShare.brand), `${pct(BPT.templateShare.avg)}（各页 ${pct(BPT.templateShare.min, 0)} 到 ${pct(BPT.templateShare.max, 0)}）`, ppDiff(I.templateShare.brand, BPT.templateShare.avg)],
        ['去模板后：最高', `${pct(BP.max)}（${pairOf(BP.top[0])}）`, `${pct(BPT.max)}（${pairOf(BPT.top[0])}）`, ppDiff(BP.max, BPT.max)],
        ['去模板后：中位数', pct(BP.median), pct(BPT.median), ppDiff(BP.median, BPT.median)],
        [`去模板后达到提醒线 ${pct(L.brand.warn, 0)} / 判错线 ${pct(L.brand.fail, 0)} 的对数`, `${BP.atWarn} / ${BP.atFail}（计入结论）`, `${BPT.refAtWarn} / ${BPT.refAtFail}（不计入结论）`, ''],
        [`不去模板就达到 ${pct(L.brand.warn, 0)} / ${pct(L.brand.fail, 0)} 的对数`, BP.rawAtWarn != null ? `${BP.rawAtWarn} / ${BP.rawAtFail}（不计入结论）` : '这份数据里没有', `${BPT.refRawAtWarn} / ${BPT.refRawAtFail}（不计入结论）`, ''],
      ])}

两个口径差在哪里：

- 不去模板时，把表格算进去，最高的一对从 ${pct(BP.rawMax)} 变成 ${pct(BPT.rawMax)}（${ppDiff(BP.rawMax, BPT.rawMax)}），中位数从 ${pct(BP.rawMedian)} 变成 ${pct(BPT.rawMedian)}（${ppDiff(BP.rawMedian, BPT.rawMedian)}）。模板句占比从 ${pct(I.templateShare.brand)} 变成 ${pct(BPT.templateShare.avg)}。品牌页之间表格文字的重复是实际存在的，正文口径量不到这一块。
- 去模板后，最高的一对是 ${pct(BP.max)} 对 ${pct(BPT.max)}（${ppDiff(BP.max, BPT.max)}）。${(BPT.max - BP.max) < (BPT.rawMax - BP.rawMax) ? `这一行的差比不去模板时小，原因在“去模板”的算法：在不少于 ${tplCut} 个品牌页里都出现的片段算模板句，比较前先剔掉。各页都有的表头、在不少于 ${tplCut} 个品牌页重复出现的表格行，和固定小标题一样被剔掉了。所以表格带来的重复主要看“不去模板”和“模板句占比”这几行，判定用的那个数看不出来` : `这一行的差不比不去模板时小：表格里的重复多数只出现在少数几页之间，没有被当成模板句（不少于 ${tplCut} 个品牌页都出现的片段）剔掉`}。
- 判定没有因为这个参考数改变：结论仍是“${orig.verdict}”，品牌页之间计入结论的提醒 ${BP.atWarn} 对、错误 ${BP.atFail} 对。${BPT.refRawAtFail ? `如果拿判错线 ${pct(L.brand.fail, 0)} 去量不去模板、含表格的数，会有 ${BPT.refRawAtFail} 对过线；这只是对照，判错线本来是给去模板后的数定的。` : ''}

含表格、不去模板时重合最高的几对：

${table(['页面一', '页面二', '含表格：不去模板', '含表格：去模板后'], BPT.rawTop.slice(0, 10).map((p) => [p.a, p.b, pct(p.raw), pct(p.own)]))}`;
  const crossRows = orig.cross.map((c) => (c.checked
    ? [c.label, c.status || '已比对', `${c.pagesInCorpus} 页${c.sitemapUrls ? `（对方站点地图 ${c.sitemapUrls} 个网址）` : ''}`, pct(c.maxEditorial), pct(c.avgEditorial, 2), pct(c.maxBrand), pct(c.avgBrand, 2), c.top.find((x) => x.kind !== 'brand')?.path || `（重合最高的 ${c.top.length} 页都是品牌页）`]
    : [c.label, '**未完成比对**', `${c.reason}${c.localStandIn ? '；本机构建产物另行比对，不能代替线上版本' : ''}`, '—', '—', '—', '—', '']));
  const exactTitle = orig.titles.exactDuplicates ?? orig.errors.filter((e) => e.type === '标题重复').length;
  const exactH1 = orig.titles.exactH1Duplicates ?? orig.errors.filter((e) => e.type === 'H1 重复').length;
  const sharedKw = orig.intent.sharedKeywordPairs ?? orig.errors.filter((e) => e.type === '意图重叠' && /共用关键词/.test(e.msg)).length;
  // 正文口径下，不去模板就达到品牌页判错线的那几对（取自按原始重合排的前几名；旧版数据没有 rawTop 时为空）
  const rawHigh = (BP?.rawTop || []).filter((p) => p.raw >= L.brand.fail);
  const thinN = orig.errors.filter((e) => e.type === '内容单薄').length;
  const TOPICS = [
    ['多用 1 GB 就超额，升一档值不值', '/reading/one-more-gb/', '相邻两档的差价与流量差'], ['年付用到一半不用了还划算吗', '/reading/annual-stop-early/', '年付价除以月付价得到的保本月数'],
    ['同样的预算各家能买到多少流量', '/reading/same-price-traffic/', '每家在预算内流量最多的一档'], ['首单优惠和直接年付哪个省', '/reading/first-order-vs-yearly/', '优惠码范围与首年支出'],
    ['同一品牌几种套餐差在哪', '/reading/plan-forms-differences/', '线路标注、设备数、刷新规则、优惠码范围'], ['晚高峰测速记录能证明什么', '/reading/evening-peak-evidence/', '各测速记录的时间与口径'],
    ['超额后买重置包还是升档', '/reading/overage-vs-upgrade/', '重置包价格与升档差价'], ['多设备同时用怎么选套餐', '/vpn/devices/', '设备数与系统支持'],
    ['续费价和首单价差多少', '/reading/renewal-vs-first-order/', '优惠码是否限新用户'], ['套餐变了要重新核对什么', '/reading/plan-change-recheck/', '资料更新日与核对日'],
  ];
  const twinOf = (p) => (BT ? BT.sites.flatMap((s) => (s.titleTwins || []).filter((x) => x.path === p).map((x) => `${s.label}（${x.jaccard}）`)) : null);
  out['content-originality.md'] = head('内容原创性检查报告', [`结论：**${orig.verdict}**。${uncheckedSites.length ? `${UNCHECKED_LINE}。` : ''}这份检查只比了${SCOPE_TEXT}，比的是字面重合，**不是全网查重，得不出“别处没有重复”的结论**。`]) + `
## 检查方法

- 正文口径：${I.proseScope ? codeTags(I.proseScope) : '（这份 originality.json 是旧版脚本生成的，没有记录口径，要重跑）'}。**站内、跨站的字面重合都按这个口径算，提醒和判错只看这个口径，表格不计。**含表格的数另算，只作参考，见“一、站内重复”里的第 3 点。标题和主关键词的比较用的是登记表里的标题、关键词，不涉及这个口径。
- 把文字切成连续 ${orig.shingle.internal} 个字的片段（站内）或 ${orig.shingle.external} 个字的片段（跨站），算一个页面有多少片段也出现在另一处。
- 站内比较前先剔除模板句：同类页面里 ${pct(OT.templateShare, 0)} 以上（且不少于 ${OT.templateMin} 页）都出现的片段（固定小标题、口径说明、利益披露等）。
- 站内的判定线（看去模板后的数）：两页都是品牌页的 ≥ ${pct(L.brand.fail, 0)} 判错误、≥ ${pct(L.brand.warn, 0)} 提醒；其余页面对（文章、专题、功能页之间，以及它们和品牌页之间）≥ ${pct(L.article.fail, 0)} 判错误、≥ ${pct(L.article.warn, 0)} 提醒。
- 跨站的判定线（不去模板）：文章、专题、功能页 ≥ ${pct(L.cross.fail, 0)} 判错误、≥ ${pct(L.cross.warn, 0)} 提醒；品牌页 ≥ ${pct(OT.crossBrandFail, 0)} 判错误、≥ ${pct(OT.crossBrandWarn, 0)} 提醒（品牌页要原样写资料里的规则和条款，线放得宽）。
- 另有一项“内容单薄”：不算 aside 的正文不到 ${OT.thinChars} 字，或去模板后剩下的自己的片段不到 ${OT.thinOwn} 个，判错误。这次 ${thinN} 页。
- 这是字面重合检查，查不出“换了说法但意思一样”的改写，也不等于搜索引擎自己的判重结果。
- 跨站用的是 \`data/competitors/\` 里抓好的文字，本次检查没有重新联网抓取。

## 一、站内重复

比较了 ${I.pages} 个页面、${I.comparedPairs} 对。

${table(['范围', '去模板后最高重合', '模板句平均占比（aside 算正文）', '对照：不含 aside'], [['非品牌页（文章、专题、功能页）', pct(I.maxByKind.article), pct(I.templateShare.article), I.templateShareNoAside ? pct(I.templateShareNoAside.article) : '—'], ['品牌页', pct(I.maxByKind.brand), pct(I.templateShare.brand), I.templateShareNoAside ? pct(I.templateShareNoAside.brand) : '—']])}

“去模板后最高重合”一栏：品牌页一行只看两页都是品牌页的页面对；非品牌页一行是其余所有页面对，非品牌页和品牌页之间的也算在里面。模板句占比是各页的平均。

模板占比的口径：品牌页的利益披露和文末的相关链接包在 \`<aside>\` 里，读者照样读得到，所以算进正文。${I.templateShareNoAside ? `不算 aside 时品牌页是 ${pct(I.templateShareNoAside.brand)}，这个较小的数只作对照，不当作正式数字。` : '这份数据没有两种口径的对照，要重跑。'}

重合最高的页面对：

${table(['页面一', '页面二', '原始重合', '去模板后', '结论'], I.top.slice(0, 12).map((p) => [p.a, p.b, pct(p.raw), pct(p.own), p.own >= L[p.lim].fail ? '超线' : p.own >= L[p.lim].warn ? '提醒' : '正常']))}
${I.top.slice(0, 12).some((p) => p.own > p.raw) ? '\n两个数都是“共有的片段数 ÷ 两页里片段较少那一页的片段数”。去模板后分子分母同时变小，所以个别页面对去模板后的数会比原始重合略高，不是算错。\n' : ''}
### 单独报出的三组数字

**1. 品牌页去掉共用模板后的两两相似度（正文口径，表格不计）。**${BP ? `${BP.pages} 个品牌页共 ${BP.pairs} 对：最高 ${pct(BP.max)}（${BP.top[0]?.a} 与 ${BP.top[0]?.b}），中位数 ${pct(BP.median)}，平均 ${pct(BP.avg)}；达到提醒线 ${pct(L.brand.warn, 0)} 的 ${BP.atWarn} 对，达到判错线 ${pct(L.brand.fail, 0)} 的 ${BP.atFail} 对。不去模板的原始重合最高 ${pct(BP.rawMax)}、中位数 ${pct(BP.rawMedian)}。

${table(['页面一', '页面二', '原始重合', '去模板后'], BP.top.slice(0, 8).map((p) => [p.a, p.b, pct(p.raw), pct(p.own)]))}` : '这份 originality.json 是旧版脚本生成的，没有这个数字，要重跑。'}

**2. 首页对 /plans/（正文口径，表格不计）。**${HP ? `原始重合 ${pct(HP.raw)}，去模板后 ${pct(HP.own)}（提醒线 ${pct(L.article.warn, 0)}，判错线 ${pct(L.article.fail, 0)}）：${HP.own >= L.article.fail ? '**超过判错线**' : HP.own >= L.article.warn ? `**在提醒线之上**，两页都是 ${N} 家的总览，要继续拉开` : '在提醒线之下'}。按这个口径数出来的正文字数（不含表格里的字）：首页 ${HP.charsHome}，/plans/ ${HP.charsPlans}。${HP.tableCharsHome != null ? `表格里的字另有：首页 ${HP.tableCharsHome}，/plans/ ${HP.tableCharsPlans}，这两页的比较没有把表格比进去。` : '两页表格里的字没有比进去。'}` : '这份 originality.json 是旧版脚本生成的，没有这个数字，要重跑。'}

**3. 两个口径：不计表格的（用于判定）和含表格的（只作参考）。**${twoScopes}

**需要如实说明的一点**：品牌页是同一套版式填入各家资料，按正文口径模板句平均占 ${pct(I.templateShare.brand, 0)}${I.brandTemplateRange ? `（各页在 ${pct(I.brandTemplateRange.min, 0)} 到 ${pct(I.brandTemplateRange.max, 0)} 之间）` : ''}${BPT ? `，把表格算进去是 ${pct(BPT.templateShare.avg, 0)}` : ''}。也就是说，每个品牌页大约这么大比例的文字片段${tplCut ? `在不少于 ${tplCut} 个品牌页上都出现` : '在别的品牌页上也有'}。${BP?.rawAtFail == null ? '' : BP.rawAtFail > 0 ? `按正文口径，不去模板就达到判错线 ${pct(L.brand.fail, 0)} 的品牌页对有 ${BP.rawAtFail} 对${rawHigh.length ? `（${rawHigh.slice(0, 5).map((p) => `${p.a} 与 ${p.b} ${pct(p.raw)}`).join('；')}${BP.rawAtFail > 5 ? ' 等' : ''}）` : ''}；判定看的是去模板后的数，这 ${BP.rawAtFail} 对没有计入错误。` : `按正文口径，不去模板时也没有哪一对品牌页达到判错线 ${pct(L.brand.fail, 0)}。`}去掉模板句只是为了看各页自己写的部分撞不撞，不等于模板部分不存在。

## 二、标题重复

- 标题完全重复：${exactTitle} 组；H1 完全重复：${exactH1} 组。
- 非品牌页之间标题近似（相似度 ≥ ${OT.titleNear}）：${orig.titles.nearCount ?? orig.titles.near.length} 组。
- 品牌页标题共用一个句式（示例：${orig.titles.brandTitlePattern}），${orig.titles.brandTitlesUnique ? `${byKind('brand').length} 个标题互不相同` : '**存在相同标题**'}。

## 三、搜索意图重叠

共用关键词的页面：${sharedKw} 组（一个关键词只归一个页面）。主关键词字面相近的 ${orig.intent.nearCount ?? orig.intent.near.length} 组见 keyword-map.md，需要人工确认回答的问题不同。

## 四、跨站抽样

对照文字抓取时间：${orig.fetched ? orig.fetched.slice(0, 10) : '未抓取'}；之后对方页面有没有改动不知道。抓取用通用的浏览器标识，只读公开页面。

${table(['对照对象', '状态', '比对范围', '文章与专题最高', '文章与专题平均', '品牌页最高', '品牌页平均', '重合最高的文章或专题'], crossRows)}

怎么读这张表：

- ${uncheckedSites.length ? `**${uncheckedSites.map((u) => u.label).join('、')} 没有比到**，表里的“—”是没有数据，不是零重合。` : '指定站点都比到了。'}
- 已比对的对象里，**文章与专题页**跨站最高重合 ${pct(Math.max(...checkedSites.map((c) => c.maxEditorial)))}，各对象的平均值最高 ${pct(Math.max(...checkedSites.map((c) => c.avgEditorial)), 2)}。
- **品牌页**最高 ${pct(Math.max(...checkedSites.map((c) => c.maxBrand)))}。重合的是不是流量规则、折扣条款这类照录资料的事实字段，要看下面的片段示例人工判断；事实字段不能为了降重合去改。
- “本机构建产物”是这台电脑上同一位站长其他站点的构建结果，不是它们的线上版本。

重合片段示例（用于人工判断是事实字段还是照抄）：

${checkedSites.flatMap((c) => c.snippets.slice(0, 2).map((s) => `- 对 ${c.label}：${s.path} ——「${s.text}…」`)).slice(0, 12).join('\n') || '（无明显重合片段）'}

## 五、字面之外的相似（字面重合低，不等于不同质）

${BT ? `这一节量的是脚本能量出来的两件事：推荐顺序和标题。本站推荐顺序前 ${BT.rankedCount} 位是站长指定的，首页标题也是站长写死的，这里只如实记录，不是说要改。未完成比对的站点不在这张表里。

${table(['对照对象', `推荐顺序从第 1 位起连续同序的位数（共 ${BT.rankedCount} 位）`, '同序最长的页面', '对方首页标题', '首页标题相似度', `题目相近的篇数（本站 ${BT.editorialPages} 篇文章与专题）`], BT.sites.map((s) => [s.label, s.orderPrefix, s.orderPage || '—', s.homeTitle || '—', s.titleJaccard ?? '—', `${s.titleTwinCount}`]))}

- 推荐顺序：看对方每个页面里，本站前 ${BT.rankedCount} 位的品牌名第一次出现的先后，从第 1 位起连续同序的有几位，取该站最长的一页。品牌名在别处先被提到会让这个数偏小，所以它是下限。**同序 ${OT.orderSame} 位以上的：${splitCount((s) => s.orderPrefix >= OT.orderSame)}**${NOT_CMP ? `；${NOT_CMP}` : ''}。读者在这些站看到的名单，前面这一段的先后和本站相同。本站自己的差别只能来自每一位写的理由、要留意的事和各页的计算。
- 首页标题相似度是二字片段的 Jaccard 值（含对方的站名后缀）。本站首页标题：${BT.homeTitle}。相似度 ≥ ${OT.homeTitleNear} 的：${splitCount((s) => (s.titleJaccard ?? 0) >= OT.homeTitleNear)}。
- 题目相近只看标题字面（相似度 ≥ ${BT.titleTwinThreshold}），换了说法的同题查不出来，所以这个数也是下限。人工审查认为和兄弟站 jichangku.co 题目重合的文章更多，两站是否同时上线、各留哪些题目要站长决定，见 ${todoLink}。${BT.sites.some((s) => s.titleTwinCount) ? `\n\n相近的标题：\n\n${BT.sites.flatMap((s) => (s.titleTwins || []).map((x) => `- ${x.path}「${x.title}」对 ${s.label}「${x.theirs}」，相似度 ${x.jaccard}`)).slice(0, 15).join('\n')}` : ''}` : '这份 originality.json 是旧版脚本生成的，没有推荐顺序和标题相似的数据，要重跑 `npm run check:originality`。'}

## 六、和来源资料的重合

页面正文有多少是照搬 ${N} 份品牌资料的原句：文章与专题最高 ${pct(orig.source.maxEditorial)}；品牌页最高 ${pct(orig.source.maxBrand)}、平均 ${pct(orig.source.avgBrand, 2)}。品牌页里照搬的应当是规则、条款这类要原样呈现的事实。

## 七、${cn(TOPICS.length)}个自选题目

下面${cn(TOPICS.length)}个题目是本站自己定的角度。“当初定的题目”是选题时的说法，“页面现在的标题”取自登记表。**是不是别处没有，这份检查证明不了**：右列只说明在已比对的对象里有没有找到字面相近的标题（相似度 ≥ ${BT?.titleTwinThreshold ?? '—'}）。

${table(['当初定的题目', '页面', '页面现在的标题', '依据的数据', '已比对对象里字面相近的标题'], TOPICS.map((r) => [r[0], pageByPath[r[1]] ? r[1] : `${r[1]}（页面不存在）`, pageByPath[r[1]]?.title || '—', r[2], (() => { const tw = twinOf(r[1]); return tw == null ? '没有数据' : tw.length ? tw.join('、') : '没有找到'; })()]))}

年付保本月数这个算法别的站也在用（人工审查时在兄弟站看到），不当作本站独有的内容。本站押的三项是：可核对项 n/${ITEMS_N}、首年用码价对次年原价、升一档每多 1 GB 多少钱。

## 当前的错误与提醒

错误 ${orig.errors.length} 个；提醒 ${orig.warnings.length} 条：

${orig.warnings.map((w) => '- ' + msg(w)).join('\n') || '（无）'}
${orig.errors.length ? '\n错误：\n\n' + orig.errors.map((w) => '- ' + msg(w)).join('\n') + '\n' : ''}
## 没有做到的

${uncheckedSites.map((u) => `- **${u.label}**：${u.reason}，**未完成比对**。${u.localStandIn ? '本机有它的构建产物，已另行比对，但线上版本可能不同。' : ''}能访问时由站长运行 \`npm run competitors\` 再跑 \`npm run check:originality\`。`).join('\n') || '- 指定站点全部完成比对。'}
- 没有对整个互联网做查重，只比了${SCOPE_TEXT}。
- 没有做语义层面的相似度判断；页面骨架、小节顺序像不像，脚本量不出来。
- 对照文字是 ${orig.fetched ? orig.fetched.slice(0, 10) : '—'} 抓的，每个站点最多抓一部分页面（见“比对范围”一列）。
`;
}

// ───────────────────────── 4. competitor-analysis ─────────────────────────
{
  const home = mainRes.inboundList.find((p) => p.path === '/');
  const homePerf = perf.rows.find((r) => r.url === '/');
  const sp = serpPages ? serpPages.rows : [];
  const okRows = sp.filter((r) => !r.error);
  const med = (k) => median(okRows.map((r) => r[k]));
  const serpTable = sp.map((r) => (r.error ? [r.pos, r.url, '读取失败：' + r.error, '', '', '', '', ''] : [r.pos, r.url, r.title.slice(0, 34), r.chars, r.h2, `${r.tables} 张 / ${r.tableRows} 行`, r.schema.join('、') || '无', r.titleHasKeyword ? '是' : '否']));
  const brandCounts = okRows.map((r) => (r.title.match(/(\d+)\s*家/) || [])[1]).filter(Boolean).map(Number);
  const kindRows = WATCH.map((w) => { const c = serpKinds(w.k); return c ? [w.k, c.date, c.list.slice(0, 3).map((x) => hostOf(x[0])).join('、'), `${c.air} / ${c.n}`, c.vpn, c.tool, c.other, own(w.k)] : [w.k, unsampledText(w), '—', '—', '—', '—', '—', own(w.k)]; });
  const sameType = CORE.filter((k) => { const c = serpKinds(k); return c && c.air >= c.n / 2; });
  const singles = SINGLE.map((k) => ({ k, c: serpKinds(k) })).filter((x) => x.c);
  const singlesUnreal = singles.length === SINGLE.length && singles.every((x) => x.c.air <= 2);
  const vpnRec = serpKinds('VPN推荐');
  const y2027 = ['2027机场推荐', '机场推荐2027'].map((k) => serpKinds(k)).filter(Boolean);
  const siteRows = SITES.map((h) => { const r = comp.results.find((x) => x.host === h); if (!r || !r.reachable) return [h, `**未完成比对**（${uncheckedSites.find((u) => u.label === h)?.reason || r?.reason || '未抓取'}）`, '—', '—', '—', '—']; const hp = r.list[0]; return [h, '可访问', r.sitemapUrls ?? '无站点地图', hp.title.slice(0, 34), hp.chars, hp.schema.join('、') || '无']; });
  const BT = orig.beyondText || null;
  out['competitor-analysis.md'] = head('竞争对手分析', [`依据两份实际取到的资料：必应搜索结果的人工取样，以及对指定的 ${SITES.length} 个已有站点的公开页面抓取。**这是取样，不是持续监测；搜索结果因地区、时间、登录状态而变。本站没有上线，取样里没有本站，这里也不预测本站能排到哪里。**`]) + `
## 一、「机场推荐」在必应上现在是谁

${serpPages ? `前 ${sp.length} 条自然结果及其页面指标（由 \`scripts/fetch-serp-pages.mjs\` 读取公开 HTML 得出，抓取于 ${String(serpPages.fetched || '').slice(0, 10) || '—'}）：

${table(['位次', '网址', '页面标题', '正文字数', 'H2 数', '表格', '结构化数据', '标题含「机场推荐」'], serpTable)}

本站首页：正文约 ${home?.textLen ?? '—'} 字，HTML 压缩后 ${homePerf?.gzipKb ?? '—'} KB，H2 ${homeH2} 个，结构化数据为 ${homeSchema.join('、')}。两边的字数由不同脚本统计，口径不完全一样，只作量级参考。

从这 ${sp.length} 条能看到的事实（只有页面指标和标题，对方的正文没有逐页读过）：

- 可读取的 ${okRows.length} 个页面，正文字数中位数约 ${med('chars')} 字，H2 中位数 ${med('h2')} 个，表格数中位数 ${med('tables')} 张。
- ${okRows.filter((r) => r.titleHasKeyword).length} 个页面的标题里直接包含「机场推荐」，${okRows.filter((r) => r.faqSchema).length} 个用了 FAQPage，${okRows.filter((r) => r.schema.includes('ItemList')).length} 个用了 ItemList。本站首页的结构化数据见上。
- 标题里写明品牌数的有 ${brandCounts.length} 个页面：${brandCounts.join(' 家、')} 家。本站是 ${N} 家。**品牌数量是本站的短板**，本站只能用站长提供的资料，不能自行扩充。
- 标题里带“排行、排名、榜”的有 ${okRows.filter((r) => /排行|排名|榜/.test(r.title)).length} 个，带“评分、评测、测评”的有 ${okRows.filter((r) => /评分|评测|测评/.test(r.title)).length} 个；${okRows.filter((r) => r.hasRatingSchema).length} 个页面用了评分或评价类结构化数据。
- 有 ${okRows.filter((r) => /github\.com/.test(r.host)).length} 条是 GitHub 仓库。` : '没有「机场推荐」前排页面的指标数据（data/serp/pages-jichangtuijian.json）。'}

本站的做法：${ORDER_MODEL}。本站不打分、不给星级，没有评分类结构化数据。${F_LINE}。

## 二、监测词的结果页是什么类型

每个词取样到的前 ${SERP_N} 条，先按标题用词粗分，依次判断：标题带「机场」或「梯子」的算和本站同类；带 VPN 并带“${LIST_WORDS.join('、')}”之一的算 VPN 产品榜单；带“${TOOL_WORDS.join('、')}”之一的算下载站、官网、教程。标题都没命中时再看网址：域名里含查询词本身（比如搜 VPN 时的 protonvpn.com），路径又只是首页、语言目录或下载目录的，是产品或客户端自己的官网，域名即产品名的首页按官网算。剩下的归“其他”。这是按标题和网址的粗分，没有读对方正文。

${table(['关键词', '取样日期', '前三位（域名）', '标题带「机场」', 'VPN 榜单', '下载、官网、教程', '其他', '本站着陆页'], kindRows)}

从这张表能说的：

- ${sameType.length ? `**${sameType.join('、')}**：前 ${SERP_N} 条里至少一半的标题带「机场」，结果页和本站是同一类页面。能不能排上去取决于上线后的抓取、时间和外部链接，现在无法判断。` : '没有哪个取样过的词的结果页以机场类页面为主。'}${y2027.length ? `带 2027 的${cn(y2027.length)}个词，取样到的 ${y2027.reduce((n, c) => n + c.n, 0)} 条标题里有 ${y2027.reduce((n, c) => n + c.list.filter((x) => /2027/.test(x[1])).length, 0)} 条写了 2027，带年份本身不是本站 /2027/ 的区别。` : ''}
- ${singles.length ? `**${SINGLE_NAME}**：前 ${SERP_N} 条里标题带「机场」的分别是 ${singles.map((x) => `${x.k} ${x.c.air} 条`).join('、')}，下载、官网、教程类分别是 ${singles.map((x) => `${x.c.tool} 条`).join('、')}，VPN 产品榜单分别是 ${singles.map((x) => `${x.c.vpn} 条`).join('、')}。${singlesUnreal ? `${singles.every((x) => x.c.air === 0) ? '取样到的结果里没有标题带「机场」的页面' : '取样到的结果里机场类页面很少'}（各类条数见上表），本站是机场选购资料站，页面类型对不上。**按现有取样，这${cn(SINGLE.length)}个单词进前三不现实**，建议同时追踪「${INSTEAD.join('」「')}」等词${LONGTAIL.length ? `和长尾「${LONGTAIL.join('」「')}」` : ''}。长尾词的排名不能当成这${cn(SINGLE.length)}个单词的排名。` : '取样里有同类页面，要按最新取样重新判断。'}` : `${SINGLE_NAME}没有完整的取样。`}
- ${vpnRec ? `**VPN推荐**：前 ${vpnRec.n} 条里 ${vpnRec.vpn} 条是 VPN 产品榜单，标题带「机场」的 ${vpnRec.air} 条。本站的 /vpn/ 不推荐任何 VPN 产品，讲的是 VPN 和机场各适合谁，页面类型只部分吻合。` : 'VPN推荐没有取样。'}
- ${unsampled.length ? `**未取样的词**：${unsampled.map((w) => w.k).join('、')}。${boostUnsampled.length ? `其中${boostUnsampled.join('、')}是站长指定加强的词${boostUnsampled.length === BOOST.length ? `（${cn(BOOST.length)}个加强词一个都没有取样）` : ''}，结果页类型现在没有依据判断，需要人工补一次取样（参数同 ${serpSamples.at(-1)?.sampled || '上一次'}：mkt=zh-CN，未登录），把结果存进 \`data/serp/bing-日期.json\`，这张表会自动更新。` : `${BOOST_NAME}都已取样。`}` : '监测词都有取样。'}

## 三、指定的 ${SITES.length} 个已有站点

${table(['站点', '状态', '站点地图网址数', '首页标题', '首页正文字数', '首页结构化数据'], siteRows)}

这些是站长指定对照的已有站点。${uncheckedRemote.length ? `**${uncheckedRemote.map((u) => `${u.label}（${u.reason}）`).join('、')}没有抓到，未完成比对。**` : ''}

${BT ? `和它们像不像，不能只看字面重合（见 content-originality.md）：

- 本站推荐顺序前 ${BT.rankedCount} 位，从第 1 位起连续 ${OT.orderSame} 位以上同序的：${splitCount((s) => s.orderPrefix >= OT.orderSame)}（最多 ${Math.max(0, ...BT.sites.map((s) => s.orderPrefix))} 位）${NOT_CMP ? `；${NOT_CMP}` : ''}。本机构建产物是同一位站长其他站点在这台电脑上的构建结果，不是线上版本。顺序是站长指定的，不能改；这意味着“名单先后”本身不是本站和它们的区别。
- 首页标题相似度不低于 ${OT.homeTitleNear} 的：${splitCount((s) => (s.titleJaccard ?? 0) >= OT.homeTitleNear)}${BT.sites.filter((s) => (s.titleJaccard ?? 0) >= OT.homeTitleNear).length ? `（${BT.sites.filter((s) => (s.titleJaccard ?? 0) >= OT.homeTitleNear).map((s) => `${s.label} ${s.titleJaccard}`).join('、')}）` : ''}。首页标题是站长写死的。
- 题目字面相近的文章与专题：${BT.sites.filter((s) => s.titleTwinCount).map((s) => `${s.label} ${s.titleTwinCount} 篇`).join('、') || '没有找到'}。这只是标题字面，人工审查认为和兄弟站重合的题目更多。` : '推荐顺序和标题相似的数据要重跑 check:originality 才有。'}

**需要站长留意**：同一批品牌、同一份推荐顺序、同一类首页主题的站点越多，它们在「机场推荐」这个词上越可能互相分流，必应也可能只挑其中一两个展示。这不是本站单方面能解决的。两站是否同时上线、各留哪些题目，列在 ${todoLink}。

## 四、本站自己的做法

只写本站自己的事实。前排页面和对照站点的正文没有逐页读过，这里不做“别人普遍怎样”的对比。

${table(['方面', '本站的做法'], [
    ['数据来源', `${brandMain.length} 个品牌页里，正文写出资料核对日的 ${brandMain.filter((p) => showsDate(p, brandOf(p)?.verifiedDate)).length} 个；各品牌资料核对于 ${verifyRange.min} 至 ${verifyRange.max}。${N} 家、${stats.cyclePlanCount} 档周期套餐${limitedN ? `（含限时档 ${limitedN} 档，只算常规档是 ${stats.cyclePlanCount - limitedN} 档）` : ''}全部来自站长提供的资料，核实依据：${verifyBasisText}`],
    ['品牌先后', '编辑部推荐顺序：站长指定，不是测速名次，不是打分，可能受合作关系影响，页面上已披露'],
    ['不打分', `用${ITEMS_NAME}代替评分（按统计基准日 ${STATS_DATE} 计算）；主推的${F.name}是 ${fScore.ok} / ${fScore.total}，如实显示`],
    ['押的三项内容', `可核对项 n/${ITEMS_N}、首年用码价对次年原价、升一档每多 1 GB 多少钱。年付保本月数别的站也在算，不当作独有内容`],
    ['测速', `${stats.withSpeed} 家有测速资料，${N - stats.withSpeed} 家没有；主推的${F.name}${F.speed.length ? '有测速资料' : '在没有的这一组里'}。记录来自品牌方和站长，本站没有自己复测；每条写明谁测的、什么时候、什么口径`],
    ['推广披露', `推广外链 ${mainRes.stat.affiliateLinks} 条，属性（sponsored nofollow noopener）或“推广链接”标注不合规的 ${badAffAll} 条；外链只经 \`<Buy>\` 组件输出，由测试强制。利益披露段在 ${disclosures.pagesWith} / ${distDocs.length} 个页面上，页脚另有一句全站通用的披露（${footDisclosed.length} 个页面）`],
    ['页面体积', `首页 HTML 未压缩 ${homePerf?.rawKb ?? '—'} KB、压缩后 ${homePerf?.gzipKb ?? '—'} KB；网络字体${perf.summary.webfonts ? '有' : '无'}，第三方请求 ${perf.summary.thirdPartyRequests} 个${okRows.length ? `。「机场推荐」前排可读取页面的 HTML 体积中位数约 ${med('htmlKb')} KB（未压缩）` : ''}`],
  ])}

## 五、这份分析的局限

- 取过样的词每个只取了一次，只看了前 ${SERP_N} 条；${unsampled.length ? `${WATCH.length} 个监测词里 ${unsampled.length} 个没有取样${boostUnsampled.length ? `，其中 ${boostUnsampled.length} 个是站长指定加强的词` : ''}。` : '监测词都取过样。'}
- 页面指标是读 HTML 算的，靠脚本渲染正文的页面会被低估；对方的正文没有逐页读。
- 看不到对手的外链、域名年龄、点击数据，而这些对排名的影响很可能大于页面本身。
- 本站是全新域名（还没买），没有任何历史和外链。
`;
}

// ───────────────────────── 5. internal-links ─────────────────────────
{
  const list = mainRes.inboundList.filter((p) => pageByPath[p.path]);
  const low = [...list].sort((a, b) => a.inbound - b.inbound).slice(0, 15);
  const avg = (k) => { const l = list.filter((p) => p.kind === k); return l.length ? Math.round(l.reduce((n, p) => n + p.inbound, 0) / l.length) : 0; };
  const dead = errOf(/死链/).length, badAnchor = errOf(/锚点/).length, noSlash = errOf(/缺少结尾斜杠/).length, orphan = errOf(/孤立页/).length, badAff = errOf(/sponsored|noopener|推广链接没有标注/).length, vague = errOf(/链接文字无意义|没有可读文字/).length;
  const depthMax = Math.max(...Object.keys(mainRes.depthDist).map(Number));
  // 监测词的着陆页：有多少页面链过来，链接文字里带不带这个词
  const landRows = WATCH.filter((w) => owner.has(norm(w.k))).map((w) => { const p = owner.get(norm(w.k)); const x = inlinks(p, w.k); const il = list.find((q) => q.path === p); return [w.k, p, `${x.fromPages} / ${otherPages}`, x.withKw, x.chrome ? `有（${x.chrome} 页）` : '**没有**', il?.depth ?? '—']; });
  const boostNoChrome = BOOST.filter((k) => owner.has(norm(k)) && !inlinks(owner.get(norm(k)), k).chrome);
  const readNext = distDocs.filter((x) => ['article', 'topic'].includes(pageByPath[x.url]?.kind));
  const readNextHas = readNext.filter((x) => /接着读/.test(x.html)).length;
  const bareElsewhere = distDocs.filter((x) => x.url !== '/404.html').flatMap((x) => x.d.links.filter((a) => norm(a.text) === norm('机场推荐') && (a.href || '').startsWith('/') && a.href.split('#')[0] !== '/').map((a) => `${x.url} → ${a.href}`));
  const navLinks = homeDoc.links.filter((a) => !a.inMain && (a.href || '').startsWith('/'));
  const relBrands = Object.values(editorial).map((e) => (e.related || []).length), relArts = Object.values(editorial).map((e) => (e.articles || []).length);
  const range = (v) => (Math.min(...v) === Math.max(...v) ? `${v[0]}` : `${Math.min(...v)} 到 ${Math.max(...v)}`);
  const homeBrandLinks = brands.filter((b) => homeDoc.links.some((a) => (a.href || '').split('#')[0] === b.url)).length;
  out['internal-links.md'] = head('内部链接报告', ['数据来自 `npm run check:seo` 对构建产物的全量链接扫描，以及本脚本对构建产物里链接文字的统计。']) + `
## 总览

${table(['项目', '结果'], [
    ['站内链接总数', mainRes.stat.internalLinks], ['死链', dead], ['带锚点的链接', `${mainRes.stat.hashLinks} 条，锚点对不上的 ${badAnchor} 条`],
    ['孤立页（没有任何页面链接到）', orphan], ['点击深度分布（从首页起）', Object.entries(mainRes.depthDist).map(([d, n]) => `${d} 层 ${n} 页`).join('，')],
    ['最深层数', `${depthMax}（上限 3）`], ['缺少结尾斜杠的链接', noSlash], ['链接文字含糊或为空', vague],
    ['推广外链', `${mainRes.stat.affiliateLinks} 条；属性（sponsored nofollow noopener）或“推广链接”标注不合规的 ${badAff} 条`],
  ])}

## 监测词的着陆页有多少入口

“链接文字带这个词”按原词连续出现算（去掉空白、不分大小写）。“页头页脚里带这个词的入口”指正文之外的全站链接。

${table(['关键词', '着陆页', '链过来的页面数 / 其余页面数', '其中链接文字带这个词的页面数', '页头页脚里带这个词的入口', '点击深度'], landRows)}

${BOOST_NAME}（${BOOST.join('、')}）由 ${[...new Set(BOOST.map((k) => own(k)))].join('、')} 承接，靠的就是这张表里的入口数。${boostNoChrome.length ? `**页头页脚里没有带词入口的：${boostNoChrome.join('、')}，要补。**` : `这${cn(BOOST.length)}个词在页头页脚都有带原词的入口。`}

## 各类页面平均被多少个页面链接

${table(['类型', '页面数', '平均入链页面数'], ['home', 'tool', 'topic', 'article', 'brand'].map((k) => [kindName[k], list.filter((p) => p.kind === k).length, avg(k)]))}

## 入链最少的页面

${table(['页面', '类型', '入链页面数', '点击深度'], low.map((p) => [p.path, kindName[p.kind], p.inbound, p.depth]))}

## 链接是怎么铺的（从构建产物里数出来的）

- **页头与页脚**：首页正文之外的站内链接 ${navLinks.length} 条，指向 ${new Set(navLinks.map((a) => a.href.split('#')[0])).size} 个不同页面。
- **面包屑**：非首页页面输出 BreadcrumbList 的有 ${distDocs.filter((x) => x.url !== '/' && x.url !== '/404.html' && typesOf(x.d).includes('BreadcrumbList')).length} 个（共 ${distDocs.filter((x) => x.url !== '/' && x.url !== '/404.html').length} 个）。
- **首页**：链到 ${homeBrandLinks} / ${N} 个品牌页。
- **品牌页**：文末“相关品牌与文章”一栏，每页由编辑指定相关品牌 ${range(relBrands)} 个、相关文章 ${range(relArts)} 篇（见 \`src/data/editorial.mjs\`），不是按规则自动配。正文里另有按数据生成的链接（比如同价位对照里点到的别家品牌），不在这个数里。
- **文章与专题**：${readNext.length} 个页面里有“接着读”一栏的 ${readNextHas} 个。

## 链接文字的规则

- 不用“点击这里”“查看更多”这类含糊文字（检查脚本会拦，当前 ${vague} 处）。
- 同一页的正文里不重复用同一个词链接同一个地址（重复 4 次以上会提醒）。表格里的品牌名是导航，不在此限；列表里的链接照样计入。
- 外链只经 \`<Buy>\` 组件输出，不手写（由 \`scripts/tests/sitewide.test.mjs\` 拦）。

## 避免互相抢词

一个关键词只登记给一个页面（共 ${seo.keywords.total} 个词，重复 ${seo.keywords.duplicates.length} 个）。链接文字恰好是「机场推荐」四个字、却没有指向首页的站内链接：${bareElsewhere.length} 条${bareElsewhere.length ? `（${[...new Set(bareElsewhere)].slice(0, 8).join('；')}）` : ''}。
`;
}

// ───────────────────────── 6. brand-coverage ─────────────────────────
{
  const typeName = { 'brand-miaoko': '品牌方批量测速', 'client-latency': '客户端延迟截图', 'owner-ipcheck': '站长单节点测速' };
  const rows = brands.map((b) => {
    const sc = checkScore(b);
    return [b.rank, b.name, b.sourceFile, b.plans.cycle.length, b.plans.annualPack.length, b.plans.unlimited.length, b.plans.dedicated.length, yuan(b.minMonth.price), [...new Set(b.speed.map((s) => typeName[s.type] || s.type))].join(' + ') || '暂无', latestSpeedDateText(b) || '—', `${sc.ok} / ${sc.total}`, REFUND_LABEL[refundClass(b)], TRIAL_LABEL[trialClass(b)], b.verifiedDate];
  });
  const missing = brands.map((b) => {
    const m = [];
    if (!b.officialSite) m.push('官网地址（只有推广链接）');
    if (!b.founded) m.push('成立时间');
    if (!b.speed.length) m.push('测速资料');
    if (b.network.nodeCount == null) m.push('节点总数');
    else if (b.network.nodeCountPlus) m.push('确切节点数（资料写的是“以上”）');
    if (refundClass(b) === 'ask') m.push('退款规则（没写条件，需问客服）');
    if (trialClass(b) === 'ask') m.push('试用规则（需问客服）');
    if (trialClass(b) === 'unknown') m.push('试用规则（资料未写）');
    if (!b.network.protocol) m.push('协议');
    if (b.lineSummaryFrom && b.lineSummaryFrom !== 'lineType') m.push(b.lineSummaryFrom === 'perRegion' ? '总的线路类型（只有逐地区线路）' : '线路类型');
    if (b.speed.length && !b.speed.some((s) => s.type !== 'client-latency')) m.push('带宽读数（只有延迟）');
    return [b.name, m.join('；') || '主要字段齐全'];
  });
  const noSpeed = brands.filter((b) => !b.speed.length);
  const noSpeedSaid = noSpeed.filter((b) => /(?:没有|暂无|未提供|没给|还没有)[^。；]{0,14}测速/.test(textOf(b.url)));
  const brandDocs = brands.map((b) => ({ b, d: docOf(b.url) })).filter((x) => x.d);
  const fH2 = (docOf(F.url)?.headings || []).filter((h) => h.level === 2).map((h) => h.text);
  const badAffN = errOf(/sponsored|noopener|推广链接没有标注/).length;
  // 构建产物里指向站外的链接（正式模式下本站自己的绝对地址不算）
  const extLinks = distDocs.flatMap((x) => x.d.links.filter((a) => /^(?:https?:)?\/\//i.test(a.href || '') && !(site.origin && a.href.startsWith(site.origin))).map((a) => ({ ...a, from: x.url })));
  const extPlain = extLinks.filter((a) => !/\bsponsored\b/.test(a.rel || ''));
  const withSpeedSec = brandDocs.filter((x) => x.d.headings.some((h) => h.level === 2 && /测速/.test(h.text))).length;
  // 周期套餐的两个数：算上限时档的总数，和只算常规档的数。页面上两个数都出现过，这里把口径写清
  const limitedList = brands.flatMap((b) => b.plans.cycle.filter((p) => p.limited).map((p) => `${b.name}「${p.name}」`));
  const regularN = stats.cyclePlanCount - limitedList.length;
  const pagesSaying = (s) => distDocs.filter((x) => x.url !== '/404.html' && x.d.mainText.replace(/\s+/g, '').includes(s.replace(/\s+/g, ''))).length;
  out['brand-coverage.md'] = head('品牌资料覆盖报告', [`数据来源只有一个：站长提供的 ${N} 份品牌资料（\`sources/brands/\`）。资料里没有的字段，页面上写“资料未写”“暂无”或“需问客服”，没有补写。`, TODO_LINE]) + `
## 导入结果

${table(['项目', '数量'], [['品牌', N], ['周期套餐', `${stats.cyclePlanCount} 档${limitedList.length ? `（其中限时档 ${limitedList.length} 档：${limitedList.join('、')}；常规档 ${regularN} 档）` : ''}`], ['年付小包', stats.annualPackCount + ' 档'], ['不限时流量包', stats.unlimitedCount + ' 档'], ['独享与定制线路', stats.dedicatedCount + ' 档'], ['可比较的“品牌 × 档位 × 周期”价格点', stats.offerCount], ['有测速资料的品牌', `${stats.withSpeed} 家（没有的 ${noSpeed.length} 家）`], ['资料核对日期', `${verifyRange.min} 至 ${verifyRange.max}（各品牌不同，见逐家表）`], ['核实依据', verifyBasisText], ['资料更新最晚日期', stats.latestUpdate], ['统计基准日', STATS_DATE]])}

这些数字由 \`npm run import:brands\` 从资料里解析出来，页面上的家数、档数引用的是同一份数据，不是手写的。${limitedList.length ? `周期套餐有两个数：算上限时档是 ${stats.cyclePlanCount} 档，只算常规档是 ${regularN} 档。构建产物里正文写到“${regularN} 档”的页面 ${pagesSaying(`${regularN} 档`)} 个，写到“${stats.cyclePlanCount} 档”的 ${pagesSaying(`${stats.cyclePlanCount} 档`)} 个；两个数都对，口径不同。` : ''}

## 推荐顺序

${ORDER_MODEL}。

${F_LINE}。主推是站长指定的，不是因为可核对项多：按可核对项数，${N} 家的分布是 ${Object.entries(scoreDist).sort((a, b) => b[0] - a[0]).map(([k, n]) => `${k} 项 ${n} 家`).join('，')}。推荐顺序不按可核对项排。

## ${ITEMS_NAME}的统计（截至 ${STATS_DATE}）

可核对项统计的是资料里有几项能逐条核对，不是质量高低，也不是评分。“最近一次测速在 ${RECENT_DAYS} 天内”按统计基准日 ${STATS_DATE} 计算，测速日期是区间的按起始日算；隔天重新构建不会变。

${table(['可核对项', '满足的家数', '是哪几家'], itemRows)}

- 退款：${REFUND_LABEL.yes} ${refundGroups.yes.length} 家（${listOr(refundGroups.yes.map((b) => b.name))}），${REFUND_LABEL.no} ${refundGroups.no.length} 家，${REFUND_LABEL.ask} ${refundGroups.ask.length} 家。只说“可以申请”、没写条件的算需问客服。
- 试用：${TRIAL_LABEL.no} ${trialGroups.no.length} 家，${TRIAL_LABEL.ask} ${trialGroups.ask.length} 家，${TRIAL_LABEL.unknown} ${trialGroups.unknown.length} 家${trialGroups.unknown.length ? `（${trialGroups.unknown.map((b) => b.name).join('、')}）` : ''}。
- 测速新旧：${RECENT_DAYS} 天内 ${speedRecency.recent.length} 家，超过 ${RECENT_DAYS} 天 ${speedRecency.stale.length} 家，没有测速 ${speedRecency.none.length} 家（${listOr(speedRecency.none.map((b) => b.name))}）。

## 逐家情况（按推荐顺序）

这张表按本站推荐顺序排列，这是编辑部的排法，不是测速名次，可能受合作关系影响。

${table(['顺序', '品牌', '来源文件', '周期套餐', '年付小包', '流量包', '定制', '最低月付', '测速资料', '最近测速', '可核对项', '退款', '试用', '资料核对日'], rows)}

## 缺失与待核实的资料

以下字段资料里没有或不明确，页面上如实显示为“资料未写”“暂无”或“需问客服”，没有补写。逐条的疑问和需要站长回答的问题在 ${todoLink}。

${table(['品牌', '缺什么'], missing)}

## 测速资料的归属

${table(['口径', '说明', '品牌'], [
    ['品牌方批量测速', '品牌方提供的测速图，一次测几十个节点', listOr(brands.filter((b) => b.speed.some((s) => s.type === 'brand-miaoko')).map((b) => b.name))],
    ['客户端延迟截图', '站长提供，只有延迟，没有带宽', listOr(brands.filter((b) => b.speed.some((s) => s.type === 'client-latency')).map((b) => b.name))],
    ['站长单节点测速', '站长测的单个节点', listOr(brands.filter((b) => b.speed.some((s) => s.type === 'owner-ipcheck')).map((b) => b.name))],
    ['暂无', '资料里没有测速记录', listOr(noSpeed.map((b) => b.name))],
  ])}

三种口径之间不能互相比数字。这些记录来自品牌方和站长，本站没有自己复测。${noSpeed.some((b) => b.slug === F.slug) ? `**主推的${F.name}在“暂无”一组。**` : ''}没有测速资料的 ${noSpeed.length} 家里，品牌页正文写明“暂无测速”或“没有测速”的有 ${noSpeedSaid.length} 家${noSpeedSaid.length < noSpeed.length ? `，**没写明的：${noSpeed.filter((b) => !noSpeedSaid.includes(b)).map((b) => b.name).join('、')}**` : ''}。

## 页面如何使用这些资料

- 品牌页的小节（以${F.name}页为例，从构建产物读出）：${fH2.join(' / ') || '（没有读到）'}。${brandDocs.length} 个品牌页里有“测速”小节的 ${withSpeedSec} 个。
- 文章与专题：数字从同一份数据算出，不手写。
- 推广链接：${withAffiliate.length === N ? `${N} 家页面上的购买链接都是推广链接` : `${N} 家里 ${withAffiliate.length} 家的资料有推广地址，页面上的购买链接就是它（没有推广地址的：${brands.filter((b) => !b.affiliateUrl).map((b) => b.name).join('、')}，页面不输出购买链接）`}，全站共 ${mainRes.stat.affiliateLinks} 条，地址取自资料里的推广地址；属性（sponsored nofollow noopener）或“推广链接”标注不合规的 ${badAffN} 条${badAffN ? '' : '，均已标注'}。资料里单独写了官网地址的${withOfficial.length ? `只有 ${withOfficial.length} 家（${withOfficial.map((b) => b.name).join('、')}），官网地址只作文字显示，不做成链接` : '一家也没有'}。从构建产物里数：指向站外的链接共 ${extLinks.length} 条，其中 rel 不带 sponsored 的 ${extPlain.length} 条${extPlain.length ? `（**${[...new Set(extPlain.map((a) => a.from))].slice(0, 6).join('、')}，要查**）` : ''}。

## 资料更新流程

1. 把新的品牌资料放进 \`sources/brands/\`，运行 \`npm run import:brands\`。脚本会和 \`data/brands.lock.json\` 比较，列出资料有变化的品牌，并逐档列出价格变化、新增和下架的档位（结果另存 \`data/brands.changes.json\`）。${changes ? `最近一次导入（${changes.checked}）：资料有变化的品牌 ${changes.changedBrands.length} 家，价格与档位变化 ${changes.priceChanges.length} 处，下架的品牌 ${(changes.removedBrands || []).length} 家${changes.parserOnly ? `；另有 ${changes.parserOnly.length} 家只是解析方式变了、来源资料本身没有变${changes.parserOnly.length ? `（${changes.parserOnly.join('、')}）` : ''}，这类不算资料变更，不改页面日期` : ''}。` : '没有找到最近一次导入的变更记录。'}
2. 运行 \`npm run verify\`。测试会拦住：品牌数对不上、套餐名在优惠码范围里找不到、编辑内容里出现资料中没有的金额。
3. 只有内容真的变了的页面才更新修改日期；\`npm run check:seo\` 用正文指纹提醒“内容变了而日期没改”的页面。
4. ${ITEMS_NAME}按统计基准日 ${STATS_DATE} 计算。改基准日会让“${RECENT_DAYS} 天内测速”一项变化，要同步改受影响页面的更新日期。
5. 资料超过 60 天没核对，SEO 检查会提醒（当前 ${seo.stale.length} 家）。
`;
}

// ───────────────────────── 7. performance ─────────────────────────
{
  const s = perf.summary;
  const labRows = lab ? lab.rows.map((r) => [r.profile === 'mobile' ? '手机' : '桌面', r.url, r.lcpMs, r.lcpWorstMs, r.clsAfterInteraction, r.maxEventMs ?? '—', r.maxHandlerMs ?? '—', r.tbtLoadMs ?? '—', r.transferKb, r.requests, r.lcpElement]) : [];
  const worst = (k, prof) => (lab ? Math.max(...lab.rows.filter((r) => r.profile === prof).map((r) => r[k] ?? 0)) : null);
  const labFailed = lab ? lab.rows.filter((r) => (r.interactionsFailed || []).length) : [];
  const labNote = !lab ? '未测' : labStale ? '（过期）' : '';
  const labUrls = lab ? [...new Set(lab.rows.map((r) => r.url))] : [], labPages = [...new Set(labUrls.map((u) => u.split('#')[0]))];
  const js = perf.rows.map((r) => r.inlineJsKb), baseJs = Math.min(...js), extraJs = perf.rows.filter((r) => r.inlineJsKb > baseJs + 0.05);
  const headers = fs.existsSync(path.join(DIST, '_headers')) ? fs.readFileSync(path.join(DIST, '_headers'), 'utf8') : '';
  const eagerMax = Math.max(...perf.rows.map((r) => r.eagerImages)), noSize = perf.rows.reduce((n, r) => n + r.noSize, 0);
  const homeRow = perf.rows.find((r) => r.url === '/');
  out['performance.md'] = head('性能报告', [`**${FIELD}。** 站点没有上线，Core Web Vitals 的正式结果（LCP、INP、CLS）要有真实访问之后才有，所以**不能说已通过**；下面只有构建产物的静态检查和本机实验室测量。`, lab && labStale ? `**实验室测量做于 ${fmtTime(T.lab)}，早于当前构建产物（${fmtTime(distTime)}）。页面改动之后没有重测，下面的实验室数字只代表改动之前的页面。**` : '']) + `
## 目标与当前状态

${table(['指标', '目标', `实验室：手机（最差值）${labNote}`, `实验室：桌面（最差值）${labNote}`, '真实用户数据'], [
    ['LCP', '≤ 2.5 秒', lab ? worst('lcpWorstMs', 'mobile') + ' 毫秒' : '未测', lab ? worst('lcpWorstMs', 'desktop') + ' 毫秒' : '未测', '无（未上线）'],
    ['CLS', '≤ 0.1', lab ? worst('clsAfterInteraction', 'mobile') : '未测', lab ? worst('clsAfterInteraction', 'desktop') : '未测', '无（未上线）'],
    ['INP', '≤ 200 毫秒', lab ? `交互最长 ${Math.max(worst('maxEventMs', 'mobile'), worst('maxHandlerMs', 'mobile'))} 毫秒（不是 INP）` : '未测', lab ? `交互最长 ${Math.max(worst('maxEventMs', 'desktop'), worst('maxHandlerMs', 'desktop'))} 毫秒（不是 INP）` : '未测', '无（未上线）'],
  ])}

INP 是真实用户指标，实验室里量不出来。这里用的替代办法是：在限速条件下对筛选、搜索、对比、计算器做点击和输入，记录浏览器报告的最长交互耗时。它能说明有读数的这些交互没有明显卡顿，不能等同于 INP。${labNoReading.length ? `这次有 ${labNoReading.length} 组的点击或键入没有读数，见下面的说明。` : ''}

## 实验室测量

${lab ? `测量时间 ${fmtTime(T.lab)}，工具：${lab.tool}，每页 ${lab.runsPerPage} 次，LCP 取中位数并另列最差值，其余取最差值。实验室结论：LCP ${lab.pass.lcp ? '达标' : '未达标'}、CLS ${lab.pass.cls ? '达标' : '未达标'}、交互 ${labInteract}${labStale ? '（**过期，要重测后才算数**）' : ''}。

- ${lab.profiles.mobile}
- ${lab.profiles.desktop}

${table(['设备', '页面', 'LCP 中位（毫秒）', 'LCP 最差', 'CLS', '交互最长（毫秒）', '脚本处理最长（毫秒）', '载入期长任务阻塞（毫秒）', '传输（KB）', '请求数', 'LCP 元素'], labRows)}

说明：

- 测的是本机预览服务，没有真实网络的往返和 CDN，数字会比线上乐观；限速是浏览器模拟的。
- ${!lab.rows.every((r) => Array.isArray(r.interactionsFailed)) ? '这份数据是旧版脚本测的，没有记录预定的交互是否都找到了页面元素。' : labFailed.length ? `**有 ${labFailed.length} 组测量里的交互没有找到页面元素（${labFailed.map((r) => `${r.url}：${r.interactionsFailed.join(',')}`).join('；')}），这些交互等于没量到。**` : '每组测量预定的交互都找到了页面元素。'}
- ${labNoEvent == null ? '这份数据是旧版脚本测的，没有记录“点击或键入触发了、但浏览器没有报告事件耗时”的情况。表里“交互最长”写“—”的行，可能是那一页没有安排点击或键入，也可能是没有读数，这份数据分不出来。' : labNoEvent.length ? `**有 ${labNoEvent.length} 组的点击或键入触发了，但浏览器没有报告事件耗时**（Event Timing 只记录 16 毫秒以上的事件）：${labNoEvent.map((x) => `${x.profile === 'mobile' ? '手机' : '桌面'} ${x.url}（${x.runs}/${x.of} 次）`).join('；')}。${labNoReading.length ? `其中 ${labNoReading.length} 组每次都没有记录，表里“交互最长”写“—”：这是没有读数，可能是确实很快，也可能是无界面模式下没有记到，不能当成量到了。` : '这几组至少有一次有记录，表里的数字取自有记录的那几次。'}“交互达标”的判断里，没有读数不算超标。` : '安排了点击或键入的测量组都有事件耗时记录。'}
- 测的是 ${labUrls.length} 个代表网址${labPages.length < labUrls.length ? `（${labPages.length} 个不同页面，${labUrls.filter((u) => u.includes('#')).join('、')} 是同一页带参数的状态）` : ''}，不是全部 ${s.pages} 个页面。
- “载入期长任务阻塞”不在三个目标指标里，手机档受 CPU 降速影响波动大，上线后结合真实数据再看。` : '尚未运行。先启动预览（`npm run preview`），再运行 `node scripts/measure-lab.mjs`。'}

## 构建产物检查（静态预算）

检查时间 ${fmtTime(T.perf)}${isStale(T.perf) ? '，**早于当前构建产物，要重跑**' : ''}。这是对 HTML 和图片文件的体积统计，不是测速。

${table(['项目', '结果', '预算'], [
    ['页面数', s.pages, '—'], ['HTML 压缩后平均', s.avgGzipKb + ' KB', `${s.budget.htmlGzipKb} KB`], ['HTML 压缩后最大', `${s.maxGzip[0].url} ${s.maxGzip[0].gzipKb} KB`, `首页 ${s.budget.homeHtmlGzipKb} KB`],
    ['内联样式', s.cssKb + ' KB（每页一份，不另发请求）', `${s.budget.inlineCssKb} KB`], ['带内联脚本的页面', `${s.pagesWithScript.length} / ${s.pages} 个；每页最少 ${baseJs} KB，多于这个数的 ${extraJs.length} 个${extraJs.length ? `（${extraJs.map((r) => `${r.url} ${r.inlineJsKb} KB`).join('、')}）` : ''}`, `每页内联脚本 ${s.budget.inlineJsKb} KB`],
    ['外部脚本文件', s.jsFiles.length, '—'], ['网络字体', s.webfonts ? '有' : '无（用系统字体）', '无'], ['第三方请求', s.thirdPartyRequests, '0'],
    ['图片', `${s.imageCount} 个，共 ${s.imageTotalKb} KB；没写宽高的 ${noSize} 张；单页非懒加载图片最多 ${eagerMax} 张`, `单张 ${s.budget.imageKb} KB，首屏主图 ${s.budget.heroKb} KB`],
    ['首页首屏传输（HTML + 主图）', `手机 ${s.lcp.mobile.totalKb} KB，桌面 ${s.lcp.desktop.totalKb} KB；首页预加载 ${homeRow?.preload ?? '—'} 项`, `${s.budget.lcpTransferKb} KB`], ['DOM 节点最多的页面', s.maxDom.slice(0, 3).map((r) => `${r.url} ${r.domNodes}`).join('，'), '—'],
  ])}

预算检查：错误 ${perf.errors.length} 个，提醒 ${perf.warnings.length} 条。${perf.errors.length ? '\n\n' + perf.errors.map((w) => '- 错误：' + w).join('\n') : ''}${perf.warnings.length ? '\n\n' + perf.warnings.map((w) => '- ' + w).join('\n') : ''}

最大的几张图：${s.largestImages.map((i) => `${i.file.split('/').pop()} ${i.kb} KB`).join('、')}。

## 构建产物里能核对到的做法

- **样式**：内联进 HTML（每页 ${s.cssKb} KB），没有外部样式表请求。
- **字体**：${s.webfonts ? '**有网络字体**' : '不加载网络字体，用系统字体'}。
- **脚本**：外部脚本文件 ${s.jsFiles.length} 个，第三方请求 ${s.thirdPartyRequests} 个。${s.pagesWithScript.length} / ${s.pages} 个页面带内联脚本，最少的 ${baseJs} KB；${extraJs.length ? `${extraJs.map((r) => r.url).join('、')} 的脚本更大（筛选、搜索、对比、计算这些交互在这几页）` : '没有哪一页的脚本更大'}。
- **图片**：${noSize ? `**有 ${noSize} 张没写宽高**` : '都写了宽高'}；首页预加载首屏主图 ${homeRow?.preload ?? 0} 项。
- **缓存与响应头**（\`_headers\`，要部署到 Cloudflare Pages 后才生效，本地验证不了）：${/\/images\/\*/.test(headers) ? '图片有缓存规则' : '**没有图片缓存规则**'}，${/\/_astro\/\*/.test(headers) ? '构建资源有长缓存规则' : '没有构建资源缓存规则'}，${/X-Robots-Tag:\s*noindex/.test(headers) ? '带 X-Robots-Tag: noindex（预览构建应有）' : '不带 X-Robots-Tag（正式构建应如此）'}。
- **手机版面**：见 seo-audit.md 的“手机与桌面界面”一节${uiS ? `（横向溢出 ${len(uiS.overflow.small) + len(uiS.overflow.mobile)} 页次${isStale(T.ui) ? '，数据过期' : ''}）` : '（没有数据）'}。

## 上线后要补的

1. 域名生效后用 PageSpeed Insights 或 Bing 网站管理员工具看真实用户数据。新站访问量少时这类数据可能很久都没有，届时如实记为“数据不足”。
2. 在真实网络下复测一次 LCP，确认 CDN 缓存头生效。
3. ${labStale || !lab ? '**现在就该做**：页面改动后重跑实验室测量（先 `npm run preview`，再 `node scripts/measure-lab.mjs`）。' : '页面再有大改动时重跑实验室测量。'}
`;
}

// ───────────────────────── 8. bing-readiness ─────────────────────────
{
  const titleErr = errOf(/标题|description|H1|重复/).length;
  const d404 = docOf('/404.html');
  const robots = fs.existsSync(path.join(DIST, 'robots.txt')) ? fs.readFileSync(path.join(DIST, 'robots.txt'), 'utf8') : null;
  const rssOk = fs.existsSync(path.join(DIST, 'rss.xml'));
  const noindexPages = distDocs.filter((x) => /noindex/.test(x.d.robots || '')).length;
  const simNote = !simRes ? '**正式模式没有检查过**（这次没有演练构建的数据）' : simOK ? '占位域名的演练构建已检查' : `**${SIM_SHORT}，结果不算数**（${simState === 'old' ? `${SIM_WHY}；` : ''}${SIM_REDO}）`;
  const st = (ok, yes = '就绪', no = '有问题') => (ok ? yes : no);
  // 正式模式的三项：演练构建没查是「未检查」，查的是旧产物是「要重跑」，这次检查有相关错误是「有问题」
  const simErr = (re) => seo.errors.filter((e) => typeof e !== 'string' && /^正式/.test(e.scope || '') && re.test(e.msg || '')).length;
  const simSt = (re, yes, none) => (!simRes ? none : simBad ? '要重跑' : simErr(re) ? '有问题（见 seo-audit.md 的错误清单）' : yes);
  const ready = [
    ['标题、描述、H1', `${main.length} 个主体页面：相关错误 ${titleErr} 个；登记表里标题、描述互不重复由测试强制`, st(!titleErr)],
    ['canonical', `预览构建不输出；正式模式输出“域名 + 以斜杠结尾的路径”。${simNote}`, simSt(/canonical/i, '就绪（等域名）', '未检查')],
    ['robots.txt', `当前构建：${robots == null ? '**没有 robots.txt**' : /Disallow:\s*\/\s*$/m.test(robots) ? '全站禁止抓取（预览）' : '放行'}。正式模式应放行并指向站点地图，${simNote}`, simSt(/robots/i, '就绪', '预览已查，正式未检查')],
    ['sitemap.xml', `当前构建 ${mainRes.sitemapUrls} 个网址${mainIsPreview ? '（预览应为 0）' : ''}；${!simRes ? '正式模式的站点地图没有检查过' : simOK ? `演练构建 ${simRes.sitemapUrls} 个网址` : `演练构建 ${simRes.sitemapUrls} 个网址，但那是${SIM_OLD}，不算数`}`, simSt(/sitemap|站点地图/i, '就绪', '未检查')],
    ['RSS', rssOk ? '/rss.xml 已生成' : '**没有 rss.xml**', st(rssOk)],
    ['结构化数据', `出现的类型：${allSchema.join('、')}；评分与评价类：${ratingSchema.length ? ratingSchema.join('、') : '没有'}`, ratingSchema.length ? '有问题' : '就绪（上线后用 Bing 标记验证工具再验）'],
    ['IndexNow', `${inow ? `清单生成于 ${fmtTime(T.inow)}：模式 ${inow.mode}，${inow.hasKey ? '有密钥' : '没有密钥'}，会提交的网址 ${inow.wouldSubmit.length} 个` : '没有清单数据'}。提交脚本要同时满足三条才会发请求：加了 --submit、正式模式、有有效密钥。**本阶段没有向任何搜索引擎提交过网址**`, '等域名和密钥'],
    ['Bing 站点验证', `BING_VERIFICATION ${site.bingVerification ? '已设置' : '为空'}；设置后正式模式自动输出 msvalidate.01 标签`, site.bingVerification ? '已设置' : '等验证码'],
    ['HTTPS 与 www 统一', '部署平台提供 HTTPS；要在平台里加一条跳转，把带 www 和不带 www 统一成一个，并与 PUBLIC_ORIGIN 一致', '等域名'],
    ['结尾斜杠', `站内链接缺结尾斜杠的 ${errOf(/缺少结尾斜杠/).length} 条`, st(!errOf(/缺少结尾斜杠/).length)],
    ['404', d404 ? `有独立的 404 页，${/noindex/.test(d404.robots || '') ? '带 noindex' : '**没有 noindex**'}；返回 404 状态要部署后验证` : '**没有 404 页**', st(!!d404 && /noindex/.test(d404.robots || ''))],
    ['移动端', uiS ? `${uiS.pages} 个页面：${vw('mobile')} 宽横向溢出 ${len(uiS.overflow.mobile)} 页，${vw('small')} 宽 ${len(uiS.overflow.small)} 页，点击目标过小 ${len(uiS.smallTargets.mobile)} 页${isStale(T.ui) ? '（**数据早于当前构建**）' : ''}` : '没有界面检查数据（ui-audit.json），未测', !uiS ? '未检查' : isStale(T.ui) ? '要重跑' : st(!(len(uiS.overflow.mobile) + len(uiS.overflow.small)))],
    ['首页在手机上有多长', `${RANK_FOLD_LINE}。${HOME_HEIGHT_LINE}`, !uiS || !homeH ? '未测' : isStale(T.ui) ? '要重跑' : rankFold && homeH.w375Expanded == null ? '展开后的高度未测' : '已测'],
    ['预览环境不被收录', `当前构建 ${noindexPages} / ${distDocs.length} 个页面带 noindex。真正起作用的是 robots.txt 的 Disallow：守规矩的爬虫被它挡住，读不到 noindex（meta 和 X-Robots-Tag），所以 noindex 只是第二层。Disallow 挡不住别处链接带来的“只有网址”的收录，预览地址不要对外贴`, mainIsPreview ? st(robots != null && /Disallow:\s*\/\s*$/m.test(robots)) : '不适用（正式构建）'],
    ['真实域名的正式构建', site.isProd ? '这次检查的就是正式构建' : '**还没有做过，也没有检查过。**演练构建用的是占位域名。上线前用真实域名构建后要再跑一次 check:seo', site.isProd ? '已检查' : '未做'],
  ];
  const placeholders = [
    ['正式域名', '决定 canonical、站点地图、OG、JSON-LD、RSS、IndexNow 的全部网址', site.origin || '没有；预览模式不输出任何正式网址'],
    ['站名', `构建产物里 ${withSiteName.length} / ${distDocs.length} 个页面的 \`<title>\` 以站名结尾（${homeHasSuffix ? `含首页：构建出的首页 \`<title>\` 是“${homeTitleBuilt}”，在站长写死的那句后面接了站名` : `首页不带站名，用的是站长写死的那一句${noSiteName.length > 1 ? `；另外不带的：${noSiteName.filter((x) => x.url !== '/').map((x) => x.url).join('、')}` : ''}`}）；结构化数据里也用`, `现在是“${site.name}”（占位）`],
    ['编辑署名与联系方式', '关于页和文章署名、纠错入口', `署名“${site.editor}”，联系方式${site.contact ? '已填' : '为空'}。/about/ 纠错一节现在的最后一句是：${aboutCorrection ? `“${aboutCorrection}”` : '（构建产物里没有读到 /about/#correction）'}`],
    ...(ownerNotes.length ? [['写给站长看的占位句', '“待站长补充”这类话不能原样上线', `**还在页面上：${ownerNotes.join('、')}**`]] : []),
    ['Bing 网站管理员工具验证码', '验证站点所有权', site.bingVerification ? '已设置' : '空'], ['IndexNow 密钥', '向 Bing 提交更新', site.indexNowKey ? '已设置' : '空'],
    ...(boostUnsampled.length ? [[`${cn(BOOST.length)}个加强词的必应取样`, '判断「便宜机场」「性价比机场」的结果页类型、文章承接对不对路', `${BOOST.length} 个里 ${boostUnsampled.length} 个未取样（${boostUnsampled.join('、')}），需人工补取样`]] : []),
    ...(uncheckedRemote.length ? [['未完成比对的站点', '原创性检查的范围不完整', uncheckedRemote.map((u) => `${u.label}（${u.reason}）`).join('、')]] : []),
    [`${F.name}的测速资料`, `${F.speed.length ? '主推品牌有测速资料' : '主推品牌现在没有测速'}，可核对项 ${fScore.ok} / ${fScore.total}`, F.speed.length ? '已有' : '暂无测速资料'],
  ];
  out['bing-readiness.md'] = head('Bing 上线准备情况', ['结论：**现在不能上线**：还没有域名，真实域名的正式构建没有做过，也还有只有站长能提供的资料。本阶段没有购买域名、没有改 DNS、没有推送远程仓库、没有公开部署、没有向搜索引擎提交任何东西。', '**这份报告只说技术上准备到哪一步，不代表上线后能排到哪里，也不对收录时间和排名作任何承诺。**']) + `
## 技术项

${table(['项目', '现状（数字来自这次检查）', '状态'], ready)}

## 需要站长提供或决定的

完整清单在 ${todoLink}${todo ? `（${todo.map((s) => `${s.title} ${s.items} 条`).join('；')}）` : ''}。和上线直接相关的几项：

${table(['事项', '为什么需要', '现在的情况'], placeholders)}

## 域名确定后的上线步骤

1. 在部署平台的环境变量里设置：\`SITE_MODE=production\`、\`PUBLIC_ORIGIN=https://你的域名\`、\`SITE_NAME\`、\`BING_VERIFICATION\`、\`INDEXNOW_KEY\`（本地可参照 \`.env.example\`）。全站网址、canonical、站点地图、robots、OG、JSON-LD、RSS、IndexNow 都由这几个变量统一生成，不需要改代码。
2. 运行 \`npm run verify\`，确认全部检查通过。这一步才是对真实域名构建的第一次检查。
3. 部署 \`dist\`，绑定域名，加上 www 跳转规则。
4. 线上复查：首页返回 200、\`/robots.txt\` 放行、\`/sitemap.xml\` 可访问、任意页面的 canonical 是正式域名、不带斜杠的地址会跳转、不存在的地址返回 404。
5. 在 Bing 网站管理员工具里验证站点、提交站点地图。
6. 运行 \`npm run indexnow -- --submit\` 提交首批网址，成功后脚本会记下基线，以后只提交变化的页面。返回 200 或 202 只表示已接收，不代表已收录。

以上每一步都需要站长确认后再做。

## 上线后的复盘计划

${table(['时间', '看什么', '数据来源'], [
    ['第 7 天', '抓取是否正常、站点地图是否被读取、已索引页面数、有没有抓取错误', 'Bing 网站管理员工具：站点地图、网址检查'],
    ['第 14 天', `${WATCH.length} 个监测词有没有展现、展现的是不是预期的着陆页`, 'Bing 网站管理员工具：搜索效果'],
    ['第 28 天', '点击率、平均位置；对照前排页面看内容差距', '同上，加一次新的搜索结果取样'], ['之后每周', '关键词表现；品牌资料是否有变化需要更新', '同上，加 `npm run import:brands` 的变化清单'],
  ])}

这些是检查周期，不是见效时间的承诺。记录方式见 ranking-tracker.md。

## 日常维护命令

${table(['命令', '作用'], [
    ['npm run import:brands', '重新导入品牌资料，列出品牌与价格的变化'], ['npm run build', '构建'], ['npm run test', '数据、计算、内容防护与全站防回归测试'], ['npm run check:seo', '全站 SEO 检查（含关键词落地、页面指纹）'],
    ['npm run competitors', '重新抓取对照站点的公开页面（会联网，由站长决定何时运行）'], ['npm run check:originality', '站内、标题、意图、跨站重复检查（只读本地缓存，不联网）'], ['npm run check:perf', '性能预算检查'], ['node scripts/measure-lab.mjs', '实验室测量（需先启动预览）'],
    ['node scripts/audit-ui.mjs', '手机与桌面界面检查（需先启动预览）'], ['npm run indexnow', '生成变化页面清单；加 --submit 才提交'], ['npm run reports', '重新生成这{{N_REPORTS}}份报告'], ['npm run verify', '以上主要步骤一次跑完'],
  ])}

不做的事：不每天机械刷新文章日期，不批量生成文章，不制造更新记录。页面的修改日期只在正文真的变了时才改。
`;
}

// ───────────────────────── 9. ranking-tracker ─────────────────────────
{
  const latest = (k) => ranking.filter((e) => norm(e.keyword) === norm(k)).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const NODATA = '无数据';
  const rows = WATCH.map((w) => { const e = latest(w.k); const s = sampleOf(w.k); const base = [w.k, sourceOf(w), s ? `${s.date} 取样` : unsampledText(w), own(w.k)]; return e ? [...base, e.date, e.impressions ?? NODATA, e.ctr ?? NODATA, e.avgPosition ?? NODATA, e.landingPage ?? NODATA, e.top3 == null ? NODATA : e.top3 ? '是' : '否'] : [...base, '—', NODATA, NODATA, NODATA, NODATA, NODATA]; });
  const top3 = WATCH.map((w) => { const s = sampleOf(w.k); return s ? [w.k, s.date, ...[0, 1, 2].map((i) => s.list[i]?.[0] || '—')] : [w.k, unsampledText(w), '—', '—', '—']; });
  const withData = WATCH.filter((w) => latest(w.k));
  const top3In = WATCH.filter((w) => latest(w.k)?.top3 === true);
  const sameType = CORE.filter((k) => { const c = serpKinds(k); return c && c.air >= c.n / 2; });
  const singles = SINGLE.map((k) => ({ k, c: serpKinds(k) })).filter((x) => x.c);
  const singlesUnreal = singles.length === SINGLE.length && singles.every((x) => x.c.air <= 2);
  const vpnRec = serpKinds('VPN推荐');
  out['ranking-tracker.md'] = head('核心关键词排名跟踪', [
    `**当前状态：站点未上线。${WATCH.length} 个监测词里，有本站搜索表现数据的 ${withData.length} 个，记录共 ${ranking.length} 条；${withData.length ? `进入自然搜索前三的 ${top3In.length} 个` : '展现、点击率、平均排名全部没有数据，没有任何一个词有排名'}。** 这张表是上线后用来填的。`,
    `**必应结果取样**（看取样当时谁排在前面，不是本站的排名）：${WATCH.length - unsampled.length} 个词取过样，**${unsampled.length} 个未取样**${unsampled.length ? `（${unsampled.map((w) => w.k).join('、')}）` : ''}。${BOOST_SAMPLE_LINE}。`,
    '站长的目标是必应首页前三：主打「机场推荐、VPN、Clash」，重点加强「机场推荐、便宜机场、性价比机场」。**这份报告只记录数据，不承诺任何词的排名；“现实预期”一节只看取样到的结果页和本站是不是同一类页面，不预测本站能排到第几。**',
  ]) + `
## 监测词（共 ${WATCH.length} 个，来源分开标）

${table(['关键词', '来源', '必应结果取样', '预期着陆页', '本站最近记录日期', '展现', '点击率', '平均排名', '实际着陆页', '是否进入自然搜索前三'], rows)}

- **${CORE_NAME}**：${CORE.join('、')}。
- **${BOOST_NAME}**：${BOOST.join('、')}。${boostUnsampled.length ? `${boostUnsampled.length === BOOST.length ? `${cn(BOOST.length)}个都` : `其中 ${boostUnsampled.join('、')} `}**未取样，需人工补取样**：按 ${serpSamples.at(-1)?.sampled || '上一次'} 那次的参数（mkt=zh-CN，未登录）各搜一次，把前 ${SERP_N || 10} 条存进 \`data/serp/bing-日期.json\`，再运行 \`npm run reports\`。` : '都已取样。'}预期着陆页：${[...new Set(BOOST.map((k) => own(k)))].map((p) => `${BOOST.filter((k) => own(k) === p).join('、')} → ${p}`).join('；')}。
${LONGTAIL.length ? `- **本站建议同时追踪的长尾**：${LONGTAIL.join('、')}。${tailUnsampled.length ? `${tailUnsampled.length === LONGTAIL.length ? `${cn(LONGTAIL.length)}个都未取样` : `${tailUnsampled.join('、')} 未取样`}。` : ''}这些是单词「${SINGLE.join('、')}」的替代观察对象，理由见下面的“现实预期”。` : ''}

## 记录规则

- 本站的搜索表现只取自 Bing 网站管理员工具的“搜索效果”报告，录入 \`data/ranking-log.json\`，再运行 \`npm run reports\` 更新这张表。没有数据就写“无数据”，不估算、不填预期值。
- 没有做过必应结果取样的词写“未取样”，不拿别的词的取样结果代替。
- “是否进入前三”只看这个词本身的平均排名。**长尾词（比如“Clash怎么用”“××机场年付多少钱”）排到前三，不算核心关键词进入前三**，也不算单词「VPN」「Clash」「Shadowrocket」进入前三，要分开记。
- 实际着陆页和预期着陆页不一致时要记下来。这通常说明两个页面在抢同一个词，或者必应对页面主题的理解和设计的不一样。
- 平均排名是必应给的平均值，不是某一次搜索看到的位置；两者不要混用。

## 参照：取样时这些词的前三位是谁

一次人工取样，会变化；本站未上线，不在其中。

${table(['关键词', '取样日期', '第 1 位', '第 2 位', '第 3 位'], top3)}

## 检查周期

${table(['时间', '动作'], [['上线后第 7 天', '确认抓取、索引、站点地图；此时通常还没有排名数据'], ['第 14 天', `记录 ${WATCH.length} 个监测词的展现与着陆页`], ['第 28 天', '记录点击率与平均排名，做第一次内容差距分析'], ['之后每周', '记录一次；连续四周没有展现的词，回头检查着陆页的内容与内链']])}

这是检查周期，不是见效时间的承诺。

## 现实预期（只依据已有的取样）

结果页类型的统计见 competitor-analysis.md 第二节（按取样到的标题用词和网址粗分，没有读对方正文）。

- ${sameType.length ? `**${sameType.join('、')}**：取样的前 ${SERP_N} 条里至少一半的标题带「机场」，和本站是同一类，本站有对应的着陆页。能不能进前三取决于上线后的抓取、时间和外部链接，**现在无法判断**。` : '没有哪个取样过的词的结果页以机场类页面为主。'}
- ${singles.length === SINGLE.length ? `**${SINGLE_NAME}**：取样的前 ${SERP_N} 条里标题带「机场」的分别是 ${singles.map((x) => `${x.c.air} 条`).join('、')}，下载、官网、教程类分别是 ${singles.map((x) => `${x.c.tool} 条`).join('、')}，VPN 产品榜单分别是 ${singles.map((x) => `${x.c.vpn} 条`).join('、')}（分类口径见 competitor-analysis.md）。${singlesUnreal ? `**按现有取样，这${cn(SINGLE.length)}个单词进前三不现实**，建议同时追踪「${INSTEAD.join('」「')}」等词${LONGTAIL.length ? `，以及长尾「${LONGTAIL.join('」「')}」` : ''}。这${cn(SINGLE.length)}个单词照常记录，但不把长尾词或“××机场”的排名当成它们的排名。` : '取样里有同类页面，要按最新取样重新判断。'}` : `${SINGLE_NAME}没有完整的取样，无法判断。`}
- ${vpnRec ? `**VPN推荐**：取样的前 ${vpnRec.n} 条里 ${vpnRec.vpn} 条是 VPN 产品榜单，标题带「机场」的 ${vpnRec.air} 条；本站 /vpn/ 不推荐 VPN 产品，页面类型只部分吻合。上线后有没有展现、展现在哪些词上，要看 Bing 网站管理员工具的数据，现在没有依据判断。` : '**VPN推荐**没有取样。'}
- ${boostUnsampled.length ? `**${boostUnsampled.join('、')}**：${boostUnsampled.length === BOOST.length ? `${BOOST_NAME}全部` : ''}未取样，**没有依据作任何预期**。补取样之前，不判断这几个词现实不现实。${boostUnsampled.length < BOOST.length ? `已取样的 ${BOOST.filter((k) => sampleOf(k)).join('、')} 类型见 competitor-analysis.md。` : ''}` : `**${BOOST.join('、')}**：已取样，类型见 competitor-analysis.md。`}
`;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
// 报告份数在全部生成之后才知道，正文里用占位符，写文件时再填
const N_REPORTS = cn(Object.keys(out).length);
for (const [name, text] of Object.entries(out)) fs.writeFileSync(path.join(OUT_DIR, name), text.replace(/\{\{N_REPORTS\}\}/g, N_REPORTS).replace(/\n{3,}/g, '\n\n'), 'utf8');
console.log(`已生成 ${Object.keys(out).length} 份报告，写到 ${shown(OUT_DIR)}：${Object.keys(out).join('、')}`);
console.log(`${testsText}｜SEO 错误 ${seo.errors.length}、提醒 ${seo.warnings.length}${kc ? `、关键词未落地 ${kc.missingCount}` : ''}｜原创性：${orig.verdict}（错误 ${orig.errors.length}）｜性能预算错误 ${perf.errors.length}${lab ? `｜实验室：${labStale ? '数据早于当前构建，要重测' : labOK ? '三项达标' : '有未达标项'}` : '｜实验室：未测'}｜${FIELD}`);
if (unsampled.length) console.log(`未取样的监测词 ${unsampled.length} 个：${unsampled.map((w) => w.k).join('、')}`);
if (uncheckedSites.length) console.log(`未完成比对的站点：${uncheckedSites.map((u) => `${u.label}（${u.reason}）`).join('、')}`);
if (simBad) console.log(`注意：正式演练构建的检查结果不算数（${SIM_WHY}）。${SIM_REDO.replace(/`/g, '')}，然后再生成一次报告。`);
if (anyStale || isStale(T.ui) || labStale) console.log('注意：有检查数据早于当前构建产物，报告里已标出，重跑对应检查后再生成一次。');
