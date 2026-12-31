import assert from 'node:assert/strict';
import { test } from 'node:test';
import { equityForDisplay } from './equityDisplay.ts';

test('unclosed prior earnings fold into Retained Earnings and the total is unchanged', () => {
  const equity = [{ account: 'Retained Earnings', amount: -155973.31 }, { account: "Owner's Capital Account - NC", amount: -1404996.72 }];
  const d = equityForDisplay(equity, 1392513.01);
  assert.deepEqual(d.lines.map((l) => [l.account, l.amount]), [['Retained Earnings', 1236539.7], ["Owner's Capital Account - NC", -1404996.72]]);
  const before = equity.reduce((s, l) => s + l.amount, 0) + 1392513.01 + 259780.75;
  const after = d.lines.reduce((s, l) => s + l.amount, 0) + 259780.75;
  assert.equal(Math.round(before * 100), Math.round(after * 100));
  assert.equal(Math.round(after * 100), 9132373);
  assert.deepEqual(d.lines[0].folded, { booked: -155973.31, unclosed: 1392513.01 });
});
test('with no Retained Earnings account the line is added', () => {
  const d = equityForDisplay([{ account: "Owner's Capital", amount: -10 }], 25);
  assert.deepEqual(d.lines.map((l) => [l.account, l.amount]), [['Retained Earnings', 25], ["Owner's Capital", -10]]);
});
test('nothing unclosed leaves the lines alone', () => {
  const eq = [{ account: 'Retained Earnings', amount: 5 }];
  assert.deepEqual(equityForDisplay(eq, 0).lines, eq);
});
