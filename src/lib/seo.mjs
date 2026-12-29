// 结构化数据：只描述页面上真实可见的内容，不输出评分与评价类标记。
import { site, abs } from '../../site.config.mjs';
import { crumbs, crumbName } from './registry.mjs';

/** 预览模式没有正式域名，JSON-LD 里用站内路径占位；正式模式输出绝对地址 */
export const u = (path) => (site.isProd ? abs(path) : path);

/**
 * 面包屑里的显示名。年度专题在登记表里的 nav 只有年份（「2027」），放进面包屑和 BreadcrumbList 时用带主题词的全称。
 * 页面上的面包屑（Base.astro）和结构化数据都用这个函数，两边保持一致。
 */
const CRUMB_LABEL = { '/2027/': '2027 机场推荐', '/2026/': '2026 机场推荐回顾' };
export const crumbLabel = (p) => CRUMB_LABEL[p.path] ?? crumbName(p);

const OG_IMAGE = '/images/og-default.jpg';

/** image：页面上实际出现的题图路径（文章布局传入）。没有题图的页面只用站点默认图 */
export function buildGraph(p, { faq = [], itemList = null, image = null } = {}) {
  const orgId = u('/') + '#org';
  const siteId = u('/') + '#website';
  const pageId = u(p.path) + '#webpage';
  const trail = crumbs(p.path);
  const graph = [
    { '@type': 'Organization', '@id': orgId, name: site.name, url: u('/'), logo: u('/favicon.svg') },
    { '@type': 'WebSite', '@id': siteId, name: site.name, url: u('/'), inLanguage: site.lang, publisher: { '@id': orgId } },
    {
      '@type': 'WebPage', '@id': pageId, url: u(p.path), name: p.title, description: p.description, inLanguage: site.lang,
      isPartOf: { '@id': siteId }, datePublished: p.published, dateModified: p.updated,
      ...(trail.length > 1 ? { breadcrumb: { '@id': u(p.path) + '#breadcrumb' } } : {}),
    },
  ];
  if (trail.length > 1) {
    graph.push({
      '@type': 'BreadcrumbList', '@id': u(p.path) + '#breadcrumb',
      itemListElement: trail.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: crumbLabel(c), item: u(c.path) })),
    });
  }
  if (p.kind === 'article' || p.kind === 'topic') {
    graph.push({
      '@type': p.kind === 'article' ? 'BlogPosting' : 'Article', '@id': u(p.path) + '#article',
      headline: p.h1, description: p.description, inLanguage: site.lang, image: image ? [u(image), u(OG_IMAGE)] : u(OG_IMAGE),
      datePublished: p.published, dateModified: p.updated,
      author: { '@type': 'Organization', name: `${site.name}${site.editor}`, url: u('/about/') },
      publisher: { '@id': orgId }, mainEntityOfPage: { '@id': pageId },
    });
  }
  if (itemList) {
    graph.push({
      '@type': 'ItemList', '@id': u(p.path) + '#list', name: itemList.name, numberOfItems: itemList.items.length,
      itemListElement: itemList.items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, url: u(it.path) })),
    });
  }
  if (faq.length) {
    graph.push({
      '@type': 'FAQPage', '@id': u(p.path) + '#faq',
      mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a.replace(/<[^>]+>/g, '') } })),
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}
