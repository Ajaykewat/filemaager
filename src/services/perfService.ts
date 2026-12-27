import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { Observe, type ObserveAttributes } from 'expo-observe';
import { isFirebaseActive, logAnalyticsEvent } from '@/services/firebaseService';

export interface PerfMetricEntry {
  id: string;
  name: string;
  durationMs: number;
  recordedAt: number;
  attributes?: Record<string, string | number | boolean>;
}

const recentMetrics: PerfMetricEntry[] = [];
const APP_JS_LOAD_START = Date.now();
let bootToInteractiveMs: number | null = null;

function pushLocalMetric(entry: PerfMetricEntry) {
  recentMetrics.unshift(entry);
  if (recentMetrics.length > 25) {
    recentMetrics.length = 25;
  }
}

export function getAppJsStartTime(): number {
  return APP_JS_LOAD_START;
}

export function getRecentPerfMetrics(): PerfMetricEntry[] {
  return [...recentMetrics];
}

export function getBootToInteractiveMs(): number | null {
  return bootToInteractiveMs;
}

/**
 * Records a completed duration into local telemetry, EAS Observe, and Firebase Analytics.
 */
export function recordTimingMetric(
  name: string,
  durationMs: number,
  attributes?: Record<string, string | number | boolean>
): void {
  const rounded = Math.max(0, Math.round(durationMs));
  if (name === 'app.boot_to_interactive' && bootToInteractiveMs === null) {
    bootToInteractiveMs = rounded;
  }

  pushLocalMetric({
    id: `${name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    durationMs: rounded,
    recordedAt: Date.now(),
    attributes,
  });

  if (Platform.OS === 'web') return;

  try {
    const observeAttrs: ObserveAttributes = {
      durationMs: rounded,
      variant: String(Constants.expoConfig?.extra?.appVariant ?? 'development'),
      ...(attributes ?? {}),
    };
    Observe.logEvent(`perf.${name}`, {
      attributes: observeAttrs,
      displayName: `${name} (${rounded} ms)`,
    });
  } catch {
    // non-fatal if native Observe module unavailable
  }
}

/**
 * Wraps any async operation in BOTH a native Firebase Performance Trace
 * and an EAS Observe custom performance event, plus local telemetry.
 */
export async function measurePerformance<T>(
  traceName: string,
  operation: () => Promise<T>,
  attributes?: Record<string, string | number | boolean>
): Promise<T> {
  const start = Date.now();
  let fbTrace: {
    putAttribute: (k: string, v: string) => void;
    putMetric: (k: string, v: number) => void;
    stop: () => void;
  } | null = null;

  if (Platform.OS !== 'web' && isFirebaseActive()) {
    try {
      const perfMod = await import('@react-native-firebase/perf');
      const perf = perfMod.getPerformance();
      const safeName = traceName.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 96);
      const t = perfMod.trace(perf, safeName);
      if (attributes) {
        for (const [k, v] of Object.entries(attributes)) {
          t.putAttribute(k.slice(0, 38), String(v).slice(0, 96));
        }
      }
      t.start();
      fbTrace = t;
    } catch {
      fbTrace = null;
    }
  }

  try {
    const result = await operation();
    const durationMs = Date.now() - start;
    if (fbTrace) {
      try {
        fbTrace.putMetric('duration_ms', durationMs);
        fbTrace.stop();
      } catch {
        // ignore
      }
    }
    recordTimingMetric(traceName, durationMs, { ...(attributes ?? {}), ok: true });
    return result;
  } catch (err) {
    const durationMs = Date.now() - start;
    if (fbTrace) {
      try {
        fbTrace.putAttribute('error', 'true');
        fbTrace.stop();
      } catch {
        // ignore
      }
    }
    recordTimingMetric(traceName, durationMs, { ...(attributes ?? {}), ok: false });
    throw err;
  }
}

/**
 * Triggers a synthetic custom trace + event so developers and testers can verify
 * Firebase Performance Monitoring & EAS Observe live in their dashboards.
 */
export async function runPerformanceBenchmarkPing(): Promise<{
  durationMs: number;
  firebasePerfSent: boolean;
  observeSent: boolean;
}> {
  const start = Date.now();
  let firebasePerfSent = false;
  let observeSent = false;

  await measurePerformance(
    'benchmark_perf_ping',
    async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
      firebasePerfSent = isFirebaseActive() && Platform.OS !== 'web';
    },
    {
      source: 'perf_lab',
      version: String(Constants.expoConfig?.version ?? '1.0.0'),
    }
  );

  try {
    if (Platform.OS !== 'web') {
      await Observe.dispatchEvents();
      observeSent = true;
    }
  } catch {
    observeSent = false;
  }

  await logAnalyticsEvent('swipevault_perf_benchmark', {
    duration_ms: Date.now() - start,
    variant: String(Constants.expoConfig?.extra?.appVariant ?? 'beta'),
  });

  return {
    durationMs: Date.now() - start,
    firebasePerfSent,
    observeSent,
  };
}

/**
 * Lets remote internal testers submit direct ratings & bug notes straight into
 * EAS Observe Feedback + Firebase Analytics — zero backend required ($0 free).
 */
export async function submitTesterFeedback(
  rating: number,
  message: string
): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const clampedRating = Math.max(1, Math.min(5, Math.round(rating)));
  const cleanMessage = message.trim().slice(0, 1000);

  try {
    Observe.reportFeedback({
      id: 'internal_tester_feedback',
      rating: clampedRating,
      scale: { min: 1, max: 5 },
      message: cleanMessage || `Tester rated build ${clampedRating}/5`,
      attributes: {
        variant: String(Constants.expoConfig?.extra?.appVariant ?? 'preview'),
        version: String(Constants.expoConfig?.version ?? '1.0.0'),
        platform: Platform.OS,
      },
    });
    await Observe.dispatchEvents().catch(() => {});
  } catch {
    // fallback to analytics below
  }

  await logAnalyticsEvent('internal_tester_feedback', {
    rating: clampedRating,
    has_note: cleanMessage.length > 0,
    variant: String(Constants.expoConfig?.extra?.appVariant ?? 'preview'),
  });

  return true;
}
