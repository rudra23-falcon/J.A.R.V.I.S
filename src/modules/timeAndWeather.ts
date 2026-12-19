/**
 * Section 10 — Time, Time Zone & Live Weather (Open-Meteo, zero API key)
 * - Reads real local date, time, and IANA time zone.
 * - Fetches real live weather from Open-Meteo using either device geolocation
 *   (strictly after user interaction, with zero `await` before getCurrentPosition
 *   so iOS Safari preserves gesture activation) OR manual city/location search
 *   via the Open-Meteo Geocoding API.
 * - Never fabricates or hardcodes weather values.
 */

export interface LocalTimeSnapshot {
  iso: string;
  dateText: string;
  timeText: string;
  timeZone: string;
  partOfDay: 'morning' | 'afternoon' | 'evening' | 'night';
}

export type GeolocationPermissionState =
  | 'unknown'
  | 'prompt'
  | 'granted'
  | 'denied'
  | 'unsupported';

export type WeatherInitStage =
  | 'idle'
  | 'requesting-location'
  | 'geocoding'
  | 'fetching-weather'
  | 'ready'
  | 'error';

export type WeatherErrorCode =
  | 'insecure-context'
  | 'unsupported'
  | 'permission-denied'
  | 'position-unavailable'
  | 'timeout'
  | 'invalid-coords'
  | 'location-not-found'
  | 'http-error'
  | 'incomplete-data'
  | 'network';

export interface WeatherSnapshot {
  status: 'ready' | 'permission-needed' | 'unavailable';
  permissionState?: GeolocationPermissionState;
  initStage?: WeatherInitStage;
  errorCode?: WeatherErrorCode;
  source?: 'geolocation' | 'manual';
  locationLabel?: string;
  temperatureC?: number;
  apparentC?: number;
  humidityPct?: number;
  windKmh?: number;
  precipitationMm?: number;
  condition?: string;
  coords?: { lat: number; lon: number };
  fetchedAt?: number;
  reason?: string;
}

export interface RequestLiveWeatherOptions {
  force?: boolean;
  onStage?: (snapshot: WeatherSnapshot) => void;
}

const WEATHER_CACHE_TTL_MS = 10 * 60 * 1000;
const MANUAL_LOCATION_KEY = 'jarvis.manualWeatherLocation';
let cachedWeather: WeatherSnapshot | null = null;

export function getSavedManualLocation(): string {
  try {
    return typeof localStorage !== 'undefined'
      ? localStorage.getItem(MANUAL_LOCATION_KEY) || ''
      : '';
  } catch {
    return '';
  }
}

export function saveManualLocation(label: string) {
  try {
    if (typeof localStorage !== 'undefined') {
      if (label.trim()) localStorage.setItem(MANUAL_LOCATION_KEY, label.trim());
      else localStorage.removeItem(MANUAL_LOCATION_KEY);
    }
  } catch {
    // Storage unavailable
  }
}

function isEmbeddedFrame(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

function isSecureForGeolocation(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.isSecureContext ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1'
  );
}

/**
 * Passive read-only geolocation permission query for UI display.
 * Never call with `await` ahead of `getCurrentPosition`.
 */
export async function queryGeolocationPermission(): Promise<GeolocationPermissionState> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return 'unsupported';
  }
  if (!navigator.permissions?.query) return 'unknown';
  try {
    const res = await navigator.permissions.query({ name: 'geolocation' });
    if (res.state === 'granted' || res.state === 'prompt' || res.state === 'denied') {
      return res.state;
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

function describeWmoCode(code: number): string {
  if (code === 0) return 'clear sky';
  if (code === 1 || code === 2) return 'partly cloudy';
  if (code === 3) return 'overcast';
  if (code === 45 || code === 48) return 'foggy';
  if (code >= 51 && code <= 57) return 'drizzle';
  if (code >= 61 && code <= 65) return 'rain';
  if (code === 66 || code === 67) return 'freezing rain';
  if (code >= 71 && code <= 77) return 'snow';
  if (code >= 80 && code <= 82) return 'rain showers';
  if (code === 85 || code === 86) return 'snow showers';
  if (code >= 95) return 'thunderstorm';
  return 'mixed conditions';
}

export function getLocalTimeSnapshot(now = new Date()): LocalTimeSnapshot {
  let timeZone = 'UTC';
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    timeZone = 'UTC';
  }
  const dateText = new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone,
  }).format(now);
  const timeText = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).format(now);

  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: 'numeric',
      hour12: false,
      timeZone,
    }).format(now)
  );
  const partOfDay =
    hour >= 5 && hour < 12
      ? 'morning'
      : hour >= 12 && hour < 17
        ? 'afternoon'
        : hour >= 17 && hour < 21
          ? 'evening'
          : 'night';

  return {
    iso: now.toISOString(),
    dateText,
    timeText,
    timeZone,
    partOfDay,
  };
}

export function getCachedWeather(): WeatherSnapshot {
  return (
    cachedWeather ?? {
      status: 'permission-needed',
      permissionState: 'unknown',
      initStage: 'idle',
      reason: 'Use your device location or enter a city manually for live weather.',
    }
  );
}

function isValidCoordPair(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

async function fetchOpenMeteoForecast(
  coords: { lat: number; lon: number },
  source: 'geolocation' | 'manual',
  locationLabel?: string,
  permissionState: GeolocationPermissionState = source === 'geolocation' ? 'granted' : 'unknown'
): Promise<WeatherSnapshot> {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat.toFixed(
      4
    )}&longitude=${coords.lon.toFixed(
      4
    )}&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m&timezone=auto`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(8500) });
    if (!resp.ok) {
      return {
        status: 'unavailable',
        permissionState,
        initStage: 'error',
        errorCode: 'http-error',
        source,
        locationLabel,
        coords,
        reason: `Open-Meteo weather service returned HTTP ${resp.status}.`,
      };
    }
    const json = (await resp.json()) as {
      current?: {
        temperature_2m?: number;
        apparent_temperature?: number;
        relative_humidity_2m?: number;
        precipitation?: number;
        weather_code?: number;
        wind_speed_10m?: number;
      };
    };
    const cur = json.current;
    if (!cur || typeof cur.temperature_2m !== 'number' || !Number.isFinite(cur.temperature_2m)) {
      return {
        status: 'unavailable',
        permissionState,
        initStage: 'error',
        errorCode: 'incomplete-data',
        source,
        locationLabel,
        coords,
        reason: 'Open-Meteo returned incomplete weather data.',
      };
    }

    return {
      status: 'ready',
      permissionState,
      initStage: 'ready',
      source,
      locationLabel,
      temperatureC: Math.round(cur.temperature_2m),
      apparentC:
        typeof cur.apparent_temperature === 'number'
          ? Math.round(cur.apparent_temperature)
          : undefined,
      humidityPct:
        typeof cur.relative_humidity_2m === 'number'
          ? Math.round(cur.relative_humidity_2m)
          : undefined,
      windKmh:
        typeof cur.wind_speed_10m === 'number'
          ? Math.round(cur.wind_speed_10m)
          : undefined,
      precipitationMm:
        typeof cur.precipitation === 'number' ? cur.precipitation : undefined,
      condition:
        typeof cur.weather_code === 'number'
          ? describeWmoCode(cur.weather_code)
          : undefined,
      coords,
      fetchedAt: Date.now(),
    };
  } catch {
    return {
      status: 'unavailable',
      permissionState,
      initStage: 'error',
      errorCode: 'network',
      source,
      locationLabel,
      coords,
      reason: 'Could not reach the Open-Meteo weather service. Check your connection and retry.',
    };
  }
}

export async function fetchWeatherByManualLocation(
  query: string,
  options: { onStage?: (snapshot: WeatherSnapshot) => void } = {}
): Promise<WeatherSnapshot> {
  const cleaned = query.trim();
  const { onStage } = options;

  if (!cleaned) {
    const snap: WeatherSnapshot = {
      status: 'unavailable',
      permissionState: cachedWeather?.permissionState ?? 'unknown',
      initStage: 'error',
      errorCode: 'location-not-found',
      reason: 'Enter a city or town name (for example: Mumbai, London, Tokyo).',
    };
    onStage?.(snap);
    return snap;
  }

  onStage?.({
    status: 'permission-needed',
    permissionState: cachedWeather?.permissionState ?? 'unknown',
    initStage: 'geocoding',
    reason: `Finding coordinates for "${cleaned}"…`,
  });

  try {
    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      cleaned
    )}&count=1&language=en&format=json`;
    const geoResp = await fetch(geoUrl, { signal: AbortSignal.timeout(8000) });
    if (!geoResp.ok) {
      const snap: WeatherSnapshot = {
        status: 'unavailable',
        permissionState: cachedWeather?.permissionState ?? 'unknown',
        initStage: 'error',
        errorCode: 'http-error',
        reason: `Location lookup failed (HTTP ${geoResp.status}).`,
      };
      cachedWeather = snap;
      onStage?.(snap);
      return snap;
    }

    const geoJson = (await geoResp.json()) as {
      results?: Array<{
        name?: string;
        admin1?: string;
        country?: string;
        latitude?: number;
        longitude?: number;
      }>;
    };
    const match = geoJson.results?.[0];
    if (
      !match ||
      typeof match.latitude !== 'number' ||
      typeof match.longitude !== 'number' ||
      !isValidCoordPair(match.latitude, match.longitude)
    ) {
      const snap: WeatherSnapshot = {
        status: 'unavailable',
        permissionState: cachedWeather?.permissionState ?? 'unknown',
        initStage: 'error',
        errorCode: 'location-not-found',
        reason: `No matching location found for "${cleaned}". Try another city name.`,
      };
      cachedWeather = snap;
      onStage?.(snap);
      return snap;
    }

    const labelParts = [match.name, match.admin1, match.country].filter(Boolean);
    const locationLabel =
      labelParts.length > 0 ? labelParts.join(', ') : cleaned;
    const coords = { lat: match.latitude, lon: match.longitude };

    onStage?.({
      status: 'permission-needed',
      permissionState: cachedWeather?.permissionState ?? 'unknown',
      initStage: 'fetching-weather',
      source: 'manual',
      locationLabel,
      coords,
      reason: `Fetching live weather for ${locationLabel}…`,
    });

    const snap = await fetchOpenMeteoForecast(
      coords,
      'manual',
      locationLabel,
      cachedWeather?.permissionState ?? 'unknown'
    );
    cachedWeather = snap;
    if (snap.status === 'ready') {
      saveManualLocation(match.name || cleaned);
    }
    onStage?.(snap);
    return snap;
  } catch {
    const snap: WeatherSnapshot = {
      status: 'unavailable',
      permissionState: cachedWeather?.permissionState ?? 'unknown',
      initStage: 'error',
      errorCode: 'network',
      reason: 'Could not reach the location search service. Check your connection and retry.',
    };
    cachedWeather = snap;
    onStage?.(snap);
    return snap;
  }
}

export async function requestLiveWeather(
  options: RequestLiveWeatherOptions = {}
): Promise<WeatherSnapshot> {
  const { force = false, onStage } = options;

  if (
    !force &&
    cachedWeather?.status === 'ready' &&
    cachedWeather.fetchedAt &&
    Date.now() - cachedWeather.fetchedAt < WEATHER_CACHE_TTL_MS
  ) {
    return cachedWeather;
  }

  // Synchronous checks before calling getCurrentPosition (no `await` before geolocation prompt!)
  if (!isSecureForGeolocation()) {
    const snap: WeatherSnapshot = {
      status: 'unavailable',
      permissionState: 'unsupported',
      initStage: 'error',
      errorCode: 'insecure-context',
      reason: 'Location access requires HTTPS (or enter a city manually below).',
    };
    cachedWeather = snap;
    onStage?.(snap);
    return snap;
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    const snap: WeatherSnapshot = {
      status: 'unavailable',
      permissionState: 'unsupported',
      initStage: 'error',
      errorCode: 'unsupported',
      reason: isEmbeddedFrame()
        ? 'Geolocation is unavailable inside this embedded preview. Open the app over HTTPS or enter a city manually below.'
        : 'Browser geolocation is unavailable on this device. Enter a city manually below.',
    };
    cachedWeather = snap;
    onStage?.(snap);
    return snap;
  }

  onStage?.({
    status: 'permission-needed',
    permissionState: cachedWeather?.permissionState ?? 'unknown',
    initStage: 'requesting-location',
    reason: 'Requesting device location permission…',
  });

  const coords = await new Promise<
    { lat: number; lon: number } | { error: string; code: WeatherErrorCode; perm: GeolocationPermissionState }
  >((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
        }),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          resolve({
            code: 'permission-denied',
            perm: 'denied',
            error: isEmbeddedFrame()
              ? 'Location access was blocked or denied in the embedded preview. Enter a city manually below, or open this app directly over HTTPS in Safari/Chrome and allow Location.'
              : 'Location permission was denied. Allow Location in browser settings (iPhone: Settings → Privacy & Security → Location Services → Safari Websites) or enter a city manually below.',
          });
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          resolve({
            code: 'position-unavailable',
            perm: 'granted',
            error: 'Device location is currently unavailable. Check Location Services or enter a city manually below.',
          });
        } else {
          resolve({
            code: 'timeout',
            perm: 'unknown',
            error: 'Location request timed out. Retry or enter a city manually below.',
          });
        }
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 5 * 60 * 1000 }
    );
  });

  if ('error' in coords) {
    const snap: WeatherSnapshot = {
      status: 'unavailable',
      permissionState: coords.perm,
      initStage: 'error',
      errorCode: coords.code,
      reason: coords.error,
    };
    cachedWeather = snap;
    onStage?.(snap);
    return snap;
  }

  if (!isValidCoordPair(coords.lat, coords.lon)) {
    const snap: WeatherSnapshot = {
      status: 'unavailable',
      permissionState: 'granted',
      initStage: 'error',
      errorCode: 'invalid-coords',
      reason: 'Device returned invalid coordinates; enter a city manually instead.',
    };
    cachedWeather = snap;
    onStage?.(snap);
    return snap;
  }

  onStage?.({
    status: 'permission-needed',
    permissionState: 'granted',
    initStage: 'fetching-weather',
    source: 'geolocation',
    coords,
    reason: 'Location granted. Fetching live weather from Open-Meteo…',
  });

  const snap = await fetchOpenMeteoForecast(coords, 'geolocation', 'Current Location', 'granted');
  cachedWeather = snap;
  onStage?.(snap);
  return snap;
}

export function buildTimeAndWeatherContext(
  weather: WeatherSnapshot = getCachedWeather()
): string {
  const t = getLocalTimeSnapshot();
  const lines = [
    `Current local context: ${t.dateText}, ${t.timeText} (${t.timeZone}, ${t.partOfDay}).`,
  ];
  if (weather.status === 'ready' && typeof weather.temperatureC === 'number') {
    const bits = [`${weather.temperatureC}°C`];
    if (weather.locationLabel) bits.unshift(weather.locationLabel);
    if (weather.condition) bits.push(weather.condition);
    if (typeof weather.humidityPct === 'number') bits.push(`humidity ${weather.humidityPct}%`);
    if (typeof weather.precipitationMm === 'number' && weather.precipitationMm > 0) {
      bits.push(`precipitation ${weather.precipitationMm} mm`);
    }
    if (typeof weather.windKmh === 'number') bits.push(`wind ${weather.windKmh} km/h`);
    lines.push(
      `Live weather (Open-Meteo): ${bits.join(', ')}. Use this naturally if relevant.`
    );
  } else {
    lines.push(
      `Live weather unavailable: ${weather.reason || 'location not set'}. Never guess the weather.`
    );
  }
  return lines.join(' ');
}
