/**
 * Typed fetch helpers for backend REST API calls.
 */

import type { CallSession } from "./types";

const API = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:8000";

/**
 * Start a new voice call session.
 * Creates a LiveKit room, spawns the agent, and returns connection details.
 */
export async function startCall(callerName = "caller"): Promise<CallSession> {
  const res = await fetch(`${API}/api/calls`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ caller_name: callerName }),
  });
  if (!res.ok) throw new Error(`Failed to start call: ${res.statusText}`);
  return res.json();
}

/**
 * Get all recent call sessions for the admin dashboard.
 */
export async function getCallSessions() {
  const res = await fetch(`${API}/api/calls`);
  if (!res.ok) throw new Error(`Failed to fetch calls: ${res.statusText}`);
  return res.json();
}

/**
 * Get details for a specific call session.
 */
export async function getCallSession(id: string) {
  const res = await fetch(`${API}/api/calls/${id}`);
  if (!res.ok) throw new Error(`Failed to get session: ${res.statusText}`);
  return res.json();
}

/**
 * Get details for a specific call session by room name.
 */
export async function getCallSessionByRoom(roomName: string) {
  const res = await fetch(`${API}/api/calls/room/${encodeURIComponent(roomName)}`);
  if (!res.ok) throw new Error(`Failed to get session by room: ${res.statusText}`);
  return res.json();
}

/**
 * Get a room token for a specific identity.
 */
export async function getRoomToken(
  roomName: string,
  identity: string
): Promise<{ token: string; url: string }> {
  const res = await fetch(
    `${API}/api/rooms/token?room=${encodeURIComponent(roomName)}&identity=${encodeURIComponent(identity)}`
  );
  if (!res.ok) throw new Error(`Failed to get token: ${res.statusText}`);
  return res.json();
}

/**
 * List all appointments.
 */
export async function listAppointments() {
  const res = await fetch(`${API}/api/appointments`);
  if (!res.ok)
    throw new Error(`Failed to list appointments: ${res.statusText}`);
  return res.json();
}
