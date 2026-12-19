/**
 * Section 7 — Working State & Failure State Model
 * Ensures only one compact thin-outlined task card displays at a time,
 * progress moves only during real work, and failures carry one plain message.
 */

export type TaskPhase = 'working' | 'error' | 'complete';

export interface ActiveTaskCardState {
  id: string;
  title: string;
  status: string;
  phase: TaskPhase;
  /** Progress 0..100 when genuinely measurable, or null for real indeterminate work */
  progress: number | null;
  startedAt: number;
  failedReason?: string;
}

export function formatElapsedTime(startedAtMs: number, nowMs = Date.now()): string {
  const totalSec = Math.max(0, Math.floor((nowMs - startedAtMs) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function createFailureTask(title: string, plainReason: string): ActiveTaskCardState {
  return {
    id: `err-${Date.now()}`,
    title: title.trim() || 'Error',
    status: plainReason.trim() || 'An unexpected error occurred.',
    phase: 'error',
    progress: null,
    startedAt: Date.now(),
    failedReason: plainReason.trim(),
  };
}
