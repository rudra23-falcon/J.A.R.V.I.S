import type { GoogleGenAI } from '@google/genai';
import { searchAssetLibrary } from './src/components/hologram/assetLibrary.ts';
import type {
  AssetMetadata,
  ComparisonPayload,
  DirectModelSource,
  GlobeTarget,
  HologramTrustLabel,
  ProviderSearchStatus,
  Repo3DCandidate,
  ResearchDossier,
  ResearchPipelineStatus,
  ResearchSource,
} from './src/types.ts';

const RESEARCH_CACHE_TTL_MS = 30 * 60 * 1000;
const GROUNDING_COOLDOWN_MS = 10 * 60 * 1000;
const NASA_INDEX_TTL_MS = 6 * 60 * 60 * 1000;
const researchCache = new Map<string, ResearchDossier>();
let searchGroundingCooldownUntil = 0;

interface NasaModelEntry {
  path: string;
  name: string;
  tokens: string[];
  rawUrl: string;
  viewerUrl: string;
}

let nasaIndexCache: { items: NasaModelEntry[]; fetchedAt: number } | null = null;

interface GroundedJsonFields {
  objectName?: string;
  manufacturer?: string;
  model?: string;
  generation?: string;
  year?: string;
  variant?: string;
  category?: string;
  dimensions?: string;
  summary?: string;
  spokenDescription?: string;
  keySpecs?: string[];
  interiorDetails?: string;
  powertrainOrMaterial?: string;
  confidence?: 'high' | 'medium' | 'low';
  isGeographicLocation?: boolean;
  locationLabel?: string;
}

interface WikiLookupResult {
  sources: ResearchSource[];
  extract: string;
  title?: string;
  coordinates?: { lat: number; lon: number };
}

function isReusableCcLicense(label: string, slug?: string): boolean {
  const s = `${slug || ''} ${label || ''}`.toLowerCase();
  // Strictly allow CC0, CC-BY, CC-BY-SA (reject NC, ND, Standard, Editorial, Paid)
  if (/noncommercial|\bnc\b|noderiv|\bnd\b|editorial|standard|commercial/i.test(s)) {
    return false;
  }
  return /\b(cc0|public domain|cc-by|cc by|attribution|by-sa)\b/i.test(s);
}

function tokenizeQuery(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !/^(the|and|for|show|me|my|model|3d|please|with|give)$/.test(t));
}

function scoreNameMatch(query: string, candidateName: string, likeCount = 0, faceCount = 0): number {
  const qNorm = query.toLowerCase().trim();
  const cNorm = candidateName.toLowerCase();
  const qTokens = tokenizeQuery(query);
  if (qTokens.length === 0) return 0;

  let score = 0;
  if (cNorm === qNorm) score += 100;
  else if (cNorm.includes(qNorm)) score += 60;

  let matchedTokens = 0;
  for (const tok of qTokens) {
    if (cNorm.includes(tok)) {
      matchedTokens += 1;
      score += 20;
    }
  }
  if (matchedTokens === 0) return 0;
  if (matchedTokens === qTokens.length) score += 25;

  // Popularity & reasonable geometry quality boost
  score += Math.min(20, Math.log10(Math.max(1, likeCount + 1)) * 6);
  if (faceCount >= 500 && faceCount <= 250000) score += 8;
  else if (faceCount > 250000 && faceCount <= 600000) score += 3;
  return score;
}

function extractJsonBlock(text: string): GroundedJsonFields | null {
  const cleaned = text.trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as GroundedJsonFields;
  } catch {
    return null;
  }
}

function extractUrlCitations(interaction: unknown): ResearchSource[] {
  const seen = new Set<string>();
  const sources: ResearchSource[] = [];
  const steps = (interaction as { steps?: Array<Record<string, unknown>> })?.steps ?? [];

  for (const step of steps) {
    if (step.type !== 'model_output') continue;
    const content = (step.content as Array<Record<string, unknown>>) ?? [];
    for (const block of content) {
      if (block.type !== 'text') continue;
      const annotations = (block.annotations as Array<Record<string, unknown>>) ?? [];
      for (const ann of annotations) {
        if (ann.type === 'url_citation' && typeof ann.url === 'string' && ann.url.startsWith('http')) {
          if (seen.has(ann.url)) continue;
          seen.add(ann.url);
          let title = typeof ann.title === 'string' && ann.title.trim() ? ann.title.trim() : '';
          if (!title) {
            try {
              title = new URL(ann.url).hostname.replace(/^www\./, '');
            } catch {
              title = ann.url;
            }
          }
          sources.push({ title, url: ann.url });
        }
      }
    }
  }
  return sources.slice(0, 8);
}

function mergeSources(...lists: ResearchSource[][]): ResearchSource[] {
  const seen = new Set<string>();
  const merged: ResearchSource[] = [];
  for (const list of lists) {
    for (const src of list) {
      if (!src?.url || seen.has(src.url)) continue;
      seen.add(src.url);
      merged.push(src);
    }
  }
  return merged.slice(0, 8);
}

function looksLikePlace(query: string): boolean {
  return /,|\b(city|town|country|mountain|mount|tower|temple|palace|taj mahal|bridge|statue|pyramid|colosseum|monument|cathedral|airport|island|river|lake|park|fort|museum|opera house|eiffel|india|london|tokyo|paris|new york|agra|dubai|sydney|rome|cairo|giza)\b/i.test(
    query
  );
}

async function searchWikipediaSources(query: string): Promise<WikiLookupResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=3&format=json&utf8=1&srsearch=${encodeURIComponent(
      query
    )}`;
    const resp = await fetch(searchUrl, {
      headers: {
        'User-Agent': 'JARVIS-Hologram-Engine/1.0',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!resp.ok) return { sources: [], extract: '' };

    const data = (await resp.json()) as {
      query?: {
        search?: Array<{ title?: string; pageid?: number }>;
      };
    };
    const hits = (data.query?.search ?? []).filter((h) => h.title);
    if (hits.length === 0) return { sources: [], extract: '' };

    const sources: ResearchSource[] = hits.map((h) => ({
      title: `${h.title} — Wikipedia`,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(String(h.title).replace(/ /g, '_'))}`,
    }));

    const topTitle = hits[0].title!;
    let extract = '';
    let coordinates: { lat: number; lon: number } | undefined;

    try {
      const summaryResp = await fetch(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
          topTitle.replace(/ /g, '_')
        )}`,
        {
          headers: {
            'User-Agent': 'JARVIS-Hologram-Engine/1.0',
            Accept: 'application/json',
          },
          signal: controller.signal,
        }
      );
      if (summaryResp.ok) {
        const sumData = (await summaryResp.json()) as {
          extract?: string;
          coordinates?: { lat?: number; lon?: number };
          content_urls?: { desktop?: { page?: string } };
        };
        if (typeof sumData.extract === 'string') {
          extract = sumData.extract;
        }
        if (
          sumData.coordinates &&
          typeof sumData.coordinates.lat === 'number' &&
          typeof sumData.coordinates.lon === 'number'
        ) {
          coordinates = {
            lat: sumData.coordinates.lat,
            lon: sumData.coordinates.lon,
          };
        }
        if (sumData.content_urls?.desktop?.page) {
          sources[0].url = sumData.content_urls.desktop.page;
        }
      }
    } catch {
      // Keep search result URLs even if summary call times out
    }

    return { sources, extract, title: topTitle, coordinates };
  } catch {
    return { sources: [], extract: '' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Step 1: Sketchfab public Data API v3 — STRICTLY Creative Commons (CC0, CC-BY, CC-BY-SA).
 * Picks best match by name, popularity, and geometry quality.
 * Requests a direct GLB download URL ONLY if SKETCHFAB_API_TOKEN is configured.
 */
async function searchSketchfabCcModels(query: string): Promise<{
  candidates: Repo3DCandidate[];
  directModel: DirectModelSource | null;
  status: ProviderSearchStatus;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const url = `https://api.sketchfab.com/v3/search?type=models&downloadable=true&licenses=cc0,by,by-sa&sort_by=-likeCount&count=12&q=${encodeURIComponent(
      query
    )}`;
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'JARVIS-Hologram-Engine/1.0',
    };
    const token = process.env.SKETCHFAB_API_TOKEN?.trim();
    if (token) {
      headers.Authorization = `Token ${token}`;
    }

    const resp = await fetch(url, { headers, signal: controller.signal });
    if (!resp.ok) {
      return {
        candidates: [],
        directModel: null,
        status: {
          name: 'Sketchfab (CC0/BY/BY-SA)',
          status: 'error',
          detail: `HTTP ${resp.status} from Sketchfab public API`,
        },
      };
    }

    const data = (await resp.json()) as {
      results?: Array<{
        uid?: string;
        name?: string;
        viewerUrl?: string;
        likeCount?: number;
        faceCount?: number;
        isDownloadable?: boolean;
        user?: { displayName?: string; username?: string };
        license?: { label?: string; fullName?: string; slug?: string } | null;
        thumbnails?: { images?: Array<{ url?: string; width?: number }> };
      }>;
    };

    const rawItems = (data.results ?? []).filter((m) => {
      if (!m.uid || !m.name || !m.viewerUrl || !m.isDownloadable) return false;
      const label = m.license?.label || m.license?.fullName || '';
      return isReusableCcLicense(label, m.license?.slug);
    });

    const ranked = rawItems
      .map((m) => ({
        raw: m,
        score: scoreNameMatch(query, m.name || '', m.likeCount || 0, m.faceCount || 0),
      }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    const candidates: Repo3DCandidate[] = ranked.map(({ raw: m }) => {
      const thumb = m.thumbnails?.images?.sort((a, b) => (a.width ?? 0) - (b.width ?? 0))[0]?.url;
      return {
        provider: 'Sketchfab',
        id: String(m.uid),
        name: String(m.name),
        author: m.user?.displayName || m.user?.username || 'Sketchfab creator',
        license: m.license?.label || m.license?.fullName || 'Creative Commons',
        licenseSlug: m.license?.slug,
        viewerUrl: String(m.viewerUrl),
        thumbnailUrl: thumb,
        faceCount: typeof m.faceCount === 'number' ? m.faceCount : undefined,
        isDownloadable: true,
      };
    });

    if (candidates.length === 0) {
      return {
        candidates: [],
        directModel: null,
        status: {
          name: 'Sketchfab (CC0/BY/BY-SA)',
          status: 'no-match',
          detail: 'No reusable CC0/CC-BY/CC-BY-SA downloadable match found.',
        },
      };
    }

    let directModel: DirectModelSource | null = null;
    if (token) {
      // Request signed GLB URL from official Sketchfab download endpoint
      try {
        const best = candidates[0];
        const dlResp = await fetch(`https://api.sketchfab.com/v3/models/${best.id}/download`, {
          headers: { Authorization: `Token ${token}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(5000),
        });
        if (dlResp.ok) {
          const dlJson = (await dlResp.json()) as { glb?: { url?: string } };
          if (dlJson.glb?.url) {
            best.downloadUrl = dlJson.glb.url;
            directModel = {
              website: 'Sketchfab',
              name: best.name,
              author: best.author,
              license: best.license,
              url: best.viewerUrl,
              downloadUrl: `/api/hologram/glb-proxy?url=${encodeURIComponent(dlJson.glb.url)}`,
              trustLabel: 'Verified',
              limitationNote:
                best.faceCount && best.faceCount < 1500
                  ? 'Low-poly mesh (fewer geometric details).'
                  : undefined,
            };
          }
        }
      } catch {
        // Keep metadata candidates honestly if download call fails
      }
    }

    return {
      candidates,
      directModel,
      status: {
        name: 'Sketchfab (CC0/BY/BY-SA)',
        status: 'matched',
        detail: directModel
          ? `Found ${candidates.length} CC model(s) — direct GLB stream ready.`
          : `Found ${candidates.length} CC model(s). Direct streaming requires SKETCHFAB_API_TOKEN (free account token); clickable links provided.`,
      },
    };
  } catch (err) {
    return {
      candidates: [],
      directModel: null,
      status: {
        name: 'Sketchfab (CC0/BY/BY-SA)',
        status: 'error',
        detail: err instanceof Error ? err.message : 'Sketchfab search timed out.',
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Step 2: Poly Pizza API (CC0 / CC-BY).
 * Requires a free POLY_PIZZA_API_KEY; never fakes results when unset.
 */
async function searchPolyPizzaModels(query: string): Promise<{
  candidates: Repo3DCandidate[];
  directModel: DirectModelSource | null;
  status: ProviderSearchStatus;
}> {
  const apiKey = process.env.POLY_PIZZA_API_KEY?.trim();
  if (!apiKey) {
    return {
      candidates: [],
      directModel: null,
      status: {
        name: 'Poly Pizza (CC0/BY)',
        status: 'key-required',
        detail: 'Skipped — requires free POLY_PIZZA_API_KEY.',
      },
    };
  }

  try {
    const url = `https://api.poly.pizza/v1.1/search/${encodeURIComponent(query)}`;
    const resp = await fetch(url, {
      headers: { 'x-auth-token': apiKey, Accept: 'application/json' },
      signal: AbortSignal.timeout(5500),
    });
    if (!resp.ok) {
      return {
        candidates: [],
        directModel: null,
        status: {
          name: 'Poly Pizza (CC0/BY)',
          status: 'error',
          detail: `HTTP ${resp.status} from Poly Pizza API`,
        },
      };
    }

    const data = (await resp.json()) as {
      results?: Array<{
        ID?: string;
        Title?: string;
        Creator?: { Username?: string };
        Licence?: string;
        Download?: string;
        Thumbnail?: string;
        'Tri Count'?: number;
      }>;
    };

    const hits = (data.results ?? []).filter((m) => {
      if (!m.ID || !m.Title || !m.Download) return false;
      return isReusableCcLicense(m.Licence || 'CC0');
    });

    if (hits.length === 0) {
      return {
        candidates: [],
        directModel: null,
        status: {
          name: 'Poly Pizza (CC0/BY)',
          status: 'no-match',
          detail: 'No matching CC0/CC-BY model on Poly Pizza.',
        },
      };
    }

    const candidates: Repo3DCandidate[] = hits.slice(0, 4).map((m) => ({
      provider: 'Poly Pizza',
      id: String(m.ID),
      name: String(m.Title),
      author: m.Creator?.Username || 'Poly Pizza creator',
      license: m.Licence || 'CC0 1.0',
      viewerUrl: `https://poly.pizza/m/${m.ID}`,
      downloadUrl: m.Download,
      thumbnailUrl: m.Thumbnail,
      faceCount: m['Tri Count'],
      isDownloadable: true,
    }));

    const best = candidates[0];
    const directModel: DirectModelSource | null = best.downloadUrl
      ? {
          website: 'Poly Pizza',
          name: best.name,
          author: best.author,
          license: best.license,
          url: best.viewerUrl,
          downloadUrl: `/api/hologram/glb-proxy?url=${encodeURIComponent(best.downloadUrl)}`,
          trustLabel: 'Verified',
          limitationNote: 'Stylized low-poly geometry from Poly Pizza.',
        }
      : null;

    return {
      candidates,
      directModel,
      status: {
        name: 'Poly Pizza (CC0/BY)',
        status: 'matched',
        detail: `Found ${candidates.length} free CC model(s).`,
      },
    };
  } catch (err) {
    return {
      candidates: [],
      directModel: null,
      status: {
        name: 'Poly Pizza (CC0/BY)',
        status: 'error',
        detail: err instanceof Error ? err.message : 'Poly Pizza search failed.',
      },
    };
  }
}

/**
 * Step 3: NASA 3D Resources (Public Domain, ZERO API key required).
 * Fetches and caches the official GitHub repo file tree (257 real GLB models).
 */
async function loadNasaIndex(): Promise<NasaModelEntry[]> {
  if (nasaIndexCache && Date.now() - nasaIndexCache.fetchedAt < NASA_INDEX_TTL_MS) {
    return nasaIndexCache.items;
  }

  const resp = await fetch(
    'https://api.github.com/repos/nasa/NASA-3D-Resources/git/trees/master?recursive=1',
    {
      headers: {
        'User-Agent': 'JARVIS-Hologram-Engine/1.0',
        Accept: 'application/vnd.github+json',
      },
      signal: AbortSignal.timeout(7000),
    }
  );
  if (!resp.ok) {
    throw new Error(`NASA GitHub API HTTP ${resp.status}`);
  }
  const data = (await resp.json()) as {
    tree?: Array<{ path?: string; type?: string }>;
  };
  const items: NasaModelEntry[] = [];
  for (const node of data.tree ?? []) {
    if (node.type !== 'blob' || !node.path || !/\.glb$/i.test(node.path)) continue;
    const filename = node.path.split('/').pop() || node.path;
    const cleanName = filename.replace(/\.glb$/i, '').replace(/[_-]+/g, ' ').trim();
    const encodedPath = node.path
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    items.push({
      path: node.path,
      name: cleanName,
      tokens: tokenizeQuery(node.path.replace(/\.glb$/i, '')),
      rawUrl: `https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/${encodedPath}`,
      viewerUrl: `https://github.com/nasa/NASA-3D-Resources/blob/master/${encodedPath}`,
    });
  }
  nasaIndexCache = { items, fetchedAt: Date.now() };
  return items;
}

async function searchNasa3DResources(query: string): Promise<{
  candidates: Repo3DCandidate[];
  directModel: DirectModelSource | null;
  status: ProviderSearchStatus;
}> {
  try {
    const items = await loadNasaIndex();
    const qTokens = tokenizeQuery(query);
    if (qTokens.length === 0) {
      return {
        candidates: [],
        directModel: null,
        status: {
          name: 'NASA 3D Resources (Public Domain)',
          status: 'no-match',
          detail: 'Query too broad to match NASA collection.',
        },
      };
    }

    const scored = items
      .map((item) => {
        const lowerName = item.name.toLowerCase();
        const lowerPath = item.path.toLowerCase();
        let score = 0;
        let matched = 0;
        for (const tok of qTokens) {
          if (lowerName.includes(tok)) {
            score += 30;
            matched += 1;
          } else if (lowerPath.includes(tok)) {
            score += 15;
            matched += 1;
          }
        }
        if (matched === 0) return { item, score: 0, exact: false };
        if (matched === qTokens.length) score += 25;
        if (lowerName === query.toLowerCase().trim()) score += 80;
        // Prefer main GLB over variant "(A)" / "(B)" slightly
        if (/\([bc]\)/i.test(item.name)) score -= 4;
        return { item, score, exact: matched === qTokens.length };
      })
      .filter((s) => s.score >= 30)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    if (scored.length === 0) {
      return {
        candidates: [],
        directModel: null,
        status: {
          name: 'NASA 3D Resources (Public Domain)',
          status: 'no-match',
          detail: `Searched ${items.length} NASA public-domain GLBs — no match.`,
        },
      };
    }

    const candidates: Repo3DCandidate[] = scored.map(({ item }) => ({
      provider: 'NASA 3D Resources',
      id: item.path,
      name: item.name,
      author: 'NASA',
      license: 'Public Domain (NASA)',
      licenseSlug: 'public-domain',
      viewerUrl: item.viewerUrl,
      downloadUrl: item.rawUrl,
      isDownloadable: true,
    }));

    const topMatch = scored[0];
    const best = candidates[0];
    const directModel: DirectModelSource = {
      website: 'NASA 3D Resources',
      name: best.name,
      author: 'NASA',
      license: 'Public Domain (NASA)',
      url: best.viewerUrl,
      downloadUrl: `/api/hologram/glb-proxy?url=${encodeURIComponent(best.downloadUrl!)}`,
      trustLabel: topMatch.exact ? 'Verified' : 'Approximate',
      limitationNote: topMatch.exact
        ? 'Official NASA public-domain 3D mesh; may omit fine interior detail.'
        : `Not the exact version asked for: matched "${best.name}" as the closest NASA public-domain substitute for "${query}".`,
    };

    return {
      candidates,
      directModel,
      status: {
        name: 'NASA 3D Resources (Public Domain)',
        status: 'matched',
        detail: topMatch.exact
          ? `Matched "${best.name}" from ${items.length} free public-domain GLBs.`
          : `Closest substitute "${best.name}" (not exact "${query}") from ${items.length} NASA GLBs.`,
      },
    };
  } catch (err) {
    return {
      candidates: [],
      directModel: null,
      status: {
        name: 'NASA 3D Resources (Public Domain)',
        status: 'error',
        detail: err instanceof Error ? err.message : 'NASA collection unavailable.',
      },
    };
  }
}

async function geocodePlace(query: string): Promise<GlobeTarget | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=1&q=${encodeURIComponent(
      query
    )}`;
    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'JARVIS-Hologram-Engine/1.0',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    const rows = (await resp.json()) as Array<{
      lat?: string;
      lon?: string;
      name?: string;
      display_name?: string;
      type?: string;
      address?: { country?: string };
    }>;
    const first = rows[0];
    if (!first?.lat || !first?.lon) return null;
    const lat = Number(first.lat);
    const lon = Number(first.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

    const kind =
      first.type === 'country'
        ? 'country'
        : first.type === 'continent'
          ? 'continent'
          : first.type === 'city' || first.type === 'administrative' || first.type === 'town'
            ? 'city'
            : 'landmark';

    return {
      label: first.name || first.display_name?.split(',')[0] || query,
      country: first.address?.country,
      kind,
      lat,
      lon,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function buildResearchPrompt(query: string, wikiExtract: string): string {
  const contextBlock = wikiExtract
    ? `\nLive Wikipedia reference extract (verify and structure accurately):\n"""${wikiExtract.slice(0, 1400)}"""\n`
    : '';
  return `Verify accurate real-world facts and specifications for: "${query}".${contextBlock}
Return ONLY a strict JSON object with these exact keys (no extra commentary outside JSON):
{
  "objectName": "exact full name including year/model if applicable",
  "manufacturer": "brand/maker or null",
  "model": "model name or null",
  "generation": "generation code/name or null",
  "year": "model year or era or null",
  "variant": "representative variant/trim or null",
  "category": "vehicle|motorcycle|aircraft|ship|weapon|historical|architecture|location|engineering|anatomy|space|other",
  "dimensions": "accurate real-world L x W x H and wheelbase/height/wingspan/length string",
  "summary": "concise 2-sentence factual overview",
  "spokenDescription": "short 1-2 sentence spoken description in Jarvis's voice: witty, dry-humoured, warm, sharp friend, contractions, natural phrasing, zero markdown",
  "keySpecs": ["spec 1", "spec 2", "spec 3", "spec 4"],
  "interiorDetails": "accurate interior/cockpit/internal architecture details if applicable",
  "powertrainOrMaterial": "engine/powertrain or historical materials/construction",
  "confidence": "high|medium|low",
  "isGeographicLocation": true or false,
  "locationLabel": "clean place name if geographic location/landmark, else null"
}`;
}

export async function researchRealWorldObject(
  ai: GoogleGenAI,
  assetLibrary: AssetMetadata[],
  rawQuery: string
): Promise<ResearchDossier> {
  const query = rawQuery.trim();
  const cacheKey = query.toLowerCase();
  const cached = researchCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < RESEARCH_CACHE_TTL_MS) {
    return { ...cached, cached: true };
  }

  const localAsset = searchAssetLibrary(assetLibrary, query);
  const reconstructionAvailable = Boolean(
    process.env.RECONSTRUCTION_API_KEY || process.env.MESHY_API_KEY || process.env.TRIPO_API_KEY
  );

  // Ordered search: Sketchfab (CC0/BY/BY-SA) -> Poly Pizza -> NASA 3D Resources
  // Run Wikipedia + Nominatim alongside Sketchfab for snappy response times
  const [wikiResult, sfRes, eagerGeo] = await Promise.all([
    searchWikipediaSources(query),
    searchSketchfabCcModels(query),
    looksLikePlace(query) ? geocodePlace(query) : Promise.resolve(null),
  ]);

  const searchedProviders: ProviderSearchStatus[] = [sfRes.status];
  let repoCandidates: Repo3DCandidate[] = [...sfRes.candidates];
  let directModelSource: DirectModelSource | null = sfRes.directModel;

  // If Sketchfab didn't yield a direct downloadable GLB, check Poly Pizza then NASA 3D Resources
  if (!directModelSource) {
    const ppRes = await searchPolyPizzaModels(query);
    searchedProviders.push(ppRes.status);
    repoCandidates = [...repoCandidates, ...ppRes.candidates];
    if (ppRes.directModel) {
      directModelSource = ppRes.directModel;
    }
  }

  if (!directModelSource) {
    const nasaRes = await searchNasa3DResources(query);
    searchedProviders.push(nasaRes.status);
    repoCandidates = [...repoCandidates, ...nasaRes.candidates];
    if (nasaRes.directModel) {
      directModelSource = nasaRes.directModel;
    }
  }

  let fields: GroundedJsonFields | null = null;
  let searchCitations: ResearchSource[] = [];
  let searchQuotaLimited = false;

  if (process.env.GEMINI_API_KEY) {
    const canTrySearchGrounding = Date.now() >= searchGroundingCooldownUntil;

    if (canTrySearchGrounding) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 7000);
        try {
          const interaction = await Promise.race([
            ai.interactions.create({
              model: 'gemini-helium',
              input: buildResearchPrompt(query, wikiResult.extract),
              tools: [{ type: 'google_search' }],
              store: false,
            }),
            new Promise<never>((_, reject) =>
              controller.signal.addEventListener('abort', () => reject(new Error('GROUNDING_TIMEOUT')), {
                once: true,
              })
            ),
          ]);
          searchCitations = extractUrlCitations(interaction);
          fields = extractJsonBlock(interaction.output_text || '');
        } finally {
          clearTimeout(timeout);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('429') || msg.toLowerCase().includes('quota') || msg === 'GROUNDING_TIMEOUT') {
          searchQuotaLimited = true;
          searchGroundingCooldownUntil = Date.now() + GROUNDING_COOLDOWN_MS;
        }
      }
    } else {
      searchQuotaLimited = true;
    }

    if (!fields) {
      try {
        const interaction = await ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input: buildResearchPrompt(query, wikiResult.extract),
          store: false,
        });
        fields = extractJsonBlock(interaction.output_text || '');
      } catch (err) {
        console.warn('[JARVIS Research] Spec extraction error:', err instanceof Error ? err.message : err);
      }
    }
  }

  const sources = mergeSources(searchCitations, wikiResult.sources);

  let geoLocation: GlobeTarget | null = eagerGeo;
  if (
    !geoLocation &&
    wikiResult.coordinates &&
    (fields?.isGeographicLocation || fields?.category === 'location' || fields?.category === 'architecture')
  ) {
    geoLocation = {
      label: fields.locationLabel || wikiResult.title || query,
      kind: 'landmark',
      lat: wikiResult.coordinates.lat,
      lon: wikiResult.coordinates.lon,
    };
  }
  if (
    !geoLocation &&
    (fields?.isGeographicLocation || fields?.category === 'location' || fields?.category === 'architecture')
  ) {
    geoLocation = await geocodePlace(fields.locationLabel || query);
  }

  let verificationStatus: ResearchPipelineStatus = 'grounded-no-glb';
  let trustLabel: HologramTrustLabel = 'Approximate';
  let limitationNote =
    'No free, directly downloadable GLB was found in Sketchfab (without token), Poly Pizza, or NASA 3D Resources. Showing a labelled wireframe placeholder instead of faking a match.';

  if (localAsset?.verificationStatus === 'verified-glb' && localAsset.glbUrl) {
    verificationStatus = 'verified-glb';
    trustLabel = 'Verified';
    limitationNote = `Loaded verified GLB from ${localAsset.source} (${localAsset.license}).`;
    directModelSource = {
      website: localAsset.website || localAsset.source,
      name: localAsset.objectName,
      author: localAsset.author || localAsset.source,
      license: localAsset.license,
      url: localAsset.sourceUrl || localAsset.glbUrl,
      downloadUrl: localAsset.glbUrl,
      trustLabel: 'Verified',
    };
  } else if (directModelSource) {
    verificationStatus = 'verified-glb';
    trustLabel = directModelSource.trustLabel;
    limitationNote =
      directModelSource.limitationNote ||
      `Direct free GLB stream from ${directModelSource.website} (${directModelSource.license}).`;
  } else if (repoCandidates.length > 0) {
    verificationStatus = 'external-3d-candidate';
    trustLabel = 'Approximate';
    limitationNote =
      'Matching Creative Commons (CC0/CC-BY/CC-BY-SA) models exist on Sketchfab, but Sketchfab requires a free SKETCHFAB_API_TOKEN to stream GLBs automatically. Use the direct links below or drop a downloaded .glb onto the stage.';
  } else if (
    localAsset?.verificationStatus === 'procedural-schematic' &&
    (fields?.category === 'engineering' ||
      fields?.category === 'anatomy' ||
      fields?.category === 'space' ||
      query.toLowerCase().includes('engine') ||
      query.toLowerCase().includes('heart') ||
      query.toLowerCase().includes('solar'))
  ) {
    verificationStatus = 'procedural-schematic';
    trustLabel = 'Reconstructed';
    limitationNote =
      'Procedural educational reference built from parts — not a real manufacturer CAD scan.';
  }

  if (searchQuotaLimited) {
    limitationNote +=
      ' Note: Google Search grounding hit 429 quota on this key, so web citations come from Wikipedia.';
  }

  const reconstructionNote = reconstructionAvailable
    ? 'External image-to-3D service key detected.'
    : 'Automatic image-to-3D reconstruction isn\'t set up (no paid API key used).';

  const dossier: ResearchDossier = {
    query,
    objectName: fields?.objectName || directModelSource?.name || localAsset?.objectName || wikiResult.title || query,
    manufacturer: fields?.manufacturer || localAsset?.manufacturer,
    model: fields?.model || localAsset?.model,
    generation: fields?.generation || localAsset?.generation,
    year: fields?.year || localAsset?.year,
    variant: fields?.variant || localAsset?.variant,
    category: fields?.category || localAsset?.category,
    dimensions: fields?.dimensions || localAsset?.specs?.[0],
    summary:
      fields?.summary ||
      (wikiResult.extract ? wikiResult.extract.slice(0, 320) : undefined) ||
      (localAsset?.specs?.join(' · ') ?? `Here's what I actually found for ${query}.`),
    spokenDescription: fields?.spokenDescription || undefined,
    keySpecs:
      Array.isArray(fields?.keySpecs) && fields.keySpecs.length > 0
        ? fields.keySpecs.slice(0, 6)
        : localAsset?.specs ?? [],
    interiorDetails: fields?.interiorDetails || undefined,
    powertrainOrMaterial: fields?.powertrainOrMaterial || undefined,
    confidence:
      fields?.confidence || (directModelSource ? 'high' : sources.length > 0 ? 'medium' : 'low'),
    verificationStatus,
    trustLabel,
    sources,
    repoCandidates,
    directModelSource,
    searchedProviders,
    reconstructionAvailable,
    reconstructionNote,
    limitationNote,
    localAsset,
    geoLocation,
    fetchedAt: Date.now(),
  };

  researchCache.set(cacheKey, dossier);
  return dossier;
}

export async function compareRealWorldModels(
  ai: GoogleGenAI,
  assetLibrary: AssetMetadata[],
  leftQuery: string,
  rightQuery: string
): Promise<ComparisonPayload> {
  const [left, right] = await Promise.all([
    researchRealWorldObject(ai, assetLibrary, leftQuery),
    researchRealWorldObject(ai, assetLibrary, rightQuery),
  ]);

  const highlights: string[] = [];
  if (left.dimensions && right.dimensions) {
    highlights.push(`Size: ${left.objectName} (${left.dimensions}) vs ${right.objectName} (${right.dimensions}).`);
  }
  if (left.powertrainOrMaterial && right.powertrainOrMaterial) {
    highlights.push(`Build: ${left.objectName} (${left.powertrainOrMaterial}) vs ${right.objectName} (${right.powertrainOrMaterial}).`);
  }
  highlights.push(
    `3D status: ${left.objectName} is ${left.trustLabel || 'Approximate'}; ${right.objectName} is ${right.trustLabel || 'Approximate'}.`
  );

  return { left, right, highlights };
}
