import { Camera, Hand } from 'lucide-react';
import type { GestureSnapshot } from '../modules/gestureControl';

interface GestureIndicatorProps {
  snapshot: GestureSnapshot;
  onStop: () => void;
}

/**
 * Minimal cyan camera & gesture status indicator tucked bottom-right.
 * Shown ONLY while gesture mode camera is active or starting; click turns camera off immediately.
 */
export function GestureIndicator({ snapshot, onStop }: GestureIndicatorProps) {
  if (snapshot.status === 'off' || snapshot.status === 'error') return null;

  const isStandby = snapshot.controlMode === 'standby';
  const text =
    snapshot.status === 'loading'
      ? snapshot.initStage === 'loading-model'
        ? 'Loading model…'
        : 'Requesting cam…'
      : isStandby
        ? 'Cam · Standby'
        : snapshot.handsDetected === 0
          ? 'Cam · Tracking'
          : snapshot.activeGesture === 'idle'
            ? `${snapshot.handsDetected} hand${snapshot.handsDetected > 1 ? 's' : ''}`
            : snapshot.activeGesture;

  return (
    <button
      type="button"
      onClick={onStop}
      title="Camera active on-device — click to disable gesture mode and stop camera"
      className="fixed bottom-4 right-4 sm:right-6 z-40 px-2.5 py-1 border border-[#00d4ff]/28 bg-[#010409]/82 text-[9px] font-mono uppercase tracking-[0.16em] text-[#9eeeff] inline-flex items-center gap-1.5 hover:border-[#00d4ff]/65 hover:text-white cursor-pointer transition-colors"
    >
      <span
        aria-hidden="true"
        className={`w-1.5 h-1.5 rounded-full ${
          snapshot.status === 'loading'
            ? 'bg-[#7ce8ff] animate-pulse'
            : isStandby
              ? 'bg-[#4f8da8]'
              : 'bg-[#00d4ff] shadow-[0_0_6px_#00d4ff]'
        }`}
      />
      {snapshot.handsDetected > 0 ? (
        <Hand className="w-3 h-3 text-[#d9f9ff]" />
      ) : (
        <Camera className="w-3 h-3 text-[#7ce8ff]" />
      )}
      <span>{text}</span>
    </button>
  );
}
