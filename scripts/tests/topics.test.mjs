// 专题页与工具页（/2027/、/2026/、/vpn/、/clash/、/shadowrocket/、/clients/、/samples/、/compare/ 等 12 页）的回归断言：
// 登记的关键词在页面里有落点、没有无依据的概括词、topicview.mjs 的计算结果站得住。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { rel, cjkLen } from '../lib/html.mjs';
import { pageByPath } from '../../src/lib/registry.mjs';
import { brands, stats, speedGroups, STATS_DATE } from '../../src/lib/data.mjs';
import * as tv from '../../src/lib/topicview.mjs';
import { stopEarly } from '../../src/lib/articleview.mjs';
import { changelog } from '../../src/data/changelog.mjs';
import { editorial } from '../../src/data/editorial.mjs';

const N = brands.length;
const FILES = {
  '/2027/': '2027.astro', '/2026/': '2026.astro',
  '/vpn/': 'vpn/index.astro', '/vpn/compare/': 'vpn/compare.astro', '/vpn/devices/': 'vpn/devices.astro',
  '/clash/': 'clash/index.astro', '/clash/airports/': 'clash/airports.astro',
  '/shadowrocket/': 'shadowrocket/index.astro', '/shadowrocket/airports/': 'shadowrocket/airports.astro',
  '/clients/': 'clients.astro', '/samples/': 'samples.astro', '/compare/': 'compare.astro',
};
const PATHS = Object.keys(FILES);
const src = Object.fromEntries(PATHS.map((p) => [p, fs.readFileSync(rel('src', 'pages', ...FILES[p].split('/')), 'utf8')]));
// 不在上面 12 页里、但和它们共用同一份计算的两个工具页
const srcPlans = fs.readFileSync(rel('src', 'pages', 'plans', 'index.astro'), 'utf8');
const srcCalc = fs.readFileSync(rel('src', 'pages', 'calculator.astro'), 'utf8');
const norm = (s) => s.replace(/\s/g, '').toLowerCase();
const names = (list) => list.map((b) => b.name);
// 标题在搜索结果里的显示宽度：汉字和全角标点算 2，其余算 1
const width = (s) => [...s].reduce((n, ch) => n + (/[\u2e80-\uffff]/.test(ch) ? 2 : 1), 0);
const h2s = (s) => [...s.matchAll(/<h2>([\s\S]*?)<\/h2>/g)].map((m) => m[1]);

test('12 个页面登记的关键词，在标题、H1、描述或页面源文件里都有原词落点', () => {
  for (const p of PATHS) {
    const pg = pageByPath[p];
    assert.ok(pg, `${p} 没有登记`);
    const hay = norm([pg.title, pg.h1, pg.description, src[p]].join(' '));
    for (const k of new Set([pg.primary, ...pg.keywords])) assert.ok(hay.includes(norm(k)), `${p} 登记了关键词「${k}」，页面里没有`);
    assert.ok(norm([pg.title, pg.h1, pg.description].join(' ')).includes(norm(pg.primary)), `${p} 的主关键词不在标题、H1、描述里`);
  }
});

test('标题不超过搜索结果的显示宽度，teaser 是一句不超过 20 个字的事实', () => {
  const seen = new Set();
  for (const p of PATHS) {
    const pg = pageByPath[p];
    assert.ok(cjkLen(`${pg.title} - 机场选刊`) <= 62, `${p} 标题偏长：${pg.title}`);
    assert.ok(width(`${pg.title} - 机场选刊`) <= 65, `${p} 标题显示宽度 ${width(`${pg.title} - 机场选刊`)}，超过 65`);
    assert.ok(pg.teaser, `${p} 缺少 teaser`);
    assert.ok([...pg.teaser.replace(/\s/g, '')].length <= 20, `${p} 的 teaser 超过 20 个字：${pg.teaser}`);
    assert.ok(!pg.description.includes(pg.teaser), `${p} 的 teaser 不应是描述里的原句`);
    assert.match(pg.teaser, /\d/, `${p} 的 teaser 应带一个具体的数`);
    assert.ok(!seen.has(pg.teaser), `teaser 重复：${pg.teaser}`);
    seen.add(pg.teaser);
  }
});

test('/2027/ 两种写法都在：2027机场推荐、机场推荐2027', () => {
  const pg = pageByPath['/2027/'];
  const head = norm([pg.title, pg.h1, pg.description].join(' '));
  const heads = norm(h2s(src['/2027/']).join(' '));
  const lede = norm((src['/2027/'].match(/lede=\{`([^`]*)`\}/) || [])[1] || '');
  for (const k of ['2027机场推荐', '机场推荐2027']) {
    assert.ok(head.includes(k), `「${k}」不在 /2027/ 的标题、H1、描述里`);
    assert.ok(heads.includes(k), `「${k}」不在 /2027/ 的任何一个 H2 里`);
  }
  assert.ok(norm(pg.title).includes('2027机场推荐') && norm(pg.h1).includes('机场推荐2027'));
  assert.ok(lede.includes('2027机场推荐'), '/2027/ 的导语里没有「2027 机场推荐」');
});

test('专题词在各自页面的 H2 里有落点', () => {
  const need = {
    '/vpn/': ['VPN推荐', 'VPN机场', '梯子推荐'],
    '/vpn/compare/': ['VPN和机场的区别'],
    '/vpn/devices/': ['机场设备数限制', '机场不限设备', '多设备机场推荐'],
    '/clash/': ['Clash配置', 'Clash订阅'],
    '/clash/airports/': ['Clash机场', '支持Clash的机场', 'Clash机场推荐'],
    '/shadowrocket/': ['Shadowrocket订阅', '小火箭'],
    '/shadowrocket/airports/': ['Shadowrocket机场', '小火箭机场推荐', 'iPhone机场推荐'],
    '/clients/': ['机场怎么用', '机场订阅', '机场客户端'],
    '/samples/': ['机场节点测速'],
    '/compare/': ['机场价格对比'],
    '/2026/': ['机场推荐2026'],
  };
  for (const [p, ks] of Object.entries(need)) {
    const heads = norm(h2s(src[p]).join(' '));
    for (const k of ks) assert.ok(heads.includes(norm(k)), `${p} 的 H2 里没有「${k}」`);
  }
});

test('不写没有依据的概括词，也不承诺排名', () => {
  const banned = [/通常/, /普遍/, /一般/, /往往/, /绝大多数/, /几乎都/, /众所周知/, /排名第[一二三]/, /前三/, /评分|得分/];
  for (const p of PATHS) {
    // 链接文字取自别的页面的登记标题时不算本页的说法
    const text = src[p].replace(/\{page\([^)]*\)\.h1\}/g, '');
    for (const re of banned) assert.ok(!re.test(text), `${FILES[p]} 命中 ${re}`);
    for (const k of ['title', 'h1', 'description', 'teaser']) for (const re of banned) assert.ok(!re.test(pageByPath[p][k]), `${p} 的 ${k} 命中 ${re}`);
  }
  assert.ok(!/实测/.test(pageByPath['/samples/'].title), '/samples/ 的标题不能让人以为是本站实测');
  assert.ok(!src['/2026/'].includes(`${N} 家里 ${N} 家`));
});

test('/vpn/ 与 /vpn/compare/ 分工：一个讲各适合谁，一个逐项对照', () => {
  assert.ok(h2s(src['/vpn/']).some((h) => /各适合谁/.test(h)) && h2s(src['/vpn/']).some((h) => /是不是一回事/.test(h)));
  assert.ok(!h2s(src['/vpn/']).some((h) => /逐项对照/.test(h)));
  assert.ok(h2s(src['/vpn/compare/']).some((h) => /逐项对照/.test(h)));
  assert.ok(!h2s(src['/vpn/compare/']).some((h) => /该买哪个|各适合谁/.test(h)));
});

// 逐家的事实各有一个归属页，别的页面只写家数加链接。这里比的是表格和名单背后的数据字段，不是表头文字：
// 换个列名、换个单元格措辞再列一遍同一份数据，照样会被拦下。
const OWNERS = [
  { what: '订阅怎么拿（逐家一列）', re: /\bsubWay\(|SUB_LABEL\b/, home: '/clash/airports/' },
  { what: '订阅两种写法各几家', re: /subGroups\.(ask|activate)\b/, home: '/clash/airports/' },
  { what: '订阅说明的原文引用', re: /subActivateQuote|订阅链接不在用户中心|需联系客服获取|即可开通第三方客户端/, home: '/clash/airports/' },
  { what: '协议与内核（逐家一列）', re: /\bprotocolInfo\(|\bkernelNote\(/, home: '/clash/airports/' },
  { what: '各地区节点数（逐家一列）', re: /\bregionCounts\(|\bthinRegions\(/, home: '/clash/airports/', also: ['/samples/'] },
  { what: '倍率原文与名单', re: /multiplierInfo\(|names\(multiplierGroups\./, home: '/clash/airports/' },
  { what: 'iOS 接入方式（逐家一列）', re: /\biosVia\(|\biosMinVersion\(/, home: '/shadowrocket/airports/' },
  { what: 'Nextin 名单', re: /names\(iosGroups\.nextin/, home: '/shadowrocket/airports/' },
  { what: '路由器（逐家一列）', re: /\bhasRouter\b|r\.router\b/, home: '/clients/' },
  { what: '路由器、Linux 名单', re: /names\(sysGroups\.(router|linux)\)/, home: '/clients/' },
  { what: '设备数原文（逐家）', re: /client\.devices|r\.devices\b/, home: '/vpn/devices/', also: ['/clients/', '/compare/'] },
];

test('逐家事实只在归属页展开：订阅、协议、iOS 接入、路由器与 Linux、设备数', () => {
  for (const o of OWNERS) {
    assert.match(src[o.home], o.re, `${o.home} 应当是「${o.what}」的归属页`);
    for (const p of PATHS) {
      if (p === o.home || (o.also || []).includes(p)) continue;
      assert.ok(!o.re.test(src[p]), `${FILES[p]} 又展开了「${o.what}」，归属页是 ${o.home}，这里只写家数加链接`);
    }
  }
  // /samples/ 用各地区节点数只是为了核对截图里的节点数；/clients/ 引设备数原文只是为了说明路由器写在哪一行；/compare/ 是两家并排的全字段对照
  for (const p of ['/clash/', '/shadowrocket/', '/shadowrocket/airports/', '/clients/', '/vpn/compare/']) assert.ok(src[p].includes('href="/clash/airports/"'), `${p} 提到订阅要找客服，应链到归属页 /clash/airports/`);
  for (const p of ['/clash/airports/', '/vpn/devices/']) assert.ok(src[p].includes('href="/clients/"'), `${p} 提到路由器和 Linux 的家数，应链到归属页 /clients/`);
  for (const p of ['/shadowrocket/', '/clients/']) assert.ok(src[p].includes('href="/shadowrocket/airports/"'), `${p} 提到 Nextin 的家数，应链到归属页 /shadowrocket/airports/`);
  assert.ok(!/最低月付|年付小包<\/h3>/.test(src['/shadowrocket/airports/']), '小火箭页不再重复价格表');
});

test('不把资料没写的话加给品牌：订阅、设备数、倍率的统称', () => {
  for (const p of PATHS) {
    // 9 家只写了「购买后联系客服开通」，没有说用户中心里有没有链接
    assert.ok(!/没有一家/.test(src[p]), `${FILES[p]} 写了「没有一家…」`);
    // 各家设备数的范围不同（全部套餐 / 周期套餐 / 登录设备数 / 只写不限），不能统称
    assert.ok(!/写了周期套餐不限/.test(src[p]), `${FILES[p]} 把 20 家统称为「周期套餐不限同时在线设备数」`);
    // 有的品牌只写了 1x，没有写全节点
    assert.ok(!/全节点 1 倍/.test(src[p]), `${FILES[p]} 把 1 倍统称为「全节点 1 倍」`);
    assert.ok(!/折扣越大，这个差额越大/.test(src[p]));
  }
  for (const k of ['title', 'description', 'teaser']) for (const p of PATHS) assert.ok(!/周期套餐不限|没有一家/.test(pageByPath[p][k]), `${p} 的 ${k}`);
  // activate 一组的原文逐字相同才允许加引号
  if (tv.subActivateQuote) for (const b of tv.subGroups.activate) assert.equal(b.client.subscription, tv.subActivateQuote);
  assert.equal(tv.subNeedSupport.length, tv.subGroups.ask.length + tv.subGroups.activate.length);
});

test('按推荐顺序排的表，非文章版式的页面自己写明排序说明', () => {
  for (const p of ['/compare/', '/samples/']) {
    assert.ok(src[p].includes('href="/#rank"') && src[p].includes('不是测速名次') && src[p].includes('可能受合作关系影响'), `${p} 缺少推荐顺序说明`);
  }
  assert.ok(src['/compare/'].includes('<Disclosure short hasLinks={false} />'));
  // /compare/ 的 teaser 写了并排比较的项数，要和页面里的行数一致
  const rows = (src['/compare/'].match(/^\s{4}\['/gm) || []).length;
  assert.ok(pageByPath['/compare/'].teaser.includes(`${rows} 项`), `/compare/ 并排比较的是 ${rows} 项`);
});

test('countText：全数满足时不写成「N 家里 N 家」', () => {
  assert.equal(tv.countText(N), `${N} 家都`);
  assert.equal(tv.countText(3), `${N} 家里有 3 家`);
  assert.equal(tv.countText(2, 5), '5 家里有 2 家');
  // 后面要直接接动词；接「的……」在全数满足时会变成「20 家都的」
  for (const p of PATHS) assert.ok(!/countText\([^)]*(\([^)]*\))?[^)]*\)\}的/.test(src[p]), `${FILES[p]} 里 countText 后面接了「的」`);
});

test('协议分组：每家都有归属，只标 Shadowsocks 的和要 mihomo 内核的互不重叠', () => {
  const g = tv.protoGroups;
  assert.equal(g.none.length + g.ssOnly.length + g.needMihomo.length + brands.filter((b) => { const p = tv.protocolInfo(b); return p.list.length && !p.mihomo.length && p.list.join() !== 'Shadowsocks'; }).length, N);
  assert.equal(g.ssOnly.filter((b) => g.needMihomo.includes(b)).length, 0);
  for (const b of g.ssOnly) assert.equal(tv.kernelNote(b), '各版本内核都能用');
  for (const b of g.ssAndVless) assert.match(tv.kernelNote(b), /VLESS 节点要 mihomo 内核/);
  for (const b of g.fromFeature) assert.equal(b.network.protocol || '', '', `${b.name} 的协议一行应为空`);
  for (const b of brands) {
    const p = tv.protocolInfo(b);
    const text = b.network.protocol || b.network.lineFeature || '';
    for (const x of p.list) assert.ok(text.includes(x), `${b.name} 的资料里没有 ${x}`);
  }
  assert.deepEqual(tv.protoSeen, ['Shadowsocks', 'VLESS', 'Trojan', 'Hysteria2'].filter((x) => brands.some((b) => (b.network.protocol || b.network.lineFeature || '').includes(x))));
});

test('订阅拿法：两种写法加起来是全部品牌，写明所有套餐的名单来自原文', () => {
  const g = tv.subGroups;
  assert.equal(g.ask.length + g.activate.length + g.other.length, N);
  for (const b of g.ask) assert.match(b.client.subscription, /订阅链接不在用户中心直接显示/);
  for (const b of g.activate) assert.match(b.client.subscription, /购买套餐后联系客服/);
  for (const b of tv.subAllPlans) assert.match(b.client.subscription, /所有套餐/);
  for (const b of tv.namesBoth) assert.match(b.client.thirdParty, /Shadowrocket/);
});

test('倍率：带套餐范围的 1 倍单独成组，不并进「全节点 1 倍」', () => {
  const g = tv.multiplierGroups;
  assert.equal(g.plain.length + g.limited.length + g.none.length, N);
  for (const b of g.limited) assert.match(b.network.multiplier, /套餐/);
  for (const b of g.plain) assert.ok(!/套餐|部分|除/.test(b.network.multiplier), `${b.name} 的倍率说法带了条件：${b.network.multiplier}`);
  // 「全部节点」只算原文写了范围的；只写 1x 的另成一组，页面上不能并称「全节点 1 倍」
  assert.equal(g.allNodes.length + g.bare.length, g.plain.length);
  for (const b of g.allNodes) assert.match(b.network.multiplier, /全节点|所有节点|全线/, `${b.name}：${b.network.multiplier}`);
  for (const b of g.bare) assert.ok(!/节点|全线/.test(b.network.multiplier), `${b.name} 的原文提到了节点范围：${b.network.multiplier}`);
});

test('设备数：范围不同的写法分开，不统称「周期套餐不限同时在线设备数」', () => {
  const g = tv.deviceGroups;
  for (const b of g.allPlans) assert.match(b.client.devices, /全部套餐|全套餐/);
  for (const b of g.cycleOnly) assert.match(b.client.devices, /周期套餐/);
  for (const b of g.login) assert.match(b.client.devices, /登录设备/);
  for (const b of g.limited) assert.match(b.client.devices, /限 \d/);
  for (const b of g.plain) assert.ok(!/套餐|登录|限 \d/.test(b.client.devices), `${b.name} 的设备数带了范围：${b.client.devices}`);
  assert.equal(new Set([...g.allPlans, ...g.cycleOnly, ...g.login, ...g.limited, ...g.plain]).size, new Set([...g.unlimited, ...g.limited]).size);
  // 写「登录设备数」的那几家没有写同时在线，所以页面统称只能用「不限设备」
  for (const b of g.login) assert.ok(!/同时在线/.test(b.client.devices));
});

test('各地区节点数：写了数量的地区加起来不超过节点总数', () => {
  for (const b of brands) {
    const rc = tv.regionCounts(b);
    if (!rc.list.length) continue;
    const sum = rc.list.reduce((n, x) => n + x.n, 0);
    // 节点总数带「+」的品牌（如「50+」），分地区合计可以比这个数多
    if (!b.network.nodeCountPlus) assert.ok(sum <= b.network.nodeCount, `${b.name} 各地区合计 ${sum}，超过节点数 ${b.network.nodeCount}`);
    if (!rc.partial) assert.equal(sum, b.network.nodeCount, `${b.name} 各地区合计 ${sum}，资料写的节点数是 ${b.network.nodeCount}`);
    assert.equal(rc.min.n, Math.min(...rc.list.map((x) => x.n)));
    // 括注把一个合计拆开的（「欧洲 3（欧洲为英国、德国、法国各 1 个）」）按拆开后的地区计，合计那一项不再单列
    for (const m of (b.network.perRegion || '').matchAll(/（([\u4e00-\u9fa5]+)为([^）]+?)各\s*(\d+)\s*个）/g)) {
      assert.equal(rc.counts[m[1]], undefined, `${b.name} 的「${m[1]}」应拆开计`);
      for (const part of m[2].split('、')) assert.equal(rc.counts[part.trim()], +m[3], `${b.name} 的 ${part} 应为 ${m[3]} 个`);
      assert.ok(rc.min.n <= +m[3]);
    }
    // 「节点地区」一行列出的地区比给了数量的多，就是还有没给数量的地区
    const named = (b.network.regionsText || '').split(/，共/)[0].replace(/等$/, '').split('、').filter(Boolean);
    if (named.length > rc.list.length) assert.ok(rc.unlisted && rc.partial, `${b.name} 列了 ${named.length} 个地区，只有 ${rc.list.length} 个给了数量，应标 unlisted`);
    if (/另有|未标数量/.test(b.network.perRegion || '')) assert.ok(rc.unlisted);
    assert.equal(rc.partial, rc.unlisted || rc.onRequest || rc.plus);
  }
  const R = tv.regionStats;
  assert.ok(R.minLow <= R.minHigh);
  assert.equal(R.hkAllTop, R.hkTop.length === R.withCounts.length);
  for (const x of tv.thinRegions(3)) assert.ok(x.min.n <= 3);
  assert.equal(tv.thinRegions(0).length, 0);
  // 页面上「香港都是数量最多」这句由 hkAllTop 守护，不写死
  assert.match(src['/clash/airports/'], /RS\.hkAllTop \?/);
});

test('iOS：三种接入方式加起来是全部品牌，版本号不带括注', () => {
  const g = tv.iosGroups;
  assert.equal(g.nextin.length + g.own.length + g.listed.length, N);
  for (const b of g.nextin) assert.match(b.client.systems, /Nextin/);
  for (const b of g.nextinAsk) assert.match(b.client.systems, /联系客服/);
  for (const b of brands) {
    const v = tv.iosMinVersion(b);
    if (v != null) { assert.match(v, /^\d+(\.\d+)?$/); assert.ok(b.client.systems.includes(`iOS ${v} 及以上`)); }
    else assert.ok(!/iOS\s*\d/.test(b.client.systems), `${b.name} 写了 iOS 版本却没有取到`);
  }
});

test('成立时间与预付周期：只有写到月份的才算已运营月数', () => {
  const [sy, sm] = STATS_DATE.split('-').map(Number);
  for (const r of tv.prepayRows) {
    if (r.founded.months != null) { assert.ok(r.founded.month >= 1 && r.founded.month <= 12); assert.equal(r.founded.months, (sy - r.founded.year) * 12 + (sm - r.founded.month)); assert.ok(r.founded.months >= 0); }
    else assert.ok(!/\d\s*月/.test(r.founded.text), `${r.brand} 写了月份却没有算`);
    assert.ok(r.longest.months >= 12, `${r.brand} 最长周期不到一年`);
    assert.ok(r.score.ok >= 0 && r.score.ok <= r.score.total && r.score.total === 7);
  }
  for (const r of tv.prepayStats.longerThanAge) assert.ok(r.longest.mentionedMonths > r.founded.months);
  for (const r of tv.prepayStats.newThisYear) assert.equal(r.founded.year, sy);
});

test('两年付、三年付：列了金额的和只在长周期说明里提到的分开记，全站同一个家数', () => {
  const by = Object.fromEntries(brands.map((b) => [b.slug, b]));
  const LABELS = { 两年付: 'year2', 三年付: 'year3' };
  for (const r of tv.prepayRows) {
    const b = by[r.slug], L = r.longest;
    // longest 的 cycle / months 只算价目表列了金额的周期
    assert.equal(L.cycle, b.cyclesOffered[b.cyclesOffered.length - 1]);
    // noted：资料提到、没有列金额。每一项都要能在长周期说明原文里找到，并且确实不在有价格的周期里
    for (const label of L.noted) {
      assert.ok(LABELS[label], `${r.brand} 的 noted 里有意料之外的周期：${label}`);
      assert.ok(!b.cyclesOffered.includes(LABELS[label]), `${r.brand} 的${label}列了金额，不该进 noted`);
      assert.ok(b.plans.longNotes.some((t) => (label === '两年付' ? /[两二]年付/ : /三年付/).test(t)), `${r.brand} 的长周期说明里没有${label}`);
    }
    assert.ok(L.mentionedMonths >= L.months);
    if (!L.noted.length) { assert.equal(L.mentionedMonths, L.months); assert.equal(L.mentionedLabel, L.label); }
    else assert.ok(L.mentionedMonths > L.months, `${r.brand} 的 noted 不比列了金额的周期长`);
  }
  const P = tv.prepayStats;
  // 「资料提到两年付或三年付」与 /reading/annual-stop-early/ 用的是同一批品牌
  assert.deepEqual(P.mentionedLong.map((r) => r.brand).sort(), names(stopEarly.longCycle).sort());
  assert.equal(P.mentionedLong.length, P.beyondYear.length + P.notedOnly.length);
  for (const r of P.beyondYear) assert.ok(by[r.slug].cyclesOffered.some((c) => c === 'year2' || c === 'year3'));
  // 页面：/2027/ 两个家数都写，没有列金额的周期只当注记；/compare/ 两处和 /plans/ 目录表用同一份结果
  assert.match(src['/2027/'], /P\.mentionedLong\.length/);
  assert.match(src['/2027/'], /P\.beyondYear\.length/);
  assert.match(src['/2027/'], /r\.longest\.noted/);
  assert.ok(!/最长可预付 \$\{r\.longest\.months\}/.test(src['/2027/']), '/2027/ 的统计句不能再只按列了金额的周期算');
  assert.equal((src['/compare/'].match(/notedText\(b\)/g) || []).length >= 3, true, '/compare/ 并排表和条款表两处都要注出没有列金额的周期');
  assert.match(srcPlans, /longestCycle\(b\)\.noted/);
  for (const text of [src['/2027/'], src['/compare/']]) assert.ok(text.includes('未列金额'));
  assert.ok(srcPlans.includes('没有列金额'));
});

test('/plans/ 导语的档数与表里的「档位数」同一口径：常规档和限时档分开数', () => {
  const regular = brands.reduce((n, b) => n + b.plans.cycle.filter((p) => !p.limited).length, 0);
  const limited = brands.reduce((n, b) => n + b.plans.cycle.filter((p) => p.limited).length, 0);
  assert.equal(regular + limited, stats.cyclePlanCount);
  assert.match(srcPlans, /\{regularCount\} 档常规周期套餐/);
  assert.match(srcPlans, /另有 \$\{limitedCount\} 档限时/);
  assert.ok(!/stats\.cyclePlanCount\} 档/.test(srcPlans), '/plans/ 导语不能把限时档并进「周期套餐」的档数');
});

test('路由器：写明支持的和「其他设备先咨询客服」的分开数，三页同一口径', () => {
  for (const b of tv.sysGroups.router) assert.match(b.client.systems + b.client.devices, /路由/);
  const dir = rel('sources', 'brands');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
  for (const b of tv.otherDeviceBrands) {
    assert.ok(!tv.sysGroups.router.includes(b), `${b.name} 已经算在写明路由器的品牌里`);
    // 资料原文确有这一行，行名就是页面上引用的那个
    const f = files.find((x) => x.replace(/\.md$/, '') === b.name) ?? files.find((x) => x.startsWith(b.name));
    assert.ok(f, `找不到 ${b.name} 的资料文件`);
    assert.ok(fs.readFileSync(rel('sources', 'brands', f), 'utf8').includes(`${tv.OTHER_DEVICES_LABEL}：${b.client.other}`), `${b.name} 的资料里没有「${tv.OTHER_DEVICES_LABEL}：${b.client.other}」`);
  }
  // 只写家数的版本不带品牌名（名单留给归属页 /clients/）
  for (const b of tv.otherDeviceBrands) { assert.ok(tv.otherDeviceText().includes(b.name)); assert.ok(!tv.otherDeviceText(false).includes(b.name)); }
  if (tv.otherDeviceBrands.length) assert.ok(tv.otherDeviceText(false).includes(`${tv.otherDeviceBrands.length} 家`));
  for (const p of ['/clients/', '/clash/airports/', '/vpn/devices/']) {
    assert.ok(src[p].includes('支持系统或设备数里写了路由器、软路由的有 {sysGroups.router.length} 家'), `${p} 的路由器家数没有写明口径`);
    assert.match(src[p], /otherDeviceText\(/, `${p} 没有交代「其他设备先咨询客服」的品牌`);
    assert.ok(!/其余品牌资料没有写|— 表示资料没有提到/.test(src[p]), `${p} 还把「先咨询客服」的品牌说成资料没有写`);
  }
  assert.match(src['/clients/'], /先问客服/);
});

test('不写资料之外的话：测速时区、旧内核的具体现象、折扣有效期', () => {
  // 品牌方批量测速的资料没有注明时区
  assert.ok(src['/samples/'].includes('按图上标的时间，资料未注明时区') && !src['/samples/'].includes('（北京时间）。'));
  assert.ok(!/北京时间 20 点/.test(src['/2026/']));
  // 旧版 Clash 内核遇到不支持的协议会怎样，本站没有测过，只说到不支持
  for (const p of ['/clash/', '/clash/airports/']) { assert.ok(!/导入后不显示|无法连接/.test(src[p]), `${p} 描述了没有测过的具体现象`); assert.ok(src[p].includes('旧版 Clash 内核不支持')); }
  // 长周期折扣的有效期：只有写了「长期有效」的才算写明
  for (const b of tv.longTermValid) assert.ok(b.plans.longNotes.some((t) => t.includes('长期有效')));
  assert.equal(tv.longTermValid.length, brands.filter((b) => JSON.stringify(b.plans.longNotes).includes('长期有效')).length);
  assert.ok(!src['/2027/'].includes('全年有效') && /longTermValid/.test(src['/2027/']));
  // VPN 一侧的概括要带限定
  for (const p of ['/vpn/', '/vpn/devices/']) assert.ok(src[p].includes('这是这类产品的常见做法，本站没有逐家核对'), `${p} 概括 VPN 的做法时没有带限定`);
});

test('/vpn/devices/ 三个组合的用量由 parts 相加，算式写在页面上', () => {
  assert.match(src['/vpn/devices/'], /cases\.map\(formula\)/);
  assert.ok(!/need\(3, 3\) \+ need\(8, 1\)/.test(src['/vpn/devices/']), '用量不能再写成看不出组成的一个数');
});

test('工具页页头显示本页更新日期，取自登记表', () => {
  for (const [name, text] of [['compare.astro', src['/compare/']], ['samples.astro', src['/samples/']], ['plans/index.astro', srcPlans], ['calculator.astro', srcCalc]]) {
    assert.ok(text.includes('<p class="small">本页更新 <time datetime={p.updated}>{p.updated}</time></p>'), `${name} 页头没有「本页更新」`);
  }
});

test('入门档两年支出：首年不高于次年，两年合计等于两者之和', () => {
  assert.equal(tv.outlookRows.length, N);
  for (const r of tv.outlookRows) {
    assert.ok(r.first <= r.second + 1e-9, `${r.brand} 首年 ${r.first} 高于次年 ${r.second}`);
    assert.ok(Math.abs(r.twoYears - (r.first + r.second)) < 0.011);
    if (r.way === 'monthly') assert.equal(r.year, null, `${r.brand} 有年付价却按逐月付算`);
    if (!r.couponUsed) assert.equal(r.first, r.second);
  }
  const S = tv.outlookStats;
  assert.equal(S.yearRows.length + S.monthlyOnly.length, N);
  assert.equal(S.lowestFirst[0].first, Math.min(...S.yearRows.map((r) => r.first)));
  assert.equal(S.lowestTwoYears[0].twoYears, Math.min(...S.yearRows.map((r) => r.twoYears)));
  // 首年与次年的差额是优惠码在首单上减掉的金额，折扣大的不一定差额大
  const maxGap = Math.max(...S.yearRows.map((r) => r.gap));
  assert.equal(S.maxGap[0].gap, maxGap);
});

test('优惠码能不能重复用：只限新用户、写明一次性使用、没有写，三组互不重叠', () => {
  const S = tv.outlookStats;
  const by = Object.fromEntries(brands.map((b) => [b.slug, b]));
  assert.equal(S.newOnly.length + S.onceOnly.length + S.unknownReuse.length + tv.outlookRows.filter((r) => r.newOnly === false && !r.once).length, N);
  for (const r of S.newOnly) assert.match(by[r.slug].coupon.limit, /新用户|新客|首单/, `${r.brand}：${by[r.slug].coupon.limit}`);
  for (const r of S.onceOnly) assert.match(by[r.slug].coupon.limit, /一次/, `${r.brand}：${by[r.slug].coupon.limit}`);
  // 「资料没有写」这一组，优惠码限制一栏必须是空的
  for (const r of S.unknownReuse) assert.equal(by[r.slug].coupon.limit || '', '', `${r.brand} 的优惠码限制写的是「${by[r.slug].coupon.limit}」，不能算没有写`);
  assert.match(src['/2027/'], /S\.onceOnly/);
});

test('按预算分档：取自全部有年付价的常规档，档内总数和直接从品牌数据数出来的一致', () => {
  // 同一口径直接数：常规档（不含限时档）、有年付价
  const direct = brands.flatMap((b) => b.plans.cycle.filter((p) => !p.limited && p.prices.year).map((p) => ({ brand: b.name, plan: p.name, gb: p.gb, year: p.prices.year })));
  assert.equal(tv.yearOffers.length, direct.length);
  assert.ok(direct.length > N, '应当多于每家一档，否则只数了入门档');
  const packs = brands.flatMap((b) => b.plans.annualPack).filter((a) => a.yearPrice <= 100);
  const inRange = { y200: direct.filter((r) => r.year <= 210), y250: direct.filter((r) => r.year > 210 && r.year <= 260) };
  for (const n of [1, 2, 3, 4, 5]) for (const t of tv.yearTiers(n)) {
    assert.ok(t.list.length >= Math.min(n, t.total));
    assert.ok(t.list.length <= t.total);
  }
  const [pack, y200, y250] = tv.yearTiers(4);
  assert.equal(pack.total, packs.length);
  for (const t of [y200, y250]) {
    const all = inRange[t.key];
    assert.equal(t.total, all.length, `${t.h} 应为 ${all.length} 档`);
    // 第一项是这个价位里每月流量最多的（同流量取年付原价最低的）
    const maxGb = Math.max(...all.map((r) => r.gb));
    assert.equal(t.list[0].gb, maxGb);
    assert.equal(t.list[0].price, Math.min(...all.filter((r) => r.gb === maxGb).map((r) => r.year)));
    for (let i = 1; i < t.list.length; i++) assert.ok(t.list[i - 1].gb > t.list[i].gb || (t.list[i - 1].gb === t.list[i].gb && t.list[i - 1].price <= t.list[i].price));
    // 没列出来的档位，流量不多于最后一项；同流量的，年付原价更高，家数写在 sameGbMore
    const last = t.list[t.list.length - 1];
    const shown = new Set(t.list.map((x) => `${x.brand}|${x.plan}`));
    const rest = all.filter((r) => !shown.has(`${r.brand}|${r.plan}`));
    assert.equal(rest.length, t.total - t.list.length);
    for (const r of rest) assert.ok(r.gb < last.gb || (r.gb === last.gb && r.year > last.price), `${r.brand}${r.plan} 不该排在 ${last.brand}${last.plan} 之后`);
    assert.equal(t.sameGbMore, rest.filter((r) => r.gb === last.gb).length);
  }
  for (let i = 1; i < pack.list.length; i++) assert.ok(pack.list[i - 1].price <= pack.list[i].price);
  assert.ok(pack.list.every((x) => x.price <= 100) && y200.list.every((x) => x.price <= 210) && y250.list.every((x) => x.price > 210 && x.price <= 260));
});

test('多设备：最低档流量够用，同价的另列，更便宜的限时档注出来', () => {
  for (const gb of [90, 180, 510]) {
    const { pick, ties, limitedCheaper } = tv.cheapestFor(gb);
    assert.ok(pick && pick.gb >= gb);
    for (const o of ties) { assert.equal(o.price, pick.price); assert.ok(o.gb >= gb); }
    for (const r of tv.coverRows(gb)) if (r.price != null) { assert.ok(r.gb >= gb); assert.ok(r.price >= pick.price); }
    // D19：写「最低」要带口径。流量够、月付更低的限时档必须全部在 limitedCheaper 里
    const lim = brands.flatMap((b) => b.plans.cycle.filter((p) => p.limited && p.prices.month && p.gb >= gb && p.prices.month < pick.price).map((p) => `${b.name}|${p.name}`));
    assert.deepEqual(limitedCheaper.map((o) => `${o.brand}|${o.plan}`).sort(), lim.sort());
  }
  assert.equal(tv.cheapestFor(1e9).pick, null);
  assert.match(src['/vpn/devices/'], /limitedCheaper/);
  assert.match(src['/vpn/devices/'], /限时档不算/);
});

test('/2026/ 测速时间线：同一天的记录按时刻排，区间记录的计入办法写在页面上', () => {
  assert.match(src['/2026/'], /a\.s\.time < c\.s\.time/, '时间线要按完整的时间文字排，不能只比日期');
  assert.match(src['/2026/'], /按起始日计入/);
  // 同一天有多条带时刻的记录时，文字顺序就是时刻顺序
  const times = brands.flatMap((b) => b.speed.map((s) => s.time)).filter((t) => /^2026-\d\d-\d\d \d\d:\d\d/.test(t)).sort();
  for (let i = 1; i < times.length; i++) if (times[i].slice(0, 10) === times[i - 1].slice(0, 10)) assert.ok(times[i - 1].slice(11, 16) <= times[i].slice(11, 16));
});

test('测速资料：提供方分两组，加起来是有资料的品牌数', () => {
  const g = tv.speedProviders;
  assert.equal(g.brand.length + g.owner.length - g.both.length, stats.withSpeed);
  assert.equal(tv.coverageRows.length, N);
  for (const r of tv.coverageRows) {
    assert.equal(r.has, r.provider != null);
    if (r.has) { assert.ok(r.kinds.length > 0 && r.latest && r.ageDays >= 0); assert.equal(r.recent, r.ageDays <= 90); }
  }
  assert.deepEqual(names([...tv.noSpeed.statedPending, ...tv.noSpeed.noSection]).sort(), names(speedGroups.none).sort());
});

test('没有测速资料的品牌：写「待观察实测中」的名单与资料原文一致', () => {
  const dir = rel('sources', 'brands');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));
  const text = (b) => { const f = files.find((x) => x.replace(/\.md$/, '') === b.name) ?? files.find((x) => x.startsWith(b.name)); assert.ok(f, `找不到 ${b.name} 的资料文件`); return fs.readFileSync(rel('sources', 'brands', f), 'utf8'); };
  for (const b of tv.noSpeed.statedPending) assert.ok(text(b).includes('待观察实测中'), `${b.name} 的资料里没有「待观察实测中」`);
  for (const b of tv.noSpeed.noSection) assert.ok(!text(b).includes('待观察实测中'), `${b.name} 的资料里写了「待观察实测中」，应归到另一组`);
});

test('灵动云：资料里没有测速一节，标题和导语也不再提测速（2026-12-30 站长确认删去），页面不再转述那句话', () => {
  assert.deepEqual(names(tv.noSpeed.noSection), ['灵动云']);
  const md = fs.readFileSync(rel('sources', 'brands', '灵动云.md'), 'utf8');
  // 资料开头（标题到「资料核实」一行之前）不再出现测速的说法；正文里只有一条连通性检测，不是测速
  const head = md.slice(0, md.indexOf('资料核实'));
  assert.ok(head.length > 0 && !/延迟实测|测速|41\.8|11-29/.test(head), '灵动云资料的标题和导语里还有测速的说法');
  assert.ok(!/延迟实测|站长测速记录|41\.8\s*ms/.test(md), '灵动云资料里还有已删去的延迟实测或站长测速的说法');
  assert.ok(/站长实测（2026-11-10，日本5）：IPCheck\.ing 连通性测试/.test(md), '品牌页常见问题引用的那条连通性检测要在资料里');
  // 页面源文件和给页面拼句子的文件里，不再写「资料导语提到了测速」这一类话
  const SRC = rel('src');
  const walkSrc = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? walkSrc(path.join(d, f.name)) : /\.(astro|mjs)$/.test(f.name) ? [path.join(d, f.name)] : []));
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/<!--[\s\S]*?-->/g, '');
  // changelog.mjs 是更新记录，要如实登记「资料里删去了什么」，所以单独放行；其余文件一律不许再提
  const RE = /导语[^。]{0,14}(?:提到|写着|写了|说|附)|缺少测速|测速正文|正文(?:缺少|没有|里没有)[^。]{0,6}测速|正文缺失|补齐前/;
  const bad = walkSrc(SRC).filter((f) => !f.endsWith(path.join('data', 'changelog.mjs'))).filter((f) => RE.test(strip(fs.readFileSync(f, 'utf8'))));
  assert.deepEqual(bad.map((f) => path.relative(SRC, f)), [], '这些文件里还在转述已删去的导语说法');
  for (const old of ['资料导语提到了晚高峰延迟实测和站长测速，但正文没有测速一节', '资料导语提到了测速，正文没有对应章节', '的资料导语提到了测速，但正文缺失，补齐前不展示数值', '品牌资料导语提到附有晚高峰延迟实测和站长测速，但正文缺少测速一节']) assert.ok(RE.test(old), `正则拦不住旧写法：${old}`);
  // 更新记录里那一条只转述，不加引号照录，也不写「站长确认」这类写给内部看的话
  const log = changelog.find((c) => c.date === '2026-12-30' && c.text.includes('灵动云'));
  assert.ok(log && !/站长|“|”|41\.8|11-29/.test(log.text), '2026-12-30 灵动云那条更新记录的写法不对');
  // 品牌页常见问题第一条：只说资料和页面上的事实，不替本站做「没有测过」这类没有依据的自述
  const faq = editorial.lingdongyun.faq.find((x) => /测速/.test(x.q));
  assert.ok(faq && /资料里没有测速一节/.test(faq.a) && /连通性检测/.test(faq.a) && !/没有自己测|本站(?:也)?没有测|没测过/.test(faq.a), '灵动云测速那条常见问题的写法不对');
});

test('/method/ 写资料包含哪些部分：测速一节按份数写，份数与资料原文一致', () => {
  const dir = rel('sources', 'brands');
  const mds = fs.readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => fs.readFileSync(path.join(dir, f), 'utf8'));
  const withSection = mds.filter((t) => /^十、.*节点测速与实测/m.test(t)).length;
  assert.equal(withSection, N - tv.noSpeed.noSection.length, '有测速一节的资料份数');
  assert.equal(mds.filter((t) => t.includes('待观察实测中')).length, tv.noSpeed.statedPending.length, '只写「待观察实测中」的资料份数');
  const src = fs.readFileSync(rel('src', 'pages', 'method.astro'), 'utf8');
  assert.ok(!/客服与付款、测速记录，/.test(src), '/method/ 不能再写每份资料都包含测速记录');
  assert.match(src, /\{N - noSpeed\.noSection\.length\} 份另有测速一节，其中 \{noSpeed\.statedPending\.length\} 份在这一节只写了“待观察实测中”/);
});

test('首页更新记录显示最近 5 条，更正说明不会被新增的一条立刻挤掉', () => {
  const src = fs.readFileSync(rel('src', 'pages', 'index.astro'), 'utf8');
  assert.match(src, /changelog\.slice\(0, 5\)/);
  assert.ok(changelog.slice(0, 5).some((c) => c.text.startsWith('更正三处')), '12-23 的更正说明要在首页显示的范围里');
});

test('品牌方批量测速的读数范围取自记录本身', () => {
  const rows = speedGroups.miaoko.map((b) => ({ b, s: b.speed.find((x) => x.type === 'brand-miaoko') }));
  const M = tv.miaokoStats(rows);
  const hk = rows.map(({ s }) => tv.regionOf(s, '香港')?.medianMBs).filter((x) => x != null);
  assert.equal(M.hk.min, Math.min(...hk)); assert.equal(M.hk.max, Math.max(...hk));
  for (const { b, s } of M.nodeMismatch) assert.notEqual(s.nodes, b.network.nodeCount);
  for (const { s } of rows) { const h = tv.speedHour(s); assert.ok(h != null && h >= 0 && h <= 23, `读不出测试时刻：${s.time}`); }
});

test('当 VPN 用：折合每天的流量按 30 天算', () => {
  for (const r of tv.vpnRows) {
    assert.ok(Math.abs(r.entryPerDay - r.entry.gb / 30) < 0.051);
    assert.ok(r.max.gb >= r.entry.gb);
  }
  assert.ok(pageByPath['/vpn/'].teaser.includes(String(Math.min(...tv.vpnRows.map((r) => r.entryPerDay)))));
  assert.ok(pageByPath['/vpn/'].teaser.includes(String(Math.max(...tv.vpnRows.map((r) => r.entryPerDay)))));
});
