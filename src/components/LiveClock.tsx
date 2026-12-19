import { useEffect, useMemo, useState } from 'react';
import type { WeatherSnapshot } from '../modules/timeAndWeather';

interface LiveClockProps {
  weather?: WeatherSnapshot;
  onOpenWeatherSettings?: () => void;
}

/**
 * Minimal, always-accurate Live Clock in the classic JARVIS electric-blue aesthetic.
 * Uses the device's real local time and IANA timezone, ticking every second locally
 * so the main App and 3D viewport never re-render every second.
 */
export function LiveClock({ weather, onOpenWeatherSettings }: LiveClockProps) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const formatted = useMemo(() => {
    let timeZone = 'UTC';
    try {
      timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      timeZone = 'UTC';
    }
    const time = new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZone,
    }).format(now);
    const date = new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone,
    }).format(now);
    const tzShort = timeZone.replace(/_/g, ' ').split('/').pop() || timeZone;
    return { time, date, tzShort, timeZone };
  }, [now]);

  const hasWeather = weather?.status === 'ready' && typeof weather.temperatureC === 'number';

  return (
    <button
      type="button"
      onClick={onOpenWeatherSettings}
      title={`${formatted.date} · ${formatted.timeZone} — click for weather & time settings`}
      aria-label={`Local time ${formatted.time}, ${formatted.date}. Click to open time and weather settings.`}
      className="fixed top-3.5 left-4 sm:left-6 z-30 text-left bg-transparent border-0 p-0 cursor-pointer group focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#00CFFF]/60 select-none"
    >
      <div className="flex items-baseline gap-2">
        <span className="font-mono text-sm sm:text-base tracking-[0.14em] text-[#EAFBFF]/92 group-hover:text-white tabular-nums drop-shadow-[0_0_8px_rgba(0,207,255,0.45)]">
          {formatted.time}
        </span>
        <span className="hidden sm:inline font-mono text-[9px] uppercase tracking-[0.18em] text-[#00CFFF]/75">
          {formatted.tzShort}
        </span>
      </div>
      <div className="flex items-center gap-2 text-[9px] sm:text-[10px] font-mono uppercase tracking-[0.14em] text-[#A8E8FF]/68 group-hover:text-[#A8E8FF]">
        <span>{formatted.date}</span>
        {hasWeather && (
          <span className="text-[#00CFFF]/90 tabular-nums">
            · {weather.temperatureC}°C
            {weather.locationLabel ? ` ${weather.locationLabel.split(',')[0]}` : ''}
          </span>
        )}
      </div>
    </button>
  );
}
