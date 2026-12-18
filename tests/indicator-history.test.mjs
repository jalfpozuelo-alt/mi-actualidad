import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeIndicatorObservations } from '../scripts/indicator-history.mjs';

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
