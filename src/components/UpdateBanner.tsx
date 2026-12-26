import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/theme/colors';
import {
  applyOtaUpdateNow,
  checkForAppUpdates,
  type AppUpdateStatus,
} from '@/services/updateService';

/**
 * Industry-standard hybrid update prompt:
 * - Instant EAS OTA banner (1-tap download & reload)
 * - Flexible Play Store banner (from Firebase Remote Config `latest_app_version`)
 * - Mandatory update modal (from Firebase Remote Config `min_supported_version`)
 */
export function UpdateBanner() {
  const theme = useTheme();
  const [status, setStatus] = useState<AppUpdateStatus | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [applyingOta, setApplyingOta] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      checkForAppUpdates()
        .then((res) => {
          if (active && (res.otaAvailable || res.storeUpdateAvailable || res.forceUpdateRequired)) {
            setStatus(res);
          }
        })
        .catch(() => {});
    }, 2200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  if (!status) return null;

  const handleAction = async () => {
    if (status.otaAvailable) {
      setApplyingOta(true);
      await applyOtaUpdateNow();
      setApplyingOta(false);
      return;
    }
    Linking.openURL(status.playStoreUrl).catch(() => {});
  };

  // Mandatory Force-Update Modal (when currentVersion < Remote Config `min_supported_version`)
  if (status.forceUpdateRequired) {
    return (
      <Modal visible transparent animationType="fade" statusBarTranslucent>
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={[styles.modalIcon, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name="cloud-download" size={32} color={theme.primary} />
            </View>
            <Text style={[styles.modalTitle, { color: theme.text }]}>
              Update Required (v{status.latestStoreVersion})
            </Text>
            <Text style={[styles.modalSub, { color: theme.textSecondary }]}>
              {status.message}
            </Text>
            <Pressable
              style={[styles.modalBtn, { backgroundColor: theme.primary }]}
              onPress={handleAction}
            >
              <Ionicons name="logo-google-playstore" size={18} color="#FFFFFF" />
              <Text style={styles.modalBtnText}>Update on Play Store</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    );
  }

  if (dismissed) return null;

  return (
    <LinearGradient
      colors={['#4F46E5', '#7C3AED']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={styles.banner}
    >
      <Ionicons
        name={status.otaAvailable ? 'flash' : 'arrow-up-circle'}
        size={18}
        color="#FFFFFF"
      />
      <View style={{ flex: 1 }}>
        <Text style={styles.bannerTitle} numberOfLines={1}>
          {status.otaAvailable
            ? 'Instant Update Ready'
            : `SwipeVault v${status.latestStoreVersion} Available`}
        </Text>
        <Text style={styles.bannerSub} numberOfLines={1}>
          {status.message}
        </Text>
      </View>

      <Pressable style={styles.bannerBtn} onPress={handleAction} disabled={applyingOta}>
        {applyingOta ? (
          <ActivityIndicator size="small" color="#4F46E5" />
        ) : (
          <Text style={styles.bannerBtnText}>
            {status.otaAvailable ? 'Restart' : 'Update'}
          </Text>
        )}
      </Pressable>

      <Pressable onPress={() => setDismissed(true)} hitSlop={8}>
        <Ionicons name="close" size={16} color="rgba(255,255,255,0.8)" />
      </Pressable>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
  },
  bannerTitle: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  bannerSub: {
    color: 'rgba(255,255,255,0.86)',
    fontSize: 11,
    fontWeight: '500',
  },
  bannerBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    minWidth: 64,
    alignItems: 'center',
  },
  bannerBtnText: {
    color: '#4F46E5',
    fontSize: 11,
    fontWeight: '900',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    borderRadius: 24,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  modalIcon: {
    width: 66,
    height: 66,
    borderRadius: 33,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '900',
    textAlign: 'center',
  },
  modalSub: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  modalBtn: {
    width: '100%',
    height: 50,
    borderRadius: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
  },
  modalBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
