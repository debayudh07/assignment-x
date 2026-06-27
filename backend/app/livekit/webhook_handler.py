"""
LiveKit webhook handler.

Receives webhooks from LiveKit Cloud (room_finished, participant_joined, etc.).
Uses WebhookReceiver with keyword args per AGENTS.md Section 7.
receiver.receive() is synchronous — do NOT await it.
"""

from fastapi import APIRouter, Request, HTTPException

from livekit.api import WebhookReceiver
from livekit.api.access_token import TokenVerifier

from app.config import settings
from app.monitoring.event_bus import broadcast_event
from app.livekit.agent_runner import terminate_agent
from app.summary.summary_service import generate_summary
from app.db.call_sessions import (
    update_session_ended,
    get_transcript,
    get_session_by_room,
)

router = APIRouter()

# WebhookReceiver takes a TokenVerifier in the latest version
receiver = WebhookReceiver(
    token_verifier=TokenVerifier(
        api_key=settings.livekit_api_key,
        api_secret=settings.livekit_api_secret,
    )
)


@router.post("/api/livekit/webhook")
async def livekit_webhook(request: Request):
    """Handle LiveKit webhook events.

    Primary handler: room_finished → generate summary → emit to frontend.
    """
    body = await request.body()
    auth_header = request.headers.get("Authorization", "")

    try:
        # receive() is synchronous — do NOT await
        event = receiver.receive(body.decode(), auth_header)
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid webhook signature")

    if event.event == "room_finished":
        room_name = event.room.name

        # Look up session by room name
        session = await get_session_by_room(room_name)
        if session:
            session_id = session["id"]
            transcript = await get_transcript(session_id)
            summary = await generate_summary(transcript)
            await update_session_ended(session_id, summary)
            terminate_agent(room_name)

            await broadcast_event(
                "post_call_summary",
                {"summary": summary, "roomName": room_name},
                room_name,
            )
            await broadcast_event(
                "call_status",
                {"status": "ended", "roomName": room_name},
                room_name,
            )

    return {"ok": True}
