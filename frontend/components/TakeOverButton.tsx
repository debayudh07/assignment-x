/**
 * TakeOverButton — Take over / hand back control from the AI agent.
 *
 * States: idle → requesting → active → handing_back
 *
 * On takeover:
 * 1. Emits takeover_request via Socket.IO
 * 2. Receives takeover_granted with a LiveKit token
 * 3. Connects to the room as a publisher (watcher speaks to caller)
 *
 * On hand-back:
 * 1. Emits takeover_end
 * 2. Disconnects from LiveKit room
 */

"use client";

import { useState, useCallback, useRef } from "react";
import { useSocket } from "@/hooks/useSocket";
import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";
import { UserCheck, ArrowLeftRight } from "lucide-react";
import type { TakeoverGranted } from "@/lib/types";

interface TakeOverButtonProps {
  roomName: string;
}

type TakeOverState = "idle" | "requesting" | "active" | "handing_back";

export default function TakeOverButton({ roomName }: TakeOverButtonProps) {
  const socket = useSocket();
  const [state, setState] = useState<TakeOverState>("idle");
  const [watcherToken, setWatcherToken] = useState<string | null>(null);
  const [livekitUrl, setLivekitUrl] = useState<string | null>(null);

  const handleTakeOver = useCallback(() => {
    if (!socket || state !== "idle") return;

    setState("requesting");

    // Listen for takeover granted
    socket.once("takeover_granted", (data: TakeoverGranted) => {
      setWatcherToken(data.watcherToken);
      setLivekitUrl(data.livekitUrl);
      setState("active");
    });

    socket.emit("takeover_request", { roomName });
  }, [socket, roomName, state]);

  const handleHandBack = useCallback(() => {
    if (!socket || state !== "active") return;

    setState("handing_back");
    socket.emit("takeover_end", { roomName });

    // Clean up LiveKit connection
    setWatcherToken(null);
    setLivekitUrl(null);
    setState("idle");
  }, [socket, roomName, state]);

  return (
    <div className="space-y-3">
      <h3 className="text-xs font-bold text-slate-400 tracking-widest px-1 uppercase">
        AGENT CONTROL
      </h3>

      {state === "idle" && (
        <button
          onClick={handleTakeOver}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 hover:bg-amber-100 hover:border-amber-300 transition-all duration-200 group shadow-sm"
        >
          <UserCheck
            size={16}
            className="group-hover:scale-110 transition-transform"
          />
          <span className="text-sm font-bold uppercase tracking-wide">Take Over Call</span>
        </button>
      )}

      {state === "requesting" && (
        <div className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-700/60 shadow-sm">
          <div className="w-4 h-4 border-2 border-amber-400/40 border-t-amber-500 rounded-full animate-spin" />
          <span className="text-sm font-bold uppercase tracking-wide">Requesting...</span>
        </div>
      )}

      {state === "active" && (
        <>
          {/* LiveKit connection for watcher voice */}
          {watcherToken && livekitUrl && (
            <LiveKitRoom
              token={watcherToken}
              serverUrl={livekitUrl}
              connect={true}
              audio={true}
              video={false}
            >
              <RoomAudioRenderer />
            </LiveKitRoom>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 shadow-sm">
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-xs font-bold uppercase tracking-widest">You are speaking to the caller</span>
            </div>

            <button
              onClick={handleHandBack}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-800 border border-slate-700 text-white hover:bg-slate-700 hover:border-slate-600 transition-all duration-200 group shadow-sm"
            >
              <ArrowLeftRight
                size={16}
                className="group-hover:scale-110 transition-transform"
              />
              <span className="text-sm font-bold uppercase tracking-wide">Hand Back to AI</span>
            </button>
          </div>
        </>
      )}

      {state === "handing_back" && (
        <div className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-500 shadow-sm">
          <div className="w-4 h-4 border-2 border-slate-300 border-t-slate-500 rounded-full animate-spin" />
          <span className="text-sm font-bold uppercase tracking-wide">Handing back...</span>
        </div>
      )}
    </div>
  );
}
