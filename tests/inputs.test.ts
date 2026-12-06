import { it, expect } from 'vitest';
import { normalizeMidi } from '../src/inputs';
it('treats velocity-zero note-on as note-off on the correct channel', () => {
  expect(normalizeMidi([0x94, 64, 0], 'keys')).toEqual({
    kind: 'noteOff',
    source: 'keys',
    channel: 5,
    note: 64,
  });
});
it('normalizes velocity and CC without rounding away expression', () => {
  expect(normalizeMidi([0x90, 60, 100], 'keys')?.value).toBe(100 / 127);
  expect(normalizeMidi([0xbf, 74, 127], 'keys')).toEqual({
    kind: 'cc',
    source: 'keys',
    channel: 16,
    cc: 74,
    value: 1,
  });
});
it('handles all-notes-off, ignores clock, and rejects invalid data', () => {
  expect(normalizeMidi([0xb0, 123, 0], 'keys')?.kind).toBe('panic');
  expect(normalizeMidi([0xf8], 'keys')).toBeNull();
  expect(normalizeMidi([0x90, 200, 50], 'keys')).toBeNull();
});
