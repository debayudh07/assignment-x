"""
Event bus for agent → FastAPI → Socket.IO communication.

The agent process (subprocess) calls post_event() which sends an HTTP POST
to FastAPI's /internal/event endpoint. FastAPI then re-emits over Socket.IO
to connected browser clients.
"""

import socketio
import httpx

# Socket.IO async server — mounted on FastAPI via ASGI
sio = socketio.AsyncServer(async_mode="asgi", cors_allowed_origins="*")


async def post_event(event_type: str, data: dict) -> None:
    """Called from the agent subprocess — sends event to FastAPI internal endpoint.

    This bridges the agent subprocess to the main FastAPI process via HTTP.
    FastAPI receives and re-emits the event over Socket.IO.
    """
    async with httpx.AsyncClient() as client:
        try:
            await client.post(
                "http://localhost:8000/internal/event",
                json={"type": event_type, "data": data},
                timeout=5.0,
            )
        except httpx.HTTPError:
            # Silently ignore if FastAPI is not reachable (e.g., during startup)
            pass


async def broadcast_event(event_type: str, data: dict, room_name: str) -> None:
    """Emit an event to all Socket.IO clients subscribed to a specific room."""
    await sio.emit(event_type, data, room=f"room:{room_name}")
