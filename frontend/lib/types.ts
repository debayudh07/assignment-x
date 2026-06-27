/**
 * Shared TypeScript types — mirrors Python Pydantic models.
 */

// ── Agent State ─────────────────────────────────────────────────
export type AgentState =
  | "idle"
  | "listening"
  | "thinking"
  | "speaking"
  | "transferring"
  | "paused"
  | "ended";

// ── Call Status ─────────────────────────────────────────────────
export type CallStatus =
  | "connecting"
  | "connected"
  | "transferring"
  | "transfer_accepted"
  | "transfer_declined"
  | "ended";

// ── Transcript ──────────────────────────────────────────────────
export interface TranscriptEntry {
  id: number;
  role: "user" | "agent";
  text: string;
  timestamp: number;
}

// ── Booking Data ────────────────────────────────────────────────
export interface BookingData {
  roomName: string;
  callerName: string;
  reason: string;
  preferredDatetime: string;
  contactNumber: string;
  bookingRef: string;
}

// ── Booking Field (incremental) ─────────────────────────────────
export interface BookingField {
  field: string;
  value: string;
  roomName: string;
}

// ── Call Session ────────────────────────────────────────────────
export interface CallSession {
  callSessionId: string;
  roomName: string;
  token: string;
  livekitUrl: string;
}

// ── Takeover ────────────────────────────────────────────────────
export interface TakeoverGranted {
  watcherToken: string;
  livekitUrl: string;
  roomName: string;
}

// ── Post-Call Summary ───────────────────────────────────────────
export interface PostCallSummaryData {
  summary: string;
  roomName: string;
}

// ── Socket.IO Events ───────────────────────────────────────────
export interface AgentStateEvent {
  state: AgentState;
  roomName: string;
}

export interface AgentActionEvent {
  action: string;
  detail?: string;
  roomName: string;
}

export interface CallStatusEvent {
  status: CallStatus;
  roomName: string;
}

export interface TranscriptEvent {
  role: "user" | "agent";
  text: string;
  roomName: string;
}
