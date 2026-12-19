import type { GoogleGenAI } from '@google/genai';

interface IncomingTurn {
  role: 'user' | 'jarvis';
  text: string;
}

interface IncomingFact {
  id?: string;
  text: string;
  category?: 'name' | 'preference' | 'project' | 'request' | 'note';
}

export interface SummarizedMemoryResult {
  summary: string;
  facts: Array<{
    id: string;
    text: string;
    category: 'name' | 'preference' | 'project' | 'request' | 'note';
  }>;
}

const VALID_CATEGORIES = new Set(['name', 'preference', 'project', 'request', 'note']);

function extractJson(text: string): Record<string, unknown> | null {
  const cleaned = text.trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function summarizeMemoryConversation(
  ai: GoogleGenAI,
  previousSummary: string,
  existingFacts: IncomingFact[],
  turns: IncomingTurn[]
): Promise<SummarizedMemoryResult> {
  const transcript = turns
    .slice(-24)
    .map((t) => `${t.role === 'user' ? 'User' : 'Jarvis'}: ${t.text.slice(0, 400)}`)
    .join('\n');

  const factsBlock = existingFacts
    .slice(0, 30)
    .map((f, i) => `${i + 1}. [${f.category || 'note'}] ${f.text.slice(0, 200)}`)
    .join('\n');

  const prompt = `Maintain a concise, accurate persistent memory for a personal AI assistant.
Previous running summary:
${previousSummary ? previousSummary.slice(0, 1200) : '(empty)'}

Existing stored facts:
${factsBlock || '(none)'}

Latest conversation:
${transcript}

Instructions:
- Keep important durable details about the user: preferred name (never invent one), preferences, ongoing projects, and notable past requests.
- Do NOT include small talk, filler, or sensitive secrets/passwords/API keys.
- Merge with existing facts without duplicating. Remove facts only if the conversation explicitly corrected them.
- Return ONLY strict JSON with these exact keys:
{
  "summary": "2-4 short sentences summarizing durable context about the user (under 700 chars)",
  "facts": [
    { "text": "one short self-contained fact", "category": "name|preference|project|request|note" }
  ]
}`;

  const interaction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    input: prompt,
    store: false,
  });

  const parsed = extractJson(interaction.output_text || '');
  if (!parsed) {
    throw new Error('Memory summarizer returned non-JSON output.');
  }

  const summary =
    typeof parsed.summary === 'string' && parsed.summary.trim()
      ? parsed.summary.trim().slice(0, 1200)
      : previousSummary;

  const now = Date.now();
  const rawFacts = Array.isArray(parsed.facts) ? parsed.facts : [];
  const facts = rawFacts
    .map((item, idx) => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as { text?: unknown; category?: unknown; id?: unknown };
      const text = typeof obj.text === 'string' ? obj.text.trim().slice(0, 220) : '';
      if (text.length < 3) return null;
      const rawCat = typeof obj.category === 'string' ? obj.category : 'note';
      const category = (
        VALID_CATEGORIES.has(rawCat) ? rawCat : 'note'
      ) as SummarizedMemoryResult['facts'][number]['category'];
      const id =
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim()
          : `fact-${now}-${idx}`;
      return { id, text, category };
    })
    .filter((f): f is NonNullable<typeof f> => f !== null)
    .slice(0, 40);

  return { summary, facts };
}
