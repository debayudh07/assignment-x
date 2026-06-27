/**
 * CallStatusBar — Horizontal stepper showing call progress.
 *
 * Steps: Connected → Transferring → Ended
 * Steps light up as status progresses.
 */

"use client";

import type { CallStatus } from "@/lib/types";

interface CallStatusBarProps {
  status: CallStatus;
}

const STEPS = [
  { key: "connected", label: "Connected" },
  { key: "transferring", label: "Transferring" },
  { key: "ended", label: "Ended" },
];

const STATUS_ORDER: Record<string, number> = {
  connecting: 0,
  connected: 1,
  transferring: 2,
  transfer_accepted: 2,
  transfer_declined: 2,
  ended: 3,
};

export default function CallStatusBar({ status }: CallStatusBarProps) {
  const currentIndex = STATUS_ORDER[status] ?? 0;

  return (
    <div className="space-y-2">
      <h3 className="text-xs font-bold text-slate-400 tracking-widest px-1 uppercase">
        CALL STATUS
      </h3>

      <div className="flex items-center gap-1">
        {STEPS.map((step, i) => {
          const stepIndex = i + 1;
          const isActive = currentIndex >= stepIndex;
          const isCurrent = currentIndex === stepIndex;

          return (
            <div key={step.key} className="flex items-center flex-1">
              {/* Step dot + label */}
              <div className="flex flex-col items-center gap-1 min-w-[60px]">
                <div
                  className={`w-3 h-3 rounded-full border-2 transition-all duration-500 ${
                    isActive
                      ? isCurrent
                        ? "bg-emerald-500 border-emerald-500 shadow-lg shadow-emerald-500/30"
                        : "bg-teal-500 border-teal-500"
                      : "bg-transparent border-slate-300"
                  }`}
                >
                  {isCurrent && (
                    <div className="w-full h-full rounded-full animate-ping bg-emerald-500 opacity-50" />
                  )}
                </div>
                <span
                  className={`text-[9px] font-bold uppercase tracking-wider ${
                    isActive ? "text-slate-700" : "text-slate-400"
                  }`}
                >
                  {step.label}
                </span>
              </div>

              {/* Connector line */}
              {i < STEPS.length - 1 && (
                <div
                  className={`flex-1 h-[1px] mx-1 transition-all duration-500 ${
                    currentIndex > stepIndex ? "bg-teal-300" : "bg-slate-200"
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Status text */}
      {(status === "transfer_accepted" || status === "transfer_declined") && (
        <p
          className={`text-xs font-bold text-center uppercase tracking-widest ${
            status === "transfer_accepted"
              ? "text-emerald-600"
              : "text-amber-600"
          }`}
        >
          {status === "transfer_accepted"
            ? "Transfer Accepted"
            : "Transfer Declined"}
        </p>
      )}
    </div>
  );
}
