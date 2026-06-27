/**
 * CallRoom — LiveKit room wrapper with audio renderer and waveform visualizer.
 *
 * Wraps the @livekit/components-react LiveKitRoom component.
 * Shows:
 * - Audio waveform ring that pulses with agent speech
 * - Agent state badge
 * - Hover-reveal controls (mute, end call)
 */

"use client";

import { useCallback, useState } from "react";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  useLocalParticipant,
  useTracks,
} from "@livekit/components-react";
import { Track } from "livekit-client";
import { Mic, MicOff, PhoneOff } from "lucide-react";
import AgentStateWidget from "./AgentStateWidget";
import type { AgentState } from "@/lib/types";

interface CallRoomProps {
  token: string;
  serverUrl: string;
  agentState: AgentState;
  onDisconnect: () => void;
}

function CallControls({ onDisconnect }: { onDisconnect: () => void }) {
  const { localParticipant } = useLocalParticipant();
  const [isMuted, setIsMuted] = useState(false);

  const toggleMute = useCallback(async () => {
    if (localParticipant) {
      await localParticipant.setMicrophoneEnabled(isMuted);
      setIsMuted(!isMuted);
    }
  }, [localParticipant, isMuted]);

  return (
    <div className="flex items-center gap-4 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
      <button
        onClick={toggleMute}
        className={`p-3 rounded-full transition-all duration-200 ${
          isMuted
            ? "bg-red-500/20 text-red-400 hover:bg-red-500/30"
            : "bg-white/10 text-white/70 hover:bg-white/20"
        }`}
        aria-label={isMuted ? "Unmute" : "Mute"}
      >
        {isMuted ? <MicOff size={20} /> : <Mic size={20} />}
      </button>

      <button
        onClick={onDisconnect}
        className="p-3 rounded-full bg-red-500/20 text-red-400 hover:bg-red-500/40 transition-all duration-200"
        aria-label="End call"
      >
        <PhoneOff size={20} />
      </button>
    </div>
  );
}

function WaveformRing({ agentState }: { agentState: AgentState }) {
  const tracks = useTracks([Track.Source.Microphone]);

  const ringColor =
    agentState === "speaking"
      ? "border-cyan-400 shadow-cyan-400/30"
      : agentState === "listening"
        ? "border-emerald-400 shadow-emerald-400/20"
        : agentState === "thinking"
          ? "border-blue-400 shadow-blue-400/20"
          : "border-gray-600";

  const isAnimating = ["speaking", "listening", "thinking"].includes(
    agentState
  );

  return (
    <div className="relative flex items-center justify-center">
      {/* Outer glow ring */}
      {isAnimating && (
        <div
          className={`absolute w-40 h-40 rounded-full border-2 ${ringColor} opacity-30 animate-ping`}
          style={{ animationDuration: agentState === "speaking" ? "1s" : "2s" }}
        />
      )}

      {/* Main ring */}
      <div
        className={`relative w-32 h-32 rounded-full border-2 ${ringColor} shadow-lg flex items-center justify-center transition-all duration-700 ${
          isAnimating ? "scale-100" : "scale-95"
        }`}
      >
        {/* Inner icon */}
        <div className="w-16 h-16 rounded-full bg-gradient-to-br from-cyan-400/20 to-blue-500/20 flex items-center justify-center">
          <Mic
            size={28}
            className={`transition-colors duration-300 ${
              agentState === "speaking"
                ? "text-cyan-400"
                : agentState === "listening"
                  ? "text-emerald-400"
                  : "text-gray-500"
            }`}
          />
        </div>
      </div>

      {/* Ripple effect for speaking */}
      {agentState === "speaking" && (
        <>
          <div className="absolute w-36 h-36 rounded-full border border-cyan-400/20 animate-pulse" />
          <div
            className="absolute w-44 h-44 rounded-full border border-cyan-400/10 animate-pulse"
            style={{ animationDelay: "0.5s" }}
          />
        </>
      )}
    </div>
  );
}

export default function CallRoom({
  token,
  serverUrl,
  agentState,
  onDisconnect,
}: CallRoomProps) {
  return (
    <LiveKitRoom
      token={token}
      serverUrl={serverUrl}
      connect={true}
      audio={true}
      video={false}
      onDisconnected={onDisconnect}
      className="group flex flex-col items-center justify-center gap-8 h-full"
    >
      <RoomAudioRenderer />

      {/* Waveform ring */}
      <WaveformRing agentState={agentState} />

      {/* State badge */}
      <AgentStateWidget state={agentState} />

      {/* Hover-reveal controls */}
      <CallControls onDisconnect={onDisconnect} />
    </LiveKitRoom>
  );
}
