import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arBucket } from './arBucket.ts';

test('only invoices not yet due are current; every late invoice lands in a late bucket', () => {
  assert.equal(arBucket(0), 'current');
  assert.equal(arBucket(1), 'd1_30');
  assert.equal(arBucket(30), 'd1_30');
  assert.equal(arBucket(31), 'd31_60');
  assert.equal(arBucket(60), 'd31_60');
  assert.equal(arBucket(61), 'd61_90');
  assert.equal(arBucket(90), 'd61_90');
  assert.equal(arBucket(91), 'd90_plus');
});

test('the late buckets add up to the past-due figure (invoices with days past due above zero)', () => {
  const invoices = [{ balance: 30000, days: 0 }, { balance: 20000, days: 0 }, { balance: 12000, days: 12 }, { balance: 9000, days: 28 }, { balance: 5000, days: 45 }, { balance: 4000, days: 120 }];
  const b = { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0 };
  for (const i of invoices) b[arBucket(i.days)] += i.balance;
  const pastDue = invoices.filter((i) => i.days > 0).reduce((s, i) => s + i.balance, 0);
  assert.equal(b.d1_30 + b.d31_60 + b.d61_90 + b.d90_plus, pastDue);
  assert.equal(b.current, 50000);
});
