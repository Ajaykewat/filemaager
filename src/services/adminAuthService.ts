import * as Crypto from 'expo-crypto';
import { addDiagnosticLog } from '@/services/diagnosticLogger';

// Salted SHA-256 hash — plaintext password is never bundled in app source.
// Override at build time with EXPO_PUBLIC_ADMIN_PASSWORD_HASH if desired.
const ADMIN_HASH_PREFIX = 'swipevault:admin:v1:';
const DEFAULT_ADMIN_PASSWORD_HASH =
  '2915058fd5dc3d3c6796cc1a18aeebf03032a267fd49f2f6bacb3f7cd68ea348';

export async function computeAdminPasswordHash(password: string): Promise<string> {
  return Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${ADMIN_HASH_PREFIX}${password.trim()}`
  );
}

export function getExpectedAdminPasswordHash(): string {
  const custom = process.env.EXPO_PUBLIC_ADMIN_PASSWORD_HASH?.trim().toLowerCase();
  if (custom && /^[a-f0-9]{64}$/.test(custom)) {
    return custom;
  }
  return DEFAULT_ADMIN_PASSWORD_HASH;
}

export async function verifyAdminPassword(password: string): Promise<boolean> {
  const trimmed = password.trim();
  if (trimmed.length < 4) return false;
  try {
    const candidateHash = (await computeAdminPasswordHash(trimmed)).toLowerCase();
    const expectedHash = getExpectedAdminPasswordHash();
    const matched = candidateHash === expectedHash;
    addDiagnosticLog('INFO', matched ? 'Admin access unlocked' : 'Admin access denied');
    return matched;
  } catch {
    return false;
  }
}
