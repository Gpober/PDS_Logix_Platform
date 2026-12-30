/**
 * Operating view: names tie across the books and production, and the numbers
 * add up. Fixtures are the real general-ledger lines for Manheim Dallas, Aug 31
 * 2026 (invoice 5939 and the payroll accrual behind it), trimmed.
 *
 * Run:  npm test
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canonicalPerson } from './personName.ts';
import { buildOperating, locationOfCustomer, serviceKind, type GlLine } from './operating.ts';

const ROSTER = ['David Munoz', 'Maximus Matthews', 'Chadwick Williams', 'Kevin Josue Arevalo Arevalo', 'Luis Bonilla', 'Blanca Tinoco', 'Dariany Tua', 'Esthefany Delgado'];

test('one person, every way the books and Connecteam write the name', () => {
  const who = (s: string) => canonicalPerson(s, ROSTER).name;
  assert.equal(who('Munoz, David'), 'David Munoz');
  assert.equal(who('dmunoz'), 'David Munoz');
  assert.equal(who('David Munoz'), 'David Munoz');
  assert.equal(who('mmathew'), 'Maximus Matthews');
  assert.equal(who('Maximus Mathew'), 'Maximus Matthews');
  assert.equal(who('cwilliam61'), 'Chadwick Williams');
  assert.equal(who('cwilliam54'), 'Chadwick Williams');
  assert.equal(who('Chad Williams'), 'Chadwick Williams');
  assert.equal(who('Karevalo'), 'Kevin Josue Arevalo Arevalo');
  assert.equal(who('Kevin Arevalo'), 'Kevin Josue Arevalo Arevalo');
  assert.equal(who('lbonilla'), 'Luis Bonilla');
  assert.equal(who('A, Blanca'), 'Blanca Tinoco');
  assert.equal(who('Tua, Dariany'), 'Dariany Tua');
});

test('a name that is nobody on the roster stays visible, not folded into someone', () => {
  const r = canonicalPerson('Elberth Suarez', ROSTER);
  assert.equal(r.matched, false);
  assert.equal(r.name, 'Elberth Suarez');
  assert.equal(canonicalPerson(null, ROSTER).name, '(no name)');
});

const DALLAS = 'Cox Automotive Corporate Services, LLC:Manheim Dallas';
const inc = (memo: string, klass: string, account: string, amount: number): GlLine => ({ date: '2026-08-31', account, customer: DALLAS, memo, klass, debit: 0, credit: amount });
const cost = (memo: string, klass: string, amount: number): GlLine => ({ date: '2026-08-31', account: 'Contractors & Payroll', customer: DALLAS, memo, klass, debit: amount > 0 ? amount : 0, credit: amount < 0 ? -amount : 0 });
const CR = 'Condition Report Department';
const PH = 'Photography Department';

test('Dallas, Aug 31: revenue, labor and margin tie to the lines', () => {
  const revenue = [
    inc('dmunoz', CR, 'Condition Reports', 5752.5), inc('mmathew', CR, 'Condition Reports', 3997.5),
    inc('Karevalo', CR, 'Condition Reports', 3802.5), inc('cwilliam61', CR, 'Condition Reports', 3783),
    inc('lbonilla', CR, 'Condition Reports', 97.5), inc('cwilliam54', CR, 'Condition Reports', 0),
    inc('Elberth Suarez', PH, 'Photography', 10825), inc('Kevin Arevalo', PH, 'Photography', 275),
  ];
  const labor = [
    cost('Munoz, David', CR, 5296.08), cost('Williams, Chadwick', CR, 3579.64), cost('Arevalo, Kevin', CR, 3144.14), cost('Matthews, Maximus', CR, 2496),
    cost('Accrue payroll earned through 08/31/26, paid after month-end', CR, 14515.86),
    cost('Lump moved to person lines (PDS-ACR-20260831)', CR, -14515.86),
    cost('Delgado, Esthefany', PH, 1244.57), cost('Tua, Dariany', PH, 406.82),
  ];
  const production = [
    ...Array(291).fill({ location: 'Manheim Dallas', staff_name: 'David Munoz', service_type: 'Condition Report' }),
    ...Array(257).fill({ location: 'Manheim Dallas', staff_name: 'Maximus Matthews', service_type: 'Condition Report' }),
    ...Array(8).fill({ location: 'Manheim Dallas', staff_name: 'Dariany Tua', service_type: '15+3 Photos' }),
    ...Array(3).fill({ location: 'Manheim Dallas', staff_name: 'Dariany Tua', service_type: 'Retake (7 Standard Photos)' }),
  ];
  const [dallas] = buildOperating({ revenue, labor, production });
  assert.equal(dallas.location, 'Manheim Dallas');
  assert.equal(dallas.revenue, 5752.5 + 3997.5 + 3802.5 + 3783 + 97.5 + 10825 + 275);
  const cr = dallas.departments.find((d) => d.department === 'Condition Reports')!;
  // The lump accrual and its reversal net to nothing, so labor is the sum of the people.
  assert.equal(cr.labor, Math.round((5296.08 + 3579.64 + 3144.14 + 2496) * 100) / 100);
  const munoz = cr.people.find((p) => p.name === 'David Munoz')!;
  assert.equal(munoz.billed, 5752.5);
  assert.equal(munoz.billedUnits, 295);
  assert.equal(munoz.recorded, 291);
  assert.equal(munoz.labor, 5296.08);
  assert.equal(dallas.margin, Math.round((dallas.revenue - dallas.labor) * 100) / 100);
  const photo = dallas.departments.find((d) => d.department === 'Photography')!;
  assert.equal(photo.people.find((p) => p.name === 'Elberth Suarez')!.matched, false);
  assert.equal(photo.recorded, 16); // 8 packages of 15+3, two photo units each
  assert.equal(dallas.retakes, 3);
  assert.equal(dallas.retakeValueIfBilled, 15);
});

test('location and service helpers', () => {
  assert.equal(locationOfCustomer(DALLAS), 'Manheim Dallas');
  assert.equal(locationOfCustomer('Manheim Atlanta'), 'Manheim Atlanta');
  assert.equal(locationOfCustomer(null), '(no customer)');
  assert.equal(serviceKind('Retake (15+3 Photos)'), 'retake');
  assert.equal(serviceKind('Audit'), null);
});

import { crUnitsForHalf, payableUnits } from './operating.ts';

test('pay the lower of Connecteam and Manheim; a half not billed yet pays Connecteam and settles later', () => {
  const production = [
    ...Array(291).fill({ location: 'Manheim Dallas', staff_name: 'David Munoz', service_type: 'Condition Report' }),
    ...Array(257).fill({ location: 'Manheim Dallas', staff_name: 'Maximus Matthews', service_type: 'Condition Report' }),
    ...Array(178).fill({ location: 'Manheim Dallas', staff_name: 'Kevin Josue Arevalo Arevalo', service_type: 'Condition Report' }),
    { location: 'Manheim Atlanta', staff_name: 'Luis Bonilla', service_type: 'Condition Report' }, // on the roster, nothing recorded in Dallas
  ];
  const revenue = [
    inc('dmunoz', CR, 'Condition Reports', 5752.5), inc('mmathew', CR, 'Condition Reports', 3997.5), inc('Karevalo', CR, 'Condition Reports', 3802.5), inc('lbonilla', CR, 'Condition Reports', 97.5),
  ];
  const settled = crUnitsForHalf({ revenue, production, location: 'Manheim Dallas' });
  const rows = payableUnits(settled.recorded, settled.billed, settled.roster);
  const by = (n: string) => rows.find((r) => r.name === n)!;
  assert.equal(by('David Munoz').payable, 291);      // Manheim counted 295, recorded 291
  assert.equal(by('Maximus Matthews').payable, 205); // recorded 257, Manheim 205
  assert.equal(by('Maximus Matthews').settleUp, 52);
  assert.equal(by('Kevin Josue Arevalo Arevalo').payable, 178);
  assert.equal(by('Luis Bonilla').payable, 0);       // billed 5, nothing recorded
  assert.ok(rows.every((r) => r.settleUp >= 0));

  const provisional = crUnitsForHalf({ revenue: [], production, location: 'Manheim Dallas' });
  assert.equal(provisional.billed, null);
  const prov = payableUnits(provisional.recorded, provisional.billed, provisional.roster);
  assert.equal(prov.find((r) => r.name === 'Maximus Matthews')!.payable, 257);
  assert.ok(prov.every((r) => !r.settled && r.settleUp === 0));
});
