/**
 * Hook: Subscribe to live transcript events.
 *
 * Accumulates transcript entries from Socket.IO transcript events.
 */

"use client";

import { useEffect, useState } from "react";
import { useSocket } from "./useSocket";
import type { TranscriptEntry, TranscriptEvent } from "@/lib/types";

export function useTranscript(roomName: string | null): TranscriptEntry[] {
  const socket = useSocket();
  const [entries, setEntries] = useState<TranscriptEntry[]>([]);

  useEffect(() => {
    if (!roomName) return;

    // Fetch initial history
    import("@/lib/api").then(({ getCallSessionByRoom }) => {
      getCallSessionByRoom(roomName)
        .then((session) => {
          if (session && session.transcript_array) {
            const history = session.transcript_array.map((t: any, i: number) => ({
              id: t.ts + i + Math.random(),
              role: t.role,
              text: t.text,
              timestamp: t.ts * 1000,
            }));
            setEntries((prev) => {
              if (prev.length === 0) return history;
              return [...history, ...prev]; // Simplified merge
            });
          }
        })
        .catch(console.error);
    });

    if (!socket) return;

    const handleTranscript = (d: TranscriptEvent) => {
      setEntries((prev) => [
        ...prev,
        {
          id: Date.now() + Math.random(),
          role: d.role,
          text: d.text,
          timestamp: Date.now(),
        },
      ]);
    };

    socket.on("transcript", handleTranscript);

    return () => {
      socket.off("transcript", handleTranscript);
    };
  }, [socket, roomName]);

  return entries;
}
