/**
 * Operating tracker: photos, retakes, condition reports and hours per person,
 * grouped by the location they produce in.
 *
 * Run:  npm test
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBuckets, buildPersonDetail, buildTracker, NO_LOCATION, payWeekStart } from './tracker.ts';

const rows = (n: number, location: string, staff_name: string, service_type: string) => Array(n).fill({ location, staff_name, service_type });

test('counts by person and location, and puts hours next to the units', () => {
  const production = [
    ...rows(10, 'Manheim Dallas', 'Blanca Tinoco', '7 Standard Photos'),
    ...rows(2, 'Manheim Dallas', 'Blanca Tinoco', '15+3 Photos'),
    ...rows(3, 'Manheim Dallas', 'Blanca Tinoco', 'Retake (7 Standard Photos)'),
    ...rows(8, 'Manheim Dallas', 'Maximus Matthews', 'Condition Report'),
    ...rows(4, 'Manheim Atlanta', 'Daniel Restrepo', 'Condition Report'),
    ...rows(1, 'Manheim Dallas', 'Maximus Matthews', 'Audit'),
  ];
  const clock = [{ name: 'Blanca Tinoco', hours: 4 }, { name: 'Blanca Tinoco', hours: 4 }, { name: 'Maximus Matthews', hours: 0 }];
  const t = buildTracker(production, clock);
  const dallas = t.find((l) => l.location === 'Manheim Dallas')!;
  assert.equal(dallas.photos, 12);
  assert.equal(dallas.retakes, 3);
  assert.equal(dallas.crs, 8);
  assert.equal(dallas.hours, 8);
  const blanca = dallas.people.find((p) => p.name === 'Blanca Tinoco')!;
  assert.equal(blanca.hours, 8);
  assert.equal(blanca.perHour, 1.5);
  assert.equal(dallas.people.find((p) => p.name === 'Maximus Matthews')!.perHour, null);
  assert.equal(t.find((l) => l.location === 'Manheim Atlanta')!.crs, 4);
});

test('hours with no production show up under their own heading, the clock name matched to the roster', () => {
  const production = rows(3, 'Manheim Dallas', 'Esthefany Delgado', '7 Standard Photos');
  const t = buildTracker(production, [{ name: 'Esthefany Delgado', hours: 5 }, { name: 'Pat Newhire', hours: 6 }]);
  assert.equal(t[t.length - 1].location, NO_LOCATION);
  assert.equal(t[t.length - 1].people[0].name, 'Pat Newhire');
  assert.equal(t[0].people[0].hours, 5);
});

test('pay weeks run Thursday to Wednesday and days roll up into them', () => {
  assert.equal(payWeekStart('2026-12-10'), '2026-12-10'); // a Thursday
  assert.equal(payWeekStart('2026-12-16'), '2026-12-10'); // the Wednesday ending that week
  assert.equal(payWeekStart('2026-12-17'), '2026-12-17');
  const prod = [
    ...Array(5).fill({ location: 'Manheim Dallas', staff_name: 'A B', service_type: '7 Standard Photos', day: '2026-12-11' }),
    ...Array(3).fill({ location: 'Manheim Dallas', staff_name: 'A B', service_type: 'Condition Report', day: '2026-12-16' }),
    ...Array(2).fill({ location: 'Manheim Dallas', staff_name: 'A B', service_type: 'Condition Report', day: '2026-12-17' }),
  ];
  const clock = [{ name: 'A B', hours: 8, day: '2026-12-11' }, { name: 'A B', hours: 8, day: '2026-12-17' }];
  const weeks = buildBuckets(prod, clock, 'week');
  assert.deepEqual(weeks.map((w) => [w.key, w.photos, w.crs, w.hours]), [['2026-12-17', 0, 2, 8], ['2026-12-10', 5, 3, 8]]);
  const days = buildBuckets(prod, clock, 'day');
  assert.equal(days.length, 3);
  assert.equal(days[0].key, '2026-12-17');
  assert.equal(days.find((d) => d.key === '2026-12-11')!.perHour, 0.63);
});

test('rate and pay: pieces at the piece rate, hours at the hourly rate, per person and per day', () => {
  const production = [
    ...rows(10, 'Manheim Dallas', 'Maximus Matthews', 'Condition Report'),
    ...rows(4, 'Manheim Dallas', 'Esthefany Delgado', '7 Standard Photos'),
  ].map((r) => ({ ...r, day: '2026-12-11' }));
  const clock = [{ name: 'Esthefany Delgado', hours: 8, day: '2026-12-11' }];
  const rates = [{ name: 'Maximus Matthews', unit: 16, hourly: null }, { name: 'Esthefany Delgado', unit: null, hourly: 16 }];
  const [dallas] = buildTracker(production, clock, rates);
  const max = dallas.people.find((p) => p.name === 'Maximus Matthews')!;
  const est = dallas.people.find((p) => p.name === 'Esthefany Delgado')!;
  assert.equal(max.rate, '$16.00/pc');
  assert.equal(max.pay, 160);
  assert.equal(est.rate, '$16.00/hr');
  assert.equal(est.pay, 128);
  assert.equal(dallas.pay, 288);
  assert.equal(buildBuckets(production, clock, 'day', rates)[0].pay, 288);
  assert.equal(buildTracker(production, clock)[0].people[0].pay, null); // no rates, no pay
});

test('departments: people grouped by what they did, with subtotals that add up to the location', () => {
  const production = [
    ...rows(10, 'Manheim Dallas', 'Maximus Matthews', 'Condition Report'),
    ...rows(4, 'Manheim Dallas', 'Esthefany Delgado', '7 Standard Photos'),
  ];
  const clock = [{ name: 'Esthefany Delgado', hours: 8 }];
  const rates = [{ name: 'Maximus Matthews', unit: 16, hourly: null }, { name: 'Esthefany Delgado', unit: null, hourly: 16 }];
  const [dallas] = buildTracker(production, clock, rates);
  assert.deepEqual(dallas.departments.map((d) => d.name), ['Photography', 'Condition Reports']);
  const [photo, cr] = dallas.departments;
  assert.equal(photo.photos, 4);
  assert.equal(photo.pay, 128);
  assert.equal(cr.crs, 10);
  assert.equal(cr.pay, 160);
  assert.equal(photo.pay + cr.pay, dallas.pay);
  assert.equal(dallas.perHour, 1.75);
});

test('department with no entries yet comes from the job title', () => {
  const rates = [
    { name: 'Canon Quimby', unit: null, hourly: 17, title: 'Vehicle Inspector' },
    { name: 'Jean Petit', unit: null, hourly: null, title: 'Detailer' },
    { name: 'New Hire', unit: null, hourly: 15, title: 'Photos/Vehicle Inspector' },
  ];
  const clock = rates.map((r) => ({ name: r.name, hours: 8 }));
  const [loc] = buildTracker([], clock, rates);
  const dept = (n: string) => loc.people.find((p) => p.name === n)!.department;
  assert.equal(dept('Canon Quimby'), 'Condition Reports');
  assert.equal(dept('Jean Petit'), 'Detailing');
  assert.equal(dept('New Hire'), 'Photography');
});

test('earned from Manheim, pay and net per person, location, day and total', () => {
  const day = '2026-12-11';
  const production = [
    ...rows(10, 'Manheim Dallas', 'Maximus Matthews', 'Condition Report'),
    ...rows(4, 'Manheim Dallas', 'Esthefany Delgado', '7 Standard Photos'),
    ...rows(1, 'Manheim Dallas', 'Esthefany Delgado', '15+3 Photos'),
    ...rows(3, 'Manheim Dallas', 'Esthefany Delgado', 'Retake'),
    ...rows(2, 'Manheim Atlanta', 'Atlanta Writer', 'Condition Report'),
  ].map((r) => ({ ...r, day }));
  const clock = [{ name: 'Esthefany Delgado', hours: 8, day }];
  const rates = [
    { name: 'Maximus Matthews', unit: 16, hourly: null },
    { name: 'Esthefany Delgado', unit: null, hourly: 16 },
    { name: 'Atlanta Writer', unit: 16, hourly: null },
  ];
  const locs = buildTracker(production, clock, rates);
  const dallas = locs.find((l) => l.location === 'Manheim Dallas')!;
  const max = dallas.people.find((p) => p.name === 'Maximus Matthews')!;
  const est = dallas.people.find((p) => p.name === 'Esthefany Delgado')!;
  assert.equal(max.revenue, 195);  // 10 x $19.50
  assert.equal(max.pay, 160);      // 10 x $16
  assert.equal(max.net, 35);
  assert.equal(est.revenue, 30);   // 4 photos + a 15+3 as two = 6 x $5; retakes bring in nothing
  assert.equal(est.pay, 128);      // 8 hrs x $16
  assert.equal(est.net, -98);
  assert.equal(dallas.revenue, 225);
  assert.equal(dallas.pay, 288);
  assert.equal(dallas.net, -63);
  assert.equal(locs.find((l) => l.location === 'Manheim Atlanta')!.revenue, 42); // 2 x $21
  const [d] = buildBuckets(production, clock, 'day', rates);
  assert.deepEqual([d.revenue, d.pay, d.net], [267, 320, -53]);
});

test('detailing is paid but not netted: its revenue is not counted here', () => {
  const rates = [{ name: 'Jean Petit', unit: null, hourly: null, title: 'Detailer', salary: 1400 }];
  const window = { from: '2026-12-24', to: '2026-12-30', periodDays: 14 }; // 7 days = half a check
  const [loc] = buildTracker([], [], rates, window);
  const jean = loc.people[0];
  assert.equal(jean.department, 'Detailing');
  assert.equal(jean.pay, 700);
  assert.equal(jean.net, null);
  assert.equal(loc.net, 0);
  assert.equal(buildBuckets([], [], 'day', rates, window).reduce((t, b) => t + b.pay, 0), 700);
});

test('one person: their days, locations and totals, nobody else', () => {
  const day = '2026-12-11';
  const production = [
    ...rows(3, 'Manheim Dallas', 'Maximus Matthews', 'Condition Report'),
    ...rows(2, 'Manheim Atlanta', 'Maximus Matthews', 'Condition Report'),
    ...rows(5, 'Manheim Dallas', 'Other Person', 'Condition Report'),
  ].map((r) => ({ ...r, day }));
  const rates = [{ name: 'Maximus Matthews', unit: 16, hourly: null }, { name: 'Other Person', unit: 16, hourly: null }];
  const d = buildPersonDetail(production, [], rates, 'Maximus Matthews');
  assert.equal(d.totals.crs, 5);
  assert.equal(d.totals.revenue, 3 * 19.5 + 2 * 21);
  assert.equal(d.totals.pay, 80);
  assert.equal(d.days.length, 1);
  assert.equal(d.byLocation.length, 2);
});
