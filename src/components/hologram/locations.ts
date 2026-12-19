import type { GlobeTarget } from '../../types';

/**
 * Verified WGS-84 geographic coordinates for fast, offline-resilient globe focus.
 * Unknown locations fall back to Gemini Live's supplied lat/lon or /api/geocode.
 */
export const KNOWN_LOCATIONS: Record<string, GlobeTarget> = {
  earth: { label: 'Planet Earth', kind: 'planet', lat: 20, lon: 15, zoom: 4.6 },
  world: { label: 'Planet Earth', kind: 'planet', lat: 20, lon: 15, zoom: 4.6 },
  india: { label: 'India', country: 'India', kind: 'country', lat: 22.5937, lon: 78.9629, zoom: 2.8 },
  'new delhi': { label: 'New Delhi', country: 'India', kind: 'city', lat: 28.6139, lon: 77.209, zoom: 2.25 },
  delhi: { label: 'New Delhi', country: 'India', kind: 'city', lat: 28.6139, lon: 77.209, zoom: 2.25 },
  mumbai: { label: 'Mumbai', country: 'India', kind: 'city', lat: 19.076, lon: 72.8777, zoom: 2.25 },
  kolkata: { label: 'Kolkata', country: 'India', kind: 'city', lat: 22.5726, lon: 88.3639, zoom: 2.25 },
  bengaluru: { label: 'Bengaluru', country: 'India', kind: 'city', lat: 12.9716, lon: 77.5946, zoom: 2.25 },
  bangalore: { label: 'Bengaluru', country: 'India', kind: 'city', lat: 12.9716, lon: 77.5946, zoom: 2.25 },
  chennai: { label: 'Chennai', country: 'India', kind: 'city', lat: 13.0827, lon: 80.2707, zoom: 2.25 },
  hyderabad: { label: 'Hyderabad', country: 'India', kind: 'city', lat: 17.385, lon: 78.4867, zoom: 2.25 },
  'taj mahal': { label: 'Taj Mahal', country: 'India', kind: 'landmark', lat: 27.1751, lon: 78.0421, zoom: 2.15 },
  london: { label: 'London', country: 'United Kingdom', kind: 'city', lat: 51.5072, lon: -0.1276, zoom: 2.2 },
  'united kingdom': { label: 'United Kingdom', country: 'United Kingdom', kind: 'country', lat: 54.0, lon: -2.0, zoom: 2.6 },
  uk: { label: 'United Kingdom', country: 'United Kingdom', kind: 'country', lat: 54.0, lon: -2.0, zoom: 2.6 },
  paris: { label: 'Paris', country: 'France', kind: 'city', lat: 48.8566, lon: 2.3522, zoom: 2.2 },
  france: { label: 'France', country: 'France', kind: 'country', lat: 46.2276, lon: 2.2137, zoom: 2.65 },
  'eiffel tower': { label: 'Eiffel Tower', country: 'France', kind: 'landmark', lat: 48.8584, lon: 2.2945, zoom: 2.15 },
  'new york': { label: 'New York', country: 'United States', kind: 'city', lat: 40.7128, lon: -74.006, zoom: 2.2 },
  'new york city': { label: 'New York', country: 'United States', kind: 'city', lat: 40.7128, lon: -74.006, zoom: 2.2 },
  nyc: { label: 'New York', country: 'United States', kind: 'city', lat: 40.7128, lon: -74.006, zoom: 2.2 },
  'united states': { label: 'United States', country: 'United States', kind: 'country', lat: 39.8283, lon: -98.5795, zoom: 3.0 },
  usa: { label: 'United States', country: 'United States', kind: 'country', lat: 39.8283, lon: -98.5795, zoom: 3.0 },
  'los angeles': { label: 'Los Angeles', country: 'United States', kind: 'city', lat: 34.0522, lon: -118.2437, zoom: 2.2 },
  'san francisco': { label: 'San Francisco', country: 'United States', kind: 'city', lat: 37.7749, lon: -122.4194, zoom: 2.2 },
  japan: { label: 'Japan', country: 'Japan', kind: 'country', lat: 36.2048, lon: 138.2529, zoom: 2.7 },
  tokyo: { label: 'Tokyo', country: 'Japan', kind: 'city', lat: 35.6762, lon: 139.6503, zoom: 2.2 },
  australia: { label: 'Australia', country: 'Australia', kind: 'country', lat: -25.2744, lon: 133.7751, zoom: 2.9 },
  sydney: { label: 'Sydney', country: 'Australia', kind: 'city', lat: -33.8688, lon: 151.2093, zoom: 2.2 },
  china: { label: 'China', country: 'China', kind: 'country', lat: 35.8617, lon: 104.1954, zoom: 3.0 },
  beijing: { label: 'Beijing', country: 'China', kind: 'city', lat: 39.9042, lon: 116.4074, zoom: 2.2 },
  dubai: { label: 'Dubai', country: 'UAE', kind: 'city', lat: 25.2048, lon: 55.2708, zoom: 2.2 },
  singapore: { label: 'Singapore', country: 'Singapore', kind: 'city', lat: 1.3521, lon: 103.8198, zoom: 2.2 },
  germany: { label: 'Germany', country: 'Germany', kind: 'country', lat: 51.1657, lon: 10.4515, zoom: 2.6 },
  berlin: { label: 'Berlin', country: 'Germany', kind: 'city', lat: 52.52, lon: 13.405, zoom: 2.2 },
  italy: { label: 'Italy', country: 'Italy', kind: 'country', lat: 41.8719, lon: 12.5674, zoom: 2.6 },
  rome: { label: 'Rome', country: 'Italy', kind: 'city', lat: 41.9028, lon: 12.4964, zoom: 2.2 },
  europe: { label: 'Europe', kind: 'continent', lat: 51.0, lon: 12.0, zoom: 3.15 },
  asia: { label: 'Asia', kind: 'continent', lat: 34.0, lon: 95.0, zoom: 3.55 },
  africa: { label: 'Africa', kind: 'continent', lat: 2.0, lon: 22.0, zoom: 3.5 },
  brazil: { label: 'Brazil', country: 'Brazil', kind: 'country', lat: -14.235, lon: -51.9253, zoom: 2.95 },
  canada: { label: 'Canada', country: 'Canada', kind: 'country', lat: 56.1304, lon: -106.3468, zoom: 3.1 },
  russia: { label: 'Russia', country: 'Russia', kind: 'country', lat: 61.524, lon: 105.3188, zoom: 3.25 },
  egypt: { label: 'Egypt', country: 'Egypt', kind: 'country', lat: 26.8206, lon: 30.8025, zoom: 2.65 },
  cairo: { label: 'Cairo', country: 'Egypt', kind: 'city', lat: 30.0444, lon: 31.2357, zoom: 2.2 },
  switzerland: { label: 'Switzerland', country: 'Switzerland', kind: 'country', lat: 46.8182, lon: 8.2275, zoom: 2.5 },
  'south korea': { label: 'South Korea', country: 'South Korea', kind: 'country', lat: 35.9078, lon: 127.7669, zoom: 2.6 },
  seoul: { label: 'Seoul', country: 'South Korea', kind: 'city', lat: 37.5665, lon: 126.978, zoom: 2.2 },
  'statue of liberty': { label: 'Statue of Liberty', country: 'United States', kind: 'landmark', lat: 40.6892, lon: -74.0445, zoom: 2.15 },
  'great wall': { label: 'Great Wall of China', country: 'China', kind: 'landmark', lat: 40.4319, lon: 116.5704, zoom: 2.25 },
  'mount everest': { label: 'Mount Everest', country: 'Nepal / Tibet', kind: 'landmark', lat: 27.9881, lon: 86.925, zoom: 2.2 },
};

export function resolveKnownLocation(query: string): GlobeTarget | null {
  const key = query.trim().toLowerCase();
  if (!key) return null;
  if (KNOWN_LOCATIONS[key]) return KNOWN_LOCATIONS[key];
  for (const [k, target] of Object.entries(KNOWN_LOCATIONS)) {
    if (key.includes(k) && k.length >= 4) {
      return target;
    }
  }
  return null;
}

/**
 * Converts geographic WGS-84 (lat, lon) in degrees to a 3D point on a sphere
 * matching Three.js SphereGeometry default equirectangular UV mapping.
 */
export function latLonToVector3(
  lat: number,
  lon: number,
  radius: number
): { x: number; y: number; z: number } {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lon + 180) * Math.PI) / 180;
  return {
    x: -radius * Math.sin(phi) * Math.cos(theta),
    y: radius * Math.cos(phi),
    z: radius * Math.sin(phi) * Math.sin(theta),
  };
}
