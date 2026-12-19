import { AlertTriangle, Trash2, X } from 'lucide-react';
import type {
  MemoryForgetTarget,
  MemorySnapshot,
  PendingMemoryAction,
} from '../types';

interface MemoryConfirmDialogProps {
  action: PendingMemoryAction;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function MemoryConfirmDialog({
  action,
  busy = false,
  onConfirm,
  onCancel,
}: MemoryConfirmDialogProps) {
  const isClearAll = action.type === 'clear-all';

  return (
    <div
      role="alertdialog"
      aria-label={isClearAll ? 'Confirm clear all memory' : 'Confirm forget memory item'}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#010409]/88"
    >
      <div className="w-full max-w-md bg-[#020B18] border border-[#00CFFF]/42 p-5 sm:p-6 space-y-4 shadow-[0_0_54px_rgba(0,166,255,0.16)]">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 p-2 bg-[#e06c75]/14 border border-[#e06c75]/40 text-[#f5d5d8] shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2
              className="text-xl font-medium text-[#EAFBFF] tracking-wide"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {isClearAll ? 'Clear All Memory?' : 'Forget This Item?'}
            </h2>
            <p className="mt-1.5 text-xs sm:text-sm text-[#A8E8FF]/85 leading-relaxed">
              {isClearAll ? (
                'This permanently deletes your running summary, every saved fact, and all stored conversation history from this browser.'
              ) : (
                <>
                  Confirm removing this single memory entry:{' '}
                  <strong className="text-[#EAFBFF]">{action.target.label}</strong>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-[38px] px-4 border border-[#00A6FF]/35 bg-[#010409] hover:border-[#00CFFF] text-xs font-medium text-[#A8E8FF] cursor-pointer disabled:opacity-45"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="min-h-[38px] px-4 border border-[#e06c75]/50 bg-[#e06c75]/18 hover:bg-[#e06c75]/28 text-xs font-medium text-[#ffebed] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{isClearAll ? 'Confirm Clear All' : 'Confirm Forget'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface MemoryViewerCardProps {
  snapshot: MemorySnapshot;
  onClose: () => void;
  onRequestForget: (target: MemoryForgetTarget) => void;
  onRequestClearAll: () => void;
}

export function MemoryViewerCard({
  snapshot,
  onClose,
  onRequestForget,
  onRequestClearAll,
}: MemoryViewerCardProps) {
  const hasAnything =
    Boolean(snapshot.profile.summary.trim()) ||
    snapshot.facts.length > 0 ||
    snapshot.conversations.length > 0;

  return (
    <div
      role="dialog"
      aria-label="Stored persistent memory"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#010409]/88"
    >
      <div className="w-full max-w-2xl max-h-[82dvh] overflow-y-auto bg-[#020B18] border border-[#00CFFF]/38 p-5 sm:p-6 space-y-4 shadow-[0_0_54px_rgba(0,166,255,0.16)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#00CFFF]">
              Stored Only On Your Device (IndexedDB)
            </p>
            <h2
              className="mt-1 text-2xl font-medium text-[#EAFBFF] tracking-wide"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Jarvis Persistent Memory
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close memory viewer"
            className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-[#A8E8FF]/75 hover:text-[#EAFBFF] hover:bg-[#00A6FF]/12 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!hasAnything ? (
          <p className="text-sm text-[#A8E8FF]/80 py-6 text-center">
            Nothing stored yet. Once we chat, Jarvis saves a short summary and your
            conversation history right here in IndexedDB.
          </p>
        ) : (
          <>
            {snapshot.profile.summary.trim() && (
              <div className="border border-[#00A6FF]/24 bg-[#010409]/78 p-3.5 space-y-1">
                <p className="text-[10px] font-mono uppercase tracking-wider text-[#00CFFF]">
                  Running Summary
                </p>
                <p className="text-sm text-[#EAFBFF] leading-relaxed">
                  {snapshot.profile.summary}
                </p>
              </div>
            )}

            {snapshot.facts.length > 0 && (
              <div className="space-y-2 border-t border-[#00A6FF]/20 pt-3">
                <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#00CFFF]">
                  Saved Facts ({snapshot.facts.length})
                </p>
                <div className="space-y-1.5">
                  {snapshot.facts.map((fact) => (
                    <div
                      key={fact.id}
                      className="flex items-center justify-between gap-3 border border-[#00A6FF]/20 bg-[#010409]/75 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <span className="text-[9px] font-mono uppercase tracking-wider text-[#00CFFF]/85 mr-2">
                          {fact.category}
                        </span>
                        <span className="text-xs text-[#EAFBFF]">{fact.text}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onRequestForget({
                            kind: 'fact',
                            id: fact.id,
                            label: fact.text,
                          })
                        }
                        aria-label={`Forget ${fact.text}`}
                        className="shrink-0 min-h-[28px] px-2.5 border border-[#00A6FF]/30 hover:border-[#e06c75]/55 text-[10px] text-[#A8E8FF] hover:text-[#f5d5d8] cursor-pointer"
                      >
                        Forget
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {snapshot.conversations.length > 0 && (
              <div className="space-y-2 border-t border-[#00A6FF]/20 pt-3">
                <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#00CFFF]">
                  Recent Conversations ({snapshot.conversations.length})
                </p>
                <div className="space-y-1.5">
                  {snapshot.conversations.slice(0, 12).map((conv) => (
                    <div
                      key={conv.id}
                      className="flex items-center justify-between gap-3 border border-[#00A6FF]/18 bg-[#010409]/72 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs text-[#EAFBFF] truncate">{conv.title}</p>
                        <p className="text-[10px] text-[#A8E8FF]/62 tabular-nums">
                          {new Date(conv.endedAt).toLocaleString()} · {conv.turns.length} turns
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onRequestForget({
                            kind: 'conversation',
                            id: conv.id,
                            label: `Conversation: "${conv.title}"`,
                          })
                        }
                        aria-label={`Delete conversation ${conv.title}`}
                        className="shrink-0 min-h-[28px] px-2.5 border border-[#00A6FF]/30 hover:border-[#e06c75]/55 text-[10px] text-[#A8E8FF] hover:text-[#f5d5d8] cursor-pointer"
                      >
                        Forget
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#00A6FF]/20">
          {hasAnything ? (
            <button
              type="button"
              onClick={onRequestClearAll}
              className="min-h-[36px] px-4 border border-[#e06c75]/45 bg-[#e06c75]/12 hover:bg-[#e06c75]/22 text-xs font-medium text-[#f5d5d8] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Memory</span>
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] px-4 border border-[#00CFFF]/48 bg-[#00A6FF]/16 hover:bg-[#00CFFF]/26 text-xs font-medium text-[#EAFBFF] cursor-pointer"
          >
            Hide Memory
          </button>
        </div>
      </div>
    </div>
  );
}
