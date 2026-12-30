/**
 * Operating tracker: photos, retakes, condition reports and hours per person,
 * grouped by the location they produce in.
 *
 * Run:  npm test
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTracker, NO_LOCATION } from './tracker.ts';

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
