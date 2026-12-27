import { computeAdminPasswordHash, verifyAdminPassword } from '@/services/adminAuthService';

jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: jest.fn(async (_alg: string, data: string) => {
    const buf = await globalThis.crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(data)
    );
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }),
}));

describe('adminAuthService', () => {
  it('accepts the configured admin password and rejects invalid passwords', async () => {
    const hash = await computeAdminPasswordHash('SwipeAdmin@2026');
    expect(hash).toHaveLength(64);
    await expect(verifyAdminPassword('SwipeAdmin@2026')).resolves.toBe(true);
    await expect(verifyAdminPassword('wrong-password')).resolves.toBe(false);
    await expect(verifyAdminPassword('')).resolves.toBe(false);
  });
});
