import type { EventData } from '../shared/schema';
/** MIDI channels are 1-based. A velocity-zero note-on is a note-off. */
export function normalizeMidi(data: ArrayLike<number>, source: string): EventData | null {
  if (data.length < 2 || data[0] < 0x80 || data[0] >= 0xf0) return null;
  const type = data[0] & 0xf0,
    channel = (data[0] & 0x0f) + 1;
  const index = data[1],
    value = data[2] ?? 0;
  if (index > 127 || value > 127) return null;
  if (type === 0xb0 && index >= 120) return { kind: 'panic', source };
  if (type === 0x90 && value > 0)
    return { kind: 'noteOn', source, channel, note: index, value: value / 127 };
  if (type === 0x80 || type === 0x90) return { kind: 'noteOff', source, channel, note: index };
  if (type === 0xb0) return { kind: 'cc', source, channel, cc: index, value: value / 127 };
  return null;
}
