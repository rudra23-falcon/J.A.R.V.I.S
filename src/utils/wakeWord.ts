import type { WakeSensitivity } from '../types';

export type WakeNamePosition = 'none' | 'start' | 'middle' | 'end' | 'standalone';

export interface WakeWordMatch {
  matched: boolean;
  wakePhrase: string;
  /** Full utterance preserved with contractions/punctuation normalized */
  fullUtterance: string;
  /** Backwards-compatible alias holding the complete contextual utterance */
  command: string;
  position: WakeNamePosition;
  confidence: number;
  reason: string;
}

export interface WakeEvaluationOptions {
  sensitivity?: WakeSensitivity;
  speechConfidence?: number;
}

/**
 * Matches "Jarvis" and close phonetic STT variants at word boundaries
 * regardless of position in the sentence (beginning, middle, or end).
 */
const JARVIS_NAME_REGEX =
  /\b(?:(?:hey|hi|hello|ok|okay|yo|dear|please|listen|come\s+on|wake\s+up)\s*[,.:;-]?\s*)?(?:jarv[ieau]s|jarvys|jervis|jarves|jarvice|jarvas|jervus|javis|garvis|harvis)\b/i;

const BARE_NAME_REGEX =
  /\b(?:jarv[ieau]s|jarvys|jervis|jarves|jarvice|jarvas|jervus|javis|garvis|harvis)\b/i;

const DIRECT_ADDRESS_CUE_REGEX =
  /\b(?:hey|hi|hello|ok|okay|good\s+(?:morning|afternoon|evening|night)|wake\s+up|daddy'?s\s+home|i'?m\s+home|are\s+you\s+there|you\s+there|listen|need\s+you|help\s+me|can\s+you|could\s+you|would\s+you|show\s+me|tell\s+me|explain|rotate|zoom|highlight|move\s+to|go\s+back|stop|pause|come\s+on|please|what(?:'s|\s+is|\s+are)|where(?:'s|\s+is)|how(?:'s|\s+is|\s+are)|who(?:'s|\s+is)|why|when)\b/i;

/**
 * Detects third-person references to a character/movie named Jarvis so
 * background chatter doesn't falsely trigger at low/balanced sensitivity.
 */
const THIRD_PERSON_MENTION_REGEX =
  /\b(?:about|like|called|named|movie|film|character|watched|reading|article|actor|scene\s+where)\s+(?:the\s+)?(?:jarv[ieau]s|jervis|jarves|jarvice)\b|\b(?:jarv[ieau]s|jervis|jarves|jarvice)\s+(?:was|is\s+a\s+(?:movie|character|fictional|ai\s+from)|from\s+iron\s+man|in\s+iron\s+man)\b/i;

const INTERRUPT_REGEX =
  /\b(?:jarv[ieau]s|jervis|jarves|jarvice|stop|stop\s+talking|be\s+quiet|quiet|hold\s+on|cancel|pause|never\s*mind|excuse\s+me|wait\s+a\s+second)\b/i;

const SENSITIVITY_MIN_CONFIDENCE: Record<WakeSensitivity, number> = {
  low: 0.72,
  balanced: 0.42,
  high: 0.0,
};

/**
 * Repairs well-known STT homophone mishears around greetings while
 * preserving normal English punctuation and contractions.
 */
export function normalizeTranscriptPhrasing(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;!?])/g, '$1')
    .replace(/\bthere\s+is\s+home\b/gi, "Daddy's home")
    .replace(/\bthere's\s+home\b/gi, "Daddy's home")
    .replace(/\bdaddys\s+home\b/gi, "Daddy's home")
    .replace(/\bdaddy\s+is\s+home\b/gi, "Daddy's home")
    .replace(/\bim\s+home\b/gi, "I'm home")
    .replace(/\bjarves\b|\bjervis\b|\bjarvice\b|\bjarvas\b|\bjervus\b|\bjavis\b/gi, 'Jarvis')
    .trim();
}

function getNamePosition(
  full: string,
  matchIndex: number,
  matchLength: number
): WakeNamePosition {
  const before = full.slice(0, matchIndex).replace(/[,.:;!?-\s]+/g, '').trim();
  const after = full
    .slice(matchIndex + matchLength)
    .replace(/[,.:;!?-\s]+/g, '')
    .trim();

  if (!before && !after) return 'standalone';
  if (!before) return 'start';
  if (!after) return 'end';
  return 'middle';
}

/**
 * Flexible wake-word evaluator. Detects "Jarvis" anywhere in a natural
 * utterance and preserves the ENTIRE sentence so leading context such as
 * "Wake up, Daddy's home, Jarvis." is never discarded.
 */
export function parseWakeWord(
  rawTranscript: string,
  options?: WakeEvaluationOptions
): WakeWordMatch {
  const sensitivity: WakeSensitivity = options?.sensitivity ?? 'balanced';
  const normalized = normalizeTranscriptPhrasing(rawTranscript);

  if (!normalized) {
    return {
      matched: false,
      wakePhrase: '',
      fullUtterance: '',
      command: '',
      position: 'none',
      confidence: 0,
      reason: 'empty',
    };
  }

  const nameMatch = BARE_NAME_REGEX.exec(normalized);
  if (!nameMatch) {
    return {
      matched: false,
      wakePhrase: '',
      fullUtterance: normalized,
      command: normalized,
      position: 'none',
      confidence: 0,
      reason: 'no_name',
    };
  }

  const exactSpelling = /\bjarvis\b/i.test(nameMatch[0]);
  const sttConf =
    typeof options?.speechConfidence === 'number' && options.speechConfidence > 0
      ? options.speechConfidence
      : exactSpelling
        ? 0.85
        : 0.68;

  const phraseMatch = JARVIS_NAME_REGEX.exec(normalized);
  const position = getNamePosition(
    normalized,
    nameMatch.index,
    nameMatch[0].length
  );

  // Check for obvious third-person chatter at low/balanced sensitivity
  const isThirdPerson = THIRD_PERSON_MENTION_REGEX.test(normalized);
  const hasDirectCue = DIRECT_ADDRESS_CUE_REGEX.test(normalized);
  const isVocativePunctuation =
    /,\s*jarvis\b/i.test(normalized) || /\bjarvis\s*[,!?]/i.test(normalized);

  // Score contextual likelihood that the speaker is actually addressing Jarvis
  let contextScore = exactSpelling ? 0.82 : 0.68;
  if (position === 'standalone' || position === 'start' || position === 'end') {
    contextScore += 0.08;
  }
  if (hasDirectCue || isVocativePunctuation) {
    contextScore += 0.1;
  }
  if (isThirdPerson && !hasDirectCue && !isVocativePunctuation) {
    contextScore -= 0.48;
  }
  if (sttConf < 0.55) {
    contextScore -= 0.22;
  }
  contextScore = Math.max(0, Math.min(1, contextScore));

  // Low sensitivity requires higher confidence; high sensitivity accepts almost any mention
  const minRequired = SENSITIVITY_MIN_CONFIDENCE[sensitivity];
  if (
    sensitivity !== 'high' &&
    isThirdPerson &&
    !hasDirectCue &&
    !isVocativePunctuation
  ) {
    return {
      matched: false,
      wakePhrase: phraseMatch?.[0]?.trim() ?? nameMatch[0],
      fullUtterance: normalized,
      command: normalized,
      position,
      confidence: contextScore,
      reason: 'third_person_mention',
    };
  }

  const meetsConfidence =
    sensitivity === 'high' ||
    (sttConf >= minRequired * 0.85 && contextScore >= minRequired);

  if (!meetsConfidence) {
    return {
      matched: false,
      wakePhrase: phraseMatch?.[0]?.trim() ?? nameMatch[0],
      fullUtterance: normalized,
      command: normalized,
      position,
      confidence: contextScore,
      reason: 'below_threshold',
    };
  }

  return {
    matched: true,
    wakePhrase: (phraseMatch?.[0] ?? nameMatch[0]).trim(),
    fullUtterance: normalized,
    command: normalized,
    position,
    confidence: contextScore,
    reason: hasDirectCue ? 'direct_address' : `name_${position}`,
  };
}

/**
 * Rolling utterance buffer that stitches adjacent Web Speech segments
 * within a sliding time window so phrases spoken right before "Jarvis"
 * (for example, chunk 1: "Wake up, Daddy's home" + chunk 2: "Jarvis")
 * are never lost.
 */
interface BufferedSegment {
  text: string;
  confidence: number;
  timestamp: number;
  isFinal: boolean;
}

export class RollingUtteranceBuffer {
  private segments: BufferedSegment[] = [];
  private readonly windowMs: number;

  constructor(windowMs = 6000) {
    this.windowMs = windowMs;
  }

  push(text: string, confidence = 0.85, isFinal = true, now = Date.now()): string {
    const cleaned = normalizeTranscriptPhrasing(text);
    this.prune(now);

    if (cleaned) {
      // Avoid duplicating identical trailing final chunks emitted by some browsers
      const last = this.segments[this.segments.length - 1];
      if (!isFinal) {
        // Replace trailing interim chunk while preserving prior finals
        if (last && !last.isFinal) {
          this.segments[this.segments.length - 1] = {
            text: cleaned,
            confidence,
            timestamp: now,
            isFinal: false,
          };
        } else {
          this.segments.push({ text: cleaned, confidence, timestamp: now, isFinal: false });
        }
      } else {
        if (last && !last.isFinal) {
          this.segments.pop();
        }
        const prevFinal = this.segments[this.segments.length - 1];
        if (!prevFinal || prevFinal.text.toLowerCase() !== cleaned.toLowerCase()) {
          // If browser expanded the same sentence, replace instead of repeating
          if (
            prevFinal &&
            cleaned.toLowerCase().startsWith(prevFinal.text.toLowerCase())
          ) {
            this.segments[this.segments.length - 1] = {
              text: cleaned,
              confidence,
              timestamp: now,
              isFinal: true,
            };
          } else {
            this.segments.push({
              text: cleaned,
              confidence,
              timestamp: now,
              isFinal: true,
            });
          }
        }
      }
    }

    return this.getCombinedText(now);
  }

  getCombinedText(now = Date.now()): string {
    this.prune(now);
    const parts: string[] = [];
    for (const seg of this.segments) {
      parts.push(seg.text);
    }
    return normalizeTranscriptPhrasing(parts.join(' '));
  }

  getAverageConfidence(now = Date.now()): number {
    this.prune(now);
    if (this.segments.length === 0) return 0;
    const valid = this.segments.filter((s) => s.confidence > 0);
    if (valid.length === 0) return 0.85;
    return valid.reduce((acc, s) => acc + s.confidence, 0) / valid.length;
  }

  clear() {
    this.segments = [];
  }

  private prune(now: number) {
    const cutoff = now - this.windowMs;
    this.segments = this.segments.filter((seg) => seg.timestamp >= cutoff);
  }
}

export function stripLeadingWakeWord(rawTranscript: string): string {
  const normalized = normalizeTranscriptPhrasing(rawTranscript);
  const match = JARVIS_NAME_REGEX.exec(normalized);
  if (match && match.index <= 12) {
    return normalized
      .slice(match.index + match[0].length)
      .replace(/^[,.:;!?-\s]+/, '')
      .trim();
  }
  return normalized;
}

export function detectInterruptIntent(
  transcript: string,
  currentlySpokenText: string
): { interrupted: boolean; command: string } {
  const cleaned = normalizeTranscriptPhrasing(transcript);
  if (!cleaned) {
    return { interrupted: false, command: '' };
  }

  const normalized = cleaned.toLowerCase();
  const spokenNormalized = currentlySpokenText.toLowerCase();

  const wake = parseWakeWord(cleaned, { sensitivity: 'high' });
  if (wake.matched) {
    return { interrupted: true, command: wake.fullUtterance };
  }

  if (INTERRUPT_REGEX.test(normalized)) {
    // Guard against Jarvis echoing a word like "stop" or "pause" from his own sentence
    const words = normalized.split(/\s+/).filter(Boolean);
    const isLikelyEcho =
      words.length >= 3 && spokenNormalized.includes(words.slice(0, 3).join(' '));
    if (!isLikelyEcho) {
      const stripped = cleaned.replace(INTERRUPT_REGEX, '').trim();
      return { interrupted: true, command: stripped };
    }
  }

  return { interrupted: false, command: '' };
}
