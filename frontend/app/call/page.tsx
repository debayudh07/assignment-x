/**
 * Caller UI page — /call
 *
 * Design:
 * - Clean white/gray background (#f8fafc)
 * - Soft Emerald/Teal accents for active states
 * - Audio waveform ring pulses with agent speech
 * - Modern, welcoming patient intake UI
 */

"use client";

import { useState, useCallback } from "react";
import { Phone, Loader2 } from "lucide-react";
import { startCall } from "@/lib/api";
import { useAgentState } from "@/hooks/useAgentState";
import CallRoom from "@/components/CallRoom";
import type { CallSession } from "@/lib/types";

type PageState = "idle" | "connecting" | "connected" | "ended";

export default function CallPage() {
  const [pageState, setPageState] = useState<PageState>("idle");
  const [session, setSession] = useState<CallSession | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { state: agentState } = useAgentState(session?.roomName ?? null);

  const handleStartCall = useCallback(async () => {
    try {
      setPageState("connecting");
      setError(null);
      const result = await startCall("caller");
      setSession(result);
      setPageState("connected");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start call");
      setPageState("idle");
    }
  }, []);

  const handleDisconnect = useCallback(() => {
    setPageState("ended");
  }, []);

  const handleNewCall = useCallback(() => {
    setSession(null);
    setPageState("idle");
  }, []);

  return (
    <main className="flex-1 flex flex-col items-center justify-center bg-grid relative overflow-hidden">
      {/* Background effects */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[600px] bg-emerald-500/5 rounded-full blur-[100px] pointer-events-none" />

      {/* Idle state — Start call button */}
      {pageState === "idle" && (
        <div className="flex flex-col items-center gap-8 z-10 w-full max-w-xl px-6">
          <div className="glass p-10 rounded-3xl w-full text-center relative overflow-hidden group border border-slate-200">
            {/* Subtle decorative top border */}
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-400 to-teal-400" />
            
            <div className="flex flex-col items-center space-y-6">
              <div className="w-16 h-16 rounded-full bg-emerald-50 flex items-center justify-center mb-2 shadow-inner border border-emerald-100">
                <Phone size={24} className="text-emerald-600" />
              </div>
              
              <div className="space-y-3">
                <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">
                  Patient Intake
                </h1>
                <p className="text-slate-500 text-sm max-w-sm mx-auto leading-relaxed">
                  Start a secure voice session with Aria, our AI receptionist, to schedule your appointment.
                </p>
              </div>

              <div className="w-full h-px bg-gradient-to-r from-transparent via-cyan-500/20 to-transparent" />

              <button
                onClick={handleStartCall}
                className="relative flex items-center gap-3 px-8 py-3.5 bg-emerald-600 text-white rounded-full font-semibold shadow-lg shadow-emerald-500/20 hover:bg-emerald-700 hover:shadow-xl hover:shadow-emerald-500/30 transition-all duration-300 hover:-translate-y-0.5 w-full justify-center mt-2"
              >
                <span>Connect to Aria</span>
              </button>

              {error && (
                <p className="text-red-600 text-sm bg-red-50 px-4 py-2 rounded-lg border border-red-100 w-full">
                  {error}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Connecting state */}
      {pageState === "connecting" && (
        <div className="flex flex-col items-center gap-4 z-10">
          <Loader2 size={40} className="text-emerald-500 animate-spin" />
          <p className="text-slate-500 text-sm font-medium">Connecting to secure room...</p>
        </div>
      )}

      {/* Connected state — LiveKit room */}
      {pageState === "connected" && session && (
        <div className="w-full h-full flex-1 flex flex-col relative z-10">
          {/* Persistent Header overlay for call details */}
          <div className="absolute top-8 left-1/2 -translate-x-1/2 z-20 flex items-center gap-6 px-6 py-3 rounded-full bg-white/90 border border-slate-200 backdrop-blur-md shadow-lg">
            <div className="flex items-center gap-2">
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-xs font-semibold text-emerald-700 tracking-wide uppercase">
                Secure Session
              </span>
            </div>
            <div className="h-4 w-px bg-slate-200" />
            <div className="flex flex-col">
              <span className="text-[10px] text-slate-400 uppercase tracking-widest font-semibold">
                Room
              </span>
              <span className="text-sm text-slate-800 font-medium">
                {session.roomName}
              </span>
            </div>
            <div className="h-4 w-px bg-slate-200" />
            <div className="flex flex-col">
              <span className="text-[10px] text-slate-400 uppercase tracking-widest font-semibold">
                Session ID
              </span>
              <span className="text-sm text-slate-800 font-medium font-mono">
                {session.callSessionId.split("-")[0]}
              </span>
            </div>
          </div>

          {/* Actual LiveKit Room Component */}
          <div className="flex-1 flex items-center justify-center">
            <CallRoom
              token={session.token}
              serverUrl={session.livekitUrl}
              agentState={agentState}
              onDisconnect={handleDisconnect}
            />
          </div>
        </div>
      )}

      {/* Ended state */}
      {pageState === "ended" && (
        <div className="flex flex-col items-center gap-6 z-20 relative">
          <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-100 flex items-center justify-center shadow-sm">
            <svg
              className="w-8 h-8 text-emerald-500"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="m4.5 12.75 6 6 9-13.5"
              />
            </svg>
          </div>

          <div className="text-center space-y-2">
            <h2 className="text-3xl font-extrabold text-slate-900 tracking-tight">Call Ended</h2>
            <p className="text-slate-500 font-medium">
              Thank you for calling MedCare Clinic.
            </p>
          </div>

          <button
            onClick={handleNewCall}
            className="px-8 py-3 rounded-full bg-emerald-600 text-white hover:bg-emerald-700 shadow-lg shadow-emerald-500/20 hover:shadow-emerald-500/30 transition-all duration-300 font-semibold text-sm cursor-pointer"
          >
            Start New Call
          </button>
        </div>
      )}
    </main>
  );
}
