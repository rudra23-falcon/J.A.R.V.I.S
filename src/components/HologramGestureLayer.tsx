import { Camera, Database, Globe, Mic } from 'lucide-react';
import type { WeatherSnapshot } from '../modules/timeAndWeather';

export type InterfaceMode = 'core' | 'panels' | 'focus';

export interface HoloPanelItem {
  id: 'voice' | 'globe' | 'memory' | 'camera';
  label: string;
  positionClass: string;
}

export const HOLO_PANEL_ITEMS: HoloPanelItem[] = [
  {
    id: 'voice',
    label: 'Voice',
    positionClass: 'top-[16%] left-[5%] sm:top-[22%] sm:left-[7%]',
  },
  {
    id: 'globe',
    label: 'Globe',
    positionClass: 'top-[16%] right-[5%] sm:top-[22%] sm:right-[7%]',
  },
  {
    id: 'memory',
    label: 'Memory',
    positionClass: 'bottom-[18%] left-[5%] sm:bottom-[22%] sm:left-[7%]',
  },
  {
    id: 'camera',
    label: 'Camera',
    positionClass: 'bottom-[18%] right-[5%] sm:bottom-[22%] sm:right-[7%]',
  },
];

interface HologramGestureLayerProps {
  visible: boolean;
  mode: InterfaceMode;
  focusedIndex: number;
  confirmedFlashIndex: number | null;
  voiceActive: boolean;
  weather?: WeatherSnapshot;
  onSelect: (id: HoloPanelItem['id']) => void;
}

const ICONS = {
  voice: Mic,
  globe: Globe,
  memory: Database,
  camera: Camera,
} as const;

/**
 * Hidden interactive holographic menu layer around the central electric-blue JARVIS core.
 * Strictly hidden until activated via Open Palm / Victory gesture.
 */
export function HologramGestureLayer({
  visible,
  mode,
  focusedIndex,
  confirmedFlashIndex,
  voiceActive,
  weather,
  onSelect,
}: HologramGestureLayerProps) {
  if (!visible) return null;

  return (
    <div
      aria-label="Holographic gesture menus"
      className="fixed inset-0 z-[22] pointer-events-none"
    >
      {/* Mode indicator at top center only while panel layer is open */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 text-[10px] font-mono uppercase tracking-[0.26em] text-[#00CFFF]">
        {mode === 'focus' ? 'Focus Mode' : 'Holographic Menu'}
      </div>

      {/* Delicate connecting orbital arc ring behind panels */}
      <div
        aria-hidden="true"
        className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(92vw,840px)] h-[min(78dvh,560px)] rounded-full border border-[#00A6FF]/18"
      />

      {HOLO_PANEL_ITEMS.map((item, idx) => {
        const Icon = ICONS[item.id];
        const isFocused = idx === focusedIndex;
        const isFlashing = idx === confirmedFlashIndex;
        const activeSub =
          item.id === 'voice'
            ? voiceActive
              ? 'Active'
              : 'Standby'
            : item.id === 'globe'
              ? 'Earth'
              : item.id === 'memory'
                ? 'Archive'
                : 'Feed';

        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            className={`pointer-events-auto fixed ${item.positionClass} w-[116px] sm:w-[144px] px-3 py-2.5 border backdrop-blur-[2px] text-left transition-all duration-200 cursor-pointer ${
              isFlashing
                ? 'border-[#EAFBFF] bg-[#00CFFF]/26 shadow-[0_0_24px_rgba(0,207,255,0.55)] scale-105'
                : isFocused
                  ? 'border-[#00CFFF]/85 bg-[#020B18]/84 shadow-[0_0_18px_rgba(0,166,255,0.34)] scale-[1.03]'
                  : 'border-[#00A6FF]/28 bg-[#010409]/68 hover:border-[#00CFFF]/65'
            }`}
          >
            <div className="flex items-center gap-2">
              <Icon
                className={`w-3.5 h-3.5 ${
                  isFocused || isFlashing ? 'text-[#EAFBFF]' : 'text-[#00CFFF]'
                }`}
              />
              <span
                className={`text-[11px] font-mono uppercase tracking-[0.16em] ${
                  isFocused || isFlashing ? 'text-[#EAFBFF]' : 'text-[#A8E8FF]'
                }`}
              >
                {item.label}
              </span>
            </div>
            <p className="mt-1 text-[9px] font-mono uppercase tracking-[0.18em] text-[#00A6FF]/85">
              {activeSub}
            </p>
          </button>
        );
      })}

      {/* Subtle bottom telemetry hint only while gesture menu layer is active */}
      <div className="fixed bottom-20 left-1/2 -translate-x-1/2 text-center text-[9px] font-mono uppercase tracking-[0.18em] text-[#A8E8FF]/72 space-y-0.5 max-w-[90vw]">
        {weather?.status === 'ready' && typeof weather.temperatureC === 'number' && (
          <p className="text-[#00CFFF]">
            {weather.locationLabel ? `${weather.locationLabel} · ` : ''}
            {weather.temperatureC}°C{weather.condition ? ` · ${weather.condition}` : ''}
          </p>
        )}
        <p>Hand: navigate · Thumb Up / Pinch: confirm · Fist: pause</p>
      </div>
    </div>
  );
}
