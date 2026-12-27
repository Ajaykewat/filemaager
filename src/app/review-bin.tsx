import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/theme/colors';
import { useAppStore } from '@/store/useAppStore';
import { GlassBackdrop } from '@/components/GlassBackdrop';
import { maybeRequestPlayStoreReview } from '@/services/milestoneService';
import { formatBytes, formatRelativeDate } from '@/utils/format';

export default function ReviewBinModal() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const reviewBin = useAppStore((s) => s.reviewBin);
  const restoreFromReviewBin = useAppStore((s) => s.restoreFromReviewBin);
  const restoreAllReviewBin = useAppStore((s) => s.restoreAllReviewBin);
  const commitReviewBinDeletion = useAppStore((s) => s.commitReviewBinDeletion);
  const updateSetting = useAppStore((s) => s.updateSetting);
  const showToast = useAppStore((s) => s.showToast);
  const showDialog = useAppStore((s) => s.showDialog);

  const [deleting, setDeleting] = useState(false);

  const totalBytes = useMemo(
    () => reviewBin.reduce((sum, item) => sum + item.sizeBytes, 0),
    [reviewBin]
  );

  const handleConfirmDelete = () => {
    if (reviewBin.length === 0 || deleting) return;
    showDialog({
      title: 'Delete Queued Files?',
      message: `Permanently remove ${reviewBin.length} item${reviewBin.length === 1 ? '' : 's'} and free ~${formatBytes(totalBytes)}? Android will ask once for batch confirmation.`,
      icon: 'trash',
      tone: 'danger',
      buttons: [
        { text: 'Cancel', style: 'cancel' },
        {
          text: `Delete (${formatBytes(totalBytes)})`,
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              const res = await commitReviewBinDeletion();
              const latestState = useAppStore.getState();
              const lifetimeFreed = latestState.totalReclaimedBytes;

              // Prompt native Google Play In-App Review only at peak delight moments
              maybeRequestPlayStoreReview({
                totalReclaimedBytes: lifetimeFreed,
                sessionDeletedCount: res.deletedCount,
                lastReviewPromptAt: latestState.settings.lastReviewPromptAt,
              })
                .then((prompted) => {
                  if (prompted) {
                    updateSetting('lastReviewPromptAt', Date.now()).catch(() => {});
                  }
                })
                .catch(() => {});

              router.back();
              if (res.deletedCount > 0) {
                showDialog({
                  title: `Freed ${formatBytes(res.freedBytes)}!`,
                  message: `Cleaned ${res.deletedCount} item${res.deletedCount === 1 ? '' : 's'} in one batch. Total lifetime space reclaimed with SwipeVault: ${formatBytes(lifetimeFreed)}.`,
                  icon: 'trophy',
                  tone: 'success',
                  buttons: [
                    {
                      text: 'Share Milestone',
                      style: 'cancel',
                      onPress: () => {
                        Share.share({
                          message: `I just freed ${formatBytes(res.freedBytes)} (${res.deletedCount} files) on my phone in seconds using SwipeVault — 100% offline!`,
                        }).catch(() => {});
                      },
                    },
                    { text: 'Awesome!' },
                  ],
                });
              } else {
                showToast('No files were deleted');
              }
            } catch {
              showToast('Deletion cancelled or denied by system');
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    });
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.background,
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <GlassBackdrop />
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable style={styles.iconBtn} onPress={() => router.back()}>
          <Ionicons name="close" size={24} color={theme.text} />
        </Pressable>

        <View style={styles.headerTitleBox}>
          <Text style={[styles.title, { color: theme.text }]}>Review Bin</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            {reviewBin.length} queued • {formatBytes(totalBytes)} reclaimable
          </Text>
        </View>

        {reviewBin.length > 0 ? (
          <Pressable onPress={restoreAllReviewBin} hitSlop={8}>
            <Text style={[styles.restoreAllText, { color: theme.primary }]}>Restore All</Text>
          </Pressable>
        ) : (
          <View style={{ width: 64 }} />
        )}
      </View>

      {reviewBin.length === 0 ? (
        <View style={styles.emptyState}>
          <View style={[styles.emptyIcon, { backgroundColor: theme.surfaceElevated }]}>
            <Ionicons name="checkmark-circle-outline" size={44} color={theme.success} />
          </View>
          <Text style={[styles.emptyTitle, { color: theme.text }]}>Review Bin is Empty</Text>
          <Text style={[styles.emptySub, { color: theme.textMuted }]}>
            Swipe left on photos, videos, or queue files from Folders. Everything lands here first
            so you can double-check before deleting in one batch.
          </Text>
        </View>
      ) : (
        <FlatList
          data={reviewBin}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          windowSize={5}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          renderItem={({ item }) => (
            <View
              style={[
                styles.rowCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              {item.mediaType === 'file' ? (
                <View style={[styles.thumbPlaceholder, { backgroundColor: theme.surfaceElevated }]}>
                  <Ionicons name="document-outline" size={24} color={theme.primary} />
                </View>
              ) : (
                <View style={styles.thumbWrap}>
                  <Image
                    source={{ uri: item.uri }}
                    recyclingKey={item.id}
                    style={styles.thumb}
                    contentFit="cover"
                    allowDownscaling
                    decodeFormat="rgb"
                    cachePolicy="disk"
                  />
                  {item.mediaType === 'video' && (
                    <View style={styles.videoTag}>
                      <Ionicons name="play" size={10} color="#FFFFFF" />
                    </View>
                  )}
                </View>
              )}

              <View style={styles.rowInfo}>
                <Text style={[styles.filename, { color: theme.text }]} numberOfLines={1}>
                  {item.filename}
                </Text>
                <Text style={[styles.meta, { color: theme.textMuted }]}>
                  {formatBytes(item.sizeBytes)} • Queued {formatRelativeDate(item.queuedAt)}
                </Text>
              </View>

              <Pressable
                style={[styles.restoreBtn, { backgroundColor: theme.surfaceElevated }]}
                onPress={() => restoreFromReviewBin(item.id)}
              >
                <Ionicons name="arrow-undo" size={16} color={theme.text} />
                <Text style={[styles.restoreBtnText, { color: theme.text }]}>Keep</Text>
              </Pressable>
            </View>
          )}
        />
      )}

      {reviewBin.length > 0 && (
        <View
          style={[
            styles.footer,
            {
              backgroundColor: theme.surface,
              borderTopColor: theme.border,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <Pressable
            style={[styles.confirmBtn, { backgroundColor: theme.danger, opacity: deleting ? 0.7 : 1 }]}
            onPress={handleConfirmDelete}
            disabled={deleting}
          >
            {deleting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="trash" size={20} color="#FFFFFF" />
                <Text style={styles.confirmBtnText}>
                  Delete {reviewBin.length} Items • Free {formatBytes(totalBytes)}
                </Text>
              </>
            )}
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  iconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleBox: {
    alignItems: 'center',
    flex: 1,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  restoreAllText: {
    fontSize: 13,
    fontWeight: '800',
  },
  listContent: {
    padding: 16,
    gap: 10,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 16,
    borderWidth: 1,
  },
  thumbWrap: {
    width: 54,
    height: 54,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  videoTag: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbPlaceholder: {
    width: 54,
    height: 54,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowInfo: {
    flex: 1,
    gap: 3,
  },
  filename: {
    fontSize: 14,
    fontWeight: '700',
  },
  meta: {
    fontSize: 12,
    fontWeight: '500',
  },
  restoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  restoreBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 19,
    fontWeight: '800',
  },
  emptySub: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  footer: {
    padding: 16,
    borderTopWidth: 1,
  },
  confirmBtn: {
    height: 54,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
