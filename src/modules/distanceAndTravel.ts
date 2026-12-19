/**
 * Section 15 — Distance & Travel Client Helpers
 * Calls /api/travel which uses free OpenStreetMap Nominatim geocoding,
 * Haversine great-circle distance, OSRM car/walking routing, Open-Meteo
 * live destination weather/local time, and honest coastal water-route checks.
 * Never guesses any number or route.
 */

import type { TravelReport } from '../types';

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function formatTravelDuration(hours?: number): string {
  if (typeof hours !== 'number' || !Number.isFinite(hours) || hours < 0) {
    return '—';
  }
  if (hours < 1) {
    return `${Math.max(1, Math.round(hours * 60))} min`;
  }
  const days = Math.floor(hours / 24);
  const remHours = Math.floor(hours % 24);
  const remMins = Math.round((hours - Math.floor(hours)) * 60);
  if (days >= 2) {
    return remHours > 0 ? `${days}d ${remHours}h` : `${days} days`;
  }
  if (days === 1) {
    return `1d ${remHours}h`;
  }
  return remMins > 0 ? `${remHours}h ${remMins}m` : `${remHours}h`;
}

export function formatDistanceKm(km?: number): string {
  if (typeof km !== 'number' || !Number.isFinite(km) || km < 0) {
    return '—';
  }
  if (km < 1) return `${Math.round(km * 1000)} m`;
  if (km < 100) return `${km.toFixed(1)} km`;
  return `${Math.round(km).toLocaleString()} km`;
}

export async function fetchTravelReport(
  from: string,
  to: string
): Promise<TravelReport> {
  const resp = await fetch(
    `/api/travel?from=${encodeURIComponent(from.trim())}&to=${encodeURIComponent(to.trim())}`
  );
  const data = (await resp.json()) as TravelReport & { error?: string };
  if (!resp.ok) {
    throw new Error(data.error || `Travel lookup failed (HTTP ${resp.status}).`);
  }
  return data;
}
