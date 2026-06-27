/**
 * PostCallSummary — Summary card displayed after call ends.
 *
 * Shows:
 * - "Call Summary" heading
 * - Summary text
 * - Appointment details (if booked)
 * - Copy button
 */

"use client";

import { useState, useEffect } from "react";
import { useSocket } from "@/hooks/useSocket";
import { FileText, Copy, Check, X } from "lucide-react";
import type { PostCallSummaryData } from "@/lib/types";

interface PostCallSummaryProps {
  roomName: string | null;
}

export default function PostCallSummary({ roomName }: PostCallSummaryProps) {
  const socket = useSocket();
  const [summary, setSummary] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isOpen, setIsOpen] = useState(true);

  useEffect(() => {
    if (!roomName) return;
    import("@/lib/api").then(({ getCallSessionByRoom }) => {
      getCallSessionByRoom(roomName).then((session) => {
        if (session && session.summary) {
          setSummary(session.summary);
        }
      }).catch(console.error);
    });

    if (!socket) return;

    const handleSummary = (d: PostCallSummaryData) => {
      setSummary(d.summary);
    };

    socket.on("post_call_summary", handleSummary);

    return () => {
      socket.off("post_call_summary", handleSummary);
    };
  }, [socket, roomName]);

  const handleCopy = async () => {
    if (!summary) return;
    await navigator.clipboard.writeText(summary);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!summary || !isOpen) return null;

  return (
    <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-6 z-50">
      <div className="max-w-lg w-full bg-white border border-slate-200 rounded-2xl p-6 shadow-2xl space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-emerald-50">
              <FileText size={20} className="text-emerald-500" />
            </div>
            <h2 className="text-lg font-semibold text-slate-800">Call Summary</h2>
          </div>
          <button 
            onClick={() => setIsOpen(false)}
            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Summary text */}
        <div className="p-4 rounded-lg bg-slate-50 border border-slate-100">
          <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap">
            {summary}
          </p>
        </div>

        {/* Actions */}
        <div className="flex justify-end">
          <button
            onClick={handleCopy}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all duration-200 ${
              copied
                ? "bg-emerald-50 text-emerald-600 border border-emerald-200"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
            }`}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
    </div>
  );
}
