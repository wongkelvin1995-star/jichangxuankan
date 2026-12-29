// 资料变更记录：只登记真实发生的变化。品牌资料的更新日期来自各份资料自身标注。
import { brands } from '../lib/data.mjs';
import { ranking } from './ranking.mjs';

const byDate = {};
for (const b of brands) (byDate[b.updatedDate] ||= []).push(b.name);
const sourceUpdates = Object.entries(byDate).map(([date, names]) => ({
  date, text: `品牌资料标注的更新日：${names.join('、')}（共 ${names.length} 家）。`,
}));

// 手工登记的站点事件，新的写在前面
const manual = [
  { date: '2026-12-30', text: '灵动云的资料标题和导语原来提到附有节点延迟实测和测速记录，正文却没有测速一节；这句话已从资料里删去。品牌页、测速记录页和一篇讲资料复核的选购札记里对应的说明同步删去，灵动云仍然没有测速记录。' },
  { date: '2026-12-23', text: `品牌顺序由“按最低月付从低到高”改为编辑部推荐顺序，主推${brands[0].name}；首页新增推荐排行，前 ${ranking.length} 家逐家写明理由和要留意的地方。` },
  { date: '2026-12-23', text: '品牌页、专题页和选购札记按同一份资料重写：品牌页新增同价位对照、升一档每 GB 的价格、首年用码价对次年原价；价格类文章的表格改为按价格或单价排序；并列的档位全部列出。品牌资料本身没有变。' },
  { date: '2026-12-23', text: '更正三处：付款周期一栏原来只数了列出金额的周期，现在注明另有 5 家的资料提到两年付、三年付但没有列金额；年付小包写明刷新方式的档数补上了神行云；倍率一文里两张第三方测速样本的读数按原图重新登记，删去了“5 倍节点是 1 倍节点的若干倍”的说法。' },
  { date: '2026-12-22', text: `建站并首次导入 ${brands.length} 家品牌资料，逐家生成套餐表、年付折算和可核对项。` },
  { date: '2026-12-22', text: '核对测速资料时发现三处不一致并在对应页面注明：大佬云测速数值量级与同组不同、唯兔云测速节点数与品牌资料不符、灵动云资料缺少测速正文。' },
];

export const changelog = [...manual, ...sourceUpdates].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
