import { ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react';
import type { TeachingSessionState } from '../modules/teachingMode';

interface TeachingOverlayProps {
  session: TeachingSessionState;
  onTogglePause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}

/**
 * Section 13 — Compact Teaching Mode Overlay in classic JARVIS blue palette.
 */
export function TeachingOverlay({
  session,
  onTogglePause,
  onPrev,
  onNext,
  onClose,
}: TeachingOverlayProps) {
  const { lesson, stepIndex, paused, waitingForQuestion } = session;
  const step = lesson.steps[stepIndex];
  if (!step) return null;

  return (
    <div
      role="region"
      aria-label={`Teaching walkthrough: ${lesson.title}`}
      className="fixed top-20 left-4 sm:left-6 z-30 w-[min(86vw,310px)] border border-[#00CFFF]/38 bg-[#010409]/92 p-3.5 space-y-2.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[9px] font-mono uppercase tracking-[0.2em] text-[#00CFFF]">
            Teaching · {stepIndex + 1}/{lesson.steps.length}
          </p>
          <h2
            className="mt-0.5 text-base font-normal text-[#EAFBFF] leading-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {step.label}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close teaching mode"
          className="p-0.5 text-[#A8E8FF]/70 hover:text-[#EAFBFF] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {step.isSimplified && (
        <p className="inline-block px-1.5 py-0.5 border border-[#00A6FF]/35 text-[9px] font-mono uppercase tracking-[0.12em] text-[#A8E8FF]">
          Simplified illustration
        </p>
      )}

      <p className="text-xs text-[#EAFBFF]/88 leading-relaxed">
        {waitingForQuestion ? 'Paused for your question — ask anytime or resume.' : step.line}
      </p>

      <div className="h-[1px] w-full bg-[#020B18] overflow-hidden">
        <div
          className="h-full bg-[#00CFFF] transition-all duration-300"
          style={{ width: `${((stepIndex + 1) / lesson.steps.length) * 100}%` }}
        />
      </div>

      <div className="flex items-center justify-between gap-2 pt-0.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onPrev}
            disabled={stepIndex <= 0}
            aria-label="Previous part"
            className="p-1 border border-[#00A6FF]/30 text-[#A8E8FF] hover:border-[#00CFFF] disabled:opacity-30 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onTogglePause}
            aria-label={paused ? 'Resume walkthrough' : 'Pause walkthrough'}
            className="px-2 py-1 border border-[#00CFFF]/40 text-[10px] font-mono uppercase tracking-[0.14em] text-[#EAFBFF] hover:border-[#00CFFF] inline-flex items-center gap-1 cursor-pointer"
          >
            {paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            <span>{paused ? 'Resume' : 'Pause'}</span>
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={stepIndex >= lesson.steps.length - 1}
            aria-label="Next part"
            className="p-1 border border-[#00A6FF]/30 text-[#A8E8FF] hover:border-[#00CFFF] disabled:opacity-30 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <span className="text-[9px] text-[#A8E8FF]/62 truncate" title={lesson.disclosure}>
          {lesson.title.replace('How ', '')}
        </span>
      </div>
    </div>
  );
}
