// 费用计算的纯函数：页面脚本、文章里的算例和测试共用同一套算法。
export const CYCLE_MONTHS = { month: 1, quarter: 3, half: 6, year: 12, year2: 24, year3: 36 };
export const CYCLE_LABEL = { month: '月付', quarter: '季付', half: '半年付', year: '年付', year2: '两年付', year3: '三年付' };
const r2 = (n) => Math.round(n * 100) / 100;

/**
 * 打算用 months 个月，只用同一种付款周期反复购买，各要花多少钱。
 * firstDiscount：首单折扣（如 0.8），只作用于第一次付款。
 */
export function costByCycle(prices, months, firstDiscount = 1) {
  return Object.keys(CYCLE_MONTHS)
    .filter((c) => prices[c] > 0)
    .map((c) => {
      const times = Math.ceil(months / CYCLE_MONTHS[c]);
      const total = r2(prices[c] * (times - 1) + prices[c] * firstDiscount);
      const paidMonths = times * CYCLE_MONTHS[c];
      return { cycle: c, label: CYCLE_LABEL[c], times, total, paidMonths, unusedMonths: paidMonths - months, perUsedMonth: r2(total / months) };
    })
    .sort((a, b) => a.total - b.total || a.paidMonths - b.paidMonths);
}

/** 长周期的钱相当于几个月的月付；用满 breakEven 个月才比逐月付款省 */
export function breakEven(monthPrice, longPrice) {
  const ratio = longPrice / monthPrice;
  return { ratio: r2(ratio), months: Math.floor(ratio + 1e-9) + 1 };
}

/** 长周期相对月付的折扣（0.8 表示 8 折） */
export const discountOf = (monthPrice, longPrice, months) => r2(longPrice / (monthPrice * months));

/** 倍率下的实际可用流量 */
export const usableGb = (gb, multiplier) => r2(gb / multiplier);

/** 相邻两档之间，每多 1 GB 要多付多少钱 */
export function stepCost(lower, upper) {
  const dPrice = r2(upper.price - lower.price);
  const dGb = upper.gb - lower.gb;
  return { dPrice, dGb, perGb: Math.round((dPrice / dGb) * 1000) / 1000 };
}
