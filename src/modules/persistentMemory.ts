/**
 * Section 5 — Persistent Memory Module (IndexedDB)
 * - Survives closing/reopening the app inside the browser's IndexedDB.
 * - Saves every conversation turn and a short running summary of important facts
 *   (name, preferences, ongoing projects, past requests).
 * - Loads summary + recent history at startup to inject silently as context.
 * - Updates the summary after every conversation (with offline local fallback).
 * - Supports confirmation-first single-item deletion ("forget this") and full wipe
 *   ("clear memory").
 * - Never exposes stored memory in the UI unless the user explicitly asks.
 */

import type {
  MemoryConversation,
  MemoryFact,
  MemoryForgetTarget,
  MemoryProfile,
  MemorySnapshot,
  MemoryTurn,
} from '../types';

const DB_NAME = 'jarvis-persistent-memory';
const DB_VERSION = 1;
const STORE_PROFILE = 'profile';
const STORE_FACTS = 'facts';
const STORE_CONVERSATIONS = 'conversations';
const PROFILE_KEY = 'primary';
const MAX_CONVERSATIONS = 40;
const MAX_FACTS = 60;

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openMemoryDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PROFILE)) {
          db.createObjectStore(STORE_PROFILE, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_FACTS)) {
          db.createObjectStore(STORE_FACTS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_CONVERSATIONS)) {
          db.createObjectStore(STORE_CONVERSATIONS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function defaultProfile(): MemoryProfile {
  return {
    key: PROFILE_KEY,
    summary: '',
    updatedAt: 0,
  };
}

function makeTitleFromTurns(turns: MemoryTurn[]): string {
  const firstUser = turns.find((t) => t.role === 'user')?.text.trim();
  if (!firstUser) return 'Conversation';
  return firstUser.length > 52 ? `${firstUser.slice(0, 50)}…` : firstUser;
}

export async function getMemoryProfile(): Promise<MemoryProfile> {
  const db = await openMemoryDb();
  if (!db) return defaultProfile();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PROFILE, 'readonly');
      const req = tx.objectStore(STORE_PROFILE).get(PROFILE_KEY);
      req.onsuccess = () => {
        const val = req.result as MemoryProfile | undefined;
        resolve(val && typeof val.summary === 'string' ? val : defaultProfile());
      };
      req.onerror = () => resolve(defaultProfile());
    } catch {
      resolve(defaultProfile());
    }
  });
}

async function saveMemoryProfile(profile: MemoryProfile): Promise<void> {
  const db = await openMemoryDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PROFILE, 'readwrite');
      tx.objectStore(STORE_PROFILE).put({ ...profile, key: PROFILE_KEY });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function listMemoryFacts(): Promise<MemoryFact[]> {
  const db = await openMemoryDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_FACTS, 'readonly');
      const req = tx.objectStore(STORE_FACTS).getAll();
      req.onsuccess = () => {
        const items = (req.result as MemoryFact[]) || [];
        items.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(items);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function replaceMemoryFacts(facts: MemoryFact[]): Promise<void> {
  const db = await openMemoryDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_FACTS, 'readwrite');
      const store = tx.objectStore(STORE_FACTS);
      store.clear();
      facts.slice(0, MAX_FACTS).forEach((fact) => store.put(fact));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function listMemoryConversations(): Promise<MemoryConversation[]> {
  const db = await openMemoryDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_CONVERSATIONS, 'readonly');
      const req = tx.objectStore(STORE_CONVERSATIONS).getAll();
      req.onsuccess = () => {
        const items = (req.result as MemoryConversation[]) || [];
        items.sort((a, b) => b.endedAt - a.endedAt);
        resolve(items);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function getConversationById(id: string): Promise<MemoryConversation | null> {
  const db = await openMemoryDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_CONVERSATIONS, 'readonly');
      const req = tx.objectStore(STORE_CONVERSATIONS).get(id);
      req.onsuccess = () => resolve((req.result as MemoryConversation | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function putConversation(conv: MemoryConversation): Promise<void> {
  const db = await openMemoryDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_CONVERSATIONS, 'readwrite');
      tx.objectStore(STORE_CONVERSATIONS).put(conv);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });

    // Keep storage tidy with a rolling cap of recent conversations
    const all = await listMemoryConversations();
    if (all.length > MAX_CONVERSATIONS) {
      const toDelete = all.slice(MAX_CONVERSATIONS);
      const txDel = db.transaction(STORE_CONVERSATIONS, 'readwrite');
      const store = txDel.objectStore(STORE_CONVERSATIONS);
      toDelete.forEach((old) => store.delete(old.id));
    }
  } catch {
    // Non-fatal storage error
  }
}

export async function saveConversationTurn(
  sessionId: string,
  role: 'user' | 'jarvis',
  text: string
): Promise<void> {
  const cleaned = text.trim();
  if (!sessionId || !cleaned) return;
  const now = Date.now();
  const existing = await getConversationById(sessionId);
  const turns: MemoryTurn[] = existing ? [...existing.turns] : [];
  const last = turns[turns.length - 1];
  if (last && last.role === role && now - last.timestamp < 8000) {
    last.text = cleaned.slice(-1200);
    last.timestamp = now;
  } else {
    turns.push({ role, text: cleaned.slice(-1200), timestamp: now });
  }
  const updated: MemoryConversation = {
    id: sessionId,
    title: makeTitleFromTurns(turns),
    startedAt: existing?.startedAt ?? now,
    endedAt: now,
    turns: turns.slice(-80),
    summarized: false,
  };
  await putConversation(updated);
}

export async function listMemorySnapshot(): Promise<MemorySnapshot> {
  const [profile, facts, conversations] = await Promise.all([
    getMemoryProfile(),
    listMemoryFacts(),
    listMemoryConversations(),
  ]);
  return { profile, facts, conversations };
}

export function formatMemoryContextNote(snapshot: MemorySnapshot): string | null {
  const summary = snapshot.profile.summary.trim();
  const topFacts = snapshot.facts.slice(0, 12);
  const recentConvs = snapshot.conversations.slice(0, 3);

  if (!summary && topFacts.length === 0 && recentConvs.length === 0) {
    return null;
  }

  const lines: string[] = [
    'Silent persistent memory loaded from previous sessions (do NOT read this back unless the user explicitly asks what you remember):',
  ];

  if (summary) {
    lines.push(`Running summary: ${summary}`);
  }
  if (topFacts.length > 0) {
    lines.push(
      `Known facts: ${topFacts.map((f) => `[${f.category}] ${f.text}`).join(' | ')}`
    );
  }
  if (recentConvs.length > 0) {
    lines.push('Recent conversation excerpts:');
    for (const conv of recentConvs) {
      const snippet = conv.turns
        .slice(-4)
        .map((t) => `${t.role === 'user' ? 'User' : 'Jarvis'}: ${t.text.slice(0, 140)}`)
        .join(' / ');
      if (snippet) lines.push(`- ${snippet}`);
    }
  }

  return lines.join('\n').slice(0, 3600);
}

export async function loadStartupMemoryContext(): Promise<{
  snapshot: MemorySnapshot;
  contextNote: string | null;
}> {
  const snapshot = await listMemorySnapshot();
  return {
    snapshot,
    contextNote: formatMemoryContextNote(snapshot),
  };
}

function buildLocalFallbackSummary(
  previousSummary: string,
  turns: MemoryTurn[]
): string {
  const userLines = turns
    .filter((t) => t.role === 'user')
    .map((t) => t.text.trim())
    .filter(Boolean)
    .slice(-4);
  if (userLines.length === 0) return previousSummary;
  const snippet = userLines.map((l) => l.slice(0, 110)).join('; ');
  const combined = previousSummary
    ? `${previousSummary} Recent topics: ${snippet}.`
    : `Recent topics discussed: ${snippet}.`;
  return combined.slice(-900);
}

/**
 * Updates the running summary and structured facts after every conversation.
 * Persists safely even if offline by falling back to a concise local summary.
 */
export async function finalizeAndSummarizeConversation(
  sessionId: string
): Promise<MemoryProfile | null> {
  if (!sessionId) return null;
  const conv = await getConversationById(sessionId);
  if (!conv || conv.turns.length === 0) return null;

  const [profile, existingFacts] = await Promise.all([
    getMemoryProfile(),
    listMemoryFacts(),
  ]);

  let nextSummary = profile.summary;
  let nextFacts: MemoryFact[] = existingFacts;
  let summarizedByAi = false;

  try {
    const resp = await fetch('/api/memory/summarize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        previousSummary: profile.summary,
        existingFacts: existingFacts.slice(0, 30),
        turns: conv.turns.slice(-24),
      }),
    });
    if (resp.ok) {
      const data = (await resp.json()) as {
        summary?: string;
        facts?: Array<{
          id?: string;
          text?: string;
          category?: MemoryFact['category'];
        }>;
      };
      if (typeof data.summary === 'string' && data.summary.trim()) {
        nextSummary = data.summary.trim().slice(0, 1200);
        summarizedByAi = true;
      }
      if (Array.isArray(data.facts)) {
        const now = Date.now();
        const validCategories = new Set<MemoryFact['category']>([
          'name',
          'preference',
          'project',
          'request',
          'note',
        ]);
        const cleaned = data.facts
          .filter(
            (f) => f && typeof f.text === 'string' && f.text.trim().length >= 3
          )
          .slice(0, MAX_FACTS)
          .map((f, idx) => ({
            id:
              typeof f.id === 'string' && f.id.trim()
                ? f.id.trim()
                : `fact-${now}-${idx}`,
            text: f.text!.trim().slice(0, 220),
            category:
              f.category && validCategories.has(f.category)
                ? f.category
                : 'note',
            createdAt: now,
            updatedAt: now,
          }));
        if (cleaned.length > 0) {
          nextFacts = cleaned;
        }
      }
    }
  } catch {
    // Offline/network fallback below
  }

  if (!summarizedByAi) {
    nextSummary = buildLocalFallbackSummary(profile.summary, conv.turns);
  }

  const nextProfile: MemoryProfile = {
    key: PROFILE_KEY,
    summary: nextSummary,
    updatedAt: Date.now(),
    lastSessionId: sessionId,
  };

  await Promise.all([
    saveMemoryProfile(nextProfile),
    replaceMemoryFacts(nextFacts),
    putConversation({ ...conv, summarized: true, endedAt: Date.now() }),
  ]);

  return nextProfile;
}

export async function findForgetTarget(
  topic?: string
): Promise<MemoryForgetTarget | null> {
  const snapshot = await listMemorySnapshot();
  const q = (topic || '').trim().toLowerCase();

  if (q) {
    const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
    const matchingFact = snapshot.facts.find((f) =>
      tokens.some((tok) => f.text.toLowerCase().includes(tok))
    );
    if (matchingFact) {
      return {
        kind: 'fact',
        id: matchingFact.id,
        label: matchingFact.text,
      };
    }

    const matchingConv = snapshot.conversations.find(
      (c) =>
        tokens.some((tok) => c.title.toLowerCase().includes(tok)) ||
        c.turns.some((t) => tokens.some((tok) => t.text.toLowerCase().includes(tok)))
    );
    if (matchingConv) {
      return {
        kind: 'conversation',
        id: matchingConv.id,
        label: `Conversation: "${matchingConv.title}"`,
      };
    }
    return null;
  }

  // Default for "forget this": most recent fact if created recently, else latest conversation
  if (snapshot.facts.length > 0) {
    const latestFact = snapshot.facts[0];
    return {
      kind: 'fact',
      id: latestFact.id,
      label: latestFact.text,
    };
  }
  if (snapshot.conversations.length > 0) {
    const latestConv = snapshot.conversations[0];
    return {
      kind: 'conversation',
      id: latestConv.id,
      label: `Conversation: "${latestConv.title}"`,
    };
  }
  return null;
}

export async function deleteMemoryItem(target: MemoryForgetTarget): Promise<void> {
  const db = await openMemoryDb();
  if (!db) return;

  const storeName = target.kind === 'fact' ? STORE_FACTS : STORE_CONVERSATIONS;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(target.id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });

  // Also strip the forgotten item text from the running summary so it won't resurface
  const [profile, remainingFacts] = await Promise.all([
    getMemoryProfile(),
    listMemoryFacts(),
  ]);
  if (target.kind === 'fact') {
    const cleanedSummary =
      remainingFacts.length > 0
        ? remainingFacts.slice(0, 10).map((f) => f.text).join(' ')
        : '';
    await saveMemoryProfile({
      ...profile,
      summary: cleanedSummary.slice(0, 1000),
      updatedAt: Date.now(),
    });
  }
}

export async function clearAllMemory(): Promise<void> {
  const db = await openMemoryDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(
        [STORE_PROFILE, STORE_FACTS, STORE_CONVERSATIONS],
        'readwrite'
      );
      tx.objectStore(STORE_PROFILE).clear();
      tx.objectStore(STORE_FACTS).clear();
      tx.objectStore(STORE_CONVERSATIONS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
