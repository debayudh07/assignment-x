"""
FastAPI application factory with Socket.IO ASGI mount.

Run with: uvicorn app.main:socket_app --host 0.0.0.0 --port 8000 --reload

IMPORTANT: Run socket_app (not fastapi_app) as the ASGI target.
"""

import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import socketio

from app.config import settings
from app.db.database import init_db
from app.monitoring.event_bus import sio, broadcast_event
from app.routers import calls, rooms, appointments
from app.routers import twilio as twilio_router
from app.livekit import webhook_handler
from app.livekit.room_service import generate_token
from app.livekit.agent_runner import pause_agent, resume_agent


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan — run DB migrations on startup."""
    await init_db()
    yield


# ── FastAPI App ──────────────────────────────────────────────────
fastapi_app = FastAPI(
    title="Voice Agent API",
    description="Conversational Voice Agent with Live Monitoring & Warm Transfer",
    version="0.1.0",
    lifespan=lifespan,
)

fastapi_app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Include Routers ──────────────────────────────────────────────
fastapi_app.include_router(calls.router, prefix="/api/calls", tags=["calls"])
fastapi_app.include_router(rooms.router, prefix="/api/rooms", tags=["rooms"])
fastapi_app.include_router(
    appointments.router, prefix="/api/appointments", tags=["appointments"]
)
fastapi_app.include_router(
    twilio_router.router, prefix="/api/twilio", tags=["twilio"]
)
fastapi_app.include_router(webhook_handler.router, tags=["webhooks"])


# ── Internal Event Endpoint ─────────────────────────────────────
# Agent subprocess sends events here via HTTP; we re-emit over Socket.IO
@fastapi_app.post("/internal/event")
async def internal_event(payload: dict):
    """Receive events from agent subprocess and broadcast via Socket.IO."""
    event_type = payload.get("type", "")
    data = payload.get("data", {})
    room_name = data.get("roomName", "")
    if room_name:
        await broadcast_event(event_type, data, room_name)
        
        if event_type == "transcript":
            from app.db.call_sessions import get_session_by_room, append_transcript
            session = await get_session_by_room(room_name)
            if session:
                await append_transcript(session["id"], data.get("role", "unknown"), data.get("text", ""))
                
    return {"ok": True}


# ── Health Check ─────────────────────────────────────────────────
@fastapi_app.get("/health")
async def health_check():
    return {"status": "ok"}


# ── Socket.IO Event Handlers ────────────────────────────────────
# All handlers accept (sid, data) where data is a dict — per AGENTS.md Section 14


@sio.event
async def connect(sid, environ):
    """Client connected to Socket.IO."""
    pass


@sio.event
async def disconnect(sid):
    """Client disconnected from Socket.IO."""
    pass


@sio.event
async def monitor_join(sid, data):
    """Watcher joins a room's monitoring channel.

    data = {"roomName": "call-xxxxxxxx"}
    """
    room_name = data["roomName"]
    await sio.enter_room(sid, f"room:{room_name}")


@sio.event
async def takeover_request(sid, data):
    """Watcher requests to take over from the agent.

    data = {"roomName": "call-xxxxxxxx"}

    Generates a token for the watcher, pauses the agent,
    and emits takeover_granted back to the watcher.
    """
    room_name = data["roomName"]

    # Generate a token for the watcher to join the LiveKit room
    watcher_token = generate_token(room_name, "watcher-human", is_agent=False)

    # Pause the agent
    pause_agent(room_name)

    # Emit token back to the requesting watcher
    await sio.emit(
        "takeover_granted",
        {
            "watcherToken": watcher_token,
            "livekitUrl": settings.livekit_url,
            "roomName": room_name,
        },
        room=sid,
    )

    # Broadcast paused state to all watchers of this room
    await broadcast_event(
        "agent_state",
        {"state": "paused", "roomName": room_name},
        room_name,
    )


@sio.event
async def takeover_end(sid, data):
    """Watcher hands back control to the agent.

    data = {"roomName": "call-xxxxxxxx"}
    """
    room_name = data["roomName"]

    # Resume the agent
    resume_agent(room_name)

    # Broadcast that agent is back to listening
    await broadcast_event(
        "agent_state",
        {"state": "listening", "roomName": room_name},
        room_name,
    )


# ── Mount Socket.IO as ASGI sub-application ─────────────────────
# This wraps FastAPI so Socket.IO handles its own requests at /socket.io/
socket_app = socketio.ASGIApp(sio, other_asgi_app=fastapi_app)
