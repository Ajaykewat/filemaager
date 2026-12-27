import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { Observe } from 'expo-observe';
import {
  isFirebaseActive,
  logAnalyticsEvent,
  recordCrashlyticsError,
} from '@/services/firebaseService';
import { addDiagnosticLog } from '@/services/diagnosticLogger';

export type IssueCategory =
  | 'ui_glitch'
  | 'crash_freeze'
  | 'media_swipe'
  | 'folders'
  | 'widget'
  | 'other';

export interface IssueReportPayload {
  category: IssueCategory;
  comment: string;
  screenRoute: string;
  screenshotDataUri: string | null;
  includeScreenshot: boolean;
  logs: string[];
  storageFreeBytes: number;
  storageUsedPercent: number;
}

export interface IssueReportResult {
  firestoreSaved: boolean;
  crashlyticsSaved: boolean;
  observeSaved: boolean;
  reportId: string | null;
  errorHint?: string;
}

const MAX_SCREENSHOT_DATA_URI_CHARS = 440_000;
const MAX_REPORTS_PER_HOUR = 5;
const ONE_HOUR_MS = 60 * 60 * 1000;
const recentSubmissionTimestamps: number[] = [];

type OpenTriggerListener = () => void;
const openListeners = new Set<OpenTriggerListener>();

export function subscribeIssueReportTrigger(listener: OpenTriggerListener): () => void {
  openListeners.add(listener);
  return () => {
    openListeners.delete(listener);
  };
}

/**
 * Opens the Shake-to-Report modal programmatically (e.g. from Settings -> Report an Issue),
 * capturing the current screen internally right before the modal appears.
 */
export function triggerIssueReportModal(): void {
  for (const listener of openListeners) {
    listener();
  }
}

function normalizeVariant(raw: unknown): 'development' | 'preview' | 'production' {
  const s = String(raw ?? 'development').toLowerCase();
  if (s === 'production' || s === 'preview') return s;
  return 'development';
}

function normalizePlatform(): 'android' | 'ios' | 'web' {
  if (Platform.OS === 'android') return 'android';
  if (Platform.OS === 'ios') return 'ios';
  return 'web';
}

async function submitToFirestoreRest(doc: {
  category: IssueCategory;
  comment: string;
  screenRoute: string;
  appVersion: string;
  appVariant: 'development' | 'preview' | 'production';
  platform: 'android' | 'ios' | 'web';
  osVersion: string;
  storageFreeBytes: number;
  storageUsedPercent: number;
  hasScreenshot: boolean;
  screenshotDataUri: string;
  logs: string[];
  createdAtMs: number;
}): Promise<{ ok: boolean; docId: string | null; errorHint?: string }> {
  if (Platform.OS === 'web' || !isFirebaseActive()) {
    return { ok: false, docId: null, errorHint: 'Firebase not linked in this build' };
  }

  try {
    const appMod = await import('@react-native-firebase/app');
    if (appMod.getApps().length === 0) {
      return { ok: false, docId: null, errorHint: 'Firebase app not initialized' };
    }
    const opts = appMod.getApp().options;
    const projectId = opts.projectId;
    const apiKey = opts.apiKey;
    if (!projectId || !apiKey) {
      return { ok: false, docId: null, errorHint: 'Missing Firebase projectId or apiKey' };
    }

    const docIdSeed = `rep_${doc.createdAtMs}_${Math.random().toString(36).slice(2, 8)}`;
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/(default)/documents/bug_reports?documentId=${encodeURIComponent(
      docIdSeed
    )}&key=${encodeURIComponent(apiKey)}`;

    const body = {
      fields: {
        category: { stringValue: doc.category },
        comment: { stringValue: doc.comment },
        screenRoute: { stringValue: doc.screenRoute },
        appVersion: { stringValue: doc.appVersion },
        appVariant: { stringValue: doc.appVariant },
        platform: { stringValue: doc.platform },
        osVersion: { stringValue: doc.osVersion },
        storageFreeBytes: { integerValue: String(Math.max(0, Math.round(doc.storageFreeBytes))) },
        storageUsedPercent: {
          integerValue: String(Math.min(100, Math.max(0, Math.round(doc.storageUsedPercent)))),
        },
        hasScreenshot: { booleanValue: doc.hasScreenshot },
        screenshotDataUri: { stringValue: doc.screenshotDataUri },
        logs: {
          arrayValue: {
            values: doc.logs.slice(-60).map((line) => ({ stringValue: line.slice(0, 260) })),
          },
        },
        createdAtMs: { integerValue: String(doc.createdAtMs) },
      },
    };

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      return {
        ok: false,
        docId: null,
        errorHint: `Firestore HTTP ${response.status}${errText ? `: ${errText.slice(0, 120)}` : ''}`,
      };
    }

    const json = (await response.json().catch(() => ({}))) as { name?: string };
    const docId = json.name ? json.name.split('/').pop() ?? null : null;
    return { ok: true, docId };
  } catch (err) {
    return {
      ok: false,
      docId: null,
      errorHint: err instanceof Error ? err.message : 'Network error submitting to Firestore',
    };
  }
}

/**
 * Submits a user issue report (comment + internal screenshot + diagnostic logs + screen route)
 * across 3 free channels:
 * 1) Cloud Firestore (`bug_reports` collection — stores screenshot + full logs + comment for $0)
 * 2) Firebase Crashlytics (records issue + recent logs as breadcrumbs)
 * 3) EAS Observe Feedback + Firebase Analytics
 */
export async function submitUserIssueReport(
  payload: IssueReportPayload
): Promise<IssueReportResult> {
  const now = Date.now();
  while (recentSubmissionTimestamps.length > 0 && now - recentSubmissionTimestamps[0] > ONE_HOUR_MS) {
    recentSubmissionTimestamps.shift();
  }
  if (recentSubmissionTimestamps.length >= MAX_REPORTS_PER_HOUR) {
    return {
      firestoreSaved: false,
      crashlyticsSaved: false,
      observeSaved: false,
      reportId: null,
      errorHint: 'Rate limit reached (max 5 reports/hour per device to protect free quota).',
    };
  }
  recentSubmissionTimestamps.push(now);

  const comment = payload.comment.trim().slice(0, 2000);
  const screenRoute = (payload.screenRoute || '/').slice(0, 200);
  const appVersion = String(Constants.expoConfig?.version ?? '1.0.0').slice(0, 32);
  const appVariant = normalizeVariant(Constants.expoConfig?.extra?.appVariant);
  const platform = normalizePlatform();
  const osVersion = String(Platform.Version ?? '').slice(0, 64);
  const createdAtMs = Date.now();

  const rawUri = (payload.includeScreenshot ? payload.screenshotDataUri ?? '' : '').replace(
    /^data:image\/jpg;base64,/,
    'data:image/jpeg;base64,'
  );
  const validScreenshot =
    rawUri.startsWith('data:image/jpeg;base64,') &&
    rawUri.length <= MAX_SCREENSHOT_DATA_URI_CHARS;

  const screenshotDataUri = validScreenshot ? rawUri : '';
  const hasScreenshot = validScreenshot;
  const safeLogs = payload.logs.slice(-60);

  addDiagnosticLog('INFO', `Submitting user issue (${payload.category}) on ${screenRoute}`);

  // 1. Cloud Firestore (comment + full logs + compressed internal screenshot)
  const fsResult = await submitToFirestoreRest({
    category: payload.category,
    comment,
    screenRoute,
    appVersion,
    appVariant,
    platform,
    osVersion,
    storageFreeBytes: payload.storageFreeBytes,
    storageUsedPercent: payload.storageUsedPercent,
    hasScreenshot,
    screenshotDataUri,
    logs: safeLogs,
    createdAtMs,
  });

  // 2. Firebase Crashlytics (breadcrumbs + non-fatal report for instant developer visibility)
  let crashlyticsSaved = false;
  if (Platform.OS !== 'web' && isFirebaseActive()) {
    try {
      const logTail = safeLogs.slice(-12).join(' | ').slice(0, 900);
      await recordCrashlyticsError(
        new Error(`[UserIssue:${payload.category}] ${comment.slice(0, 140)}`),
        `Route=${screenRoute} HasShot=${hasScreenshot} Logs=${logTail}`
      );
      crashlyticsSaved = true;
    } catch {
      crashlyticsSaved = false;
    }
  }

  // 3. EAS Observe Feedback + Analytics
  let observeSaved = false;
  if (Platform.OS !== 'web') {
    try {
      Observe.reportFeedback({
        id: `issue_${payload.category}`,
        message: `[${screenRoute}] ${comment}`,
        attributes: {
          category: payload.category,
          screenRoute,
          appVersion,
          appVariant,
          hasScreenshot,
          firestoreDocId: fsResult.docId ?? 'none',
          logCount: safeLogs.length,
        },
      });
      await Observe.dispatchEvents().catch(() => {});
      observeSaved = true;
    } catch {
      observeSaved = false;
    }
  }

  await logAnalyticsEvent('user_issue_reported', {
    category: payload.category,
    screen: screenRoute,
    has_screenshot: hasScreenshot,
    firestore_ok: fsResult.ok,
  });

  return {
    firestoreSaved: fsResult.ok,
    crashlyticsSaved,
    observeSaved,
    reportId: fsResult.docId,
    errorHint: fsResult.errorHint,
  };
}
