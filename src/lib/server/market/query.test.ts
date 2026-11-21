import { describe, expect, test } from 'bun:test';
import { goldQuerySchema, historyQuerySchema } from './query';

describe('history query', () => {
  test('defaults', () => {
    const q = historyQuerySchema.parse({ item: 'T4_BAG' });
    expect(q.scale).toBe(6);
    expect(q.quality).toBe(1);
    expect(Math.round((q.to.getTime() - q.from.getTime()) / 86_400_000)).toBe(7);
  });
  test.each([
    {},
    { item: 'x', scale: '2' },
    { item: 'x', quality: '7' },
    { item: 'x', from: '2026-11-10', to: '2026-11-01' },
    { item: 'x', from: '2025-01-01', to: '2026-11-01' },
    { item: 'x', from: 'yesterday' },
    { item: 'x', server: 'mars' },
  ])('rejects %j', (input) => {
    expect(historyQuerySchema.safeParse(input).success).toBe(false);
  });
});

describe('gold query', () => {
  test('accepts datetimes', () => {
    expect(goldQuerySchema.safeParse({ from: '2026-11-01T00:00:00Z', to: '2026-11-02T00:00:00' }).success).toBe(true);
  });
  test('rejects bad date', () => {
    expect(goldQuerySchema.safeParse({ from: '2026-13-45' }).success).toBe(false);
  });
});
