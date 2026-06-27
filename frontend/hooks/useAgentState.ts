/**
 * Hook: Subscribe to agent state, action, and call status events.
 *
 * Joins the monitoring room on mount and listens for
 * agent_state, agent_action, and call_status Socket.IO events.
 */

"use client";

import { useEffect, useState } from "react";
import { useSocket } from "./useSocket";
import type {
  AgentState,
  CallStatus,
  AgentStateEvent,
  AgentActionEvent,
  CallStatusEvent,
} from "@/lib/types";

interface AgentStateHook {
  state: AgentState;
  action: string;
  callStatus: CallStatus;
}

export function useAgentState(roomName: string | null): AgentStateHook {
  const socket = useSocket();
  const [state, setState] = useState<AgentState>("idle");
  const [action, setAction] = useState<string>("");
  const [callStatus, setCallStatus] = useState<CallStatus>("connecting");

  useEffect(() => {
    if (!roomName) return;

    // Fetch initial history
    import("@/lib/api").then(({ getCallSessionByRoom }) => {
      getCallSessionByRoom(roomName)
        .then((session) => {
          if (session && session.status) {
            setCallStatus(session.status as CallStatus);
          }
        })
        .catch(console.error);
    });

    if (!socket) return;

    // Join the monitoring room
    socket.emit("monitor_join", { roomName });

    const handleState = (d: AgentStateEvent) => setState(d.state);
    const handleAction = (d: AgentActionEvent) => setAction(d.action);
    const handleStatus = (d: CallStatusEvent) => setCallStatus(d.status);

    socket.on("agent_state", handleState);
    socket.on("agent_action", handleAction);
    socket.on("call_status", handleStatus);

    return () => {
      socket.off("agent_state", handleState);
      socket.off("agent_action", handleAction);
      socket.off("call_status", handleStatus);
    };
  }, [socket, roomName]);

  return { state, action, callStatus };
}
