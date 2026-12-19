import { Car, Footprints, Plane, Ship, X } from 'lucide-react';
import {
  formatDistanceKm,
  formatTravelDuration,
} from '../modules/distanceAndTravel';
import type { TravelModeEstimate, TravelReport } from '../types';

interface TravelPanelProps {
  report: TravelReport;
  onClose: () => void;
}

function ModeRow({
  icon: Icon,
  label,
  estimate,
}: {
  icon: typeof Plane;
  label: string;
  estimate: TravelModeEstimate;
}) {
  return (
    <div className="py-2 border-t border-[#00A6FF]/18 space-y-0.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 text-[#A8E8FF]">
          <Icon className="w-3.5 h-3.5 text-[#00CFFF]" />
          <span>{label}</span>
        </span>
        {estimate.available ? (
          <span className="font-mono text-[11px] text-[#EAFBFF] tabular-nums">
            {formatDistanceKm(estimate.distanceKm)} · {formatTravelDuration(estimate.durationHours)}
          </span>
        ) : (
          <span className="font-mono text-[10px] uppercase tracking-wider text-[#A8E8FF]/55">
            Unavailable
          </span>
        )}
      </div>
      {(estimate.note || estimate.error) && (
        <p className="text-[10px] leading-snug text-[#A8E8FF]/70">
          {estimate.error || estimate.note}
        </p>
      )}
    </div>
  );
}

/**
 * Section 15 — Distance & Travel Destination Side Panel in classic JARVIS blue palette.
 */
export function TravelPanel({ report, onClose }: TravelPanelProps) {
  const { origin, destination } = report;

  return (
    <aside
      role="region"
      aria-label={`Travel details from ${origin.label} to ${destination.label}`}
      className="fixed top-14 right-4 sm:right-6 z-30 w-[min(90vw,316px)] max-h-[calc(100dvh-120px)] overflow-y-auto border border-[#00CFFF]/38 bg-[#010409]/94 p-4 space-y-2.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[9px] font-mono uppercase tracking-[0.2em] text-[#00CFFF]">
            {origin.label} → {destination.label}
          </p>
          <h2
            className="mt-0.5 text-xl font-normal text-[#EAFBFF] leading-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {destination.label}
          </h2>
          {destination.country && (
            <p className="text-[10px] text-[#A8E8FF]/72">{destination.country}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close travel panel"
          className="p-0.5 text-[#A8E8FF]/72 hover:text-[#EAFBFF] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Local time & live weather */}
      <div className="grid grid-cols-2 gap-2 text-[11px] border-t border-[#00A6FF]/18 pt-2">
        <div>
          <p className="text-[9px] font-mono uppercase tracking-[0.16em] text-[#00CFFF]/75">
            Local Time
          </p>
          <p className="mt-0.5 font-mono text-[#EAFBFF] tabular-nums">
            {destination.localTimeText || 'Unavailable'}
          </p>
          {destination.localDateText && (
            <p className="text-[10px] text-[#A8E8FF]/70">{destination.localDateText}</p>
          )}
        </div>
        <div>
          <p className="text-[9px] font-mono uppercase tracking-[0.16em] text-[#00CFFF]/75">
            Weather
          </p>
          {destination.weather?.status === 'ready' ? (
            <>
              <p className="mt-0.5 font-mono text-[#EAFBFF] tabular-nums">
                {destination.weather.temperatureC}°C
              </p>
              <p className="text-[10px] text-[#A8E8FF]/70 capitalize">
                {destination.weather.condition || 'Live'}
              </p>
            </>
          ) : (
            <p className="mt-0.5 text-[10px] text-[#f09ca3]">
              {destination.weather?.error || 'Unavailable'}
            </p>
          )}
        </div>
      </div>

      {/* Travel modes */}
      <div>
        <ModeRow icon={Plane} label="Plane" estimate={report.plane} />
        <ModeRow icon={Car} label="Car" estimate={report.car} />
        <ModeRow icon={Footprints} label="Walking" estimate={report.walking} />
        <ModeRow icon={Ship} label="Water" estimate={report.water} />
      </div>

      {report.failures.length > 0 && (
        <div className="pt-2 border-t border-[#e06c75]/35 text-[10px] text-[#f5d5d8] space-y-0.5">
          {report.failures.map((f) => (
            <p key={f.source}>
              <span className="font-mono uppercase">{f.source}:</span> {f.reason}
            </p>
          ))}
        </div>
      )}
    </aside>
  );
}
