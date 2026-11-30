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
    <div className="h-screen flex flex-col text-[#F3EFE6]">
      {/* Header */}
      <div className="bg-[#121514]/70 backdrop-blur-xl px-6 py-4 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display font-medium text-xl text-[#F3EFE6] truncate">
            Urban Planning Copilot
          </h1>
          <p className="text-xs text-[#8F968E] truncate">
            Grounded in live graph metrics via Groq
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <span className="inline-flex items-center gap-1.5 text-xs text-[#4DC49C] bg-[#2E9B77]/14 px-3 py-1 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-[#4DC49C]" />
            Context-aware
          </span>
          <button
            onClick={clear}
            className="px-4 py-1.5 text-xs text-[#C7C2B6] bg-[#F3EFE6]/[0.06] hover:bg-[#F3EFE6]/[0.11] hover:text-[#F3EFE6] rounded-full transition-colors"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6 space-y-5">
        {messages.length === 0 && (
          <div className="max-w-2xl mx-auto pt-6">
            {/* Organic Curved Welcome */}
            <div className="text-center mb-10">
              <div className="w-14 h-14 mx-auto mb-5 rounded-full bg-gradient-to-br from-[#D99B26]/20 via-[#2E9B77]/15 to-transparent flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.3)]">
                <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
                  <path d="M5 19C8 11 12 15 14 9C16 3 21 15 23 11" stroke="#D99B26" strokeWidth="1.8" strokeLinecap="round" />
                  <circle cx="5" cy="19" r="2.2" fill="#D99B26" />
                  <circle cx="14" cy="9" r="2.2" fill="#4DC49C" />
                  <circle cx="23" cy="11" r="2.2" fill="#F3EFE6" />
                </svg>
              </div>
              <h2 className="font-display text-3xl font-medium text-[#F3EFE6] mb-2">
                Ask about your road network
              </h2>
              <p className="text-[#8F968E] text-sm max-w-md mx-auto">
                Query live graph metrics, gatekeeper criticality, disaster scenarios, and facility accessibility for the loaded AOI.
              </p>
            </div>

            {/* Starter prompts */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {STARTERS.map((s, i) => (
                <button
                  key={i}
                  onClick={() => send(s)}
                  className="surface-glass text-left p-4.5 rounded-3xl text-xs leading-relaxed text-[#C7C2B6] hover:text-[#F3EFE6] hover:scale-[1.01] transition-all flex items-start gap-3"
                >
                  <span className="mt-1 w-2 h-2 rounded-full bg-[#D99B26]/75 shrink-0" />
                  <span>{s}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="max-w-3xl mx-auto space-y-5 w-full">
          {messages.map(msg => (
            <div
              key={msg.id}
              className={`flex gap-3 items-end ${msg.role === "user" ? "flex-row-reverse" : ""}`}
            >
              {/* Avatar dot */}
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-medium shrink-0 ${
                  msg.role === "user"
                    ? "bg-[#D99B26]/20 text-[#D99B26]"
                    : "bg-[#2E9B77]/20 text-[#4DC49C]"
                }`}
              >
                {msg.role === "user" ? "You" : "AI"}
              </div>

              {/* Conversational bubble */}
              <div
                className={`max-w-[82%] px-5 py-3.5 text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "rounded-3xl rounded-br-md bg-[#D99B26]/14 text-[#F3EFE6] shadow-[0_8px_24px_-8px_rgba(217,155,38,0.25)]"
                    : "surface-glass rounded-3xl rounded-bl-md text-[#C7C2B6]"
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
            <div className="flex gap-3 items-end">
              <div className="w-7 h-7 rounded-full bg-[#2E9B77]/20 flex items-center justify-center text-[10px] font-medium text-[#4DC49C] shrink-0">
                AI
              </div>
              <div className="surface-glass flex-1 max-w-md rounded-3xl rounded-bl-md px-5 py-4 space-y-2 animate-pulse">
                <div className="h-2.5 w-3/4 bg-[#F3EFE6]/10 rounded-full" />
                <div className="h-2.5 w-1/2 bg-[#F3EFE6]/10 rounded-full" />
              </div>
            </div>
          )}
        </div>

        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="mx-auto max-w-3xl w-full px-4 mb-2">
          <div className="surface-glass bg-[#D9534F]/12 rounded-3xl px-5 py-3 text-[#F28B88] text-xs font-mono">
            {error}
          </div>
        </div>
      )}

      {/* Floating Composer Capsule */}
      <div className="px-4 md:px-6 pb-5 pt-2">
        <div className="max-w-3xl mx-auto">
          <div className="surface-glass rounded-3xl p-2 pl-5 flex items-end gap-3">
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
              className="flex-1 bg-transparent py-2 text-[#F3EFE6] text-sm resize-none outline-none placeholder:text-[#8F968E] max-h-40 min-h-[24px]"
              rows={1}
            />
            <button
              onClick={() => send()}
              disabled={!input.trim() || loading}
              className="h-10 px-6 bg-[#D99B26] text-[#0F1110] text-xs font-semibold tracking-wide rounded-full flex items-center justify-center hover:bg-[#E5AC3B] transition-colors disabled:opacity-40 shrink-0 shadow-[0_6px_18px_-4px_rgba(217,155,38,0.5)]"
            >
              Send
            </button>
          </div>
          <p className="text-center text-[11px] text-[#636B63] mt-2">
            Shift+Enter for new line · Enter to send · Grounded in live graph telemetry
          </p>
        </div>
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
                  className="bg-[#0B0D0C]/80 border border-[#F3EFE6]/[0.08] px-2 py-0.5 rounded-md text-xs font-mono text-[#D99B26]"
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
