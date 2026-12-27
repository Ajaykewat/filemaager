import { computeSaltedPinHash, isValidVaultPin } from '@/services/vaultService';

jest.mock('@/db/database', () => ({
  loadVaultItems: jest.fn(async () => []),
  insertVaultItem: jest.fn(async () => {}),
  deleteVaultItemRecord: jest.fn(async () => {}),
}));

jest.mock('expo-file-system', () => ({
  Directory: jest.fn(),
  File: jest.fn(),
  Paths: { document: 'file:///mock-doc/' },
}));

jest.mock('expo-media-library', () => ({
  Asset: { create: jest.fn() },
}));

jest.mock('@/services/mediaService', () => ({
  batchDeleteMediaAssets: jest.fn(async () => true),
}));

jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: jest.fn(async (_alg: string, data: string) => {
    let hash = 0;
    for (let i = 0; i < data.length; i++) {
      hash = (hash * 31 + data.charCodeAt(i)) >>> 0;
    }
    return `mocksha256_${hash.toString(16)}`;
  }),
  randomUUID: jest.fn(() => 'test-salt-uuid-1234'),
}));

describe('vaultService PIN security', () => {
  it('validates 4-6 numeric PINs strictly', () => {
    expect(isValidVaultPin('1234')).toBe(true);
    expect(isValidVaultPin('098765')).toBe(true);
    expect(isValidVaultPin('123')).toBe(false);
    expect(isValidVaultPin('1234567')).toBe(false);
    expect(isValidVaultPin('12ab')).toBe(false);
    expect(isValidVaultPin('')).toBe(false);
  });

  it('produces deterministic salted hashes and rejects mismatched PINs or salts', async () => {
    const h1 = await computeSaltedPinHash('2580', 'salt-a');
    const h2 = await computeSaltedPinHash('2580', 'salt-a');
    const wrongPin = await computeSaltedPinHash('2581', 'salt-a');
    const diffSalt = await computeSaltedPinHash('2580', 'salt-b');

    expect(h1).toBe(h2);
    expect(h1).not.toBe(wrongPin);
    expect(h1).not.toBe(diffSalt);
  });
});
