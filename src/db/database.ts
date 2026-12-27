import { Platform } from 'react-native';
import * as SQLite from 'expo-sqlite';
import {
  AppSettings,
  CleanupRecord,
  DEFAULT_SETTINGS,
  MediaFlags,
  ReviewBinItem,
  VaultItem,
} from '@/types/media';

let dbInstance: SQLite.SQLiteDatabase | null = null;

// In-memory fallback when previewing on web without WASM sqlite worker
const webFlags = new Map<string, MediaFlags>();
const webBin = new Map<string, ReviewBinItem>();
const webHistory: CleanupRecord[] = [];
const webVault = new Map<string, VaultItem>();
let webSettings: AppSettings = { ...DEFAULT_SETTINGS };

async function getDb(): Promise<SQLite.SQLiteDatabase | null> {
  if (Platform.OS === 'web') return null;
  if (dbInstance) return dbInstance;
  dbInstance = await SQLite.openDatabaseAsync('swipevault.db');
  await dbInstance.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS media_flags (
      asset_id TEXT PRIMARY KEY NOT NULL,
      uri TEXT NOT NULL,
      filename TEXT NOT NULL,
      media_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      liked INTEGER NOT NULL DEFAULT 0,
      bookmarked INTEGER NOT NULL DEFAULT 0,
      kept INTEGER NOT NULL DEFAULT 0,
      saved_album TEXT,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS review_bin (
      id TEXT PRIMARY KEY NOT NULL,
      source TEXT NOT NULL,
      uri TEXT NOT NULL,
      file_path TEXT,
      filename TEXT NOT NULL,
      media_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      width INTEGER NOT NULL DEFAULT 0,
      height INTEGER NOT NULL DEFAULT 0,
      duration REAL NOT NULL DEFAULT 0,
      queued_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cleanup_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      files_deleted INTEGER NOT NULL,
      bytes_freed INTEGER NOT NULL,
      category TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS vault_items (
      id TEXT PRIMARY KEY NOT NULL,
      original_asset_id TEXT,
      filename TEXT NOT NULL,
      media_type TEXT NOT NULL,
      vault_uri TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      added_at INTEGER NOT NULL
    );
  `);
  return dbInstance;
}

export async function initDatabase(): Promise<void> {
  await getDb();
}

export async function loadAllFlags(): Promise<Record<string, MediaFlags>> {
  const db = await getDb();
  if (!db) {
    return Object.fromEntries(webFlags.entries());
  }
  const rows = await db.getAllAsync<{
    asset_id: string;
    uri: string;
    filename: string;
    media_type: 'image' | 'video';
    size_bytes: number;
    liked: number;
    bookmarked: number;
    kept: number;
    saved_album: string | null;
    updated_at: number;
  }>('SELECT * FROM media_flags ORDER BY updated_at DESC');

  const result: Record<string, MediaFlags> = {};
  for (const row of rows) {
    result[row.asset_id] = {
      assetId: row.asset_id,
      uri: row.uri,
      filename: row.filename,
      mediaType: row.media_type,
      sizeBytes: row.size_bytes,
      liked: row.liked === 1,
      bookmarked: row.bookmarked === 1,
      kept: row.kept === 1,
      savedAlbum: row.saved_album,
      updatedAt: row.updated_at,
    };
  }
  return result;
}

export async function upsertMediaFlags(flag: MediaFlags): Promise<void> {
  const db = await getDb();
  if (!db) {
    webFlags.set(flag.assetId, flag);
    return;
  }
  await db.runAsync(
    `INSERT INTO media_flags (asset_id, uri, filename, media_type, size_bytes, liked, bookmarked, kept, saved_album, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(asset_id) DO UPDATE SET
       uri = excluded.uri,
       filename = excluded.filename,
       media_type = excluded.media_type,
       size_bytes = excluded.size_bytes,
       liked = excluded.liked,
       bookmarked = excluded.bookmarked,
       kept = excluded.kept,
       saved_album = excluded.saved_album,
       updated_at = excluded.updated_at`,
    flag.assetId,
    flag.uri,
    flag.filename,
    flag.mediaType,
    flag.sizeBytes,
    flag.liked ? 1 : 0,
    flag.bookmarked ? 1 : 0,
    flag.kept ? 1 : 0,
    flag.savedAlbum,
    flag.updatedAt
  );
}

export async function deleteMediaFlags(assetIds: string[]): Promise<void> {
  if (assetIds.length === 0) return;
  const db = await getDb();
  if (!db) {
    for (const id of assetIds) webFlags.delete(id);
    return;
  }
  const placeholders = assetIds.map(() => '?').join(',');
  await db.runAsync(`DELETE FROM media_flags WHERE asset_id IN (${placeholders})`, ...assetIds);
}

export async function loadReviewBin(): Promise<ReviewBinItem[]> {
  const db = await getDb();
  if (!db) {
    return Array.from(webBin.values()).sort((a, b) => b.queuedAt - a.queuedAt);
  }
  const rows = await db.getAllAsync<{
    id: string;
    source: 'media' | 'filesystem';
    uri: string;
    file_path: string | null;
    filename: string;
    media_type: 'image' | 'video' | 'file';
    size_bytes: number;
    width: number;
    height: number;
    duration: number;
    queued_at: number;
  }>('SELECT * FROM review_bin ORDER BY queued_at DESC');

  return rows.map((row) => ({
    id: row.id,
    source: row.source,
    uri: row.uri,
    filePath: row.file_path,
    filename: row.filename,
    mediaType: row.media_type,
    sizeBytes: row.size_bytes,
    width: row.width,
    height: row.height,
    duration: row.duration,
    queuedAt: row.queued_at,
  }));
}

export async function upsertReviewBinItem(item: ReviewBinItem): Promise<void> {
  const db = await getDb();
  if (!db) {
    webBin.set(item.id, item);
    return;
  }
  await db.runAsync(
    `INSERT OR REPLACE INTO review_bin (id, source, uri, file_path, filename, media_type, size_bytes, width, height, duration, queued_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    item.id,
    item.source,
    item.uri,
    item.filePath,
    item.filename,
    item.mediaType,
    item.sizeBytes,
    item.width,
    item.height,
    item.duration,
    item.queuedAt
  );
}

export async function removeReviewBinItems(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await getDb();
  if (!db) {
    for (const id of ids) webBin.delete(id);
    return;
  }
  const placeholders = ids.map(() => '?').join(',');
  await db.runAsync(`DELETE FROM review_bin WHERE id IN (${placeholders})`, ...ids);
}

export async function clearAllReviewBin(): Promise<void> {
  const db = await getDb();
  if (!db) {
    webBin.clear();
    return;
  }
  await db.runAsync('DELETE FROM review_bin');
}

export async function loadCleanupHistory(limit = 30): Promise<CleanupRecord[]> {
  const db = await getDb();
  if (!db) {
    return webHistory.slice(0, limit);
  }
  const rows = await db.getAllAsync<{
    id: number;
    files_deleted: number;
    bytes_freed: number;
    category: string;
    created_at: number;
  }>('SELECT * FROM cleanup_history ORDER BY created_at DESC LIMIT ?', limit);

  return rows.map((row) => ({
    id: row.id,
    filesDeleted: row.files_deleted,
    bytesFreed: row.bytes_freed,
    category: row.category,
    createdAt: row.created_at,
  }));
}

export async function loadTotalReclaimedBytes(): Promise<number> {
  const db = await getDb();
  if (!db) {
    return webHistory.reduce((acc, r) => acc + r.bytesFreed, 0);
  }
  const row = await db.getFirstAsync<{ total: number | null }>(
    'SELECT COALESCE(SUM(bytes_freed), 0) AS total FROM cleanup_history'
  );
  return row?.total ?? 0;
}

export async function recordCleanupEvent(
  filesDeleted: number,
  bytesFreed: number,
  category: string
): Promise<CleanupRecord> {
  const createdAt = Date.now();
  const db = await getDb();
  if (!db) {
    const rec: CleanupRecord = {
      id: createdAt,
      filesDeleted,
      bytesFreed,
      category,
      createdAt,
    };
    webHistory.unshift(rec);
    return rec;
  }
  const result = await db.runAsync(
    'INSERT INTO cleanup_history (files_deleted, bytes_freed, category, created_at) VALUES (?, ?, ?, ?)',
    filesDeleted,
    bytesFreed,
    category,
    createdAt
  );
  return {
    id: result.lastInsertRowId,
    filesDeleted,
    bytesFreed,
    category,
    createdAt,
  };
}

export async function loadSettings(): Promise<AppSettings> {
  const db = await getDb();
  if (!db) return { ...webSettings };
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM app_settings'
  );
  const merged: AppSettings = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.value);
      if (row.key in merged) {
        (merged as unknown as Record<string, unknown>)[row.key] = parsed;
      }
    } catch {
      // ignore malformed setting
    }
  }
  return merged;
}

export async function saveSetting<K extends keyof AppSettings>(
  key: K,
  value: AppSettings[K]
): Promise<void> {
  const db = await getDb();
  if (!db) {
    webSettings = { ...webSettings, [key]: value };
    return;
  }
  await db.runAsync(
    'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
    key,
    JSON.stringify(value)
  );
}

export async function loadVaultItems(): Promise<VaultItem[]> {
  const db = await getDb();
  if (!db) {
    return Array.from(webVault.values()).sort((a, b) => b.addedAt - a.addedAt);
  }
  const rows = await db.getAllAsync<{
    id: string;
    original_asset_id: string | null;
    filename: string;
    media_type: 'image' | 'video';
    vault_uri: string;
    size_bytes: number;
    added_at: number;
  }>('SELECT * FROM vault_items ORDER BY added_at DESC');

  return rows.map((row) => ({
    id: row.id,
    originalAssetId: row.original_asset_id,
    filename: row.filename,
    mediaType: row.media_type,
    vaultUri: row.vault_uri,
    sizeBytes: row.size_bytes,
    addedAt: row.added_at,
  }));
}

export async function insertVaultItem(item: VaultItem): Promise<void> {
  const db = await getDb();
  if (!db) {
    webVault.set(item.id, item);
    return;
  }
  await db.runAsync(
    `INSERT OR REPLACE INTO vault_items (id, original_asset_id, filename, media_type, vault_uri, size_bytes, added_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    item.id,
    item.originalAssetId,
    item.filename,
    item.mediaType,
    item.vaultUri,
    item.sizeBytes,
    item.addedAt
  );
}

export async function deleteVaultItemRecord(id: string): Promise<void> {
  const db = await getDb();
  if (!db) {
    webVault.delete(id);
    return;
  }
  await db.runAsync('DELETE FROM vault_items WHERE id = ?', id);
}
