import type { UsageSummary, WorkerUsageReceipt } from './contracts.ts';

function range(values: (string | null)[], direction: 'min' | 'max'): string | null {
  const dates = values.filter((value): value is string => value !== null).map(value => Date.parse(value)).filter(Number.isFinite);
  if (!dates.length) return null;
  const timestamp = direction === 'min' ? Math.min(...dates) : Math.max(...dates);
  return new Date(timestamp).toISOString();
}
function sum(values: (number | null)[]): number | null {
  return values.every(value => typeof value === 'number' && Number.isFinite(value)) ? values.reduce<number>((total, value) => total + (value ?? 0), 0) : null;
}
export function aggregateUsage(receipts: WorkerUsageReceipt[], mode: 'fixture' | 'live'): UsageSummary {
  const unique = [...new Map(receipts.map(receipt => [receipt.receiptId, receipt])).values()];
  if (!unique.length) return { state: mode === 'fixture' ? 'fixture' : 'unknown', receiptCount: 0, sourceIds: [], periodStart: null, periodEnd: null, tokensIn: null, tokensOut: null, cost: null, currency: null, coverage: 'unknown' };
  const currencies = [...new Set(unique.map(receipt => receipt.currency).filter((value): value is string => value !== null))];
  return {
    state: mode === 'fixture' ? 'fixture' : 'observed', receiptCount: unique.length,
    sourceIds: [...new Set(unique.map(receipt => receipt.sourceId))].sort(),
    periodStart: range(unique.map(receipt => receipt.periodStart), 'min'), periodEnd: range(unique.map(receipt => receipt.periodEnd), 'max'),
    tokensIn: sum(unique.map(receipt => receipt.tokensIn)), tokensOut: sum(unique.map(receipt => receipt.tokensOut)), cost: sum(unique.map(receipt => receipt.cost)),
    currency: currencies.length === 1 ? currencies[0] : null,
    coverage: unique.every(receipt => receipt.coverage === 'complete') ? 'complete' : 'partial',
  };
}
