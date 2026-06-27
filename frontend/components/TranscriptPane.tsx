/**
 * TranscriptPane — Auto-scrolling live transcript with colored entries.
 *
 * - Agent lines: left-aligned, cyan text, "ARIA" label
 * - User lines: right-aligned, white text, "CALLER" label
 * - Timestamps in small grey monospace
 */

"use client";

import { useRef, useEffect } from "react";
import type { TranscriptEntry } from "@/lib/types";

interface TranscriptPaneProps {
  entries: TranscriptEntry[];
}

export default function TranscriptPane({ entries }: TranscriptPaneProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom on new entries
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [entries]);

  const formatTime = (ts: number) => {
    const d = new Date(ts);
    return d.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  };

  return (
    <div className="flex flex-col h-full bg-white">
      <div className="flex items-center gap-2 px-6 py-4 border-b border-slate-200 bg-slate-50">
        <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
        <h3 className="text-sm font-bold text-slate-700 tracking-widest uppercase">
          Live Transcript
        </h3>
      </div>

      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-6 py-4 space-y-4 scrollbar-thin scrollbar-thumb-slate-200"
      >
        {entries.length === 0 && (
          <div className="flex items-center justify-center h-full">
            <p className="text-slate-400 text-sm font-medium">
              Waiting for conversation...
            </p>
          </div>
        )}

        {entries.map((entry) => (
          <div
            key={entry.id}
            className={`flex flex-col gap-1 ${
              entry.role === "user" ? "items-end" : "items-start"
            }`}
          >
            {/* Label */}
            <span
              className={`text-[10px] font-bold tracking-widest uppercase ${
                entry.role === "agent" ? "text-teal-600" : "text-emerald-600"
              }`}
            >
              {entry.role === "agent" ? "ARIA" : "PATIENT"}
            </span>

            {/* Message bubble */}
            <div
              className={`max-w-[85%] px-4 py-3 rounded-2xl shadow-sm text-sm leading-relaxed ${
                entry.role === "agent"
                  ? "bg-white border border-slate-200 text-slate-800 rounded-tl-sm"
                  : "bg-emerald-600 text-white shadow-emerald-500/20 rounded-tr-sm"
              }`}
            >
              {entry.text}
            </div>

            {/* Timestamp */}
            <span className="text-[10px] font-medium text-slate-400">
              {formatTime(entry.timestamp)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
