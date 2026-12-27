import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  LayoutAnimation,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  UIManager,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { AlbumMetadata } from 'expo-media-library';
import { SwipeVaultNative, type FileEntry } from 'swipevault-native';
import { useTheme } from '@/theme/colors';
import { useAppStore } from '@/store/useAppStore';
import { GlassBackdrop } from '@/components/GlassBackdrop';
import { fetchDeviceAlbums } from '@/services/mediaService';
import { formatBytes, formatRelativeDate } from '@/utils/format';

const QUICK_FOLDERS = [
  { label: 'Internal', subPath: '', icon: 'phone-portrait-outline' as const },
  { label: 'DCIM', subPath: '/DCIM', icon: 'camera-outline' as const },
  { label: 'Downloads', subPath: '/Download', icon: 'download-outline' as const },
  { label: 'Pictures', subPath: '/Pictures', icon: 'images-outline' as const },
  { label: 'Movies', subPath: '/Movies', icon: 'film-outline' as const },
  { label: 'Documents', subPath: '/Documents', icon: 'document-text-outline' as const },
];

type SortMode = 'date' | 'name' | 'size';

export default function FoldersScreen() {
  const theme = useTheme();
  const allFilesAccess = useAppStore((s) => s.allFilesAccess);
  const reviewBin = useAppStore((s) => s.reviewBin);
  const cleanupCount = useAppStore((s) => s.cleanupHistory.length);
  const queueFileForDeletion = useAppStore((s) => s.queueFileForDeletion);
  const refreshStorage = useAppStore((s) => s.refreshStorage);
  const showToast = useAppStore((s) => s.showToast);

  useEffect(() => {
    if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
      UIManager.setLayoutAnimationEnabledExperimental(true);
    }
  }, []);

  const rootPath = useMemo(() => SwipeVaultNative.getRootStoragePath(), []);
  const [currentPath, setCurrentPath] = useState(rootPath);
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [albums, setAlbums] = useState<AlbumMetadata[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('date');

  // Modals for Create Folder & Rename
  const [createVisible, setCreateVisible] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renameTarget, setRenameTarget] = useState<FileEntry | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const loadDirectory = useCallback(async (dirPath: string, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const list = await SwipeVaultNative.listDirectory(dirPath);
      if (silent) {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      }
      setEntries(list);
    } catch {
      if (!silent) setEntries([]);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDeviceAlbums().then(setAlbums).catch(() => {});
  }, []);

  useEffect(() => {
    if (!allFilesAccess && Platform.OS === 'android') return;
    let active = true;
    SwipeVaultNative.listDirectory(currentPath)
      .then((list) => {
        if (active) setEntries(list);
      })
      .catch(() => {
        if (active) setEntries([]);
      });
    return () => {
      active = false;
    };
  }, [allFilesAccess, currentPath, cleanupCount]);

  // Smoothly reflect deletions made in Review Bin or Storage when returning to Folders tab
  useFocusEffect(
    useCallback(() => {
      if (!allFilesAccess && Platform.OS === 'android') return;
      let active = true;
      SwipeVaultNative.listDirectory(currentPath)
        .then((list) => {
          if (!active) return;
          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          setEntries(list);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }, [allFilesAccess, currentPath])
  );

  const queuedPathSet = useMemo(() => {
    const set = new Set<string>();
    for (const item of reviewBin) {
      if (item.filePath) set.add(item.filePath);
    }
    return set;
  }, [reviewBin]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    const visible = entries.filter((item) => !queuedPathSet.has(item.path));
    const list = q
      ? visible.filter((item) => item.name.toLowerCase().includes(q))
      : visible;

    return [...list].sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      if (sortMode === 'name') return a.name.localeCompare(b.name);
      if (sortMode === 'size') return b.size - a.size;
      return b.modifiedAt - a.modifiedAt;
    });
  }, [entries, queuedPathSet, search, sortMode]);

  const canGoUp = currentPath !== rootPath && currentPath.startsWith(rootPath);

  const goUp = () => {
    if (!canGoUp) return;
    const idx = currentPath.lastIndexOf('/');
    const parent = idx > 0 ? currentPath.slice(0, idx) : rootPath;
    setCurrentPath(parent.length < rootPath.length ? rootPath : parent);
  };

  const handleOpenEntry = async (entry: FileEntry) => {
    if (entry.isDirectory) {
      setCurrentPath(entry.path);
      return;
    }
    try {
      const file = new File(entry.uri);
      const canPreview = await File.canPreview(file);
      if (canPreview) {
        await File.preview(file);
        return;
      }
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(entry.uri);
      }
    } catch {
      showToast('No viewer available for this file type');
    }
  };

  const handleDeleteEntryImmediately = (entry: FileEntry) => {
    Alert.alert(
      entry.isDirectory ? 'Delete Folder Permanently?' : 'Delete File Permanently?',
      entry.isDirectory
        ? `"${entry.name}" and all items inside it will be removed immediately.`
        : `"${entry.name}" (${formatBytes(entry.size)}) will be permanently deleted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const previous = entries;
            LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
            setEntries((prev) => prev.filter((item) => item.path !== entry.path));

            try {
              const res = await SwipeVaultNative.deleteFiles([entry.path]);
              if (res.deletedCount > 0) {
                showToast(`Deleted "${entry.name}"`);
                refreshStorage().catch(() => {});
                loadDirectory(currentPath, true).catch(() => {});
              } else {
                LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                setEntries(previous);
                showToast(`Could not delete "${entry.name}"`);
              }
            } catch {
              LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
              setEntries(previous);
              showToast(`Could not delete "${entry.name}"`);
            }
          },
        },
      ]
    );
  };

  const handleEntryMenu = (entry: FileEntry) => {
    Alert.alert(entry.name, `${entry.isDirectory ? `${entry.itemCount} items` : formatBytes(entry.size)}`, [
      {
        text: 'Rename',
        onPress: () => {
          setRenameTarget(entry);
          setRenameValue(entry.name);
        },
      },
      ...(!entry.isDirectory
        ? [
            {
              text: 'Share',
              onPress: async () => {
                if (await Sharing.isAvailableAsync()) {
                  await Sharing.shareAsync(entry.uri);
                }
              },
            },
          ]
        : []),
      {
        text: 'Move to Review Bin',
        onPress: () => {
          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          queueFileForDeletion(entry);
        },
      },
      {
        text: entry.isDirectory ? 'Delete Folder Now' : 'Delete Now',
        style: 'destructive' as const,
        onPress: () => handleDeleteEntryImmediately(entry),
      },
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  };

  const handleCreateFolder = async () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    const ok = await SwipeVaultNative.createFolder(currentPath, trimmed);
    if (ok) {
      showToast(`Created folder "${trimmed}"`);
      setCreateVisible(false);
      setNewFolderName('');
      await loadDirectory(currentPath, true);
    } else {
      showToast('Could not create folder (may already exist)');
    }
  };

  const handleRename = async () => {
    if (!renameTarget) return;
    const trimmed = renameValue.trim();
    if (!trimmed || trimmed === renameTarget.name) {
      setRenameTarget(null);
      return;
    }
    const nextPath = await SwipeVaultNative.renameFile(renameTarget.path, trimmed);
    if (nextPath) {
      showToast(`Renamed to "${trimmed}"`);
      setRenameTarget(null);
      await loadDirectory(currentPath, true);
    } else {
      showToast('Rename failed');
    }
  };

  const iconForEntry = (entry: FileEntry): { name: keyof typeof Ionicons.glyphMap; color: string } => {
    switch (entry.category) {
      case 'folder':
        return { name: 'folder', color: '#F59E0B' };
      case 'image':
        return { name: 'image', color: '#6366F1' };
      case 'video':
        return { name: 'videocam', color: '#EC4899' };
      case 'audio':
        return { name: 'musical-notes', color: '#10B981' };
      case 'document':
        return { name: 'document-text', color: '#0EA5E9' };
      case 'apk':
        return { name: 'cube', color: '#F97316' };
      case 'archive':
        return { name: 'archive', color: '#8B5CF6' };
      default:
        return { name: 'document-outline', color: theme.textMuted };
    }
  };

  const displayPath = currentPath.replace(rootPath, 'Internal Storage') || 'Internal Storage';

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <GlassBackdrop />
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: theme.text }]}>File Manager</Text>
          <Text style={[styles.pathText, { color: theme.textMuted }]} numberOfLines={1}>
            {displayPath}
          </Text>
        </View>
        <View style={styles.headerBtns}>
          {canGoUp && (
            <Pressable
              style={[styles.iconPill, { backgroundColor: theme.surface, borderColor: theme.border }]}
              onPress={goUp}
            >
              <Ionicons name="arrow-up" size={18} color={theme.text} />
            </Pressable>
          )}
          <Pressable
            style={[styles.iconPill, { backgroundColor: theme.primary, borderColor: theme.primary }]}
            onPress={() => setCreateVisible(true)}
          >
            <Ionicons name="folder-open" size={16} color="#FFFFFF" />
            <Text style={styles.newFolderLabel}>+ Folder</Text>
          </Pressable>
        </View>
      </View>

      {/* Search + Sort Bar */}
      <View style={styles.searchRow}>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Ionicons name="search" size={16} color={theme.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search files & folders..."
            placeholderTextColor={theme.textMuted}
            style={[styles.searchInput, { color: theme.text }]}
          />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={16} color={theme.textMuted} />
            </Pressable>
          )}
        </View>

        <Pressable
          style={[styles.sortBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          onPress={() =>
            setSortMode((m) => (m === 'date' ? 'size' : m === 'size' ? 'name' : 'date'))
          }
        >
          <Ionicons name="swap-vertical" size={15} color={theme.primary} />
          <Text style={[styles.sortText, { color: theme.text }]}>
            {sortMode === 'date' ? 'Recent' : sortMode === 'size' ? 'Size' : 'A-Z'}
          </Text>
        </Pressable>
      </View>

      {/* Quick Storage Shortcuts */}
      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.quickStrip}
        >
          {QUICK_FOLDERS.map((qf) => {
            const target = `${rootPath}${qf.subPath}`;
            const active = currentPath === target;
            return (
              <Pressable
                key={qf.label}
                style={[
                  styles.quickChip,
                  {
                    backgroundColor: active ? theme.primary : theme.surface,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
                onPress={() => setCurrentPath(target)}
              >
                <Ionicons
                  name={qf.icon}
                  size={14}
                  color={active ? '#FFFFFF' : theme.textSecondary}
                />
                <Text
                  style={[
                    styles.quickLabel,
                    { color: active ? '#FFFFFF' : theme.textSecondary },
                  ]}
                >
                  {qf.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* All-Files Access Gate on Android 11+ */}
      {Platform.OS === 'android' && SwipeVaultNative.isAvailable() && !allFilesAccess ? (
        <View style={styles.contentPad}>
          <View
            style={[
              styles.permissionBox,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={[styles.permIcon, { backgroundColor: theme.warningSoft }]}>
              <Ionicons name="folder-open" size={32} color={theme.warning} />
            </View>
            <Text style={[styles.permTitle, { color: theme.text }]}>
              Enable Full File Manager Access
            </Text>
            <Text style={[styles.permSub, { color: theme.textSecondary }]}>
              Grant Android “All Files Access” so SwipeVault can browse DCIM, Downloads, Documents,
              APKs, ZIPs, empty folders, and clean junk offline.
            </Text>
            <Pressable
              style={[styles.permBtn, { backgroundColor: theme.primary }]}
              onPress={() => SwipeVaultNative.requestAllFilesAccess()}
            >
              <Ionicons name="key-outline" size={18} color="#FFFFFF" />
              <Text style={styles.permBtnText}>Grant All-Files Access</Text>
            </Pressable>
          </View>

          {albums.length > 0 && (
            <View style={{ marginTop: 18, gap: 10 }}>
              <Text style={[styles.albumsHeader, { color: theme.text }]}>
                Media Albums ({albums.length})
              </Text>
              {albums.slice(0, 8).map((album) => (
                <View
                  key={album.id}
                  style={[
                    styles.entryRow,
                    { backgroundColor: theme.surface, borderColor: theme.border },
                  ]}
                >
                  <View style={[styles.entryIcon, { backgroundColor: theme.primarySoft }]}>
                    <Ionicons name="images" size={18} color={theme.primary} />
                  </View>
                  <Text style={[styles.entryName, { color: theme.text }]}>{album.title}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      ) : loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.primary} />
        </View>
      ) : (
        <FlatList
          data={filteredEntries}
          keyExtractor={(item) => item.path}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="folder-open-outline" size={40} color={theme.textMuted} />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                {SwipeVaultNative.isAvailable()
                  ? 'Folder is Empty'
                  : 'Native Android File Explorer'}
              </Text>
              <Text style={[styles.emptySub, { color: theme.textMuted }]}>
                {SwipeVaultNative.isAvailable()
                  ? 'No visible files or subfolders here.'
                  : 'Run the Android development build (`npm run android`) to browse full device storage offline.'}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const ic = iconForEntry(item);
            return (
              <Pressable
                style={[
                  styles.entryRow,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
                onPress={() => handleOpenEntry(item)}
                onLongPress={() => handleEntryMenu(item)}
              >
                <View style={[styles.entryIcon, { backgroundColor: `${ic.color}20` }]}>
                  <Ionicons name={ic.name} size={20} color={ic.color} />
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={[styles.entryName, { color: theme.text }]} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={[styles.entryMeta, { color: theme.textMuted }]}>
                    {item.isDirectory
                      ? `${item.itemCount} item${item.itemCount === 1 ? '' : 's'}`
                      : formatBytes(item.size)}{' '}
                    • {formatRelativeDate(item.modifiedAt)}
                  </Text>
                </View>

                <Pressable
                  style={styles.moreBtn}
                  onPress={() => handleEntryMenu(item)}
                  hitSlop={8}
                >
                  <Ionicons name="ellipsis-vertical" size={18} color={theme.textMuted} />
                </Pressable>
              </Pressable>
            );
          }}
        />
      )}

      {/* Create Folder Modal */}
      <Modal visible={createVisible} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.text }]}>New Folder</Text>
            <TextInput
              value={newFolderName}
              onChangeText={setNewFolderName}
              placeholder="Folder name"
              placeholderTextColor={theme.textMuted}
              autoFocus
              style={[
                styles.modalInput,
                {
                  color: theme.text,
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                },
              ]}
            />
            <View style={styles.modalActions}>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: theme.surfaceElevated }]}
                onPress={() => {
                  setCreateVisible(false);
                  setNewFolderName('');
                }}
              >
                <Text style={[styles.modalBtnText, { color: theme.text }]}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: theme.primary }]}
                onPress={handleCreateFolder}
              >
                <Text style={[styles.modalBtnText, { color: '#FFFFFF' }]}>Create</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Rename Modal */}
      <Modal visible={renameTarget !== null} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.text }]}>Rename Item</Text>
            <TextInput
              value={renameValue}
              onChangeText={setRenameValue}
              placeholder="New name"
              placeholderTextColor={theme.textMuted}
              autoFocus
              style={[
                styles.modalInput,
                {
                  color: theme.text,
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                },
              ]}
            />
            <View style={styles.modalActions}>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: theme.surfaceElevated }]}
                onPress={() => setRenameTarget(null)}
              >
                <Text style={[styles.modalBtnText, { color: theme.text }]}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.modalBtn, { backgroundColor: theme.primary }]}
                onPress={handleRename}
              >
                <Text style={[styles.modalBtnText, { color: '#FFFFFF' }]}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 10,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  pathText: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
    maxWidth: 210,
  },
  headerBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  newFolderLabel: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 8,
    marginBottom: 10,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
  },
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 42,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  sortText: {
    fontSize: 12,
    fontWeight: '700',
  },
  quickStrip: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 8,
  },
  quickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  quickLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  contentPad: {
    padding: 16,
  },
  permissionBox: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 22,
    alignItems: 'center',
    gap: 12,
  },
  permIcon: {
    width: 66,
    height: 66,
    borderRadius: 33,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permTitle: {
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  permSub: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  permBtn: {
    width: '100%',
    height: 48,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  permBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  albumsHeader: {
    fontSize: 15,
    fontWeight: '800',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 8,
  },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  entryIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryName: {
    fontSize: 14,
    fontWeight: '700',
  },
  entryMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  moreBtn: {
    padding: 6,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 56,
    paddingHorizontal: 28,
    gap: 10,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 14,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  modalInput: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  modalBtn: {
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
  },
  modalBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
});
