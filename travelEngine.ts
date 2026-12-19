/**
 * Section 15 — Distance & Travel Server Engine
 * Uses ONLY free public services with honest failure reporting (zero guessed numbers):
 * - OpenStreetMap Nominatim for geocoding origin & destination
 * - Exact Haversine formula for great-circle distance
 * - OSRM (OpenStreetMap routing) for real car & walking routes
 * - Open-Meteo for destination live weather & IANA local time zone
 * - OpenStreetMap Overpass API coastal check for water-route feasibility
 */

import type { TravelModeEstimate, TravelReport } from './src/types.ts';

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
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

interface GeoPoint {
  label: string;
  country?: string;
  lat: number;
  lon: number;
}

async function geocodeNominatim(query: string): Promise<GeoPoint> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&q=${encodeURIComponent(
    query
  )}`;
  const resp = await fetch(url, {
    headers: {
      'User-Agent': 'JARVIS-Travel-Engine/1.0',
      'Accept-Language': 'en',
    },
    signal: AbortSignal.timeout(6500),
  });
  if (!resp.ok) {
    throw new Error(`Nominatim geocoding returned HTTP ${resp.status} for "${query}".`);
  }
  const arr = (await resp.json()) as Array<{
    lat?: string;
    lon?: string;
    name?: string;
    display_name?: string;
    address?: { country?: string };
  }>;
  const first = arr[0];
  if (!first?.lat || !first?.lon) {
    throw new Error(`Could not find coordinates for "${query}".`);
  }
  const lat = Number(first.lat);
  const lon = Number(first.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new Error(`Invalid coordinates returned for "${query}".`);
  }
  return {
    label: first.name || first.display_name?.split(',')[0]?.trim() || query,
    country: first.address?.country,
    lat,
    lon,
  };
}

async function fetchOsrmRoute(
  profile: 'driving' | 'foot',
  from: GeoPoint,
  to: GeoPoint
): Promise<TravelModeEstimate> {
  const coords = `${from.lon.toFixed(5)},${from.lat.toFixed(5)};${to.lon.toFixed(5)},${to.lat.toFixed(5)}`;
  // Note: router.project-osrm.org serves driving only; OSM's dedicated routed-foot instance serves real walking routes.
  const baseUrl =
    profile === 'foot'
      ? `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${coords}?overview=false`
      : `https://router.project-osrm.org/route/v1/driving/${coords}?overview=false`;
  const sourceLabel = profile === 'foot' ? 'OSM Routed-Foot (OSRM)' : 'OSRM (OpenStreetMap)';
  try {
    const resp = await fetch(baseUrl, {
      headers: { 'User-Agent': 'JARVIS-Travel-Engine/1.0' },
      signal: AbortSignal.timeout(7500),
    });
    if (!resp.ok) {
      return {
        available: false,
        source: sourceLabel,
        error: `${sourceLabel} returned HTTP ${resp.status}.`,
      };
    }
    const json = (await resp.json()) as {
      code?: string;
      message?: string;
      routes?: Array<{ distance?: number; duration?: number }>;
    };
    const route = json.routes?.[0];
    if (json.code !== 'Ok' || !route || typeof route.distance !== 'number' || typeof route.duration !== 'number') {
      return {
        available: false,
        source: sourceLabel,
        note: `No continuous ${profile === 'driving' ? 'car' : 'walking'} route exists between these locations.`,
      };
    }
    const distanceKm = route.distance / 1000;
    const durationHours = route.duration / 3600;
    if (profile === 'foot' && durationHours > 0 && distanceKm / durationHours > 12) {
      return {
        available: false,
        source: sourceLabel,
        error: 'Walking routing endpoint returned a non-walking speed profile.',
      };
    }
    return {
      available: true,
      distanceKm,
      durationHours,
      source: sourceLabel,
    };
  } catch {
    return {
      available: false,
      source: sourceLabel,
      error: `${sourceLabel} timed out or could not be reached.`,
    };
  }
}

async function fetchDestinationWeatherAndTime(dest: GeoPoint): Promise<{
  timeZone?: string;
  localTimeText?: string;
  localDateText?: string;
  weather: NonNullable<TravelReport['destination']['weather']>;
}> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${dest.lat.toFixed(
    4
  )}&longitude=${dest.lon.toFixed(
    4
  )}&current=temperature_2m,precipitation,weather_code,wind_speed_10m&timezone=auto`;
  try {
    const resp = await fetch(url, { signal: AbortSignal.timeout(6500) });
    if (!resp.ok) {
      return {
        weather: {
          status: 'unavailable',
          error: `Open-Meteo returned HTTP ${resp.status}.`,
        },
      };
    }
    const json = (await resp.json()) as {
      timezone?: string;
      current?: {
        temperature_2m?: number;
        precipitation?: number;
        weather_code?: number;
        wind_speed_10m?: number;
      };
    };
    const tz = json.timezone;
    let localTimeText: string | undefined;
    let localDateText: string | undefined;
    if (tz) {
      try {
        const now = new Date();
        localTimeText = new Intl.DateTimeFormat('en-GB', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
          timeZone: tz,
        }).format(now);
        localDateText = new Intl.DateTimeFormat('en-GB', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          timeZone: tz,
        }).format(now);
      } catch {
        // Ignore invalid TZ
      }
    }
    const cur = json.current;
    if (!cur || typeof cur.temperature_2m !== 'number') {
      return {
        timeZone: tz,
        localTimeText,
        localDateText,
        weather: {
          status: 'unavailable',
          error: 'Open-Meteo returned incomplete weather data.',
        },
      };
    }
    return {
      timeZone: tz,
      localTimeText,
      localDateText,
      weather: {
        status: 'ready',
        temperatureC: Math.round(cur.temperature_2m),
        condition: typeof cur.weather_code === 'number' ? describeWmoCode(cur.weather_code) : undefined,
        windKmh: typeof cur.wind_speed_10m === 'number' ? Math.round(cur.wind_speed_10m) : undefined,
        precipitationMm: cur.precipitation,
      },
    };
  } catch {
    return {
      weather: {
        status: 'unavailable',
        error: 'Could not reach Open-Meteo weather/timezone service.',
      },
    };
  }
}

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

async function checkNearCoast(pt: GeoPoint): Promise<{ known: boolean; nearCoast: boolean; error?: string }> {
  // Check OpenStreetMap coastline within 30 km via Overpass API
  const query = `[out:json][timeout:6];way["natural"="coastline"](around:30000,${pt.lat.toFixed(
    4
  )},${pt.lon.toFixed(4)});out ids 1;`;
  let lastError = 'Could not reach Overpass API to verify coastline proximity.';
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'JARVIS-Travel-Engine/1.0',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) {
        lastError = `Coastline check returned HTTP ${resp.status}.`;
        continue;
      }
      const json = (await resp.json()) as { elements?: unknown[] };
      const count = Array.isArray(json.elements) ? json.elements.length : 0;
      return { known: true, nearCoast: count > 0 };
    } catch {
      lastError = 'Could not reach Overpass API to verify coastline proximity.';
    }
  }
  return {
    known: false,
    nearCoast: false,
    error: lastError,
  };
}

export async function computeTravelReport(
  fromQuery: string,
  toQuery: string
): Promise<TravelReport> {
  const failures: Array<{ source: string; reason: string }> = [];

  const [originRes, destRes] = await Promise.allSettled([
    geocodeNominatim(fromQuery),
    geocodeNominatim(toQuery),
  ]);

  if (originRes.status === 'rejected') {
    throw new Error(
      originRes.reason instanceof Error
        ? originRes.reason.message
        : `Geocoding failed for origin "${fromQuery}".`
    );
  }
  if (destRes.status === 'rejected') {
    throw new Error(
      destRes.reason instanceof Error
        ? destRes.reason.message
        : `Geocoding failed for destination "${toQuery}".`
    );
  }

  const origin = originRes.value;
  const dest = destRes.value;
  const greatCircleKm = haversineKm(origin.lat, origin.lon, dest.lat, dest.lon);

  let [car, walking, destInfo, originCoast, destCoast] = await Promise.all([
    fetchOsrmRoute('driving', origin, dest),
    fetchOsrmRoute('foot', origin, dest),
    fetchDestinationWeatherAndTime(dest),
    checkNearCoast(origin),
    checkNearCoast(dest),
  ]);

  // Physical sanity guard: an overland route cannot be shorter than the spherical great-circle distance
  // (public OSRM demo instances can snap trans-oceanic points onto the nearest landmass road network).
  if (
    car.available &&
    typeof car.distanceKm === 'number' &&
    greatCircleKm > 5 &&
    car.distanceKm < greatCircleKm * 0.98
  ) {
    car = {
      available: false,
      source: car.source,
      note: 'No continuous overland car route exists between these locations.',
    };
  }
  if (
    walking.available &&
    typeof walking.distanceKm === 'number' &&
    greatCircleKm > 5 &&
    walking.distanceKm < greatCircleKm * 0.98
  ) {
    walking = {
      available: false,
      source: walking.source,
      note: 'No continuous overland walking route exists between these locations.',
    };
  }

  if (car.error) failures.push({ source: 'OSRM (Car)', reason: car.error });
  if (walking.error) failures.push({ source: 'OSM Routed-Foot', reason: walking.error });
  if (destInfo.weather.status === 'unavailable' && destInfo.weather.error) {
    failures.push({ source: 'Open-Meteo', reason: destInfo.weather.error });
  }
  if (originCoast.error) {
    failures.push({ source: `Overpass Coast Check (${origin.label})`, reason: originCoast.error });
  }
  if (destCoast.error) {
    failures.push({ source: `Overpass Coast Check (${dest.label})`, reason: destCoast.error });
  }

  // Plane estimate strictly from Haversine great-circle distance (explicitly labelled estimate)
  const plane: TravelModeEstimate = {
    available: true,
    distanceKm: greatCircleKm,
    durationHours: greatCircleKm / 850 + 0.5,
    source: 'Haversine (est. 850 km/h)',
    note: 'Great-circle flight estimate incl. 30 min takeoff/landing',
  };

  // Water route: ONLY shown when both places are confirmed near a coast
  let water: TravelModeEstimate;
  if (!originCoast.known || !destCoast.known) {
    water = {
      available: false,
      source: 'OpenStreetMap Coastline',
      error: 'Could not verify whether both locations are coastal, so no water route is estimated.',
    };
  } else if (originCoast.nearCoast && destCoast.nearCoast) {
    const seaKm = greatCircleKm * 1.18;
    water = {
      available: true,
      distanceKm: seaKm,
      durationHours: seaKm / 37, // ~20 knots average vessel speed
      source: 'Coastal check + Haversine',
      note: 'Both places are coastal (rough sea corridor est. at 20 knots; no live maritime routing).',
    };
  } else {
    const inlandNames = [
      !originCoast.nearCoast ? origin.label : null,
      !destCoast.nearCoast ? dest.label : null,
    ]
      .filter(Boolean)
      .join(' and ');
    water = {
      available: false,
      source: 'OpenStreetMap Coastline',
      note: `Water route isn't possible because ${inlandNames} ${
        inlandNames.includes(' and ') ? 'are' : 'is'
      } inland (not near a coast).`,
    };
  }

  return {
    origin: {
      ...origin,
      nearCoast: originCoast.known ? originCoast.nearCoast : undefined,
    },
    destination: {
      ...dest,
      timeZone: destInfo.timeZone,
      localTimeText: destInfo.localTimeText,
      localDateText: destInfo.localDateText,
      nearCoast: destCoast.known ? destCoast.nearCoast : undefined,
      weather: destInfo.weather,
    },
    greatCircleKm,
    plane,
    car,
    walking,
    water,
    failures,
    fetchedAt: Date.now(),
  };
}
