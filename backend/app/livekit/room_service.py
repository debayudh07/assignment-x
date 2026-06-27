"""
LiveKit room management using the v1 LiveKitAPI async context manager.

Uses LiveKitAPI (not deprecated RoomServiceClient).
AccessToken uses chained builder pattern.
"""

from livekit.api import (
    LiveKitAPI,
    AccessToken,
    VideoGrants,
    CreateRoomRequest,
    DeleteRoomRequest,
    ListParticipantsRequest,
)
from app.config import settings


async def create_room(room_name: str) -> dict:
    """Create a LiveKit room and return its name and SID."""
    async with LiveKitAPI(
        url=settings.livekit_url,
        api_key=settings.livekit_api_key,
        api_secret=settings.livekit_api_secret,
    ) as lk:
        room = await lk.room.create_room(CreateRoomRequest(name=room_name))
        return {"name": room.name, "sid": room.sid}


def generate_token(room_name: str, identity: str, is_agent: bool = False) -> str:
    """Generate a LiveKit access token for a participant."""
    token = (
        AccessToken(
            api_key=settings.livekit_api_key,
            api_secret=settings.livekit_api_secret,
        )
        .with_identity(identity)
        .with_name(identity)
        .with_grants(
            VideoGrants(
                room_join=True,
                room=room_name,
                can_publish=True,
                can_subscribe=True,
                agent=is_agent,
            )
        )
    )
    return token.to_jwt()


async def delete_room(room_name: str) -> None:
    """Delete a LiveKit room."""
    async with LiveKitAPI(
        url=settings.livekit_url,
        api_key=settings.livekit_api_key,
        api_secret=settings.livekit_api_secret,
    ) as lk:
        await lk.room.delete_room(DeleteRoomRequest(room=room_name))


async def list_participants(room_name: str) -> list:
    """List all participants in a LiveKit room."""
    async with LiveKitAPI(
        url=settings.livekit_url,
        api_key=settings.livekit_api_key,
        api_secret=settings.livekit_api_secret,
    ) as lk:
        resp = await lk.room.list_participants(
            ListParticipantsRequest(room=room_name)
        )
        return list(resp.participants)
