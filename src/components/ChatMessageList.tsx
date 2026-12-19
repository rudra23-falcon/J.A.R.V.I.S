import { useEffect, useRef } from 'react';
import { Square, Volume2 } from 'lucide-react';
import type { ChatMessage } from '../types';

interface ChatMessageListProps {
  messages: ChatMessage[];
  isThinking: boolean;
  streamingMessageId?: string | null;
  interimTranscript?: string;
  speakingMessageId: string | null;
  onSpeakMessage: (message: ChatMessage) => void;
  onStopSpeaking: () => void;
}

function formatMessageTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ChatMessageList({
  messages,
  isThinking,
  streamingMessageId,
  interimTranscript,
  speakingMessageId,
  onSpeakMessage,
  onStopSpeaking,
}: ChatMessageListProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isThinking, interimTranscript]);

  return (
    <div
      className="jarvis-scroll flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 sm:py-5 space-y-4"
      role="log"
      aria-live="polite"
      aria-label="Conversation with JARVIS"
    >
      {messages.map((msg) => {
        if (!msg.text.trim()) {
          return null;
        }
        const isUser = msg.role === 'user';
        const isThisSpeaking = speakingMessageId === msg.id;
        const isThisStreaming = streamingMessageId === msg.id;

        return (
          <div
            key={msg.id}
            className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[90%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-[15px] leading-relaxed ${
                isUser
                  ? 'bg-sky-500/18 border border-sky-400/30 text-sky-50 rounded-br-md'
                  : 'bg-[#0A1426]/95 border border-sky-500/18 text-slate-100 rounded-bl-md'
              }`}
            >
              <p className="whitespace-pre-wrap break-words">{msg.text}</p>
            </div>

            <div className="mt-1.5 px-1 flex items-center gap-2 text-xs text-slate-400">
              <span className="font-medium text-slate-300">
                {isUser ? 'Sir' : 'JARVIS'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[11px] text-slate-400">
                {formatMessageTime(msg.timestamp)}
              </span>

              {!isUser && !isThisStreaming && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() =>
                      isThisSpeaking ? onStopSpeaking() : onSpeakMessage(msg)
                    }
                    className="inline-flex items-center gap-1.5 py-1 px-2 -my-1 rounded-md text-xs font-medium text-sky-300 hover:text-sky-200 hover:bg-sky-500/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 whitespace-nowrap shrink-0 cursor-pointer"
                    aria-label={
                      isThisSpeaking ? 'Stop audio playback' : 'Play message audio'
                    }
                  >
                    {isThisSpeaking ? (
                      <>
                        <Square className="w-3 h-3 fill-current" />
                        <span>Stop</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>Speak</span>
                      </>
                    )}
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })}

      {interimTranscript && (
        <div className="flex flex-col items-end">
          <div className="max-w-[90%] sm:max-w-[82%] rounded-2xl rounded-br-md px-4 py-2.5 text-sm bg-sky-500/10 border border-dashed border-sky-400/35 text-sky-200">
            <p className="italic break-words">{interimTranscript}</p>
          </div>
          <span className="mt-1 px-1 text-[11px] text-sky-300/80">
            Listening to Sir...
          </span>
        </div>
      )}

      {isThinking && (
        <div className="flex flex-col items-start">
          <div className="rounded-2xl rounded-bl-md bg-[#0A1426]/95 border border-sky-500/18 px-4 py-3 text-sm text-sky-200">
            <span className="inline-flex items-center gap-2">
              <span className="inline-flex gap-1" aria-hidden="true">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-bounce [animation-delay:-0.2s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-bounce [animation-delay:-0.1s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-bounce" />
              </span>
              <span>Thinking...</span>
            </span>
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
