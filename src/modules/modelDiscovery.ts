/**
 * Section 3 — Model Discovery & Browser Caching Module
 * Ordered real search chain:
 *   1. Sketchfab public Data API (CC0, CC-BY, CC-BY-SA only)
 *   2. Poly Pizza API (requires POLY_PIZZA_API_KEY)
 *   3. NASA 3D Resources (public domain, zero key needed)
 *   4. Labelled wireframe placeholder (when nothing free matches)
 */

import type { ModelCapabilities, ResearchDossier } from '../types';
export { getCachedGlb, setCachedGlb } from '../utils/glbCache';

export function isReusableLicense(license: string, slug?: string): boolean {
  const s = `${slug || ''} ${license || ''}`.toLowerCase();
  if (/noncommercial|\bnc\b|noderiv|\bnd\b|editorial|standard|commercial/i.test(s)) {
    return false;
  }
  return /\b(cc0|public domain|cc-by|cc by|attribution|by-sa)\b/i.test(s);
}

export async function searchRealWorldModel(
  query: string,
  signal?: AbortSignal
): Promise<ResearchDossier> {
  const clean = query.trim();
  if (!clean) {
    throw new Error('Please enter an object name to search.');
  }
  const resp = await fetch('/api/research', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: clean }),
    signal,
  });
  if (!resp.ok) {
    let serverErr = `Search failed (HTTP ${resp.status}).`;
    try {
      const json = (await resp.json()) as { error?: string };
      if (json.error) serverErr = json.error;
    } catch {
      // Keep HTTP status message
    }
    throw new Error(serverErr);
  }
  return (await resp.json()) as ResearchDossier;
}

export async function fetchModelCapabilities(): Promise<ModelCapabilities | null> {
  try {
    const resp = await fetch('/api/models/capabilities');
    if (!resp.ok) return null;
    return (await resp.json()) as ModelCapabilities;
  } catch {
    return null;
  }
}
