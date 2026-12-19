/**
 * Section 4 — Credits, Trust Labels & Radical Honesty Module
 * Single source of truth for Verified / Reconstructed / Approximate badges,
 * attribution lines, honest limitations, failure messages, and Needs Setup items.
 */

import type {
  AssetMetadata,
  HologramTrustLabel,
  ModelCapabilities,
  NeedsSetupItem,
} from '../types';

export interface TrustBadgeMeta {
  label: HologramTrustLabel;
  description: string;
  badgeClass: string;
}

export function getTrustBadgeMeta(label?: HologramTrustLabel): TrustBadgeMeta {
  const resolved: HologramTrustLabel = label || 'Approximate';
  if (resolved === 'Verified') {
    return {
      label: 'Verified',
      description: 'Real downloaded 3D model matching your request.',
      badgeClass: 'border-[#00CFFF]/55 bg-[#00CFFF]/14 text-[#EAFBFF]',
    };
  }
  if (resolved === 'Reconstructed') {
    return {
      label: 'Reconstructed',
      description: 'Built by the app from reference data or parts.',
      badgeClass: 'border-[#00A6FF]/42 bg-[#00A6FF]/12 text-[#A8E8FF]',
    };
  }
  return {
    label: 'Approximate',
    description: 'Close substitute or labelled wireframe placeholder.',
    badgeClass: 'border-[#A8E8FF]/30 bg-[#020B18]/80 text-[#A8E8FF]/85',
  };
}

export interface FormattedCredit {
  website: string;
  modelName: string;
  author: string;
  license: string;
  sourceUrl: string | null;
  limitationNote: string | null;
}

export function formatModelCredit(meta: AssetMetadata): FormattedCredit {
  const sourceUrl =
    meta.sourceUrl && /^https:\/\//i.test(meta.sourceUrl) ? meta.sourceUrl : null;
  return {
    website: meta.website || meta.source || 'Local GLB',
    modelName: meta.objectName,
    author: meta.author || meta.source || 'Unknown creator',
    license: meta.license || 'License not specified',
    sourceUrl,
    limitationNote: meta.limitationNote || null,
  };
}

export function formatSearchFailure(err: unknown): string {
  if (err instanceof Error && err.message.trim()) {
    return `Search failed: ${err.message.trim()}`;
  }
  return 'Search failed due to a network or server error. Nothing was faked—please try again.';
}

export function buildNeedsSetupItems(
  capabilities: ModelCapabilities | null
): NeedsSetupItem[] {
  const items: NeedsSetupItem[] = [
    {
      id: 'sketchfab-token',
      title: 'Sketchfab Direct GLB Streaming',
      status: capabilities?.sketchfabTokenConfigured ? 'ready' : 'needs-setup',
      missingKey: 'SKETCHFAB_API_TOKEN',
      explanation: capabilities?.sketchfabTokenConfigured
        ? 'Connected. Reusable CC0/CC-BY/CC-BY-SA Sketchfab models can stream directly onto the stage.'
        : 'Search finds Creative Commons links on Sketchfab right now, but direct in-stage GLB downloads require a free SKETCHFAB_API_TOKEN added in AI Studio Settings > Secrets.',
    },
    {
      id: 'poly-pizza-key',
      title: 'Poly Pizza 3D Search',
      status: capabilities?.polyPizzaKeyConfigured ? 'ready' : 'needs-setup',
      missingKey: 'POLY_PIZZA_API_KEY',
      explanation: capabilities?.polyPizzaKeyConfigured
        ? 'Connected. Free low-poly CC0/CC-BY Poly Pizza models are enabled as fallback #2.'
        : 'Currently skipped honestly because POLY_PIZZA_API_KEY is not set. Add a free key from poly.pizza in AI Studio Settings > Secrets to enable it.',
    },
    {
      id: 'nasa-3d',
      title: 'NASA 3D Resources (Public Domain)',
      status: 'ready',
      explanation:
        'Works right out of the box with zero API key. Streams real public-domain spacecraft and science GLB models via the server proxy.',
    },
    {
      id: 'image-to-3d',
      title: 'Automatic Image-to-3D Reconstruction',
      status: capabilities?.reconstructionKeyConfigured ? 'ready' : 'needs-setup',
      missingKey: 'RECONSTRUCTION_API_KEY',
      explanation: capabilities?.reconstructionKeyConfigured
        ? 'External reconstruction service key detected.'
        : 'Not set up (no paid 3D generation API key configured). When no free GLB matches, Jarvis shows a labelled wireframe placeholder instead of pretending.',
    },
    {
      id: 'desktop-background',
      title: 'Always-On Background Wake Word',
      status: 'browser-limit',
      explanation:
        'Inside a web browser inside AI Studio, tabs suspend microphones when minimized, closed, or locked. Keep this tab active for wake-word standby.',
    },
  ];
  return items;
}
