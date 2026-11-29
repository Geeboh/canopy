import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregateUsage } from '../src/usage.ts';
import type { WorkerUsageReceipt } from '../src/contracts.ts';

const receipt = (id: string, overrides: Partial<WorkerUsageReceipt> = {}): WorkerUsageReceipt => ({ receiptId: id, workerId: 'w1', sourceId: 'source-1', observedAt: '2026-01-01T00:00:00.000Z', periodStart: '2026-01-01T00:00:00.000Z', periodEnd: '2026-01-01T01:00:00.000Z', tokensIn: 10, tokensOut: 5, cost: 0.25, currency: 'USD', coverage: 'complete', ...overrides });

test('usage aggregation deduplicates receipts and preserves complete totals', () => {
  const result = aggregateUsage([receipt('r1'), receipt('r1'), receipt('r2', { tokensIn: 2, tokensOut: 3, cost: 0.5 })], 'live');
  assert.equal(result.receiptCount, 2);
  assert.equal(result.tokensIn, 12);
  assert.equal(result.tokensOut, 8);
  assert.equal(result.cost, 0.75);
  assert.equal(result.coverage, 'complete');
});

test('usage aggregation keeps unknown values and partial coverage explicit', () => {
  const result = aggregateUsage([receipt('r1', { cost: null, coverage: 'partial' })], 'live');
  assert.equal(result.cost, null);
  assert.equal(result.coverage, 'partial');
  assert.equal(result.state, 'observed');
  const empty = aggregateUsage([], 'live');
  assert.equal(empty.state, 'unknown');
  assert.equal(empty.tokensIn, null);
});
