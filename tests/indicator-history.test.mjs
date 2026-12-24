import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeIndicatorObservations } from '../scripts/indicator-history.mjs';
import { classifyIndicatorQuality } from '../scripts/indicator-quality.mjs';

test('does not duplicate an existing period', () => {
  const result = mergeIndicatorObservations({ id: 'ipc', observations: [{ period: 'Enero 2026', value: 3.2 }] }, [
    { period: 'Enero 2026', value: 3.2 }
  ]);
  assert.equal(result.observations.length, 1);
});

test('fills missing periods and updates latest value', () => {
  const result = mergeIndicatorObservations({ id: 'ipc', observations: [{ period: 'Enero 2026', value: 3.2 }] }, [
    { period: 'Febrero 2026', value: 3.4 },
    { period: 'Marzo 2026', value: 3.7 }
  ]);
  assert.deepEqual(result.observations.map(item => item.period), ['Enero 2026', 'Febrero 2026', 'Marzo 2026']);
  assert.equal(result.value, 3.7);
});

test('marks a revised period without duplicating it', () => {
  const result = mergeIndicatorObservations({ id: 'ipc', observations: [{ period: 'Enero 2026', value: 3.2 }] }, [
    { period: 'Enero 2026', value: 3.3 }
  ]);
  assert.equal(result.observations.length, 1);
  assert.equal(result.observations[0].revised, true);
  assert.equal(result.observations[0].value, 3.3);
  assert.match(result.observations[0].statisticalChangeAt, /^\d{4}-\d{2}-\d{2}/);
});

test('preserves every existing observation when an update contains only the latest period', () => {
  const result = mergeIndicatorObservations({ id: 'ipc', observations: [
    { period: '2024', value: 2 }, { period: '2025', value: 3 }
  ] }, [{ period: '2025', value: 3.1 }]);
  assert.deepEqual(result.observations.map(item => item.period), ['2024', '2025']);
  assert.equal(result.observations[0].value, 2);
});

test('selects the latest calendar month instead of lexical order', () => {
  const result = mergeIndicatorObservations({ id: 'paro', observations: [] }, [
    { period: 'Noviembre de 2026', value: 10 },
    { period: 'Octubre de 2026', value: 9 },
  ]);
  assert.equal(result.period, 'Noviembre de 2026');
  assert.equal(result.value, 10);
});

test('merges a mid-month label into the same monthly observation', () => {
  const result = mergeIndicatorObservations({ id: 'afiliacion', observations: [
    { period: 'Mitad de noviembre de 2026', value: 100 },
  ] }, [
    { period: 'noviembre de 2026', value: 110 },
  ]);
  assert.equal(result.observations.length, 1);
  assert.equal(result.period, 'noviembre de 2026');
  assert.equal(result.value, 110);
  assert.equal(result.observations[0].revised, true);
});

test('quality states require complete direct evidence', () => {
  const base = { sourceResponded: true, validValue: true, valueMatches: true, periodMatches: true, unitMatches: true };
  assert.equal(classifyIndicatorQuality({ ...base, latestConfirmed: true }), 'verified');
  assert.equal(classifyIndicatorQuality({ ...base, latestConfirmed: false }), 'pending');
  assert.equal(classifyIndicatorQuality({ ...base, latestConfirmed: false, sourcePeriodNewer: true }), 'stale');
  assert.equal(classifyIndicatorQuality({ ...base, sourceResponded: false }), 'unavailable');
});
