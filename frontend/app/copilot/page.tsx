"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { chatWithCopilot } from "@/lib/api";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
}

const STARTERS = [
  "Which nodes are most critical to Bengaluru's road network?",
  "What happens if the top-3 gatekeeper nodes flood simultaneously?",
  "How does MST healing improve network connectivity?",
  "Which areas would lose hospital access if the main arterial is blocked?",
  "Explain the Resilience Index and what a score below 0.7 means.",
  "What infrastructure investments would most improve network resilience?",
];

export default function CopilotPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const send = useCallback(async (text?: string) => {
    const content = (text ?? input).trim();
    if (!content || loading) return;

    const userMsg: Message = { id: Date.now().toString(), role: "user", content, timestamp: new Date() };
    setMessages(prev => [...prev, userMsg]);
    setInput("");
    setLoading(true);
    setError(null);

    const history = messages.map(m => ({ role: m.role, content: m.content }));

    try {
      const res = await chatWithCopilot(content, history);
      const assistantMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: res.reply,
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, assistantMsg]);
    } catch (e: any) {
      setError(e.message);
      setMessages(prev => prev.slice(0, -1));
    } finally {
      setLoading(false);
    }
  }, [input, loading, messages]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const clear = () => {
    setMessages([]);
    setError(null);
  };

  return (
    <div className="h-screen flex flex-col bg-[#0F1110] text-[#F3EFE6]">
      {/* Header */}
      <div className="border-b border-[#2A2F2C] bg-[#161918] px-6 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-mono text-xs text-[#D99B26] tracking-[0.18em] uppercase shrink-0">07</span>
          <div className="min-w-0">
            <h1 className="font-display font-medium text-lg text-[#F3EFE6] truncate">
              Urban Planning Copilot
            </h1>
            <p className="text-xs text-[#8F968E] truncate">
              Grounded in live graph metrics via Groq LLaMA-3 70B
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#4DC49C] border border-[#2E9B77]/40 bg-[#2E9B77]/10 px-2.5 py-1 rounded-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-[#4DC49C]" />
            Context-aware
          </span>
          <button
            onClick={clear}
            className="px-3 py-1 font-mono text-xs text-[#C7C2B6] border border-[#2A2F2C] bg-[#0B0D0C] hover:border-[#D99B26] hover:text-[#F3EFE6] rounded-sm transition-colors"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 md:px-6 py-6 space-y-4">
        {messages.length === 0 && (
          <div className="max-w-2xl mx-auto pt-4">
            {/* Welcome */}
            <div className="text-center mb-8">
              <svg width="44" height="44" viewBox="0 0 44 44" fill="none" className="mx-auto mb-4 text-[#D99B26]" aria-hidden="true">
                <rect x="4" y="4" width="36" height="36" stroke="currentColor" strokeWidth="1.2" />
                <circle cx="14" cy="14" r="2.5" fill="currentColor" />
                <circle cx="30" cy="14" r="2.5" fill="#4DC49C" />
                <circle cx="22" cy="30" r="2.5" fill="#5EA8C8" />
                <line x1="14" y1="14" x2="30" y2="14" stroke="currentColor" strokeWidth="1.2" />
                <line x1="14" y1="14" x2="22" y2="30" stroke="currentColor" strokeWidth="1.2" />
                <line x1="30" y1="14" x2="22" y2="30" stroke="currentColor" strokeWidth="1.2" />
              </svg>
              <h2 className="font-display text-2xl font-medium text-[#F3EFE6] mb-2">
                Ask about your road network
              </h2>
              <p className="text-[#8F968E] text-sm max-w-md mx-auto">
                Query live graph metrics, gatekeeper criticality, disaster scenarios, and facility accessibility for the loaded AOI.
              </p>
            </div>

            {/* Starter prompts */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {STARTERS.map((s, i) => (
                <button
                  key={i}
                  onClick={() => send(s)}
                  className="text-left p-4 bg-[#161918] border border-[#2A2F2C] rounded-sm text-xs text-[#C7C2B6] hover:text-[#F3EFE6] hover:border-[#D99B26] hover:bg-[#1E2320] transition-colors"
                >
                  <span className="font-mono text-[10px] text-[#D99B26] block mb-1">PROMPT 0{i + 1}</span>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="max-w-3xl mx-auto space-y-4 w-full">
          {messages.map(msg => (
            <div
              key={msg.id}
              className={`flex gap-3 ${msg.role === "user" ? "flex-row-reverse" : ""}`}
            >
              {/* Role tag */}
              <div
                className={`w-14 h-7 rounded-sm border flex items-center justify-center font-mono text-[10px] uppercase tracking-wider shrink-0 ${
                  msg.role === "user"
                    ? "bg-[#1E2320] border-[#D99B26]/50 text-[#D99B26]"
                    : "bg-[#0B0D0C] border-[#2A2F2C] text-[#4DC49C]"
                }`}
              >
                {msg.role === "user" ? "You" : "Desk"}
              </div>

              {/* Entry */}
              <div
                className={`max-w-[82%] rounded-sm px-4 py-3 text-sm leading-relaxed border ${
                  msg.role === "user"
                    ? "bg-[#1E2320] border-[#D99B26]/35 text-[#F3EFE6]"
                    : "bg-[#161918] border-[#2A2F2C] text-[#C7C2B6]"
                }`}
              >
                <MessageContent content={msg.content} />
                <div className="text-[11px] font-mono text-[#8F968E] mt-2">
                  {msg.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </div>
              </div>
            </div>
          ))}

          {/* Loading indicator */}
          {loading && (
            <div className="flex gap-3">
              <div className="w-14 h-7 rounded-sm bg-[#0B0D0C] border border-[#2A2F2C] flex items-center justify-center font-mono text-[10px] uppercase tracking-wider text-[#4DC49C] shrink-0">
                Desk
              </div>
              <div className="flex-1 max-w-md bg-[#161918] border border-[#2A2F2C] rounded-sm px-4 py-3 space-y-2 animate-pulse">
                <div className="h-2.5 w-3/4 bg-[#2A2F2C] rounded-sm" />
                <div className="h-2.5 w-1/2 bg-[#2A2F2C] rounded-sm" />
              </div>
            </div>
          )}
        </div>

        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="mx-auto max-w-3xl w-full px-4 mb-2">
          <div className="bg-[#D9534F]/10 border border-[#D9534F]/40 rounded-sm px-4 py-3 text-[#F28B88] text-xs font-mono">
            {error}
          </div>
        </div>
      )}

      {/* Input area */}
      <div className="border-t border-[#2A2F2C] bg-[#161918] p-4">
        <div className="max-w-3xl mx-auto flex items-end gap-3">
          <div className="flex-1 bg-[#0B0D0C] border border-[#2A2F2C] rounded-sm px-4 py-2.5 focus-within:border-[#D99B26] transition-colors">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={e => {
                setInput(e.target.value);
                e.target.style.height = "auto";
                e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
              }}
              onKeyDown={handleKeyDown}
              placeholder="Ask about network criticality, disaster scenarios, infrastructure priorities..."
              className="w-full bg-transparent text-[#F3EFE6] text-sm resize-none outline-none placeholder:text-[#8F968E] max-h-40 min-h-[24px]"
              rows={1}
            />
          </div>
          <button
            onClick={() => send()}
            disabled={!input.trim() || loading}
            className="h-11 px-5 bg-[#D99B26] text-[#0F1110] font-mono text-xs font-semibold uppercase tracking-wider rounded-sm flex items-center justify-center hover:bg-[#E0A93E] transition-colors disabled:opacity-40 shrink-0"
          >
            Send
          </button>
        </div>
        <p className="text-center font-mono text-[11px] text-[#8F968E] mt-2">
          Shift+Enter for new line · Enter to send · Context grounded in live graph state
        </p>
      </div>
    </div>
  );
}

// Render markdown-ish formatting for assistant messages
function MessageContent({ content }: { content: string }) {
  return (
    <div className="space-y-2">
      {content.split("\n\n").map((para, i) => (
        <p key={i} className="leading-relaxed">
          {para.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((chunk, j) => {
            if (chunk.startsWith("`") && chunk.endsWith("`")) {
              return (
                <code
                  key={j}
                  className="bg-[#0B0D0C] border border-[#2A2F2C] px-1.5 py-0.5 rounded-sm text-xs font-mono text-[#D99B26]"
                >
                  {chunk.slice(1, -1)}
                </code>
              );
            }
            if (chunk.startsWith("**") && chunk.endsWith("**")) {
              return <strong key={j} className="font-semibold text-[#F3EFE6]">{chunk.slice(2, -2)}</strong>;
            }
            return <span key={j}>{chunk}</span>;
          })}
        </p>
      ))}
    </div>
  );
}
