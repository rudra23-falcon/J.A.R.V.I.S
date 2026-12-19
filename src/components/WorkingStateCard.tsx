import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  formatElapsedTime,
  type ActiveTaskCardState,
} from '../modules/workingState';
import type { WeatherSnapshot } from '../modules/timeAndWeather';

interface TaskStatusCardProps {
  task: ActiveTaskCardState;
  onDismiss?: () => void;
  onRetry?: () => void;
}

/**
 * Section 7 — Single thin-outlined task/failure card in the classic JARVIS blue palette.
 * Only one card displays at a time. Progress bar moves only during real work.
 */
export function TaskStatusCard({ task, onDismiss, onRetry }: TaskStatusCardProps) {
  const isError = task.phase === 'error';
  const isWorking = task.phase === 'working';

  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      className={`w-[min(88vw,340px)] px-3.5 py-2.5 bg-[#010409]/94 border transition-colors ${
        isError
          ? 'border-[#e06c75]/55 text-[#f5d5d8]'
          : 'border-[#00CFFF]/38 text-[#EAFBFF]'
      }`}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <p
            className={`text-[10px] font-mono uppercase tracking-[0.2em] ${
              isError ? 'text-[#f09ca3]' : 'text-[#00CFFF]'
            }`}
          >
            {task.title}
          </p>
          <p className="mt-1 text-xs leading-snug text-[#A8E8FF]/90">
            {task.status}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isError && onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="px-2 py-0.5 border border-[#e06c75]/45 text-[9px] font-mono uppercase tracking-[0.14em] text-[#f5d5d8] hover:border-[#f09ca3] cursor-pointer transition-colors"
            >
              Retry
            </button>
          )}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss status card"
              className="p-0.5 text-[#7ab8d6] hover:text-[#EAFBFF] cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Thin progress bar: moves ONLY during real work */}
      <div className="mt-2 h-[1px] w-full bg-[#020B18] overflow-hidden">
        {isWorking ? (
          typeof task.progress === 'number' ? (
            <div
              className="h-full bg-[#00CFFF] transition-all duration-300"
              style={{ width: `${Math.max(4, Math.min(100, task.progress))}%` }}
            />
          ) : (
            <div className="h-full w-1/3 bg-[#00CFFF] jarvis-progress-indeterminate" />
          )
        ) : (
          <div
            className={`h-full w-full ${
              isError ? 'bg-[#e06c75]/75' : 'bg-[#00A6FF]/70'
            }`}
          />
        )}
      </div>
    </div>
  );
}

interface BottomStatusStripProps {
  connectionLabel: 'Standby' | 'Connected' | 'Connecting' | 'Reconnecting' | 'Offline' | 'Error';
  startedAt: number | null;
  weather: WeatherSnapshot;
  muted?: boolean;
}

/**
 * Section 7 — Slim bottom status strip showing ONLY real data:
 * connection state, live elapsed time during active session/task,
 * and fetched Open-Meteo weather.
 */
export function BottomStatusStrip({
  connectionLabel,
  startedAt,
  weather,
  muted,
}: BottomStatusStripProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!startedAt) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [startedAt]);

  const dotColor =
    connectionLabel === 'Connected'
      ? 'bg-[#00CFFF] shadow-[0_0_6px_#00CFFF]'
      : connectionLabel === 'Connecting' || connectionLabel === 'Reconnecting'
        ? 'bg-[#A8E8FF] animate-pulse'
        : connectionLabel === 'Error' || connectionLabel === 'Offline'
          ? 'bg-[#e06c75]'
          : 'bg-[#0068B5]';

  return (
    <div className="fixed bottom-0 inset-x-0 z-40 h-7 px-4 sm:px-6 border-t border-[#00A6FF]/20 bg-[#010409]/94 flex items-center justify-between gap-4 text-[10px] font-mono uppercase tracking-[0.16em] text-[#A8E8FF]/78 pointer-events-none select-none">
      <div className="flex items-center gap-2 min-w-0">
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} />
        <span className="truncate">{connectionLabel}</span>
        {muted && <span className="text-[#f09ca3]">· Muted</span>}
      </div>

      <div className="flex items-center gap-4 shrink-0 tabular-nums">
        {weather.status === 'ready' && typeof weather.temperatureC === 'number' && (
          <span className="hidden sm:inline text-[#A8E8FF]">
            {weather.temperatureC}°C{weather.condition ? ` · ${weather.condition}` : ''}
          </span>
        )}
        <span>{startedAt ? formatElapsedTime(startedAt, now) : '00:00'}</span>
      </div>
    </div>
  );
}
