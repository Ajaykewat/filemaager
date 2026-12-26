import { compareSemver } from '@/services/updateService';

describe('compareSemver', () => {
  test('detects newer major, minor, and patch versions', () => {
    expect(compareSemver('2.0.0', '1.9.9')).toBe(1);
    expect(compareSemver('1.2.0', '1.1.9')).toBe(1);
    expect(compareSemver('1.0.2', '1.0.1')).toBe(1);
  });

  test('returns 0 for equal versions', () => {
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('1.2', '1.2.0')).toBe(0);
  });

  test('detects older versions', () => {
    expect(compareSemver('1.0.0', '1.0.1')).toBe(-1);
    expect(compareSemver('1.4.9', '2.0.0')).toBe(-1);
  });
});
