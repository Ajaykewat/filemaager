export type DiagnosticLevel = 'INFO' | 'WARN' | 'ERROR';

const MAX_LOG_ENTRIES = 55;
const MAX_LINE_CHARS = 240;

const logRingBuffer: string[] = [];
let consoleHookInstalled = false;

function formatNow(): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function serializeArg(arg: unknown): string {
  if (typeof arg === 'string') return arg;
  if (arg instanceof Error) return `${arg.name}: ${arg.message}`;
  try {
    return JSON.stringify(arg);
  } catch {
    return String(arg);
  }
}

/**
 * Adds a concise, non-PII runtime breadcrumb to the in-memory ring buffer
 * attached to user-submitted issue reports.
 */
export function addDiagnosticLog(level: DiagnosticLevel, message: string): void {
  const clean = message.replace(/\s+/g, ' ').trim().slice(0, MAX_LINE_CHARS);
  if (!clean) return;
  const line = `[${formatNow()}][${level}] ${clean}`;
  logRingBuffer.push(line);
  if (logRingBuffer.length > MAX_LOG_ENTRIES) {
    logRingBuffer.shift();
  }
}

export function getDiagnosticLogs(): string[] {
  return [...logRingBuffer];
}

/**
 * Installs a lightweight console.warn / console.error tee once at app startup
 * so runtime warnings and errors are automatically captured when a user shakes
 * their phone to report an issue.
 */
export function installDiagnosticLogCapture(): void {
  if (consoleHookInstalled) return;
  consoleHookInstalled = true;

  const origWarn = console.warn;
  const origError = console.error;

  console.warn = (...args: unknown[]) => {
    try {
      const msg = args.map(serializeArg).join(' ');
      addDiagnosticLog('WARN', msg);
    } catch {
      // ignore logger errors
    }
    origWarn.apply(console, args);
  };

  console.error = (...args: unknown[]) => {
    try {
      const msg = args.map(serializeArg).join(' ');
      addDiagnosticLog('ERROR', msg);
    } catch {
      // ignore logger errors
    }
    origError.apply(console, args);
  };

  addDiagnosticLog('INFO', 'SwipeVault diagnostic log capture initialized');
}
