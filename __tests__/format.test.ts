import { formatBytes, formatDuration, formatTime } from '@/utils/format';

describe('format utilities', () => {
  test('formatBytes formats bytes, KB, MB, and GB accurately', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-50)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(formatBytes(2.5 * 1024 * 1024 * 1024)).toBe('2.5 GB');
  });

  test('formatDuration formats seconds, minutes, and hours', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(9)).toBe('0:09');
    expect(formatDuration(125)).toBe('2:05');
    expect(formatDuration(3665)).toBe('1:01:05');
  });

  test('formatTime formats 24h times into 12h clock strings', () => {
    expect(formatTime(0, 5)).toBe('12:05 AM');
    expect(formatTime(10, 0)).toBe('10:00 AM');
    expect(formatTime(12, 30)).toBe('12:30 PM');
    expect(formatTime(21, 15)).toBe('9:15 PM');
  });
});
