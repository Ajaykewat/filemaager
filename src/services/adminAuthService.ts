import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import { addDiagnosticLog } from '@/services/diagnosticLogger';

// Salted SHA-256 hash — plaintext password is never bundled in app source.
// Override at build time with EXPO_PUBLIC_ADMIN_PASSWORD_HASH if desired.
const ADMIN_HASH_PREFIX = 'swipevault:admin:v1:';
const SECURE_KEY_ADMIN_UNLOCKED = 'swipevault_admin_unlocked_v1';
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

export async function loadPersistedAdminAccess(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const SecureStore = await import('expo-secure-store');
    const saved = await SecureStore.getItemAsync(SECURE_KEY_ADMIN_UNLOCKED);
    return saved === '1';
  } catch {
    return false;
  }
}

export async function persistAdminAccess(unlocked: boolean): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const SecureStore = await import('expo-secure-store');
    if (unlocked) {
      await SecureStore.setItemAsync(SECURE_KEY_ADMIN_UNLOCKED, '1', {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
    } else {
      await SecureStore.deleteItemAsync(SECURE_KEY_ADMIN_UNLOCKED);
    }
  } catch {
    // non-fatal if keystore unavailable
  }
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
