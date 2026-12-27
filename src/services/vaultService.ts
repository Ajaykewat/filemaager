import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { Asset } from 'expo-media-library';
import {
  deleteVaultItemRecord,
  insertVaultItem,
  loadVaultItems,
} from '@/db/database';
import { batchDeleteMediaAssets } from '@/services/mediaService';
import { addDiagnosticLog } from '@/services/diagnosticLogger';
import type { SwipeMediaItem, VaultItem } from '@/types/media';

const SECURE_KEY_PIN_HASH = 'swipevault_vault_pin_hash_v1';
const SECURE_KEY_PIN_SALT = 'swipevault_vault_pin_salt_v1';
const VAULT_DIR_NAME = 'swipevault_private_vault';

export interface SecurityHealthStatus {
  biometricsHardware: boolean;
  biometricsEnrolled: boolean;
  biometricLabel: string;
  pinConfigured: boolean;
  keystoreBacked: boolean;
  backupDisabled: boolean;
  offlineOnlyMedia: boolean;
  environment: string;
  isReleaseHardened: boolean;
}

export function isValidVaultPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

/**
 * Pure salted SHA-256 PIN digest (never stores plaintext PINs).
 */
export async function computeSaltedPinHash(pin: string, salt: string): Promise<string> {
  const payload = `swipevault:v1:${salt}:${pin}`;
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, payload);
}

export async function hasVaultPinConfigured(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const SecureStore = await import('expo-secure-store');
    const hash = await SecureStore.getItemAsync(SECURE_KEY_PIN_HASH);
    return Boolean(hash);
  } catch {
    return false;
  }
}

export async function setupVaultPin(pin: string): Promise<boolean> {
  if (!isValidVaultPin(pin) || Platform.OS === 'web') return false;
  try {
    const SecureStore = await import('expo-secure-store');
    const salt = Crypto.randomUUID();
    const hash = await computeSaltedPinHash(pin, salt);
    await SecureStore.setItemAsync(SECURE_KEY_PIN_SALT, salt, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    await SecureStore.setItemAsync(SECURE_KEY_PIN_HASH, hash, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    addDiagnosticLog('INFO', 'Private Vault PIN configured in hardware keystore');
    return true;
  } catch {
    return false;
  }
}

export async function verifyVaultPin(pin: string): Promise<boolean> {
  if (!isValidVaultPin(pin) || Platform.OS === 'web') return false;
  try {
    const SecureStore = await import('expo-secure-store');
    const [salt, storedHash] = await Promise.all([
      SecureStore.getItemAsync(SECURE_KEY_PIN_SALT),
      SecureStore.getItemAsync(SECURE_KEY_PIN_HASH),
    ]);
    if (!salt || !storedHash) return false;
    const candidate = await computeSaltedPinHash(pin, salt);
    return candidate === storedHash;
  } catch {
    return false;
  }
}

export async function authenticateWithBiometrics(): Promise<{
  success: boolean;
  reason?: string;
}> {
  if (Platform.OS === 'web') {
    return { success: false, reason: 'Biometrics unavailable on web' };
  }
  try {
    const LocalAuth = await import('expo-local-authentication');
    const [hasHardware, enrolled, enrolledLevel] = await Promise.all([
      LocalAuth.hasHardwareAsync(),
      LocalAuth.isEnrolledAsync(),
      LocalAuth.getEnrolledLevelAsync().catch(() => LocalAuth.SecurityLevel.NONE),
    ]);
    const canUseBiometrics =
      (hasHardware && enrolled) || enrolledLevel >= LocalAuth.SecurityLevel.BIOMETRIC_WEAK;
    if (!canUseBiometrics) {
      return { success: false, reason: 'Biometrics not enrolled on this device' };
    }
    const result = await LocalAuth.authenticateAsync({
      promptMessage: 'Unlock SwipeVault Private Vault',
      promptSubtitle: 'Use Face Unlock, Fingerprint, or Device PIN',
      cancelLabel: 'Use Vault PIN',
      fallbackLabel: 'Use Vault PIN',
      disableDeviceFallback: false,
      requireConfirmation: false,
      // 'weak' enables Android Class 2 Face Recognition (Samsung One UI) + Class 3 Fingerprint
      biometricsSecurityLevel: 'weak',
    });
    return {
      success: result.success,
      reason: result.success ? undefined : result.error,
    };
  } catch {
    return { success: false, reason: 'Biometric module unavailable in this build' };
  }
}

export async function getSecurityHealthStatus(): Promise<SecurityHealthStatus> {
  const env = String(Constants.expoConfig?.extra?.appVariant ?? 'development');
  let biometricsHardware = false;
  let biometricsEnrolled = false;
  let biometricLabel = 'Device PIN Protected';

  if (Platform.OS !== 'web') {
    try {
      const LocalAuth = await import('expo-local-authentication');
      const [hw, enrolled, enrolledLevel, types] = await Promise.all([
        LocalAuth.hasHardwareAsync(),
        LocalAuth.isEnrolledAsync(),
        LocalAuth.getEnrolledLevelAsync().catch(() => LocalAuth.SecurityLevel.NONE),
        LocalAuth.supportedAuthenticationTypesAsync(),
      ]);
      biometricsHardware = hw;
      biometricsEnrolled = enrolled || enrolledLevel >= LocalAuth.SecurityLevel.BIOMETRIC_WEAK;
      if (biometricsHardware && biometricsEnrolled) {
        const hasFace = types.includes(LocalAuth.AuthenticationType.FACIAL_RECOGNITION);
        const hasFinger = types.includes(LocalAuth.AuthenticationType.FINGERPRINT);
        if (hasFinger && hasFace) {
          biometricLabel = 'Fingerprint & Face Unlock';
        } else if (hasFace) {
          biometricLabel = 'Face Unlock';
        } else if (hasFinger) {
          biometricLabel = 'Fingerprint Unlock';
        } else {
          biometricLabel = 'Hardware Biometrics';
        }
      }
    } catch {
      // Fallback gracefully on older binaries
    }
  }

  const pinConfigured = await hasVaultPinConfigured();

  return {
    biometricsHardware,
    biometricsEnrolled,
    biometricLabel,
    pinConfigured,
    keystoreBacked: Platform.OS !== 'web',
    backupDisabled: true,
    offlineOnlyMedia: true,
    environment: env,
    isReleaseHardened: !__DEV__,
  };
}

function ensureVaultDirectory(): Directory {
  const vaultDir = new Directory(Paths.document, VAULT_DIR_NAME);
  if (!vaultDir.exists) {
    vaultDir.create({ idempotent: true, intermediates: true });
  }
  // Place a .nomedia marker so Android MediaStore & Gallery never scan vaulted files
  const nomedia = new File(vaultDir, '.nomedia');
  if (!nomedia.exists) {
    try {
      nomedia.create({ overwrite: false });
    } catch {
      // already exists
    }
  }
  return vaultDir;
}

function sanitizeExtension(filename: string, mediaType: 'image' | 'video'): string {
  const match = filename.match(/\.([a-zA-Z0-9]{2,5})$/);
  if (match) return `.${match[1].toLowerCase()}`;
  return mediaType === 'video' ? '.mp4' : '.jpg';
}

export async function getPrivateVaultItems(): Promise<VaultItem[]> {
  return loadVaultItems();
}

/**
 * Copies a photo or video into the hidden `.nomedia` app-private sandbox,
 * records it in local SQLite, and optionally removes the public Gallery copy.
 */
export async function moveMediaToPrivateVault(
  item: SwipeMediaItem,
  removePublicCopy = false
): Promise<VaultItem | null> {
  if (Platform.OS === 'web' || item.isDemo) {
    return null;
  }

  try {
    const vaultDir = ensureVaultDirectory();
    const id = `vault_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const ext = sanitizeExtension(item.filename, item.mediaType);
    const destFile = new File(vaultDir, `${id}${ext}`);

    const sourceFile = new File(item.uri);
    sourceFile.copy(destFile);

    const vaultItem: VaultItem = {
      id,
      originalAssetId: item.id,
      filename: item.filename,
      mediaType: item.mediaType,
      vaultUri: destFile.uri,
      sizeBytes: item.sizeBytes,
      addedAt: Date.now(),
    };

    await insertVaultItem(vaultItem);

    if (removePublicCopy && !item.id.startsWith('demo-')) {
      await batchDeleteMediaAssets([item.id]).catch(() => {});
    }

    addDiagnosticLog('INFO', `Moved ${item.mediaType} to Private Vault (removePublic=${removePublicCopy})`);
    return vaultItem;
  } catch (err) {
    addDiagnosticLog(
      'ERROR',
      `Failed moving media to Private Vault: ${err instanceof Error ? err.message : 'unknown'}`
    );
    return null;
  }
}

export async function restoreVaultItemToGallery(item: VaultItem): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    await Asset.create(item.vaultUri);
    try {
      const f = new File(item.vaultUri);
      if (f.exists) f.delete();
    } catch {
      // non-fatal cleanup
    }
    await deleteVaultItemRecord(item.id);
    addDiagnosticLog('INFO', `Restored ${item.mediaType} from Private Vault to Gallery`);
    return true;
  } catch {
    return false;
  }
}

export async function deleteVaultItemPermanently(item: VaultItem): Promise<boolean> {
  try {
    if (Platform.OS !== 'web') {
      const f = new File(item.vaultUri);
      if (f.exists) f.delete();
    }
    await deleteVaultItemRecord(item.id);
    addDiagnosticLog('INFO', `Permanently deleted Private Vault item`);
    return true;
  } catch {
    return false;
  }
}
