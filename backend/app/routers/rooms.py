"""
Router: Room token generation.

GET /api/rooms/token — Generate a participant token for a LiveKit room
"""

from fastapi import APIRouter, Query

from app.livekit.room_service import generate_token
from app.config import settings

router = APIRouter()


@router.get("/token")
async def get_room_token(
    room: str = Query(..., description="LiveKit room name"),
    identity: str = Query(..., description="Participant identity"),
):
    """Generate a LiveKit access token for the given room and identity."""
    token = generate_token(room, identity)
    return {"token": token, "url": settings.livekit_url}
