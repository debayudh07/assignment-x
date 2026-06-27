"""
Router: Twilio webhook endpoints for warm transfer flow.

POST /api/twilio/voice    — Initial TwiML: summary + gather digits
POST /api/twilio/decision — Human presses 1 (accept) or 2 (decline)
POST /api/twilio/status   — Twilio call status callback
"""

from fastapi import APIRouter, Request, Query
from fastapi.responses import Response

from app.twilio.call_manager import get_transfer, set_transfer_status
from app.twilio.twiml_builder import (
    build_summary_gather,
    build_conference_join,
    build_decline_response,
)
from app.monitoring.event_bus import broadcast_event
from app.config import settings

router = APIRouter()


@router.post("/voice")
async def twilio_voice(session: str = Query(...)):
    """Human agent hears the call summary + press 1/2 prompt.

    Called by Twilio when the outbound call to the human agent connects.
    """
    transfer = get_transfer(session)
    summary = transfer["summary"] if transfer else "A caller needs assistance."

    twiml = build_summary_gather(summary, session, settings.backend_url)
    return Response(content=twiml, media_type="text/xml")


@router.post("/decision")
async def twilio_decision(request: Request, session: str = Query(...)):
    """Human presses 1 (accept) or 2 (decline)."""
    form = await request.form()
    digit = form.get("Digits", "")
    transfer = get_transfer(session)

    if digit == "1" and transfer:
        # Bridge human agent into a Twilio conference
        conf_name = transfer["conference"]
        twiml = build_conference_join(conf_name)

        set_transfer_status(session, "accepted")
        await broadcast_event(
            "call_status",
            {"status": "transfer_accepted", "roomName": transfer["room_name"]},
            transfer["room_name"],
        )
    else:
        # Human declined — agent will resume
        twiml = build_decline_response()

        set_transfer_status(session, "declined")
        room_name = transfer.get("room_name", "") if transfer else ""
        if room_name:
            await broadcast_event(
                "call_status",
                {"status": "transfer_declined", "roomName": room_name},
                room_name,
            )
            # Signal agent to resume
            from app.livekit.agent_runner import resume_agent

            resume_agent(room_name)

    return Response(content=twiml, media_type="text/xml")


@router.post("/status")
async def twilio_status(request: Request):
    """Twilio status callback — log call completion."""
    # form = await request.form()
    # Log or update DB as needed
    return {"ok": True}
