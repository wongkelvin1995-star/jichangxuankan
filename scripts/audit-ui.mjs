// 界面巡检：用本机 Chrome（无界面）把每个页面在手机和桌面两种视口下打开，量版面问题并截图。
// 检查：横向溢出、超出视口的元素、过小的点击目标、过小的字号、没包滚动容器的宽表格、无标签的表单控件、图片缺尺寸、标题层级跳级。
// 用法：先启动预览，再运行 node scripts/audit-ui.mjs [--base http://127.0.0.1:4330] [--shots] [--only /,/plans/]
//   --dist <目录>       页面清单取自哪个构建目录（默认 dist；要和 --base 指向的预览是同一份产物）
//   --out <文件>        结果写到哪里（默认 reports/.data/ui-audit.json）
//   --shots-dir <目录>  截图写到哪里（默认 reports/.data/shots）
// 结果写入 reports/.data/ui-audit.json；--shots 时手机截图写入 reports/.data/shots/（按 2400 像素一段切开）。
// 点击目标的口径：正文句子里的行内链接适用 WCAG 2.5.8 的行内例外，不计入「过小」，只另记数量；
// 统计的是导航性质的链接（面包屑、页脚、列表、卡片标题、连排的链接串）、按钮和表单控件。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT, rel, writeJson } from './lib/html.mjs';

const argv = process.argv.slice(2);
const arg = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const BASE = arg('--base') || 'http://127.0.0.1:4330';
const SHOTS = argv.includes('--shots');
const ONLY = arg('--only')?.split(',');
const at = (p) => path.resolve(ROOT, p);
const OUT = arg('--out') ? at(arg('--out')) : rel('reports', '.data', 'ui-audit.json');
const SHOT_DIR = arg('--shots-dir') ? at(arg('--shots-dir')) : rel('reports', '.data', 'shots');
const PORT = 9378;
const CHROME = [process.env.CHROME_PATH, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean).find((p) => fs.existsSync(p));
if (!CHROME) { console.error('找不到 Chrome 或 Edge，请用 CHROME_PATH 指定路径。'); process.exit(1); }

const VIEWS = {
  small: { width: 320, height: 640, dpr: 2, mobile: true },
  mobile: { width: 375, height: 812, dpr: 2, mobile: true },
  desktop: { width: 1350, height: 940, dpr: 1, mobile: false },
};

// 页面清单：dist 里所有 index.html
const walk = (dir, out = []) => { for (const f of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, f.name); if (f.isDirectory()) walk(p, out); else if (f.name === 'index.html') out.push(p); } return out; };
const distDir = at(arg('--dist') || 'dist');
let urls = walk(distDir).map((f) => '/' + path.relative(distDir, path.dirname(f)).split(path.sep).join('/')).map((u) => (u === '/' ? '/' : u + '/')).sort();
if (ONLY) urls = urls.filter((u) => ONLY.includes(u));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--disable-sync', '--mute-audio', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
let wsUrl;
for (let i = 0; i < 60 && !wsUrl; i++) { await sleep(250); try { wsUrl = (await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json()).webSocketDebuggerUrl; } catch { /* 还没起来 */ } }
if (!wsUrl) { chrome.kill(); console.error('Chrome 没有启动成功。'); process.exit(1); }
const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const waiting = new Map(); const listeners = new Set();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { const { res, rej } = waiting.get(m.id); waiting.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); } else for (const l of listeners) l(m); };
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++seq; waiting.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const once = (sessionId, method, ms = 30000) => new Promise((res, rej) => { const t = setTimeout(() => { listeners.delete(l); rej(new Error(`等待 ${method} 超时`)); }, ms); const l = (m) => { if (m.sessionId === sessionId && m.method === method) { clearTimeout(t); listeners.delete(l); res(m.params); } }; listeners.add(l); });

// 在页面里执行的检查
const PROBE = `(() => {
  const vw = document.documentElement.clientWidth;
  const desc = (e) => { const t = (e.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 24); return e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\\s+/).join('.') : '') + (t ? ' “' + t + '”' : ''); };
  const visible = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const scrollBox = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll)/.test(s.overflowX) && p.scrollWidth > p.clientWidth) return p; } return null; };
  const out = { vw, scrollWidth: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight };
  out.overflowX = out.scrollWidth > vw + 1;
  // 超出视口右边、又不在横向滚动容器里的元素
  out.offscreen = [...document.querySelectorAll('body *')].filter((e) => visible(e) && e.getBoundingClientRect().right > vw + 1 && !scrollBox(e) && getComputedStyle(e).position !== 'fixed').slice(0, 10).map(desc);
  // 点击目标：链接、按钮、表单控件、summary，按 24x24（WCAG 2.2 AA 的下限）判断。
  // 句子里的行内链接不计（WCAG 2.5.8 的行内例外）：链接是 display:inline，所在的段落、列表项或单元格里，除了链接和标点还有成句的文字。
  // 连排的链接串（如「A · B · C」「相关专题：A、B、C」）不算句子，照常统计。
  const BLOCK = 'p,li,td,th,dd,dt,figcaption,summary,blockquote,caption';
  const inSentence = (a) => {
    if (a.tagName !== 'A' || getComputedStyle(a).display !== 'inline') return false;
    const box = a.closest(BLOCK); if (!box) return false;
    const c = box.cloneNode(true); c.querySelectorAll('a,script,style').forEach((x) => x.remove());
    const rest = (c.textContent || '').replace(/[\\s\\p{P}\\p{S}]/gu, '');
    const label = (box.textContent || '').trim().match(/^[^：:]{1,8}[：:]/);
    return rest.length - (label ? label[0].replace(/[\\s\\p{P}\\p{S}]/gu, '').length : 0) >= 6;
  };
  const targets = [...document.querySelectorAll('a[href], button, select, input, summary')].filter(visible);
  out.targets = targets.length;
  const sized = targets.map((e) => { const r = e.getBoundingClientRect(); const inline = e.tagName === 'A' && getComputedStyle(e).display === 'inline'; return { e, w: Math.round(r.width), h: Math.round(r.height), inline, prose: inSentence(e) }; });
  out.inlineLinkCount = sized.filter((x) => x.prose).length;
  const small = sized.filter((x) => !x.prose && (x.h < 24 || x.w < 24));
  out.smallTargets = small.slice(0, 12).map((x) => desc(x.e) + ' ' + x.w + '×' + x.h + (x.inline ? '（行内）' : ''));
  out.smallTargetCount = small.length;
  // 字号小于 12px 的可见文字
  const tiny = new Map();
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) { if (!n.textContent.trim()) continue; const p = n.parentElement; if (!p || !visible(p) || p.closest('script,style,noscript')) continue; const fs = parseFloat(getComputedStyle(p).fontSize); if (fs < 12) tiny.set(p, fs); }
  out.tinyText = [...tiny].slice(0, 8).map(([e, fs]) => desc(e) + ' ' + fs + 'px');
  out.tinyTextCount = tiny.size;
  const body = parseFloat(getComputedStyle(document.querySelector('main p') || document.body).fontSize);
  out.bodyFont = body;
  // 表格：宽过容器却没有滚动容器
  const tables = [...document.querySelectorAll('table')].filter(visible);
  out.tables = tables.length;
  out.scrollTables = tables.filter((t) => { const b = t.closest('.tbl'); return b && b.scrollWidth > b.clientWidth + 1; }).length;
  // 滚得动的表格容器要能用键盘聚焦并有名称；首列吸附的只记数量
  const scrollers = [...document.querySelectorAll('.tbl')].filter((b) => visible(b) && (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1));
  out.scrollNoFocus = scrollers.filter((b) => b.tabIndex < 0 || !b.getAttribute('aria-label')).length;
  out.pinnedTables = scrollers.filter((b) => b.classList.contains('pin')).length;
  // 表格里最高的一行（文字列被压窄时会被拉到几百像素）
  out.tallestRow = Math.max(0, ...[...document.querySelectorAll('.tbl tbody tr')].map((r) => Math.round(r.getBoundingClientRect().height)));
  out.tablesNoWrap = tables.filter((t) => !t.closest('.tbl') && t.getBoundingClientRect().width > vw).map(desc);
  // 表格首列在横向滚动时是否固定（只记录，不判错）
  out.widestTable = Math.max(0, ...tables.map((t) => Math.round(t.getBoundingClientRect().width)));
  // 表单控件要有可见或可访问的标签
  out.unlabeled = [...document.querySelectorAll('input:not([type=hidden]), select, textarea')].filter((e) => visible(e) && !(e.id && document.querySelector('label[for="' + e.id + '"]')) && !e.closest('label') && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby')).map(desc);
  out.imgNoSize = [...document.querySelectorAll('img')].filter((i) => !i.getAttribute('width') || !i.getAttribute('height')).map(desc);
  out.imgNoAlt = [...document.querySelectorAll('img:not([alt])')].map(desc);
  out.imgBroken = [...document.querySelectorAll('img')].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.currentSrc || i.src);
  // 标题层级
  const hs = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(visible).map((h) => +h.tagName[1]);
  out.h1 = hs.filter((x) => x === 1).length;
  out.headingJumps = hs.filter((x, i) => i > 0 && x - hs[i - 1] > 1).length;
  // 单行过长：正文段落每行字数（中文按 1 字计）在桌面不宜超过 45 字左右，这里记录段落宽度
  const p = document.querySelector('main .prose p, main p');
  out.paraWidth = p ? Math.round(p.getBoundingClientRect().width) : null;
  // 最宽的成段文字（40 字以上的段落）；paraWidth 取的是第一个 <p>，可能只是一行短标签
  out.maxParaWidth = Math.max(0, ...[...document.querySelectorAll('main p')].filter((e) => visible(e) && (e.textContent || '').trim().length >= 40).map((e) => Math.round(e.getBoundingClientRect().width)));
  out.lineHeight = p ? Math.round((parseFloat(getComputedStyle(p).lineHeight) / parseFloat(getComputedStyle(p).fontSize)) * 100) / 100 : null;
  // 固定头部遮挡：粘性头部高度占视口比例
  const head = document.querySelector('header.site, .site-head, body > header');
  out.headerH = head ? Math.round(head.getBoundingClientRect().height) : null;
  out.headerPos = head ? getComputedStyle(head).position : null;
  // 导航是否能横向滚动到全部条目
  const nav = document.querySelector('header nav, .site-head nav');
  out.navScroll = nav ? { sw: nav.scrollWidth, cw: nav.clientWidth, overflowX: getComputedStyle(nav).overflowX } : null;
  out.viewportMeta = document.querySelector('meta[name=viewport]')?.content || null;
  out.lang = document.documentElement.lang;
  return out;
})()`;

// 在页面里执行：逐屏滚到底触发懒加载，等所有图片加载完（最多等 4 秒），再回到顶部
const LOAD_LAZY = `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const root = document.documentElement;
  root.style.scrollBehavior = 'auto';
  for (let y = 0; y < root.scrollHeight; y += Math.max(200, innerHeight * 0.8)) { scrollTo(0, y); await wait(40); }
  scrollTo(0, root.scrollHeight); await wait(60);
  const pending = [...document.images].filter((i) => !i.complete).map((i) => new Promise((r) => { i.addEventListener('load', r, { once: true }); i.addEventListener('error', r, { once: true }); }));
  await Promise.race([Promise.all(pending), wait(4000)]);
  await Promise.all([...document.images].map((i) => (i.decode ? i.decode().catch(() => {}) : null)));
  scrollTo(0, 0); await wait(80);
  root.style.scrollBehavior = '';
  return document.images.length;
})()`;

async function audit(url, viewKey) {
  const v = VIEWS[viewKey];
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (method, params) => send(method, params, sessionId);
  try {
    await S('Page.enable'); await S('Runtime.enable');
    await S('Emulation.setDeviceMetricsOverride', { width: v.width, height: v.height, deviceScaleFactor: v.dpr, mobile: v.mobile });
    if (v.mobile) { await S('Emulation.setTouchEmulationEnabled', { enabled: true }); await S('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' }); }
    const errors = [];
    const l = (m) => { if (m.sessionId !== sessionId) return; if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description?.split('\n')[0] || m.params.exceptionDetails?.text); if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' ')); };
    listeners.add(l);
    const loaded = once(sessionId, 'Page.loadEventFired');
    await S('Page.navigate', { url: BASE + url });
    await loaded; await sleep(350);
    const r = (await S('Runtime.evaluate', { expression: PROBE, returnByValue: true })).result.value;
    r.consoleErrors = errors;
    // 把 <main> 里的 <details> 全部展开后再量一次高度，量完恢复原状（窄屏下首页第 9 位以后默认收起）
    r.heightExpanded = (await S('Runtime.evaluate', { expression: `(() => { const d = [...document.querySelectorAll('main details')]; const was = d.map((x) => x.open); d.forEach((x) => { x.open = true; }); const h = document.documentElement.scrollHeight; d.forEach((x, i) => { x.open = was[i]; }); return h; })()`, returnByValue: true })).result.value;
    if (SHOTS && viewKey === 'mobile') {
      // 截图前先把页面从头到尾滚一遍，触发懒加载图片，等它们解码完再回到顶部；否则长页面下半截的标志和题图是空白方块
      await S('Runtime.evaluate', { expression: LOAD_LAZY, awaitPromise: true, returnByValue: true }).catch(() => {});
      const dir = SHOT_DIR; fs.mkdirSync(dir, { recursive: true });
      const name = url === '/' ? 'home' : url.replace(/^\/|\/$/g, '').replace(/\//g, '__');
      const SEG = 2400; const n = Math.min(8, Math.ceil(r.height / SEG)); r.shots = [];
      for (let i = 0; i < n; i++) {
        const h = Math.min(SEG, r.height - i * SEG);
        const { data } = await S('Page.captureScreenshot', { format: 'jpeg', quality: 62, captureBeyondViewport: true, clip: { x: 0, y: i * SEG, width: v.width, height: h, scale: 1 } });
        const f = path.join(dir, `${name}-${i + 1}.jpg`); fs.writeFileSync(f, Buffer.from(data, 'base64')); r.shots.push(path.relative(rel(), f).split(path.sep).join('/'));
      }
      r.shotsTruncated = Math.ceil(r.height / SEG) > n;
    }
    listeners.delete(l);
    return r;
  } finally { await send('Target.closeTarget', { targetId }).catch(() => {}); }
}

const pages = [];
for (const url of urls) {
  const row = { url };
  for (const k of Object.keys(VIEWS)) { try { row[k] = await audit(url, k); } catch (e) { row[k] = { error: e.message }; } }
  pages.push(row);
  const m = row.mobile || {}; const s = row.small || {};
  const flags = [s.overflowX && '320 横向溢出', m.overflowX && '375 横向溢出', row.desktop?.overflowX && '桌面横向溢出', m.smallTargetCount && `小点击目标 ${m.smallTargetCount}`, m.tinyTextCount && `小字 ${m.tinyTextCount}`, (m.consoleErrors || []).length && '脚本报错'].filter(Boolean);
  console.log(`${url}  ${flags.length ? flags.join('｜') : '通过'}`);
}
// 先让 Chrome 自己退出（Browser.close 会带走全部子进程），等它退干净再删临时目录。
// 直接 kill 后马上删，Windows 上文件还被占着，每跑一次会在系统临时目录里留下约 60 MB
const gone = new Promise((res) => chrome.once('exit', res));
await Promise.race([send('Browser.close').catch(() => {}), sleep(2000)]);
await Promise.race([gone, sleep(5000)]);
try { ws.close(); } catch { /* 已经断开 */ }
if (chrome.exitCode === null) chrome.kill();
let cleaned = false;
for (let i = 0; i < 12 && !cleaned; i++) { try { fs.rmSync(userDir, { recursive: true, force: true }); cleaned = !fs.existsSync(userDir); } catch { /* 还被占着，稍后再试 */ } if (!cleaned) await sleep(400); }
if (!cleaned) console.warn(`提示：Chrome 临时目录没有删掉，可以手动删除：${userDir}`);

const sum = (k, view) => pages.filter((p) => { const x = p[view]?.[k]; return Array.isArray(x) ? x.length : x; }).map((p) => p.url);
const summary = {
  pages: pages.length,
  overflow: { small: sum('overflowX', 'small'), mobile: sum('overflowX', 'mobile'), desktop: sum('overflowX', 'desktop') },
  offscreen: { small: sum('offscreen', 'small'), mobile: sum('offscreen', 'mobile'), desktop: sum('offscreen', 'desktop') },
  smallTargets: { mobile: sum('smallTargetCount', 'mobile') },
  tinyText: { mobile: sum('tinyTextCount', 'mobile') },
  tablesNoWrap: { small: sum('tablesNoWrap', 'small'), mobile: sum('tablesNoWrap', 'mobile') },
  unlabeled: sum('unlabeled', 'mobile'), imgNoSize: sum('imgNoSize', 'mobile'), imgNoAlt: sum('imgNoAlt', 'mobile'), imgBroken: sum('imgBroken', 'mobile'),
  headingJumps: sum('headingJumps', 'mobile'), multiH1: pages.filter((p) => p.mobile?.h1 !== 1).map((p) => p.url),
  consoleErrors: [...new Set([...sum('consoleErrors', 'mobile'), ...sum('consoleErrors', 'desktop')])],
  failed: pages.filter((p) => Object.keys(VIEWS).some((k) => p[k]?.error)).map((p) => p.url),
  scrollTablesMobile: pages.reduce((n, p) => n + (p.mobile?.scrollTables || 0), 0), tablesMobile: pages.reduce((n, p) => n + (p.mobile?.tables || 0), 0),
  scrollNoFocus: { small: sum('scrollNoFocus', 'small'), mobile: sum('scrollNoFocus', 'mobile'), desktop: sum('scrollNoFocus', 'desktop') },
  pinnedTablesMobile: pages.reduce((n, p) => n + (p.mobile?.pinnedTables || 0), 0),
  tallestRowsMobile: pages.map((p) => ({ url: p.url, h: p.mobile?.tallestRow || 0 })).sort((a, b) => b.h - a.h).slice(0, 8),
  inlineLinksMobile: pages.reduce((n, p) => n + (p.mobile?.inlineLinkCount || 0), 0),
  smallTargetTotalMobile: pages.reduce((n, p) => n + (p.mobile?.smallTargetCount || 0), 0),
  mobileHeights: Object.fromEntries(pages.filter((p) => ['/', '/plans/', '/compare/', '/samples/'].includes(p.url)).map((p) => [p.url, { w375: p.mobile?.height, w320: p.small?.height, w375Expanded: p.mobile?.heightExpanded, w320Expanded: p.small?.heightExpanded }])),
};
writeJson(OUT, { base: BASE, views: VIEWS, summary, pages });
console.log('\n汇总：' + JSON.stringify(summary, null, 1));
