"""
Twilio call manager — orchestrates warm transfer flow.

1. Agent decides to transfer → initiate_transfer() is called
2. Twilio dials the human agent's phone
3. Human hears a spoken summary + press 1/2 prompt (via TwiML)
4. Accept → conference bridge; Decline → agent resumes
"""

from app.twilio.client import twilio_client
from app.config import settings
from app.db.call_sessions import get_transcript
from app.summary.summary_service import build_transfer_summary

# In-memory map: session_id → {status, call_sid, conference_name, room_name, summary}
_active_transfers: dict[str, dict] = {}


async def initiate_transfer(
    room_name: str, session_id: str, reason: str
) -> None:
    """Initiate a warm transfer to a human agent.

    1. Builds a spoken summary from the transcript
    2. Dials the human agent via Twilio
    3. Twilio fetches TwiML from /api/twilio/voice
    """
    transcript = await get_transcript(session_id)
    spoken_summary = await build_transfer_summary(transcript, reason)

    conf_name = f"transfer-{session_id[:8]}"
    _active_transfers[session_id] = {
        "status": "dialing",
        "conference": conf_name,
        "room_name": room_name,
        "summary": spoken_summary,
    }

    # Dial the human agent — Twilio fetches TwiML from /api/twilio/voice
    call = twilio_client.calls.create(
        to=settings.human_agent_phone,
        from_=settings.twilio_phone_number,
        url=f"{settings.backend_url}/api/twilio/voice?session={session_id}",
        status_callback=f"{settings.backend_url}/api/twilio/status",
        status_callback_method="POST",
    )
    _active_transfers[session_id]["call_sid"] = call.sid


def get_transfer(session_id: str) -> dict | None:
    """Get the current transfer state for a session."""
    return _active_transfers.get(session_id)


def set_transfer_status(session_id: str, status: str) -> None:
    """Update the transfer status."""
    if session_id in _active_transfers:
        _active_transfers[session_id]["status"] = status
