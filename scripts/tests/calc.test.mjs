import test from 'node:test';
import assert from 'node:assert/strict';
import { costByCycle, breakEven, discountOf, usableGb, stepCost } from '../../src/lib/calc.mjs';
import { stepRows, breakEvenRows, budgetRows, firstYearRows, packRows, resetRows, yearPlanRows, couponRows } from '../../src/lib/analysis.mjs';
import { brands, bySlug } from '../../src/lib/data.mjs';

const P = { month: 25, quarter: 67, half: 127, year: 240 };

test('costByCycle：用 5 个月时各周期的次数、总额与多付月数', () => {
  const r = Object.fromEntries(costByCycle(P, 5).map((x) => [x.cycle, x]));
  assert.deepEqual([r.month.times, r.month.total, r.month.unusedMonths], [5, 125, 0]);
  assert.deepEqual([r.quarter.times, r.quarter.total, r.quarter.unusedMonths], [2, 134, 1]);
  assert.deepEqual([r.half.times, r.half.total, r.half.unusedMonths], [1, 127, 1]);
  assert.deepEqual([r.year.times, r.year.total, r.year.unusedMonths], [1, 240, 7]);
  assert.equal(costByCycle(P, 5)[0].cycle, 'month');
  assert.equal(r.year.perUsedMonth, 48);
});

test('costByCycle：用满 12 个月时年付最省，结果按总额升序', () => {
  const list = costByCycle(P, 12);
  assert.equal(list[0].cycle, 'year');
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].total <= list[i].total);
  assert.equal(list.find((x) => x.cycle === 'month').total, 300);
});

test('costByCycle：首单折扣只作用于第一次付款，缺失的周期不出现', () => {
  assert.equal(costByCycle({ month: 20 }, 3, 0.8)[0].total, 56);
  assert.equal(costByCycle({ month: 20, year: 192 }, 12, 0.8).find((x) => x.cycle === 'year').total, 153.6);
  assert.deepEqual(costByCycle({ month: 20, year: 192 }, 3).map((x) => x.cycle), ['month', 'year']);
});

test('breakEven：保本月数等于向下取整加一，整除时也要多用一个月才省', () => {
  assert.deepEqual(breakEven(25, 240), { ratio: 9.6, months: 10 });
  assert.deepEqual(breakEven(20, 200), { ratio: 10, months: 11 });
  assert.deepEqual(breakEven(25, 179), { ratio: 7.16, months: 8 });
});

test('折扣、倍率与升档成本', () => {
  assert.equal(discountOf(25, 240, 12), 0.8);
  assert.equal(usableGb(100, 3), 33.33);
  assert.equal(usableGb(100, 0.5), 200);
  assert.deepEqual(stepCost({ price: 25, gb: 200 }, { price: 55, gb: 500 }), { dPrice: 30, dGb: 300, perGb: 0.1 });
});

test('派生数据与原始价格逐项对得上', () => {
  for (const r of stepRows) {
    assert.ok(r.dGb > 0 && r.dPrice > 0, `${r.brand} ${r.lower}→${r.upper}`);
    assert.equal(r.dPrice, Math.round((r.upperPrice - r.lowerPrice) * 100) / 100);
  }
  for (const r of breakEvenRows) {
    assert.ok(r.year > r.month * (r.months - 1) - 1e-9 && r.year < r.month * r.months + 1e-9, `${r.brand} ${r.plan} 保本月数`);
    assert.ok(r.months >= 2 && r.months <= 13);
  }
  for (const budget of [25, 50, 100]) for (const r of budgetRows(budget)) if (r.gb) {
    assert.ok(r.price <= budget);
    const better = bySlug[r.slug].plans.cycle.filter((p) => !p.limited && p.prices.month <= budget && p.gb > r.gb);
    assert.equal(better.length, 0, `${r.brand} 在 ¥${budget} 内还有流量更多的档位`);
  }
  assert.equal(firstYearRows.length, brands.length);
  for (const r of firstYearRows) {
    assert.ok(r.monthly <= r.monthlyNoCoupon);
    if (!r.monthCoupon) assert.equal(r.monthly, r.monthlyNoCoupon);
    if (r.year && !r.yearCoupon) assert.equal(r.yearly, r.year);
    if (r.year && r.yearCoupon) assert.equal(r.yearly, Math.round(r.year * r.discount * 100) / 100);
  }
  for (const r of packRows) assert.equal(r.perGb, Math.round((r.price / r.gb) * 1000) / 1000);
  for (const r of resetRows) { assert.ok(r.maxResets * r.resetPrice < r.upgradeYear || r.maxResets === 12); assert.ok(r.maxResets >= 1); }
  for (const r of yearPlanRows) if (r.year) assert.equal(r.saved, Math.round((r.monthly12 - r.year) * 100) / 100);
  for (const r of couponRows) if (r.exampleCycle) assert.ok(r.exampleOff < r.exampleFull);
});
