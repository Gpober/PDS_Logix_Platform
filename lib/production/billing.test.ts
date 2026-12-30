/**
 * Billing helpers: people's shares add up to the invoice lines exactly, and the
 * billing period is read from the memo or the invoice date.
 *
 * Run:  npm test
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { billedShares, splitWhole } from './billedShares.ts';
import { invoicePeriod } from './invoicePeriod.ts';

const sum = (xs: number[]) => xs.reduce((t, n) => t + n, 0);

test('splitWhole divides exactly and follows the weights', () => {
  assert.deepEqual(splitWhole(10, [1, 1, 1]), [4, 3, 3]);
  assert.equal(sum(splitWhole(2320, [636, 502, 463, 1])), 2320);
  assert.deepEqual(splitWhole(5, [0, 0]), [5, 0]);
  assert.deepEqual(splitWhole(0, [3, 2]), [0, 0]);
  assert.deepEqual(splitWhole(7, []), []);
});

test('invoice 5954: shares tie to the line totals to the cent', () => {
  const cr = billedShares([{ qty: 848, rate: 19.5, amount: 16536 }], [
    { name: 'Kevin', units: 274 }, { name: 'David', units: 242 }, { name: 'Chad', units: 184 }, { name: 'Max', units: 109 }, { name: 'Luis', units: 84 },
  ]);
  assert.equal(sum(cr.map((p) => p.qty)), 848);
  assert.equal(Math.round(sum(cr.map((p) => p.amount)) * 100), 1653600);
  assert.ok(cr.every((p) => p.rate === 19.5));
  const photo = billedShares([{ qty: 2320, rate: 5, amount: 11600 }], [
    { name: 'Blanca', units: 636 }, { name: 'Esthefany', units: 502 }, { name: 'Dariany', units: 463 }, { name: 'Andriu', units: 1 },
  ]);
  assert.equal(sum(photo.map((p) => p.qty)), 2320);
  assert.equal(Math.round(sum(photo.map((p) => p.amount)) * 100), 1160000);
});

test('an odd amount still ties (a discount line)', () => {
  const out = billedShares([{ qty: 3, rate: 33.33, amount: 99.98 }], [{ name: 'A', units: 1 }, { name: 'B', units: 1 }, { name: 'C', units: 1 }]);
  assert.equal(sum(out.map((p) => p.qty)), 3);
  assert.equal(Math.round(sum(out.map((p) => p.amount)) * 100), 9998);
});

test('work nobody recorded goes to one unassigned row, not lost', () => {
  const out = billedShares([{ qty: 10, rate: 5, amount: 50 }], []);
  assert.equal(out.length, 1);
  assert.equal(out[0].qty, 10);
  assert.equal(out[0].amount, 50);
});

test('two lines at different rates keep each rate\'s money', () => {
  const out = billedShares([{ qty: 4, rate: 10, amount: 40 }, { qty: 2, rate: 20, amount: 40 }], [{ name: 'A', units: 1 }, { name: 'B', units: 1 }]);
  assert.equal(sum(out.map((p) => p.qty)), 6);
  assert.equal(sum(out.map((p) => p.amount)), 80);
});

test('billing period comes from the memo, else the half-month ending on the invoice date', () => {
  assert.deepEqual(invoicePeriod('Manheim Dallas 12.1.26_12.15.26', '2026-12-15'), { from: '2026-12-01', to: '2026-12-15' });
  assert.deepEqual(invoicePeriod('inspections 11/16/26-11/30/26', '2026-11-30'), { from: '2026-11-16', to: '2026-11-30' });
  assert.deepEqual(invoicePeriod(null, '2026-12-15'), { from: '2026-12-01', to: '2026-12-15' });
  assert.deepEqual(invoicePeriod(null, '2026-12-31'), { from: '2026-12-16', to: '2026-12-31' });
  assert.deepEqual(invoicePeriod(null, '2027-02-28'), { from: '2027-02-16', to: '2027-02-28' });
  assert.equal(invoicePeriod(null, 'soon'), null);
});
