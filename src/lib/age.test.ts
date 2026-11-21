import { expect, test } from 'bun:test';
import { ageOf } from './age';

const now = new Date('2026-01-10T12:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms);
const MIN = 60_000;

test('ageOf floors and picks the unit', () => {
  expect(ageOf(ago(0), now)).toEqual({ unit: 'min', n: 0 });
  expect(ageOf(ago(12 * MIN + 20_000), now)).toEqual({ unit: 'min', n: 12 });
  expect(ageOf(ago(60 * MIN), now)).toEqual({ unit: 'h', n: 1 });
  expect(ageOf(ago(47 * 60 * MIN + 59 * MIN), now)).toEqual({ unit: 'h', n: 47 });
  expect(ageOf(ago(50 * 60 * MIN), now)).toEqual({ unit: 'd', n: 2 });
  expect(ageOf(ago(-5 * MIN), now)).toEqual({ unit: 'min', n: 0 });
});
