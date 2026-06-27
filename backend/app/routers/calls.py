"""
Router: Call session management.

POST /api/calls     — Start a new call (create room, spawn agent, return token)
GET  /api/calls/:id — Get call session details
"""

import uuid

from fastapi import APIRouter
from pydantic import BaseModel

from app.livekit.room_service import create_room, generate_token
from app.livekit.agent_runner import spawn_agent
from app.db.call_sessions import insert_session, get_session, get_transcript, update_session_ended, get_all_sessions, get_session_by_room
from app.db.appointments import get_appointments_by_session
from app.config import settings
from app.summary.summary_service import generate_summary
from app.livekit.agent_runner import terminate_agent

router = APIRouter()


class StartCallRequest(BaseModel):
    caller_name: str = "caller"


@router.post("")
async def start_call(body: StartCallRequest):
    """Start a new voice call session.

    Creates a LiveKit room, persists the session, spawns an agent worker,
    and returns the token for the caller to join.
    """
    session_id = str(uuid.uuid4())
    room_name = f"call-{session_id[:8]}"

    # Create LiveKit room
    await create_room(room_name)

    # Persist call session to DB
    await insert_session(session_id, room_name)

    # Generate caller token
    token = generate_token(room_name, body.caller_name)

    # Spawn agent worker subprocess
    spawn_agent(room_name, session_id)

    return {
        "callSessionId": session_id,
        "roomName": room_name,
        "token": token,
        "livekitUrl": settings.livekit_url,
    }


@router.get("")
async def list_calls(limit: int = 50):
    """List recent calls for the admin dashboard."""
    sessions = await get_all_sessions(limit)
    return sessions


@router.get("/{session_id}")
async def get_call(session_id: str):
    """Get details for a specific call session."""
    session = await get_session(session_id)
    if not session:
        return {"error": "Session not found"}, 404
    
    # Also fetch the transcript array so the frontend can display it
    session["transcript_array"] = await get_transcript(session_id)
    return session

@router.get("/room/{room_name}")
async def get_call_by_room(room_name: str):
    """Get details for a specific call session by room name."""
    session = await get_session_by_room(room_name)
    if not session:
        return {"error": "Session not found"}, 404
    
    # Also fetch the transcript array
    session["transcript_array"] = await get_transcript(session["id"])
    
    # Also fetch appointments for this session
    session["appointments"] = await get_appointments_by_session(session["id"])
    return session


@router.post("/{session_id}/end")
async def end_call(session_id: str):
    """End a call manually (fallback for local dev without webhooks).
    
    Terminates the agent, generates the summary from transcript, and updates DB.
    """
    session = await get_session(session_id)
    if not session:
        return {"error": "Session not found"}, 404

    # Get transcript and generate summary
    transcript = await get_transcript(session_id)
    summary = await generate_summary(transcript)
    
    # Save to DB
    await update_session_ended(session_id, summary)
    
    # Terminate agent
    terminate_agent(session["room_name"])

    return {"summary": summary}
