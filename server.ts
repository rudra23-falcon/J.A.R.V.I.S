import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';
import {
  INITIAL_ASSET_LIBRARY,
  searchAssetLibrary,
} from './src/components/hologram/assetLibrary.ts';
import {
  compareRealWorldModels,
  researchRealWorldObject,
} from './researchEngine.ts';
import { JARVIS_IDENTITY_PROMPT } from './src/modules/identity.ts';
import { summarizeMemoryConversation } from './memorySummaryServer.ts';
import { computeTravelReport } from './travelEngine.ts';
import type { AssetMetadata } from './src/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
    timeout: 20000,
  },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
    timeout: 20000,
  },
});

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const JARVIS_SYSTEM_INSTRUCTION = JARVIS_IDENTITY_PROMPT;

const ALLOWED_VOICES = new Set([
  'en-gb-training-1',
  'en-gb-training-10',
  'en-gb-tutor-14',
  'en-gb-tutor-8',
  'en-gb-csagent-7',
  'Charon',
  'Fenrir',
  'Puck',
  'Kore',
  'Zephyr',
]);

const DEFAULT_VOICE = 'en-gb-training-1';

const assetLibrary: AssetMetadata[] = [...INITIAL_ASSET_LIBRARY];

const HOLOGRAM_LIVE_TOOLS: FunctionDeclaration[] = [
  {
    name: 'show_location_on_globe',
    description:
      'Transforms the central JARVIS core into a 3D bronze-gold holographic Earth globe, smoothly rotates it to the requested real-world location, zooms in, and highlights the target beacon.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        label: {
          type: Type.STRING,
          description: 'Display name of the planet, continent, country, city, or landmark (e.g., "London", "India", "Eiffel Tower", "Planet Earth").',
        },
        country: {
          type: Type.STRING,
          description: 'Parent country name if applicable.',
        },
        kind: {
          type: Type.STRING,
          enum: ['planet', 'continent', 'country', 'city', 'landmark'],
          description: 'Scale of the geographic target for zoom depth.',
        },
        lat: {
          type: Type.NUMBER,
          description: 'Accurate WGS-84 latitude in degrees (-90 to 90).',
        },
        lon: {
          type: Type.NUMBER,
          description: 'Accurate WGS-84 longitude in degrees (-180 to 180).',
        },
        summary: {
          type: Type.STRING,
          description: 'Optional concise 1-sentence label shown beneath the target name.',
        },
      },
      required: ['label', 'kind', 'lat', 'lon'],
    },
  },
  {
    name: 'show_hologram_object',
    description:
      'Transforms the JARVIS display into a 3D interactive bronze-gold holographic model of the subject being discussed.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        subject: {
          type: Type.STRING,
          enum: [
            'earth',
            'solar_system',
            'sword',
            'car',
            'motorcycle',
            'engine',
            'jet_engine',
            'circuit',
            'eiffel_tower',
            'building',
            'heart',
          ],
          description: 'The 3D holographic model to render.',
        },
        title: {
          type: Type.STRING,
          description: 'Short title for the holographic overlay.',
        },
        subtitle: {
          type: Type.STRING,
          description: 'Short classification or subtitle.',
        },
        highlightPart: {
          type: Type.STRING,
          description:
            'Optional component key to highlight immediately (e.g., "engine", "wheels", "blade", "fuller", "crossguard", "pistons", "crankshaft", "aorta", "left_ventricle", "saturn", "sun", "spire").',
        },
        summary: {
          type: Type.STRING,
          description: 'Optional concise 1-sentence note displayed subtly.',
        },
      },
      required: ['subject', 'title'],
    },
  },
  {
    name: 'control_hologram',
    description:
      'Manipulates the currently visible 3D holographic visualisation (rotate, flip to the other side, zoom in/out, reset/entire globe, highlight a specific part, toggle auto-rotation, go back to previous visualisation, or close to core).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          enum: [
            'rotate_left',
            'rotate_right',
            'flip_other_side',
            'zoom_in',
            'zoom_out',
            'reset_view',
            'highlight_part',
            'auto_rotate_toggle',
            'explode_toggle',
            'previous_view',
            'close_to_core',
          ],
        },
        targetPart: {
          type: Type.STRING,
          description: 'Component key to highlight when action is highlight_part.',
        },
        degrees: {
          type: Type.NUMBER,
          description: 'Optional rotation amount in degrees.',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'lookup_verified_model',
    description:
      'Checks JARVIS central verified 3D Asset Registry for a specific real-world vehicle, brand, generation, year, motorcycle, or historical sword/weapon (e.g., "Toyota Fortuner", "Kia Seltos", "Mahindra Scorpio-N", "Japanese Katana"). ALWAYS call this before claiming to show a specific real-world brand or model.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Exact requested object/brand/model/generation/year (e.g., "2025 Toyota Fortuner", "Kia Seltos", "Japanese katana").',
        },
        showAlternative: {
          type: Type.BOOLEAN,
          description: 'Only true if the user explicitly asked to view a clearly labeled generic schematic alternative.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'research_real_world_object',
    description:
      'Runs JARVIS live Real-World Data-to-3D Research Engine: performs real Google Search grounding for exact specs, dimensions, year, generation, interior details, and citations, plus searches Sketchfab official API for licensed 3D model candidates and checks the local verified GLB registry.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description:
            'Exact real-world object, model, generation, year, or landmark (e.g., "Toyota Fortuner", "2026 Toyota Fortuner", "Kia Seltos", "Japanese katana", "Boeing 787").',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'compare_models',
    description:
      'Performs live side-by-side grounded comparison between two real-world objects/vehicles using Google Search grounding and 3D registry lookup (e.g., "Toyota Fortuner" vs "Kia Seltos").',
    parameters: {
      type: Type.OBJECT,
      properties: {
        leftQuery: {
          type: Type.STRING,
          description: 'First object/model to compare.',
        },
        rightQuery: {
          type: Type.STRING,
          description: 'Second object/model to compare.',
        },
      },
      required: ['leftQuery', 'rightQuery'],
    },
  },
  {
    name: 'return_to_core',
    description:
      'Dismisses the active 3D hologram and transitions smoothly back to the central JARVIS neural energy core.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'recall_memory',
    description:
      'Opens the stored persistent memory card ONLY when the user explicitly asks to see or hear what Jarvis remembers about them (e.g., "what do you remember about me?", "show my memory").',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'request_forget_memory',
    description:
      'Stages a confirmation prompt to forget ONE stored memory item when the user says "forget this" or asks to forget a specific fact/topic. Never deletes without confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        topic: {
          type: Type.STRING,
          description: 'Optional topic or fact phrase to match. Omit if the user simply said "forget this".',
        },
      },
    },
  },
  {
    name: 'request_clear_memory',
    description:
      'Stages a confirmation prompt to wipe ALL stored persistent memory when the user says "clear memory" or "wipe everything". Never wipes without confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'confirm_memory_action',
    description:
      'Executes or cancels a pending forget/clear memory confirmation after the user explicitly says yes/confirm or no/cancel.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        confirmed: {
          type: Type.BOOLEAN,
          description: 'True only if the user explicitly confirmed deletion, false if cancelled.',
        },
      },
      required: ['confirmed'],
    },
  },
  {
    name: 'set_proactive_mode',
    description:
      'Turns proactive Jarvis nudges off ("quiet mode") or back on ("normal mode").',
    parameters: {
      type: Type.OBJECT,
      properties: {
        quiet: {
          type: Type.BOOLEAN,
          description: 'True for quiet mode (nudges off), false for normal mode (nudges on).',
        },
      },
      required: ['quiet'],
    },
  },
  {
    name: 'start_teaching_mode',
    description:
      'Starts an interactive animated step-by-step teaching hologram (e.g., jet engine, electric circuit, car engine, heart, solar system), lighting up each part in sequence with one short line per part.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        topic: {
          type: Type.STRING,
          description: 'Topic the user wants explained (e.g., "jet engine", "circuit", "car engine", "heart", "solar system").',
        },
      },
      required: ['topic'],
    },
  },
  {
    name: 'control_teaching_mode',
    description:
      'Controls an active teaching walkthrough: pause, resume, next step, previous step, or stop.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          enum: ['pause', 'resume', 'next', 'prev', 'stop'],
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'show_distance_and_travel',
    description:
      'Draws a glowing arc between two places on the globe, computes real Haversine distance, fetches live destination local time & weather from Open-Meteo, car/walking routes from OpenStreetMap OSRM, and checks coastal feasibility for water travel.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        origin: {
          type: Type.STRING,
          description: 'Starting city, landmark, or country.',
        },
        destination: {
          type: Type.STRING,
          description: 'Destination city, landmark, or country.',
        },
      },
      required: ['origin', 'destination'],
    },
  },
];

// Circuit-breaker cooldown map so rate-limited models are never retried for 10 minutes
const modelCooldownUntil = new Map<string, number>();

interface HistoryTurn {
  role: 'user' | 'assistant';
  text: string;
}

function getOrderedChatModels(): string[] {
  const now = Date.now();
  // Primary fast voice model first, secondary fallback if needed
  const candidates = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
  const active = candidates.filter((m) => (modelCooldownUntil.get(m) ?? 0) <= now);
  return active.length > 0 ? active : ['gemini-3.5-flash-lite'];
}

function markModelCooldown(model: string, status: number) {
  if (status === 429) {
    modelCooldownUntil.set(model, Date.now() + 10 * 60 * 1000);
  } else if (status === 503) {
    modelCooldownUntil.set(model, Date.now() + 60 * 1000);
  }
}

function extractInteractionText(interaction: {
  output_text?: string;
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
}): string {
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  if (Array.isArray(interaction.steps)) {
    const joined = interaction.steps
      .filter((step) => step.type === 'model_output')
      .flatMap((step) => step.content ?? [])
      .filter((part) => part.type === 'text' && typeof part.text === 'string')
      .map((part) => part.text ?? '')
      .join('');
    if (joined.trim()) {
      return joined.trim();
    }
  }
  return '';
}

function cleanTextForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' Code block omitted for audio. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2500);
}

function formatApiError(err: unknown): { status: number; message: string } {
  const errorObj = err as { status?: number; message?: string; code?: number };
  const rawMessage = errorObj?.message || 'An unexpected AI service error occurred.';
  const status = typeof errorObj?.status === 'number' ? errorObj.status : 500;

  if (
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('PERMISSION_DENIED') ||
    status === 403
  ) {
    return {
      status: 403,
      message:
        'API key is invalid or missing permissions. Please check GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429') || status === 429) {
    return {
      status: 429,
      message: 'Rate limit reached for the AI service. Please wait a moment and retry.',
    };
  }
  if (status === 404 || rawMessage.includes('NOT_FOUND')) {
    return {
      status: 404,
      message: 'The requested AI model endpoint was not found.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMessage,
  };
}

function buildConversationFallbackInput(
  history: HistoryTurn[],
  currentMessage: string
): string {
  const recent = history.slice(-12);
  if (recent.length === 0) {
    return currentMessage;
  }
  const transcript = recent
    .map((turn) => `${turn.role === 'user' ? 'Sir' : 'JARVIS'}: ${turn.text}`)
    .join('\n');
  return `Previous conversation:\n${transcript}\n\nSir: ${currentMessage}`;
}

function parseChatBody(body: {
  message?: unknown;
  history?: unknown;
  previousInteractionId?: unknown;
}): {
  message: string;
  history: HistoryTurn[];
  previousInteractionId?: string;
  validationError?: string;
} {
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message) {
    return {
      message: '',
      history: [],
      validationError: 'Please enter or speak a message for Jarvis.',
    };
  }
  if (message.length > 8000) {
    return {
      message: '',
      history: [],
      validationError: 'Message is too long. Please keep requests under 8,000 characters.',
    };
  }

  const history: HistoryTurn[] = Array.isArray(body.history)
    ? body.history
        .filter(
          (item): item is HistoryTurn =>
            Boolean(item) &&
            typeof item === 'object' &&
            (item.role === 'user' || item.role === 'assistant') &&
            typeof item.text === 'string' &&
            item.text.trim().length > 0
        )
        .slice(-16)
    : [];

  const previousInteractionId =
    typeof body.previousInteractionId === 'string' && body.previousInteractionId.trim()
      ? body.previousInteractionId.trim()
      : undefined;

  return { message, history, previousInteractionId };
}

async function createInteractionWithModel(
  model: string,
  message: string,
  history: HistoryTurn[],
  previousInteractionId: string | undefined,
  stream: boolean
) {
  const generation_config =
    model === 'gemini-4-hydrogen'
      ? { thinking_level: 'low' as const }
      : { thinking_level: 'minimal' as const };

  if (previousInteractionId) {
    try {
      return await ai.interactions.create({
        model,
        input: message,
        previous_interaction_id: previousInteractionId,
        system_instruction: JARVIS_SYSTEM_INSTRUCTION,
        generation_config,
        stream,
      });
    } catch (chainErr) {
      const formatted = formatApiError(chainErr);
      if (formatted.status === 400 || formatted.status === 404) {
        return await ai.interactions.create({
          model,
          input: buildConversationFallbackInput(history, message),
          system_instruction: JARVIS_SYSTEM_INSTRUCTION,
          generation_config,
          stream,
        });
      }
      throw chainErr;
    }
  }

  return await ai.interactions.create({
    model,
    input: buildConversationFallbackInput(history, message),
    system_instruction: JARVIS_SYSTEM_INSTRUCTION,
    generation_config,
    stream,
  });
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      configured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.get('/api/models/capabilities', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      sketchfabTokenConfigured: Boolean(process.env.SKETCHFAB_API_TOKEN?.trim()),
      polyPizzaKeyConfigured: Boolean(process.env.POLY_PIZZA_API_KEY?.trim()),
      reconstructionKeyConfigured: Boolean(
        process.env.RECONSTRUCTION_API_KEY?.trim() ||
          process.env.MESHY_API_KEY?.trim() ||
          process.env.TRIPO_API_KEY?.trim()
      ),
      nasaPublicDomainAvailable: true,
    });
  });

  app.post('/api/memory/summarize', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
      return;
    }
    const body = req.body as {
      previousSummary?: unknown;
      existingFacts?: unknown;
      turns?: unknown;
    };
    const previousSummary =
      typeof body.previousSummary === 'string' ? body.previousSummary.slice(0, 1500) : '';
    const existingFacts = Array.isArray(body.existingFacts)
      ? body.existingFacts
          .filter(
            (f): f is { id?: string; text: string; category?: 'name' | 'preference' | 'project' | 'request' | 'note' } =>
              Boolean(f) && typeof f === 'object' && typeof (f as { text?: unknown }).text === 'string'
          )
          .slice(0, 30)
      : [];
    const turns = Array.isArray(body.turns)
      ? body.turns
          .filter(
            (t): t is { role: 'user' | 'jarvis'; text: string } =>
              Boolean(t) &&
              typeof t === 'object' &&
              ((t as { role?: unknown }).role === 'user' ||
                (t as { role?: unknown }).role === 'jarvis') &&
              typeof (t as { text?: unknown }).text === 'string'
          )
          .slice(-24)
      : [];

    if (turns.length === 0) {
      res.status(400).json({ error: 'At least one conversation turn is required.' });
      return;
    }

    try {
      const result = await summarizeMemoryConversation(
        ai,
        previousSummary,
        existingFacts,
        turns
      );
      res.json(result);
    } catch (err) {
      console.error('[/api/memory/summarize error]', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Could not update memory summary right now.' });
    }
  });

  const geocodeCache = new Map<
    string,
    { label: string; country?: string; lat: number; lon: number; kind: string; cachedAt: number }
  >();

  app.get('/api/geocode', async (req: Request, res: Response) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!query || query.length > 140) {
      res.status(400).json({ error: 'Please provide a valid place name.' });
      return;
    }

    const cacheKey = query.toLowerCase();
    const cached = geocodeCache.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < 24 * 60 * 60 * 1000) {
      res.json(cached);
      return;
    }

    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&q=${encodeURIComponent(query)}`;
      const upstream = await fetch(url, {
        headers: {
          'User-Agent': 'JARVIS-Assistant-Hologram/1.0',
          'Accept-Language': 'en',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (!upstream.ok) {
        res.status(502).json({ error: 'Geocoding service temporarily unavailable.' });
        return;
      }

      const data = (await upstream.json()) as Array<{
        lat?: string;
        lon?: string;
        name?: string;
        display_name?: string;
        type?: string;
        address?: { country?: string };
      }>;

      const first = data[0];
      if (!first || !first.lat || !first.lon) {
        res.status(404).json({ error: 'Location not found.' });
        return;
      }

      const lat = Number(first.lat);
      const lon = Number(first.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        res.status(502).json({ error: 'Invalid coordinates returned.' });
        return;
      }

      const kind =
        first.type === 'country' || first.type === 'administrative'
          ? 'country'
          : first.type === 'continent'
            ? 'continent'
            : first.type === 'attraction' || first.type === 'monument' || first.type === 'tourism'
              ? 'landmark'
              : 'city';

      const result = {
        label: first.name || first.display_name?.split(',')[0] || query,
        country: first.address?.country,
        lat,
        lon,
        kind,
        cachedAt: Date.now(),
      };
      geocodeCache.set(cacheKey, result);
      res.json(result);
    } catch {
      res.status(502).json({ error: 'Failed to reach geocoding service.' });
    }
  });

  // Section 15 — Distance & Travel API (free Nominatim + Haversine + OSRM + Open-Meteo + Overpass coast check)
  app.get('/api/travel', async (req: Request, res: Response) => {
    const from = typeof req.query.from === 'string' ? req.query.from.trim() : '';
    const to = typeof req.query.to === 'string' ? req.query.to.trim() : '';
    if (!from || !to || from.length > 120 || to.length > 120) {
      res.status(400).json({ error: 'Provide both origin (from) and destination (to) place names.' });
      return;
    }
    try {
      const report = await computeTravelReport(from, to);
      res.json(report);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Travel lookup failed.';
      console.error('[/api/travel error]', msg);
      res.status(502).json({ error: msg });
    }
  });

  // Real-World 3D Model Registry Endpoints (honest verification metadata + licensed GLB registration)
  app.get('/api/models', (_req: Request, res: Response) => {
    res.json({
      count: assetLibrary.length,
      verifiedCount: assetLibrary.filter((m) => m.verificationStatus === 'verified-glb').length,
      models: assetLibrary,
    });
  });

  app.get('/api/models/search', (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) {
      res.status(400).json({ error: 'Please provide a search query.' });
      return;
    }
    const found = searchAssetLibrary(assetLibrary, q);
    if (!found) {
      res.status(404).json({
        found: false,
        verificationStatus: 'catalog-unloaded',
        message: "Sir, I don't currently have a verified 3D model of that exact variant.",
      });
      return;
    }
    res.json({ found: true, model: found });
  });

  app.post('/api/models/register', (req: Request, res: Response) => {
    const body = req.body as Partial<AssetMetadata>;
    if (
      !body.id ||
      !body.objectName ||
      !body.source ||
      !body.license ||
      !body.glbUrl ||
      !/^https:\/\//.test(body.glbUrl)
    ) {
      res.status(400).json({
        error: 'Provide id, objectName, source, license, and a valid https:// glbUrl.',
      });
      return;
    }

    const entry: AssetMetadata = {
      id: body.id.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-'),
      objectName: body.objectName.trim(),
      manufacturer: body.manufacturer?.trim(),
      model: body.model?.trim(),
      generation: body.generation?.trim(),
      year: body.year?.trim(),
      variant: body.variant?.trim(),
      category: body.category || 'suv',
      source: body.source.trim(),
      license: body.license.trim(),
      verificationStatus: 'verified-glb',
      glbUrl: body.glbUrl.trim(),
      specs: Array.isArray(body.specs) ? body.specs.slice(0, 8) : undefined,
      aliases: Array.isArray(body.aliases) ? body.aliases.slice(0, 12) : undefined,
    };

    const existingIdx = assetLibrary.findIndex((m) => m.id === entry.id);
    if (existingIdx >= 0) {
      assetLibrary[existingIdx] = entry;
    } else {
      assetLibrary.unshift(entry);
    }
    res.json({ ok: true, model: entry });
  });

  // Live Real-World Data-to-3D Research Pipeline (Google Search Grounding + Sketchfab Public API + Nominatim)
  app.post('/api/research', async (req: Request, res: Response) => {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!query || query.length > 160) {
      res.status(400).json({ error: 'Please provide a valid search query (1-160 characters).' });
      return;
    }
    try {
      const dossier = await researchRealWorldObject(ai, assetLibrary, query);
      res.json(dossier);
    } catch (err) {
      console.error('[/api/research error]', err);
      res.status(502).json({ error: 'Could not complete live real-world research.' });
    }
  });

  // Strict allowlisted proxy so browser GLTFLoader streams free NASA/PolyPizza/Sketchfab GLBs with zero CORS errors
  const ALLOWED_GLB_HOSTS = [
    /^https:\/\/raw\.githubusercontent\.com\/nasa\/NASA-3D-Resources\//i,
    /^https:\/\/static\.poly\.pizza\//i,
    /^https:\/\/media\.sketchfab\.com\//i,
    /^https:\/\/sketchfab-prod-media\.s3\.amazonaws\.com\//i,
  ];
  app.get('/api/hologram/glb-proxy', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || !ALLOWED_GLB_HOSTS.some((re) => re.test(rawUrl))) {
      res.status(400).json({ error: 'Only verified public GLB sources (NASA 3D Resources, Poly Pizza, Sketchfab) are permitted.' });
      return;
    }
    try {
      const upstream = await fetch(rawUrl, {
        headers: { 'User-Agent': 'JARVIS-Hologram-Engine/1.0' },
        signal: AbortSignal.timeout(25000),
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: `Upstream GLB source returned HTTP ${upstream.status}.` });
        return;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.setHeader('Content-Type', 'model/gltf-binary');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch (err) {
      console.warn('[/api/hologram/glb-proxy error]', err instanceof Error ? err.message : err);
      res.status(502).json({ error: 'Failed to stream GLB model from upstream host.' });
    }
  });

  app.post('/api/research/compare', async (req: Request, res: Response) => {
    const leftQuery = typeof req.body?.leftQuery === 'string' ? req.body.leftQuery.trim() : '';
    const rightQuery = typeof req.body?.rightQuery === 'string' ? req.body.rightQuery.trim() : '';
    if (!leftQuery || !rightQuery) {
      res.status(400).json({ error: 'Provide both leftQuery and rightQuery to compare.' });
      return;
    }
    try {
      const comparison = await compareRealWorldModels(ai, assetLibrary, leftQuery, rightQuery);
      res.json(comparison);
    } catch (err) {
      console.error('[/api/research/compare error]', err);
      res.status(502).json({ error: 'Could not complete side-by-side comparison.' });
    }
  });

  // Fast SSE streaming chat endpoint
  app.post('/api/chat/stream', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.',
      });
      return;
    }

    const parsed = parseChatBody(req.body ?? {});
    if (parsed.validationError) {
      res.status(400).json({ error: parsed.validationError });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableFinished) {
        clientDisconnected = true;
      }
    });

    const sendEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded && !clientDisconnected) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    const models = getOrderedChatModels();
    let lastError: unknown = null;
    let succeeded = false;

    for (const model of models) {
      try {
        const stream = (await createInteractionWithModel(
          model,
          parsed.message,
          parsed.history,
          parsed.previousInteractionId,
          true
        )) as AsyncIterable<{
          event_type?: string;
          delta?: { type?: string; text?: string };
          interaction?: {
            id?: string;
            output_text?: string;
            steps?: Array<{
              type?: string;
              content?: Array<{ type?: string; text?: string }>;
            }>;
          };
        }>;

        let fullText = '';
        let interactionId = '';

        for await (const event of stream) {
          if (clientDisconnected || res.writableEnded) {
            return;
          }
          if (
            event.event_type === 'interaction.created' ||
            event.event_type === 'interaction.completed'
          ) {
            if (event.interaction?.id) {
              interactionId = event.interaction.id;
            }
          }

          if (
            event.event_type === 'step.delta' &&
            event.delta?.type === 'text' &&
            typeof event.delta.text === 'string' &&
            event.delta.text.length > 0
          ) {
            fullText += event.delta.text;
            sendEvent({ type: 'delta', text: event.delta.text });
          }

          if (event.event_type === 'interaction.completed' && !fullText.trim() && event.interaction) {
            const fallbackText = extractInteractionText(event.interaction);
            if (fallbackText) {
              fullText = fallbackText;
              sendEvent({ type: 'delta', text: fallbackText });
            }
          }
        }

        if (!fullText.trim()) {
          throw new Error('Jarvis returned an empty response. Please try again.');
        }

        sendEvent({
          type: 'done',
          interactionId,
          fullText: fullText.trim(),
          model,
        });
        succeeded = true;
        break;
      } catch (err) {
        lastError = err;
        const formatted = formatApiError(err);
        console.error(`[/api/chat/stream] model=${model} status=${formatted.status}:`, formatted.message);
        markModelCooldown(model, formatted.status);
        // Only fall through to next model if we haven't sent any delta yet
        if (formatted.status !== 429 && formatted.status !== 503 && formatted.status !== 500) {
          break;
        }
      }
    }

    if (!succeeded) {
      const formatted = formatApiError(lastError);
      sendEvent({ type: 'error', error: formatted.message, status: formatted.status });
    }

    if (!res.writableEnded) {
      res.end();
    }
  });

  // Unary JSON chat endpoint (kept for direct API compatibility)
  app.post('/api/chat', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.',
      });
      return;
    }

    const parsed = parseChatBody(req.body ?? {});
    if (parsed.validationError) {
      res.status(400).json({ error: parsed.validationError });
      return;
    }

    const models = getOrderedChatModels();
    let lastError: unknown;

    for (const model of models) {
      try {
        const interaction = (await createInteractionWithModel(
          model,
          parsed.message,
          parsed.history,
          parsed.previousInteractionId,
          false
        )) as {
          id?: string;
          output_text?: string;
          steps?: Array<{
            type?: string;
            content?: Array<{ type?: string; text?: string }>;
          }>;
        };

        const reply = extractInteractionText(interaction);
        if (!reply) {
          throw new Error('Jarvis returned an empty response. Please try again.');
        }

        res.json({
          reply,
          interactionId: interaction.id,
        });
        return;
      } catch (err) {
        lastError = err;
        const formatted = formatApiError(err);
        console.error(`[/api/chat] model=${model} status=${formatted.status}:`, formatted.message);
        markModelCooldown(model, formatted.status);
        if (formatted.status !== 429 && formatted.status !== 503 && formatted.status !== 500) {
          break;
        }
      }
    }

    const formatted = formatApiError(lastError);
    res.status(formatted.status).json({ error: formatted.message });
  });

  app.post('/api/transcribe', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      audioBase64?: unknown;
      mimeType?: unknown;
    };

    const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const rawMimeType = typeof body.mimeType === 'string' ? body.mimeType : 'audio/webm';
    const cleanMimeType = rawMimeType.split(';')[0].trim() || 'audio/webm';

    if (!audioBase64) {
      res.status(400).json({ error: 'No audio recording was received.' });
      return;
    }

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: cleanMimeType,
          },
          {
            type: 'text',
            text: 'Transcribe the spoken English request accurately. Return only the transcribed words without commentary or quotes. If there is only silence or background noise, return an empty string.',
          },
        ],
        store: false,
      });

      const transcript = extractInteractionText(interaction);
      res.json({ transcript });
    } catch (err) {
      const formatted = formatApiError(err);
      console.error('[/api/transcribe]', formatted.message);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Progressive raw PCM streaming TTS endpoint (~550ms to first audio chunk)
  app.post('/api/tts/stream', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      text?: unknown;
      voice?: unknown;
    };

    const rawText = typeof body.text === 'string' ? body.text.trim() : '';
    const cleanText = cleanTextForSpeech(rawText);
    if (!cleanText) {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }

    const requestedVoice = typeof body.voice === 'string' ? body.voice.trim() : 'Charon';
    const selectedVoice = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Charon';

    try {
      const stream = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: cleanText,
            annotations: [
              {
                type: 'speech_metadata',
                style:
                  'Composed, articulate, warm British AI assistant; calm, confident, natural pacing',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-GB',
              voice: selectedVoice,
            },
          ],
        },
        stream: true,
        store: false,
      });

      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('X-Audio-Sample-Rate', '24000');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.flushHeaders?.();

      let clientDisconnected = false;
      res.on('close', () => {
        if (!res.writableFinished) {
          clientDisconnected = true;
        }
      });

      let totalBytes = 0;
      for await (const event of stream) {
        if (clientDisconnected || res.writableEnded) {
          return;
        }
        if (event.event_type === 'step.delta' && event.delta?.type === 'audio' && event.delta.data) {
          const buf = Buffer.from(event.delta.data, 'base64');
          totalBytes += buf.length;
          res.write(buf);
        }
      }

      if (totalBytes === 0) {
        console.error('[/api/tts/stream] Stream completed with 0 audio bytes.');
      }

      if (!res.writableEnded) {
        res.end();
      }
    } catch (err) {
      const formatted = formatApiError(err);
      console.error('[/api/tts/stream]', formatted.message);
      if (!res.headersSent) {
        res.status(formatted.status).json({ error: formatted.message });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Unary WAV TTS endpoint (kept for direct API compatibility)
  app.post('/api/tts', async (req: Request, res: Response) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      text?: unknown;
      voice?: unknown;
    };

    const rawText = typeof body.text === 'string' ? body.text.trim() : '';
    const cleanText = cleanTextForSpeech(rawText);
    if (!cleanText) {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }

    const requestedVoice = typeof body.voice === 'string' ? body.voice.trim() : 'Charon';
    const selectedVoice = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Charon';

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: cleanText,
            annotations: [
              {
                type: 'speech_metadata',
                style:
                  'Composed, articulate, warm British AI assistant; calm, confident, natural pacing',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-GB',
              voice: selectedVoice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'Speech audio was not generated.' });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
      });
    } catch (err) {
      const formatted = formatApiError(err);
      console.error('[/api/tts]', formatted.message);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    try {
      const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (reqUrl.pathname === '/ws/live') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', async (clientWs: WebSocket, req: http.IncomingMessage) => {
    const sendToClient = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    if (!process.env.GEMINI_API_KEY) {
      sendToClient({
        type: 'error',
        error: 'GEMINI_API_KEY is not configured. Please add it in Settings > Secrets.',
      });
      clientWs.close(1011, 'Missing API key');
      return;
    }

    let requestedVoice = DEFAULT_VOICE;
    try {
      const parsedUrl = new URL(req.url || '/ws/live', `http://${req.headers.host || 'localhost'}`);
      const v = parsedUrl.searchParams.get('voice')?.trim() || '';
      if (ALLOWED_VOICES.has(v)) {
        requestedVoice = v;
      }
    } catch {
      requestedVoice = DEFAULT_VOICE;
    }

    let closed = false;
    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    const pendingMessages: Array<{ type: string; data?: string; text?: string }> = [];

    const closeAll = () => {
      if (closed) return;
      closed = true;
      if (session) {
        try {
          session.close();
        } catch {
          // Ignore close error
        }
        session = null;
      }
    };

    const forwardMessageToGemini = (msg: { type: string; data?: string; text?: string }) => {
      if (!session || closed) return;
      try {
        if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
          session.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim().length > 0) {
          session.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: msg.text.trim() }] }],
            turnComplete: true,
          });
        } else if (msg.type === 'contextNote' && typeof msg.text === 'string' && msg.text.trim().length > 0) {
          // Silent session resume / persistent memory context note
          session.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: msg.text.trim().slice(0, 4000) }] }],
            turnComplete: false,
          });
        } else if (msg.type === 'audioStreamEnd') {
          session.sendRealtimeInput({ audioStreamEnd: true });
        } else if (msg.type === 'ping') {
          sendToClient({ type: 'pong' });
        }
      } catch (err) {
        const formatted = formatApiError(err);
        console.error('[/ws/live send error]', formatted.message);
        sendToClient({ type: 'error', error: formatted.message });
      }
    };

    clientWs.on('message', (rawData) => {
      let msg: { type: string; data?: string; text?: string };
      try {
        msg = JSON.parse(rawData.toString()) as { type: string; data?: string; text?: string };
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;
      if (msg.type === 'ping') {
        sendToClient({ type: 'pong' });
        return;
      }
      if (session) {
        forwardMessageToGemini(msg);
      } else if (!closed && pendingMessages.length < 40) {
        pendingMessages.push(msg);
      }
    });

    clientWs.on('close', () => {
      closeAll();
    });

    clientWs.on('error', (err) => {
      console.error('[/ws/live client error]', err.message);
      closeAll();
    });

    try {
      session = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: requestedVoice,
              },
            },
          },
          systemInstruction: JARVIS_SYSTEM_INSTRUCTION,
          tools: [{ functionDeclarations: HOLOGRAM_LIVE_TOOLS }],
        },
        callbacks: {
          onopen: () => {
            console.log(`[/ws/live] Gemini Live connected (voice=${requestedVoice})`);
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed) return;

            // Handle dynamic holographic & live research tool calls cleanly
            const fnCalls = message.toolCall?.functionCalls ?? [];
            if (fnCalls.length > 0) {
              void (async () => {
                const responses = await Promise.all(
                  fnCalls.map(async (call) => {
                    const callName = call.name || '';
                    const callArgs = (call.args ?? {}) as Record<string, unknown>;
                    console.log(`[/ws/live toolCall] ${callName}`, JSON.stringify(callArgs));

                    if (callName === 'research_real_world_object') {
                      const query = typeof callArgs.query === 'string' ? callArgs.query : '';
                      sendToClient({
                        type: 'researchStatus',
                        active: true,
                        query,
                      });
                      try {
                        const dossier = await researchRealWorldObject(ai, assetLibrary, query);
                        sendToClient({
                          type: 'hologramCommand',
                          name: callName,
                          args: { query, dossier },
                        });
                        return {
                          id: call.id,
                          name: callName,
                          response: {
                            ok: true,
                            verificationStatus: dossier.verificationStatus,
                            trustLabel: dossier.trustLabel,
                            objectName: dossier.objectName,
                            dimensions: dossier.dimensions,
                            summary: dossier.summary,
                            spokenDescription: dossier.spokenDescription,
                            directModelSource: dossier.directModelSource
                              ? {
                                  website: dossier.directModelSource.website,
                                  name: dossier.directModelSource.name,
                                  author: dossier.directModelSource.author,
                                  license: dossier.directModelSource.license,
                                }
                              : null,
                            sourceCount: dossier.sources.length,
                            repoCandidateCount: dossier.repoCandidates.length,
                            topCandidate: dossier.repoCandidates[0]
                              ? `${dossier.repoCandidates[0].name} by ${dossier.repoCandidates[0].author} (${dossier.repoCandidates[0].license} on ${dossier.repoCandidates[0].provider})`
                              : null,
                            limitationNote: dossier.limitationNote,
                            instruction:
                              dossier.directModelSource
                                ? `A real downloadable GLB is now loading on stage! Give a short, witty spoken description of ${dossier.objectName} and credit ${dossier.directModelSource.author} (${dossier.directModelSource.license}) on ${dossier.directModelSource.website}. Label it ${dossier.trustLabel}.`
                                : dossier.repoCandidates.length > 0
                                  ? `No direct free GLB stream was available without a token, though Creative Commons match(es) exist on Sketchfab (${dossier.repoCandidates[0].name} by ${dossier.repoCandidates[0].author}). Say this plainly with light wit, mention the wireframe placeholder / links, and share a brief spoken fact.`
                                  : `Plainly tell the user no free downloadable GLB model matched ${dossier.objectName}, so a labelled wireframe placeholder is ready. Give a quick witty 1-sentence description of what ${dossier.objectName} actually is.`,
                          },
                        };
                      } catch (err) {
                        console.error('[/ws/live research error]', err);
                        return {
                          id: call.id,
                          name: callName,
                          response: { ok: false, error: 'Live research failed temporarily. Tell the user plainly.' },
                        };
                      } finally {
                        sendToClient({
                          type: 'researchStatus',
                          active: false,
                          query,
                        });
                      }
                    }

                    if (
                      callName === 'recall_memory' ||
                      callName === 'request_forget_memory' ||
                      callName === 'request_clear_memory' ||
                      callName === 'confirm_memory_action'
                    ) {
                      sendToClient({
                        type: 'hologramCommand',
                        name: callName,
                        args: callArgs,
                      });
                      const instruction =
                        callName === 'recall_memory'
                          ? 'The stored memory card is now open on screen because the user asked for it.'
                          : callName === 'request_forget_memory'
                            ? 'Ask the user clearly to confirm before deleting that single memory item. Do NOT say it is deleted yet.'
                            : callName === 'request_clear_memory'
                              ? 'Ask the user clearly to confirm before wiping all stored memory. Do NOT say it is cleared yet.'
                              : callArgs.confirmed
                                ? 'Confirmed — the pending memory deletion has been carried out.'
                                : 'Cancelled — nothing was deleted.';
                      return {
                        id: call.id,
                        name: callName,
                        response: { ok: true, instruction },
                      };
                    }

                    if (callName === 'show_distance_and_travel') {
                      const origin = typeof callArgs.origin === 'string' ? callArgs.origin.trim() : '';
                      const destination =
                        typeof callArgs.destination === 'string' ? callArgs.destination.trim() : '';
                      sendToClient({
                        type: 'researchStatus',
                        active: true,
                        query: `${origin} → ${destination}`,
                      });
                      try {
                        const report = await computeTravelReport(origin, destination);
                        sendToClient({
                          type: 'hologramCommand',
                          name: callName,
                          args: { origin, destination, report },
                        });
                        return {
                          id: call.id,
                          name: callName,
                          response: {
                            ok: true,
                            greatCircleKm: Math.round(report.greatCircleKm),
                            origin: report.origin.label,
                            destination: report.destination.label,
                            destLocalTime: report.destination.localTimeText,
                            destWeather:
                              report.destination.weather?.status === 'ready'
                                ? `${report.destination.weather.temperatureC}°C, ${report.destination.weather.condition}`
                                : report.destination.weather?.error || 'unavailable',
                            planeHours: report.plane.durationHours?.toFixed(1),
                            car: report.car.available
                              ? `${Math.round(report.car.distanceKm || 0)} km (~${report.car.durationHours?.toFixed(1)}h)`
                              : report.car.note || report.car.error,
                            walking: report.walking.available
                              ? `${Math.round(report.walking.distanceKm || 0)} km (~${report.walking.durationHours?.toFixed(1)}h)`
                              : report.walking.note || report.walking.error,
                            water: report.water.available
                              ? `${Math.round(report.water.distanceKm || 0)} km (~${report.water.durationHours?.toFixed(1)}h sea corridor)`
                              : report.water.note || report.water.error,
                            failures: report.failures,
                            instruction:
                              'Give a crisp spoken summary using ONLY these real numbers. Mention clearly if water travel is impossible or if any lookup failed. Never guess.',
                          },
                        };
                      } catch (err) {
                        const msg =
                          err instanceof Error ? err.message : 'Travel lookup failed.';
                        return {
                          id: call.id,
                          name: callName,
                          response: {
                            ok: false,
                            error: `${msg} Tell the user plainly which lookup failed and why.`,
                          },
                        };
                      } finally {
                        sendToClient({
                          type: 'researchStatus',
                          active: false,
                          query: `${origin} → ${destination}`,
                        });
                      }
                    }

                    if (
                      callName === 'set_proactive_mode' ||
                      callName === 'start_teaching_mode' ||
                      callName === 'control_teaching_mode'
                    ) {
                      sendToClient({
                        type: 'hologramCommand',
                        name: callName,
                        args: callArgs,
                      });
                      const instruction =
                        callName === 'set_proactive_mode'
                          ? callArgs.quiet
                            ? 'Quiet mode enabled — proactive nudges are now off.'
                            : 'Normal mode enabled — proactive nudges are back on.'
                          : callName === 'start_teaching_mode'
                            ? 'The animated teaching hologram is now on stage. Note plainly that procedural parts are simplified illustrations, and introduce step 1 in one short sentence.'
                            : `Teaching playback updated (${String(callArgs.action || '')}).`;
                      return {
                        id: call.id,
                        name: callName,
                        response: { ok: true, instruction },
                      };
                    }

                    if (callName === 'compare_models') {
                      const leftQuery = typeof callArgs.leftQuery === 'string' ? callArgs.leftQuery : '';
                      const rightQuery = typeof callArgs.rightQuery === 'string' ? callArgs.rightQuery : '';
                      try {
                        const comparison = await compareRealWorldModels(
                          ai,
                          assetLibrary,
                          leftQuery,
                          rightQuery
                        );
                        sendToClient({
                          type: 'hologramCommand',
                          name: callName,
                          args: { comparison },
                        });
                        return {
                          id: call.id,
                          name: callName,
                          response: {
                            ok: true,
                            left: comparison.left.objectName,
                            right: comparison.right.objectName,
                            highlights: comparison.highlights,
                            instruction:
                              'Give a crisp spoken comparison based strictly on the retrieved grounded dimensions and specs, noting which 3D models are verified or unloaded.',
                          },
                        };
                      } catch (err) {
                        console.error('[/ws/live compare error]', err);
                        return {
                          id: call.id,
                          name: callName,
                          response: { ok: false, error: 'Comparison failed temporarily.' },
                        };
                      }
                    }

                    if (callName === 'lookup_verified_model') {
                      const query = typeof callArgs.query === 'string' ? callArgs.query : '';
                      const found = searchAssetLibrary(assetLibrary, query);
                      const payloadArgs = {
                        ...callArgs,
                        found: Boolean(found),
                        asset: found ?? {
                          id: `unlisted-${query.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
                          objectName: query || 'Requested Object',
                          category: 'suv',
                          source: 'Not present in local verified registry',
                          license: 'Pending licensed GLB/GLTF import',
                          verificationStatus: 'catalog-unloaded',
                        },
                      };

                      sendToClient({
                        type: 'hologramCommand',
                        name: callName,
                        args: payloadArgs,
                      });

                      if (found?.verificationStatus === 'verified-glb') {
                        return {
                          id: call.id,
                          name: callName,
                          response: {
                            ok: true,
                            verificationStatus: 'verified-glb',
                            model: found,
                            instruction: 'Present the exact verified 3D model.',
                          },
                        };
                      }

                      return {
                        id: call.id,
                        name: callName,
                        response: {
                          ok: true,
                          verificationStatus: found?.verificationStatus ?? 'catalog-unloaded',
                          model: found ?? null,
                          instruction:
                            found?.verificationStatus === 'procedural-schematic'
                              ? 'Clearly label this as a conceptual schematic reference, not a branded real-world scan.'
                              : 'Say clearly: "Sir, I don\'t currently have a verified 3D model of that exact variant." Then briefly offer specs and mention the closest schematic alternative clearly labeled as an alternative.',
                        },
                      };
                    }

                    sendToClient({
                      type: 'hologramCommand',
                      name: callName,
                      args: callArgs,
                    });
                    return {
                      id: call.id,
                      name: callName,
                      response: {
                        ok: true,
                        status: 'Holographic projection updated immediately.',
                        action: callName,
                      },
                    };
                  })
                );

                if (closed) return;
                try {
                  session?.sendToolResponse({ functionResponses: responses });
                } catch (err) {
                  console.error('[/ws/live toolResponse error]', err);
                }
              })();
            }

            const sc = message.serverContent;
            if (!sc) return;

            if (sc.inputTranscription?.text) {
              sendToClient({
                type: 'inputTranscript',
                text: sc.inputTranscription.text,
              });
            }

            if (sc.outputTranscription?.text) {
              sendToClient({
                type: 'outputTranscript',
                text: sc.outputTranscription.text,
              });
            }

            const parts = sc.modelTurn?.parts ?? [];
            for (const part of parts) {
              if (part.inlineData?.data) {
                sendToClient({
                  type: 'audio',
                  data: part.inlineData.data,
                });
              }
            }

            if (sc.interrupted) {
              sendToClient({ type: 'interrupted' });
            }

            if (sc.turnComplete) {
              sendToClient({ type: 'turnComplete' });
            }
          },
          onerror: (err: unknown) => {
            const msg = err instanceof Error ? err.message : String(err);
            console.error('[/ws/live Gemini error]', msg);
            sendToClient({
              type: 'error',
              error: msg || 'Live voice connection encountered an error.',
            });
          },
          onclose: (ev: { code?: number; reason?: string }) => {
            console.log(`[/ws/live] Gemini Live closed: ${ev?.code ?? ''} ${ev?.reason ?? ''}`);
            if (!closed) {
              closed = true;
              session = null;
              sendToClient({
                type: 'closed',
                code: ev?.code,
                reason: ev?.reason,
              });
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.close(1000, ev?.reason || 'Live session closed');
              }
            }
          },
        },
      });

      if (closed) {
        try {
          session.close();
        } catch {
          // Ignore
        }
        return;
      }

      sendToClient({
        type: 'ready',
        model: 'gemini-4-live',
        voice: requestedVoice,
      });

      while (pendingMessages.length > 0 && !closed) {
        const queued = pendingMessages.shift();
        if (queued) {
          forwardMessageToGemini(queued);
        }
      }
    } catch (err) {
      const formatted = formatApiError(err);
      console.error('[/ws/live connect failed]', formatted.message);
      sendToClient({
        type: 'error',
        error: formatted.message,
      });
      closeAll();
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.close(1011, 'Failed to connect to Gemini Live');
      }
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`JARVIS server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start JARVIS server:', err);
  process.exit(1);
});
