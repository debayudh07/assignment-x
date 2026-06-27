/**
 * AgentStateWidget — Animated pill badge showing the agent's current state.
 *
 * Visual states:
 * - LISTENING:    Green with pulse
 * - THINKING:     Blue with pulse
 * - SPEAKING:     Cyan, solid
 * - TRANSFERRING: Amber with pulse
 * - PAUSED:       Gray, solid
 * - IDLE:         Dark gray, solid
 * - ENDED:        Red, solid
 */

"use client";

import type { AgentState } from "@/lib/types";

interface AgentStateWidgetProps {
  state: AgentState;
}

const STATE_CONFIG: Record<
  AgentState,
  { label: string; color: string; dotColor: string; pulse: boolean }
> = {
  listening: {
    label: "LISTENING",
    color: "bg-emerald-50 border-emerald-200 text-emerald-700",
    dotColor: "bg-emerald-500",
    pulse: true,
  },
  thinking: {
    label: "THINKING",
    color: "bg-teal-50 border-teal-200 text-teal-700",
    dotColor: "bg-teal-500",
    pulse: true,
  },
  speaking: {
    label: "SPEAKING",
    color: "bg-blue-50 border-blue-200 text-blue-700",
    dotColor: "bg-blue-500",
    pulse: false,
  },
  transferring: {
    label: "TRANSFERRING",
    color: "bg-amber-50 border-amber-200 text-amber-700",
    dotColor: "bg-amber-500",
    pulse: true,
  },
  paused: {
    label: "PAUSED",
    color: "bg-slate-50 border-slate-200 text-slate-600",
    dotColor: "bg-slate-400",
    pulse: false,
  },
  idle: {
    label: "IDLE",
    color: "bg-slate-50 border-slate-200 text-slate-600",
    dotColor: "bg-slate-400",
    pulse: false,
  },
  ended: {
    label: "ENDED",
    color: "bg-slate-100 border-slate-200 text-slate-500",
    dotColor: "bg-slate-400",
    pulse: false,
  },
};

export default function AgentStateWidget({ state }: AgentStateWidgetProps) {
  const config = STATE_CONFIG[state] || STATE_CONFIG.idle;

  return (
    <div
      className={`inline-flex items-center gap-2.5 px-4 py-2 rounded-full border backdrop-blur-sm transition-all duration-500 ${config.color}`}
    >
      {/* Animated dot */}
      <span className="relative flex h-2.5 w-2.5">
        {config.pulse && (
          <span
            className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${config.dotColor}`}
          />
        )}
        <span
          className={`relative inline-flex rounded-full h-2.5 w-2.5 ${config.dotColor}`}
        />
      </span>

      {/* Label */}
      <span className="text-xs font-bold uppercase tracking-widest">
        {config.label}
      </span>
    </div>
  );
}
