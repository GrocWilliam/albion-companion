import { describe, expect, test } from 'bun:test';
import { periodRange, periodSchema } from './period';

describe('periodSchema', () => {
  test('keeps a known period', () => expect(periodSchema.parse('24h')).toBe('24h'));
  test('missing or invalid → 7d', () => {
    expect(periodSchema.parse(undefined)).toBe('7d');
    expect(periodSchema.parse('1y')).toBe('7d');
  });
});

describe('periodRange', () => {
  test('ends at now and spans the period', () => {
    const now = new Date('2026-11-21T12:00:00Z');
    expect(periodRange('30d', now)).toEqual({ from: new Date('2026-10-22T12:00:00Z'), to: now });
    expect(periodRange('24h', now).from.toISOString()).toBe('2026-11-20T12:00:00.000Z');
  });
});
