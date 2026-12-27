import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Dimensions,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/theme/colors';
import { useAppStore } from '@/store/useAppStore';
import { GlassBackdrop } from '@/components/GlassBackdrop';
import { GlassCard } from '@/components/GlassCard';
import {
  askMediaPermissions,
  checkMediaPermissions,
  fetchMediaByCategory,
} from '@/services/mediaService';
import {
  authenticateWithBiometrics,
  deleteVaultItemPermanently,
  getPrivateVaultItems,
  getSecurityHealthStatus,
  hasVaultPinConfigured,
  moveMediaToPrivateVault,
  restoreVaultItemToGallery,
  setupVaultPin,
  verifyVaultPin,
  type SecurityHealthStatus,
} from '@/services/vaultService';
import { formatBytes, formatRelativeDate } from '@/utils/format';
import type { SwipeMediaItem, VaultItem } from '@/types/media';

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['bio', '0', 'del'],
] as const;

const GRID_GAP = 4;
const TILE_SIZE = Math.floor((Dimensions.get('window').width - 32 - GRID_GAP * 2) / 3);

type VaultMode = 'loading' | 'setup_enter' | 'setup_confirm' | 'locked' | 'unlocked';

export default function PrivateVaultScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const settings = useAppStore((s) => s.settings);
  const updateSetting = useAppStore((s) => s.updateSetting);
  const showToast = useAppStore((s) => s.showToast);

  const [mode, setMode] = useState<VaultMode>('loading');
  const [pinInput, setPinInput] = useState('');
  const [firstPin, setFirstPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [health, setHealth] = useState<SecurityHealthStatus | null>(null);
  const [items, setItems] = useState<VaultItem[]>([]);
  const [selected, setSelected] = useState<VaultItem | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  // In-app Gallery Picker for importing photos & videos directly into Vault
  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [galleryItems, setGalleryItems] = useState<SwipeMediaItem[]>([]);
  const [pickedIds, setPickedIds] = useState<Set<string>>(new Set());
  const [removeOriginal, setRemoveOriginal] = useState(false);
  const [importingToVault, setImportingToVault] = useState(false);

  const loadVaultData = useCallback(async () => {
    const [list, status] = await Promise.all([
      getPrivateVaultItems(),
      getSecurityHealthStatus(),
    ]);
    setItems(list);
    setHealth(status);
  }, []);

  const triggerBiometricUnlock = useCallback(async () => {
    const res = await authenticateWithBiometrics();
    if (res.success) {
      if (settings.hapticsEnabled) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      setPinError(null);
      setPinInput('');
      setMode('unlocked');
      loadVaultData().catch(() => {});
    }
  }, [loadVaultData, settings.hapticsEnabled]);

  useEffect(() => {
    let active = true;
    (async () => {
      const [configured, status] = await Promise.all([
        hasVaultPinConfigured(),
        getSecurityHealthStatus(),
      ]);
      if (!active) return;
      setHealth(status);
      if (!configured) {
        setMode('setup_enter');
      } else {
        setMode('locked');
        if (status.biometricsHardware && status.biometricsEnrolled) {
          triggerBiometricUnlock().catch(() => {});
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [triggerBiometricUnlock]);

  // Auto-lock vault immediately when app leaves foreground
  useEffect(() => {
    if (!settings.vaultAutoLockOnBackground) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        setMode((prev) => (prev === 'unlocked' ? 'locked' : prev));
        setSelected(null);
        setPinInput('');
      }
    });
    return () => sub.remove();
  }, [settings.vaultAutoLockOnBackground]);

  const totalVaultBytes = useMemo(
    () => items.reduce((acc, it) => acc + it.sizeBytes, 0),
    [items]
  );

  const handleDigitPress = async (key: string) => {
    if (settings.hapticsEnabled) {
      Haptics.selectionAsync().catch(() => {});
    }
    setPinError(null);

    if (key === 'bio') {
      if (mode === 'locked') {
        await triggerBiometricUnlock();
      }
      return;
    }

    if (key === 'del') {
      setPinInput((prev) => prev.slice(0, -1));
      return;
    }

    if (pinInput.length >= 4) return;
    const next = `${pinInput}${key}`;
    setPinInput(next);

    if (next.length === 4) {
      if (mode === 'setup_enter') {
        setFirstPin(next);
        setPinInput('');
        setMode('setup_confirm');
      } else if (mode === 'setup_confirm') {
        if (next !== firstPin) {
          setPinError('PINs did not match — try again');
          setPinInput('');
          setFirstPin('');
          setMode('setup_enter');
          return;
        }
        const ok = await setupVaultPin(next);
        setPinInput('');
        setFirstPin('');
        if (ok) {
          showToast('Private Vault PIN saved in hardware keystore');
          setMode('unlocked');
          await loadVaultData();
        } else {
          setPinError('Could not save PIN on this platform');
          setMode('setup_enter');
        }
      } else if (mode === 'locked') {
        const valid = await verifyVaultPin(next);
        setPinInput('');
        if (valid) {
          setMode('unlocked');
          await loadVaultData();
        } else {
          if (settings.hapticsEnabled) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
          }
          setPinError('Incorrect PIN — please try again');
        }
      }
    }
  };

  const handleRestoreItem = async (item: VaultItem) => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      const ok = await restoreVaultItemToGallery(item);
      if (ok) {
        setItems((prev) => prev.filter((x) => x.id !== item.id));
        setSelected(null);
        showToast(`Restored "${item.filename}" to Gallery`);
      } else {
        showToast('Could not restore item to Gallery');
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteItem = async (item: VaultItem) => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      const ok = await deleteVaultItemPermanently(item);
      if (ok) {
        setItems((prev) => prev.filter((x) => x.id !== item.id));
        setSelected(null);
        showToast(`Deleted "${item.filename}" permanently`);
      } else {
        showToast('Could not delete item');
      }
    } finally {
      setBusyAction(false);
    }
  };

  const startChangePin = () => {
    setSelected(null);
    setFirstPin('');
    setPinInput('');
    setPinError(null);
    setMode('setup_enter');
  };

  const openGalleryPicker = async () => {
    setPickerVisible(true);
    setPickerLoading(true);
    setPickedIds(new Set());
    try {
      let perm = await checkMediaPermissions();
      if (!perm.granted) {
        perm = await askMediaPermissions();
      }
      if (!perm.granted) {
        showToast('Grant media access to pick photos or videos for your Vault');
        setPickerVisible(false);
        return;
      }
      const media = await fetchMediaByCategory('all', 80, 0);
      setGalleryItems(media);
    } finally {
      setPickerLoading(false);
    }
  };

  const togglePickedId = (id: string) => {
    setPickedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleImportPickedMedia = async () => {
    if (pickedIds.size === 0 || importingToVault) return;
    setImportingToVault(true);
    try {
      const chosen = galleryItems.filter((it) => pickedIds.has(it.id));
      let addedCount = 0;
      for (const media of chosen) {
        const res = await moveMediaToPrivateVault(media, removeOriginal);
        if (res) addedCount++;
      }
      await loadVaultData();
      setPickerVisible(false);
      setPickedIds(new Set());
      showToast(
        addedCount > 0
          ? `Locked ${addedCount} item${addedCount === 1 ? '' : 's'} into Private Vault!`
          : 'Could not lock selected media'
      );
    } finally {
      setImportingToVault(false);
    }
  };

  const lockPromptTitle =
    mode === 'setup_enter'
      ? 'Create 4-Digit Vault PIN'
      : mode === 'setup_confirm'
        ? 'Confirm Your Vault PIN'
        : 'Unlock Private Vault';

  const lockPromptSub =
    mode === 'setup_enter'
      ? 'Your PIN is SHA-256 salted & stored inside Android Hardware Keystore.'
      : mode === 'setup_confirm'
        ? 'Re-enter your 4-digit PIN to lock your offline Private Vault.'
        : health?.biometricsEnrolled
          ? `Use ${health.biometricLabel} or enter your 4-digit PIN`
          : 'Enter your 4-digit Vault PIN to view hidden media';

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: theme.background,
          paddingTop: Math.max(insets.top, 10),
          paddingBottom: Math.max(insets.bottom, 16),
        },
      ]}
    >
      <GlassBackdrop />

      {/* Header */}
      <View style={styles.header}>
        <Pressable
          style={[
            styles.iconBtn,
            { backgroundColor: theme.glassFill, borderColor: theme.glassBorder },
          ]}
          onPress={() => router.back()}
        >
          <Ionicons name="arrow-back" size={20} color={theme.text} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: theme.text }]}>Private Vault</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            {mode === 'unlocked'
              ? `${items.length} hidden item${items.length === 1 ? '' : 's'} • ${formatBytes(totalVaultBytes)}`
              : 'Hardware-protected offline media vault'}
          </Text>
        </View>

        {mode === 'unlocked' && (
          <Pressable
            style={[
              styles.lockPill,
              { backgroundColor: theme.primarySoft, borderColor: theme.primary },
            ]}
            onPress={() => {
              setSelected(null);
              setMode('locked');
            }}
          >
            <Ionicons name="lock-closed" size={14} color={theme.primary} />
            <Text style={[styles.lockPillText, { color: theme.primary }]}>Lock</Text>
          </Pressable>
        )}
      </View>

      {mode !== 'unlocked' ? (
        /* Biometric + PIN Gate */
        <View style={styles.lockGate}>
          <View style={[styles.shieldHalo, { backgroundColor: theme.primarySoft }]}>
            <Ionicons name="shield-checkmark" size={40} color={theme.primary} />
          </View>
          <Text style={[styles.gateTitle, { color: theme.text }]}>{lockPromptTitle}</Text>
          <Text style={[styles.gateSub, { color: theme.textSecondary }]}>{lockPromptSub}</Text>

          {/* 4-Dot PIN Indicator */}
          <View style={styles.dotsRow}>
            {[0, 1, 2, 3].map((idx) => (
              <View
                key={idx}
                style={[
                  styles.pinDot,
                  {
                    backgroundColor:
                      idx < pinInput.length ? theme.primary : 'transparent',
                    borderColor: pinError ? theme.danger : theme.primary,
                  },
                ]}
              />
            ))}
          </View>

          {pinError ? (
            <Text style={[styles.pinError, { color: theme.danger }]}>{pinError}</Text>
          ) : (
            <View style={{ height: 18 }} />
          )}

          {mode === 'locked' && health?.biometricsEnrolled && (
            <Pressable
              style={[
                styles.bioCtaBtn,
                { backgroundColor: theme.primarySoft, borderColor: theme.primary },
              ]}
              onPress={() => triggerBiometricUnlock()}
            >
              <Ionicons name="scan-outline" size={18} color={theme.primary} />
              <Text style={[styles.bioCtaText, { color: theme.primary }]}>
                Unlock with {health.biometricLabel}
              </Text>
            </Pressable>
          )}

          {/* Tactile Glass Keypad */}
          <View style={styles.keypad}>
            {KEYPAD_ROWS.map((row, rIdx) => (
              <View key={rIdx} style={styles.keypadRow}>
                {row.map((key) => {
                  const isBio = key === 'bio';
                  const isDel = key === 'del';
                  const bioDisabled = isBio && (mode !== 'locked' || !health?.biometricsEnrolled);
                  return (
                    <Pressable
                      key={key}
                      disabled={bioDisabled}
                      onPress={() => handleDigitPress(key)}
                      style={[
                        styles.keypadBtn,
                        {
                          backgroundColor: theme.glassFill,
                          borderColor: theme.glassBorder,
                          opacity: bioDisabled ? 0.3 : 1,
                        },
                      ]}
                    >
                      {isBio ? (
                        <Ionicons name="finger-print" size={24} color={theme.primary} />
                      ) : isDel ? (
                        <Ionicons name="backspace-outline" size={22} color={theme.text} />
                      ) : (
                        <Text style={[styles.keypadDigit, { color: theme.text }]}>{key}</Text>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </View>
      ) : (
        /* Unlocked Private Vault + Security Health */
        <ScrollView contentContainerStyle={styles.unlockedScroll}>
          {/* Security & Environment Posture Card */}
          <GlassCard contentStyle={styles.healthCard}>
            <View style={styles.healthTop}>
              <View style={[styles.healthIcon, { backgroundColor: theme.successSoft }]}>
                <Ionicons name="shield-checkmark" size={20} color={theme.success} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.healthTitle, { color: theme.text }]}>
                  Security &amp; Privacy Posture
                </Text>
                <Text style={[styles.healthSub, { color: theme.textMuted }]}>
                  100% on-device vault • Hidden from Gallery via .nomedia
                </Text>
              </View>
            </View>

            <View style={styles.badgeGrid}>
              <View style={[styles.secBadge, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
                <Ionicons name="finger-print" size={14} color={theme.success} />
                <Text style={[styles.secBadgeText, { color: theme.text }]}>
                  {health?.biometricLabel ?? 'PIN Protected'}
                </Text>
              </View>
              <View style={[styles.secBadge, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
                <Ionicons name="key-outline" size={14} color={theme.primary} />
                <Text style={[styles.secBadgeText, { color: theme.text }]}>
                  Hardware Keystore
                </Text>
              </View>
              <View style={[styles.secBadge, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
                <Ionicons name="cloud-offline-outline" size={14} color={theme.success} />
                <Text style={[styles.secBadgeText, { color: theme.text }]}>
                  Zero Cloud Media
                </Text>
              </View>
              <View style={[styles.secBadge, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
                <Ionicons name="lock-closed-outline" size={14} color={theme.primary} />
                <Text style={[styles.secBadgeText, { color: theme.text }]}>
                  Backup Disabled
                </Text>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.switchLabel, { color: theme.text }]}>
                  Auto-Lock on Background
                </Text>
                <Text style={[styles.switchHint, { color: theme.textMuted }]}>
                  Locks Private Vault instantly when you switch apps
                </Text>
              </View>
              <Switch
                value={settings.vaultAutoLockOnBackground}
                onValueChange={(v) => updateSetting('vaultAutoLockOnBackground', v)}
                trackColor={{ false: theme.surfaceMuted, true: theme.primary }}
              />
            </View>

            <Pressable
              style={[
                styles.changePinBtn,
                { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
              ]}
              onPress={startChangePin}
            >
              <Ionicons name="keypad-outline" size={15} color={theme.primary} />
              <Text style={[styles.changePinText, { color: theme.text }]}>Change Vault PIN</Text>
            </Pressable>
          </GlassCard>

          {/* Add Photos & Videos CTA */}
          <Pressable
            style={[styles.addMediaCta, { backgroundColor: theme.primary }]}
            onPress={openGalleryPicker}
          >
            <Ionicons name="add-circle" size={20} color="#FFFFFF" />
            <Text style={styles.addMediaCtaText}>Add Photos / Videos to Private Vault</Text>
          </Pressable>

          {/* Vaulted Media Grid */}
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Locked Photos &amp; Videos ({items.length})
          </Text>

          {items.length === 0 ? (
            <GlassCard contentStyle={styles.emptyCard}>
              <Ionicons name="lock-closed-outline" size={34} color={theme.primary} />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>Your Vault Is Empty</Text>
              <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
                Tap &quot;Add Photos / Videos to Private Vault&quot; above, or tap the Vault lock
                icon on any item in Swipe Reels or Saved Collections.
              </Text>
            </GlassCard>
          ) : (
            <FlatList
              data={items}
              keyExtractor={(it) => it.id}
              numColumns={3}
              scrollEnabled={false}
              columnWrapperStyle={styles.gridRow}
              contentContainerStyle={styles.gridWrap}
              renderItem={({ item }) => (
                <Pressable
                  style={styles.tile}
                  onPress={() => setSelected(item)}
                >
                  <Image
                    source={{ uri: item.vaultUri }}
                    recyclingKey={item.id}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    allowDownscaling
                    decodeFormat="rgb"
                    cachePolicy="disk"
                  />
                  {item.mediaType === 'video' && (
                    <View style={styles.videoTag}>
                      <Ionicons name="videocam" size={12} color="#FFFFFF" />
                    </View>
                  )}
                </Pressable>
              )}
            />
          )}
        </ScrollView>
      )}

      {/* In-Tree Multi-Select Gallery Media Picker */}
      {pickerVisible && mode === 'unlocked' && (
        <View
          style={[
            styles.pickerOverlay,
            {
              backgroundColor: theme.background,
              paddingTop: Math.max(insets.top, 10),
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <GlassBackdrop />
          <View style={styles.header}>
            <Pressable
              style={[
                styles.iconBtn,
                { backgroundColor: theme.glassFill, borderColor: theme.glassBorder },
              ]}
              onPress={() => setPickerVisible(false)}
            >
              <Ionicons name="close" size={20} color={theme.text} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: theme.text }]}>Select Media to Lock</Text>
              <Text style={[styles.subtitle, { color: theme.textMuted }]}>
                {pickedIds.size} selected
              </Text>
            </View>
          </View>

          <View style={[styles.pickerToggleBar, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.switchLabel, { color: theme.text }]}>
                Remove original from public Gallery
              </Text>
              <Text style={[styles.switchHint, { color: theme.textMuted }]}>
                OFF keeps a backup copy; ON hides it completely from Gallery
              </Text>
            </View>
            <Switch
              value={removeOriginal}
              onValueChange={setRemoveOriginal}
              trackColor={{ false: theme.surfaceMuted, true: theme.danger }}
            />
          </View>

          {pickerLoading ? (
            <View style={styles.lockGate}>
              <ActivityIndicator size="large" color={theme.primary} />
            </View>
          ) : (
            <FlatList
              data={galleryItems}
              keyExtractor={(it) => it.id}
              numColumns={3}
              windowSize={5}
              initialNumToRender={15}
              maxToRenderPerBatch={15}
              contentContainerStyle={styles.pickerGrid}
              columnWrapperStyle={styles.gridRow}
              renderItem={({ item }) => {
                const isPicked = pickedIds.has(item.id);
                return (
                  <Pressable
                    style={[
                      styles.tile,
                      isPicked && { borderWidth: 2.5, borderColor: theme.primary },
                    ]}
                    onPress={() => togglePickedId(item.id)}
                  >
                    <Image
                      source={{ uri: item.uri }}
                      recyclingKey={item.id}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      allowDownscaling
                      decodeFormat="rgb"
                      cachePolicy="disk"
                    />
                    {item.mediaType === 'video' && (
                      <View style={styles.videoTag}>
                        <Ionicons name="videocam" size={12} color="#FFFFFF" />
                      </View>
                    )}
                    <View
                      style={[
                        styles.pickBadge,
                        {
                          backgroundColor: isPicked ? theme.primary : 'rgba(0,0,0,0.55)',
                          borderColor: '#FFFFFF',
                        },
                      ]}
                    >
                      {isPicked && <Ionicons name="checkmark" size={13} color="#FFFFFF" />}
                    </View>
                  </Pressable>
                );
              }}
            />
          )}

          <View style={styles.pickerFooter}>
            <Pressable
              style={[
                styles.addMediaCta,
                {
                  backgroundColor: theme.primary,
                  opacity: pickedIds.size === 0 || importingToVault ? 0.5 : 1,
                },
              ]}
              disabled={pickedIds.size === 0 || importingToVault}
              onPress={handleImportPickedMedia}
            >
              {importingToVault ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="lock-closed" size={18} color="#FFFFFF" />
                  <Text style={styles.addMediaCtaText}>
                    Lock {pickedIds.size} Item{pickedIds.size === 1 ? '' : 's'} into Vault
                  </Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      )}

      {/* In-Tree Lightbox Preview for Vaulted Media */}
      {selected !== null && mode === 'unlocked' && (
        <View style={styles.previewOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setSelected(null)}
          />
          <GlassCard
            strong
            borderRadius={24}
            style={styles.previewCardWrap}
            contentStyle={styles.previewCard}
          >
            <Image
              source={{ uri: selected.vaultUri }}
              recyclingKey={selected.id}
              style={styles.previewImage}
              contentFit="contain"
              allowDownscaling
              decodeFormat="rgb"
              cachePolicy="disk"
            />
            <Text style={[styles.previewName, { color: theme.text }]} numberOfLines={1}>
              {selected.filename}
            </Text>
            <Text style={[styles.previewMeta, { color: theme.textMuted }]}>
              {formatBytes(selected.sizeBytes)} • Locked {formatRelativeDate(selected.addedAt)}
            </Text>
            <View style={styles.previewActions}>
              <Pressable
                style={[styles.previewBtn, { backgroundColor: theme.primary }]}
                disabled={busyAction}
                onPress={() => handleRestoreItem(selected)}
              >
                <Ionicons name="arrow-undo" size={16} color="#FFFFFF" />
                <Text style={styles.previewBtnText}>Restore to Gallery</Text>
              </Pressable>
              <Pressable
                style={[styles.previewBtn, { backgroundColor: theme.danger }]}
                disabled={busyAction}
                onPress={() => handleDeleteItem(selected)}
              >
                <Ionicons name="trash" size={16} color="#FFFFFF" />
                <Text style={styles.previewBtnText}>Delete</Text>
              </Pressable>
            </View>
          </GlassCard>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '900',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 1,
  },
  lockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  lockPillText: {
    fontSize: 12,
    fontWeight: '800',
  },
  lockGate: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 10,
  },
  shieldHalo: {
    width: 78,
    height: 78,
    borderRadius: 39,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  gateTitle: {
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
  },
  gateSub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 8,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 16,
    marginVertical: 8,
  },
  pinDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
  },
  pinError: {
    fontSize: 12,
    fontWeight: '700',
    height: 18,
  },
  bioCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    marginBottom: 4,
  },
  bioCtaText: {
    fontSize: 13,
    fontWeight: '800',
  },
  addMediaCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 16,
  },
  addMediaCtaText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },
  pickerOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 70,
  },
  pickerToggleBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  pickerGrid: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: GRID_GAP,
  },
  pickBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerFooter: {
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  keypad: {
    width: '100%',
    maxWidth: 290,
    gap: 12,
    marginTop: 8,
  },
  keypadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  keypadBtn: {
    flex: 1,
    height: 62,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keypadDigit: {
    fontSize: 24,
    fontWeight: '800',
  },
  unlockedScroll: {
    padding: 16,
    gap: 14,
  },
  healthCard: {
    padding: 16,
    gap: 12,
  },
  healthTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  healthIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  healthTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  healthSub: {
    fontSize: 12,
    marginTop: 1,
  },
  badgeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  secBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  secBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  divider: {
    height: 1,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  switchHint: {
    fontSize: 11,
    marginTop: 2,
  },
  changePinBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  changePinText: {
    fontSize: 13,
    fontWeight: '700',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  emptyCard: {
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  gridWrap: {
    gap: GRID_GAP,
  },
  gridRow: {
    gap: GRID_GAP,
  },
  tile: {
    width: TILE_SIZE,
    height: TILE_SIZE,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#111827',
  },
  videoTag: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: 8,
    padding: 4,
  },
  previewOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(2, 6, 23, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    zIndex: 60,
  },
  previewCardWrap: {
    width: '100%',
    maxWidth: 380,
  },
  previewCard: {
    padding: 16,
    gap: 8,
  },
  previewImage: {
    width: '100%',
    height: 300,
    borderRadius: 16,
    backgroundColor: '#000',
  },
  previewName: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 4,
  },
  previewMeta: {
    fontSize: 12,
  },
  previewActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  previewBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 14,
  },
  previewBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
});
