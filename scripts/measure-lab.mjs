// 实验室测量：用本机的 Chrome（无界面模式）打开本地预览，在限速条件下量 LCP、CLS、交互延迟。
// 这是实验室数据，不是真实用户数据（Core Web Vitals 的正式结果要等上线后由 Bing / CrUX 等真实访问统计给出）。
// 用法：先启动预览（npm run preview），再运行 node scripts/measure-lab.mjs [--base http://127.0.0.1:4330]
//   --out <文件>   结果写到别处（默认 data/perf-lab.json）
// 只访问 --base 指向的地址（默认是本机预览）。页面改动后要重测：报告会对比测量时间和构建时间，过期的测量会被标出来。
// 不安装任何依赖，直接走 Chrome DevTools 协议。Chrome 路径可用环境变量 CHROME_PATH 指定。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT, rel, writeJson } from './lib/html.mjs';

const argv = process.argv.slice(2);
const arg = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null);
const BASE = arg('--base') || 'http://127.0.0.1:4330';
const OUT = arg('--out') ? path.resolve(ROOT, arg('--out')) : rel('data', 'perf-lab.json');
const PORT = 9377;
const CHROME = [process.env.CHROME_PATH, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean).find((p) => fs.existsSync(p));
if (!CHROME) { console.error('找不到 Chrome 或 Edge，请用 CHROME_PATH 指定路径。'); process.exit(1); }

// 限速条件参照 Lighthouse 的默认档：手机为慢速 4G + 4 倍 CPU 降速，桌面为宽带 + 不降速
const PROFILES = {
  mobile: { label: '手机（412×823，慢速 4G：1.6 Mbps / 150 ms，CPU 4 倍降速）', width: 412, height: 823, dpr: 2.625, mobile: true, cpu: 4, down: (1.6 * 1024 * 1024) / 8, up: (750 * 1024) / 8, latency: 150 },
  desktop: { label: '桌面（1350×940，10 Mbps / 40 ms，CPU 不降速）', width: 1350, height: 940, dpr: 1, mobile: false, cpu: 1, down: (10 * 1024 * 1024) / 8, up: (10 * 1024 * 1024) / 8, latency: 40 },
};
// 每类页面各取代表：首页、品牌目录、品牌页、文章、专题、三个带脚本的工具页
const TARGETS = [
  { url: '/', interact: [['select', '#f-cycle', 'year'], ['type', '#f-budget', '200'], ['select', '#f-sort', 'pergb'], ['click', '#f-reset']] },
  { url: '/plans/', interact: [['type', '#q', '云']] },
  { url: '/plans/kuajie/', interact: [['click', 'details summary']] },
  { url: '/reading/annual-stop-early/', interact: [['click', 'details summary']] },
  { url: '/clash/airports/', interact: [['click', 'details summary']] },
  { url: '/compare/', interact: [['select', '#a', 'flyv'], ['select', '#b', 'wuyou']] },
  { url: '/compare/#a=kuajie&b=wavenet', interact: [] },
  { url: '/calculator/', interact: [['select', '#cb', 'lingmao'], ['type', '#cm', '7'], ['select', '#cc', '1']] },
  { url: '/samples/', interact: [] },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--disable-sync', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
let wsUrl;
for (let i = 0; i < 60 && !wsUrl; i++) { await sleep(250); try { wsUrl = (await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json()).webSocketDebuggerUrl; } catch { /* 还没起来 */ } }
if (!wsUrl) { chrome.kill(); console.error('Chrome 没有启动成功。'); process.exit(1); }
const ws = new WebSocket(wsUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const waiting = new Map(); const listeners = new Set();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { const { res, rej } = waiting.get(m.id); waiting.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); } else for (const l of listeners) l(m); };
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++seq; waiting.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const once = (sessionId, method, ms = 45000) => new Promise((res, rej) => { const t = setTimeout(() => { listeners.delete(l); rej(new Error(`等待 ${method} 超时`)); }, ms); const l = (m) => { if (m.sessionId === sessionId && m.method === method) { clearTimeout(t); listeners.delete(l); res(m.params); } }; listeners.add(l); });

const OBSERVE = `(() => { const m = window.__m = { lcp: null, cls: 0, long: 0, tbt: 0, events: [] };
  const ob = (type, fn, extra) => { try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...extra }); } catch (e) {} };
  ob('largest-contentful-paint', (e) => { m.lcp = { t: e.startTime, size: e.size, el: e.element ? e.element.tagName.toLowerCase() + (e.element.className ? '.' + String(e.element.className).split(' ')[0] : '') : '', url: (e.url || '').split('/').pop() }; });
  ob('layout-shift', (e) => { if (!e.hadRecentInput) m.cls += e.value; });
  ob('longtask', (e) => { m.long++; m.tbt += Math.max(0, e.duration - 50); });
  ob('event', (e) => { if (e.interactionId) m.events.push({ name: e.name, dur: e.duration, delay: e.processingStart - e.startTime }); }, { durationThreshold: 16 });
})();`;

async function measure(profileKey, target) {
  const p = PROFILES[profileKey];
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (method, params) => send(method, params, sessionId);
  try {
    await S('Page.enable'); await S('Network.enable'); await S('Runtime.enable'); await S('Performance.enable');
    await S('Emulation.setDeviceMetricsOverride', { width: p.width, height: p.height, deviceScaleFactor: p.dpr, mobile: p.mobile });
    if (p.mobile) { await S('Emulation.setTouchEmulationEnabled', { enabled: true }); await S('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' }); }
    await S('Network.setCacheDisabled', { cacheDisabled: true });
    await S('Network.emulateNetworkConditions', { offline: false, latency: p.latency, downloadThroughput: p.down, uploadThroughput: p.up });
    await S('Emulation.setCPUThrottlingRate', { rate: p.cpu });
    await S('Page.addScriptToEvaluateOnNewDocument', { source: OBSERVE });
    let bytes = 0, requests = 0;
    const l = (m) => { if (m.sessionId !== sessionId) return; if (m.method === 'Network.loadingFinished') { bytes += m.params.encodedDataLength; requests++; } };
    listeners.add(l);
    const loaded = once(sessionId, 'Page.loadEventFired');
    await S('Page.navigate', { url: BASE + target.url });
    await loaded;
    await sleep(2500);
    const ev = async (expression) => (await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;
    const before = await ev(`(() => { const n = performance.getEntriesByType('navigation')[0]; const fcp = performance.getEntriesByName('first-contentful-paint')[0]; return { ...window.__m, fcp: fcp ? fcp.startTime : null, ttfb: n.responseStart, dcl: n.domContentLoadedEventEnd, load: n.loadEventEnd, overflowX: document.documentElement.scrollWidth > innerWidth + 1, dom: document.querySelectorAll('*').length }; })()`);
    const pm = Object.fromEntries((await S('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    const cost = { layoutMs: Math.round(pm.LayoutDuration * 1000), styleMs: Math.round(pm.RecalcStyleDuration * 1000), scriptMs: Math.round(pm.ScriptDuration * 1000), taskMs: Math.round(pm.TaskDuration * 1000) };
    // 交互：真实的输入事件（点击、键入），之后读取 Event Timing 里记录的交互耗时
    const point = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 40), y: r.top + r.height / 2 }; })()`);
    const click = async (sel) => { const pt = await point(sel); if (!pt) return false; await sleep(120); await S('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 }); await S('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 }); return true; };
    const done = [];
    for (const [kind, sel, value] of target.interact) {
      let ok = false;
      if (kind === 'click') ok = await click(sel);
      if (kind === 'type') { ok = await click(sel); if (ok) for (const ch of value) { await S('Input.dispatchKeyEvent', { type: 'keyDown', text: ch, key: ch }); await S('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }); await sleep(60); } }
      // 下拉框在无界面模式里没有原生弹层，改为聚焦后设值并派发 change；耗时用脚本处理时间另记
      if (kind === 'select') ok = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.focus(); const t = performance.now(); e.value = ${JSON.stringify(value)}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); void document.body.offsetHeight; (window.__m.handlers ||= []).push(performance.now() - t); return true; })()`);
      done.push({ kind, sel, ok });
      await sleep(350);
    }
    await sleep(400);
    const after = await ev('window.__m');
    listeners.delete(l);
    const evDur = after.events.map((e) => e.dur), handlers = after.handlers || [];
    // 点击和键入找到了元素、也派发了输入，但浏览器一条事件耗时都没报告（Event Timing 只记 16 毫秒以上的事件）：
    // 这一次等于没有读数。可能是确实很快，也可能是无界面模式下没有记到，两种情况分不出来，所以单独记下，不当成量到了
    const inputTriggered = done.filter((d) => d.ok && d.kind !== 'select').length;
    return {
      profile: profileKey, url: target.url,
      lcpMs: before.lcp ? Math.round(before.lcp.t) : null, lcpElement: before.lcp ? `${before.lcp.el}${before.lcp.url ? ' ' + before.lcp.url : ''}` : null,
      fcpMs: before.fcp != null ? Math.round(before.fcp) : null, ttfbMs: Math.round(before.ttfb), loadMs: Math.round(before.load),
      clsLoad: +before.cls.toFixed(4), clsAfterInteraction: +after.cls.toFixed(4), tbtLoadMs: Math.round(before.tbt), tbtMs: Math.round(after.tbt), longTasks: after.long, ...cost,
      interactions: done.length, interactionsFailed: done.filter((d) => !d.ok).map((d) => d.sel), eventCount: evDur.length,
      inputTriggered, noEventRecorded: inputTriggered > 0 && !evDur.length,
      maxEventMs: evDur.length ? Math.round(Math.max(...evDur)) : null, maxHandlerMs: handlers.length ? +Math.max(...handlers).toFixed(1) : null,
      transferKb: +(bytes / 1024).toFixed(1), requests, overflowX: before.overflowX, dom: before.dom,
    };
  } finally { await send('Target.closeTarget', { targetId }).catch(() => {}); }
}

const rows = [];
try {
  for (const key of Object.keys(PROFILES)) for (const t of TARGETS) {
    const runs = [];
    for (let i = 0; i < 3; i++) runs.push(await measure(key, t));
    const med = (k) => { const v = runs.map((r) => r[k]).filter((x) => x != null).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
    const worst = (k) => { const v = runs.map((r) => r[k]).filter((x) => x != null); return v.length ? Math.max(...v) : null; };
    const row = { ...runs[0], runs: 3, lcpMs: med('lcpMs'), lcpWorstMs: worst('lcpMs'), fcpMs: med('fcpMs'), loadMs: med('loadMs'), clsLoad: worst('clsLoad'), clsAfterInteraction: worst('clsAfterInteraction'), tbtMs: worst('tbtMs'), tbtLoadMs: worst('tbtLoadMs'), layoutMs: med('layoutMs'), styleMs: med('styleMs'), scriptMs: med('scriptMs'), taskMs: med('taskMs'), maxEventMs: worst('maxEventMs'), maxHandlerMs: worst('maxHandlerMs'), overflowX: runs.some((r) => r.overflowX), interactionsFailed: [...new Set(runs.flatMap((r) => r.interactionsFailed))], eventCount: Math.max(...runs.map((r) => r.eventCount)), noEventRuns: runs.filter((r) => r.noEventRecorded).length };
    delete row.noEventRecorded;
    rows.push(row);
    console.log(`${key === 'mobile' ? '手机' : '桌面'} ${t.url.padEnd(30)} LCP ${String(row.lcpMs).padStart(5)} ms（最差 ${row.lcpWorstMs}）｜CLS ${row.clsAfterInteraction}｜交互最长 ${row.maxEventMs ?? '-'} ms / 处理 ${row.maxHandlerMs ?? '-'} ms｜长任务阻塞 载入 ${row.tbtLoadMs} / 含交互 ${row.tbtMs} ms（排版 ${row.layoutMs}、样式 ${row.styleMs}、脚本 ${row.scriptMs}）｜${row.transferKb} KB / ${row.requests} 个请求｜LCP 元素 ${row.lcpElement}${row.overflowX ? '｜横向溢出！' : ''}${row.interactionsFailed.length ? '｜交互未找到：' + row.interactionsFailed.join(',') : ''}${row.noEventRuns ? `｜${row.noEventRuns}/3 次点击或键入没有事件耗时记录` : ''}`);
  }
} finally {
  // 先让 Chrome 自己退出（Browser.close 会带走全部子进程），等它退干净再删临时目录。
  // 直接 kill 后马上删，Windows 上文件还被占着，每跑一次会在系统临时目录里留下几十 MB（做法与 audit-ui.mjs 相同）
  const gone = new Promise((res) => chrome.once('exit', res));
  await Promise.race([send('Browser.close').catch(() => {}), sleep(2000)]);
  await Promise.race([gone, sleep(5000)]);
  try { ws.close(); } catch { /* 已经断开 */ }
  if (chrome.exitCode === null) chrome.kill();
  let cleaned = false;
  for (let i = 0; i < 12 && !cleaned; i++) { try { fs.rmSync(userDir, { recursive: true, force: true }); cleaned = !fs.existsSync(userDir); } catch { /* 还被占着，稍后再试 */ } if (!cleaned) await sleep(400); }
  if (!cleaned) console.warn(`提示：Chrome 临时目录没有删掉，可以手动删除：${userDir}`);
}
const ver = {
  lcp: rows.every((r) => r.lcpMs != null && r.lcpWorstMs <= 2500),
  cls: rows.every((r) => r.clsAfterInteraction <= 0.1),
  // 交互没找到页面元素就等于没量到，不能算达标
  interaction: rows.every((r) => !r.interactionsFailed.length && (r.maxEventMs ?? 0) <= 200 && (r.maxHandlerMs ?? 0) <= 200),
  overflow: rows.every((r) => !r.overflowX),
};
const failed = rows.filter((r) => r.interactionsFailed.length).map((r) => ({ profile: r.profile, url: r.url, selectors: r.interactionsFailed }));
if (failed.length) console.warn(`\n注意：有 ${failed.length} 组测量里的交互没有找到页面元素，这些交互没有被量到：${failed.map((f) => `${f.url} ${f.selectors.join(',')}`).join('；')}。页面改过结构的话，要同步改本脚本的 TARGETS。`);
// 点击或键入触发了、三次都没有事件耗时记录的组：这几组的「交互最长」没有读数。pass.interaction 的算法不变（没有读数不算超标），但报告要把这几组单独说明
const noEvent = rows.filter((r) => r.noEventRuns).map((r) => ({ profile: r.profile, url: r.url, triggered: r.inputTriggered, runs: r.noEventRuns, of: r.runs, noReading: r.maxEventMs == null }));
if (noEvent.length) console.warn(`\n注意：有 ${noEvent.length} 组测量里的点击或键入触发了，但浏览器没有报告事件耗时（Event Timing 只记 16 毫秒以上的事件）：${noEvent.map((f) => `${f.profile === 'mobile' ? '手机' : '桌面'} ${f.url}（${f.runs}/${f.of} 次）`).join('；')}。其中三次都没有记录的 ${noEvent.filter((f) => f.noReading).length} 组没有交互读数，不能当成量到了。`);
writeJson(OUT, { measured: new Date().toISOString(), tool: 'Chrome 无界面模式 + DevTools 协议（scripts/measure-lab.mjs）', kind: '实验室数据，非真实用户数据', fieldData: '无真实用户数据，仅实验室测量', interactionsFailed: failed, interactionsNoEvent: noEvent, base: BASE.replace(/\d+\.\d+\.\d+\.\d+|localhost/, '本机'), profiles: Object.fromEntries(Object.entries(PROFILES).map(([k, v]) => [k, v.label])), runsPerPage: 3, pass: ver, rows });
console.log(`\n实验室结论：LCP ≤ 2.5 s ${ver.lcp ? '达到' : '未达到'}｜CLS ≤ 0.1 ${ver.cls ? '达到' : '未达到'}｜交互 ≤ 200 ms ${ver.interaction ? '达到' : '未达到'}｜无横向溢出 ${ver.overflow ? '是' : '否'}`);
console.log('以上为本机实验室测量。真实用户的 LCP / INP / CLS 需要上线并积累访问后才有，现在不能说已通过。');
process.exit(Object.values(ver).every(Boolean) ? 0 : 1);
