import { AlertTriangle, CheckCircle2, Info, RefreshCw, X } from 'lucide-react';
import { buildNeedsSetupItems } from '../modules/creditsAndHonesty';
import type { ModelCapabilities } from '../types';

interface NeedsSetupCardProps {
  capabilities: ModelCapabilities | null;
  checking?: boolean;
  onRefresh?: () => void;
  onClose: () => void;
}

export function NeedsSetupCard({
  capabilities,
  checking = false,
  onRefresh,
  onClose,
}: NeedsSetupCardProps) {
  const items = buildNeedsSetupItems(capabilities);
  const missingCount = items.filter((i) => i.status === 'needs-setup').length;

  return (
    <div
      role="dialog"
      aria-label="Needs setup and integration status"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#010409]/88"
    >
      <div className="w-full max-w-lg max-h-[84dvh] overflow-y-auto bg-[#020B18] border border-[#00CFFF]/38 p-5 sm:p-6 space-y-4 shadow-[0_0_54px_rgba(0,166,255,0.16)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#00CFFF]">
              Honest System Status
            </p>
            <h2
              className="mt-1 text-2xl font-medium text-[#EAFBFF] tracking-wide"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Needs Setup ({missingCount} Optional)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close needs setup card"
            className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-[#A8E8FF]/75 hover:text-[#EAFBFF] hover:bg-[#00A6FF]/12 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs sm:text-sm text-[#A8E8FF]/85 leading-relaxed">
          Everything listed as Ready works inside AI Studio right now. Items marked
          Needs Setup are never faked—add any optional key in{' '}
          <strong className="text-[#EAFBFF]">AI Studio Settings &gt; Secrets</strong>{' '}
          to unlock them.
        </p>

        <div className="space-y-2.5">
          {items.map((item) => {
            const isReady = item.status === 'ready';
            const isLimit = item.status === 'browser-limit';
            const badgeCls = isReady
              ? 'border-[#00CFFF]/55 bg-[#00CFFF]/14 text-[#EAFBFF]'
              : isLimit
                ? 'border-[#00A6FF]/38 bg-[#00A6FF]/12 text-[#A8E8FF]'
                : 'border-[#e06c75]/45 bg-[#e06c75]/12 text-[#f5d5d8]';
            const BadgeIcon = isReady ? CheckCircle2 : isLimit ? Info : AlertTriangle;

            return (
              <div
                key={item.id}
                className="border border-[#00A6FF]/24 bg-[#010409]/78 p-3.5 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[#EAFBFF]">
                    {item.title}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 border text-[10px] font-mono uppercase tracking-wider ${badgeCls}`}
                  >
                    <BadgeIcon className="w-3 h-3" />
                    <span>
                      {isReady
                        ? 'Ready'
                        : isLimit
                          ? 'Browser Limit'
                          : 'Needs Setup'}
                    </span>
                  </span>
                </div>
                {item.missingKey && !isReady && (
                  <p className="text-[10px] font-mono text-[#00CFFF]">
                    Missing secret: {item.missingKey}
                  </p>
                )}
                <p className="text-xs text-[#A8E8FF]/80 leading-snug">
                  {item.explanation}
                </p>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          {onRefresh && (
            <button
              type="button"
              disabled={checking}
              onClick={onRefresh}
              className="min-h-[38px] px-4 border border-[#00A6FF]/40 hover:border-[#00CFFF] text-xs font-medium text-[#A8E8FF] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              <span>{checking ? 'Checking…' : 'Re-check'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-5 border border-[#00CFFF]/55 bg-[#00A6FF]/18 hover:bg-[#00CFFF]/26 text-xs font-medium text-[#EAFBFF] cursor-pointer transition-colors"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
