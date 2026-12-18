import { describe, expect, it } from 'vitest';
import { bytes, initials, timeAgo } from '@/lib/format';

describe('format helpers', () => {
  const now = new Date('2026-10-06T12:00:00Z').getTime();
  it('timeAgo is "just now" within 45s and relative afterwards (vi)', () => {
    expect(timeAgo('2026-10-06T11:59:40Z', now)).toBe('vừa xong');
    expect(timeAgo('2026-10-06T11:30:00Z', now)).toMatch(/30 phút trước/);
    expect(timeAgo('2026-10-06T09:00:00Z', now)).toMatch(/3 giờ trước/);
    expect(timeAgo('2026-10-03T12:00:00Z', now)).toMatch(/3 ngày trước/);
    expect(timeAgo(null, now)).toBe('');
  });
  it('bytes', () => {
    expect(bytes(0)).toBe('0 B');
    expect(bytes(1536)).toBe('1.5 KB');
    expect(bytes(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(bytes(-1)).toBe('');
  });
  it('initials uses the last two words (Vietnamese order)', () => {
    expect(initials('Nguyễn Văn An')).toBe('VA');
    expect(initials('An')).toBe('A');
    expect(initials('')).toBe('');
  });
});
